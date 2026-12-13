import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { z } from 'zod';
import { prisma } from '../db.js';

export const senderSchema = z.object({
  name: z.string().trim().min(1).max(100).regex(/^[^\r\n\x00]+$/, 'Sender name must be a single line'),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
}).strict();
const publicFields = { id: true, name: true, email: true } as const;
const unavailable = () => Object.assign(new Error('Sender email is unavailable; use another address or ask an administrator to review inactive senders'), { statusCode: 409 });

function ownedActiveSender(sender: { id: string; name: string; email: string; ownerId: string; active: boolean }, ownerId: string) {
  if (sender.ownerId !== ownerId || !sender.active) throw unavailable();
  return { id: sender.id, name: sender.name, email: sender.email };
}

function findAddress(email: string) {
  // Include historical mixed-case addresses without rewriting existing records.
  return prisma.sender.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { ...publicFields, ownerId: true, active: true } });
}

export function listSenders(ownerId: string) {
  return prisma.sender.findMany({ where: { ownerId, active: true }, select: publicFields, orderBy: { email: 'asc' } });
}

export async function createSender(ownerId: string, input: unknown) {
  const data = senderSchema.parse(input);
  const existing = await findAddress(data.email);
  if (existing) return { sender: ownedActiveSender(existing, ownerId), created: false };
  try {
    const sender = await prisma.sender.create({ data: { ...data, ownerId }, select: publicFields });
    return { sender, created: true };
  } catch (error) {
    if (!(error instanceof PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    // The existing global email uniqueness constraint remains intact. Never reveal another owner's record.
    const concurrent = await findAddress(data.email);
    if (concurrent) return { sender: ownedActiveSender(concurrent, ownerId), created: false };
    throw unavailable();
  }
}
