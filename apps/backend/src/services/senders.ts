import { z } from 'zod';
import { prisma } from '../db.js';
import { encryptSmtpAccount, smtpAccountSchema } from './smtpAccounts.js';

export const senderSchema = z.object({
  name: z.string().trim().min(1).max(100).regex(/^[^\r\n\x00]+$/, 'Sender name must be a single line'),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
}).strict();
const publicFields = { id: true, name: true, email: true } as const;
export const publicSenderFields = { ...publicFields, smtpMode: true, maxEmailsPerHour: true, minDelayMs: true } as const;
export const senderLimitsSchema = z.object({ maxEmailsPerHour: z.number().int().positive().max(100000), minDelayMs: z.number().int().nonnegative().max(86400000) }).strict();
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
  return prisma.sender.findMany({ where: { ownerId, active: true }, select: publicSenderFields, orderBy: { email: 'asc' } });
}

export async function createSender(ownerId: string, input: unknown) {
  const data = senderSchema.parse(input);
  const existing = await findAddress(data.email);
  if (existing) return { sender: ownedActiveSender(existing, ownerId), created: false };
  try {
    const sender = await prisma.sender.create({ data: { ...data, ownerId }, select: publicFields });
    return { sender, created: true };
  } catch (error) {
    if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'P2002') throw error;
    // The existing global email uniqueness constraint remains intact. Never reveal another owner's record.
    const concurrent = await findAddress(data.email);
    if (concurrent) return { sender: ownedActiveSender(concurrent, ownerId), created: false };
    throw unavailable();
  }
}

export async function configureSenderSmtp(ownerId: string, senderId: string, input: unknown) {
  const account = smtpAccountSchema.parse(input);
  const owned = await prisma.sender.findFirst({ where: { id: senderId, ownerId, active: true }, select: { id: true } });
  if (!owned) throw Object.assign(new Error('Sender not found'), { statusCode: 404 });
  const encrypted = encryptSmtpAccount(ownerId, senderId, account);
  const updated = await prisma.sender.updateMany({ where: { id: senderId, ownerId, active: true }, data: { encryptedSmtpConfig: encrypted, smtpMode: 'account' } });
  if (!updated.count) throw Object.assign(new Error('Sender not found'), { statusCode: 404 });
  return prisma.sender.findFirstOrThrow({ where: { id: senderId, ownerId }, select: publicSenderFields });
}
export async function configureSenderLimits(ownerId: string, senderId: string, input: unknown) {
  const data = senderLimitsSchema.parse(input);
  const updated = await prisma.sender.updateMany({ where: { id: senderId, ownerId, active: true }, data });
  if (!updated.count) throw Object.assign(new Error('Sender not found'), { statusCode: 404 });
  return prisma.sender.findFirstOrThrow({ where: { id: senderId, ownerId }, select: publicSenderFields });
}
