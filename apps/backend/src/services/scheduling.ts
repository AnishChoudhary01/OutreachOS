import { bindAttachments, MAX_ATTACHMENTS } from './attachments.js';
import type { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { stableJobId } from '../queues/jobIds.js';

export type ScheduleInput = { attachmentIds?: string[]; ownerId: string; senderId: string; recipients: string[]; subject: string; body: string; startTime: Date; delayBetweenEmailsMs: number; maxEmailsPerHour: number; idempotencyKey: string };
export function executionTimes(startTime: Date, delayMs: number, count: number) { return Array.from({ length: count }, (_, i) => new Date(startTime.getTime() + i * delayMs)); }
export function normalizeRecipients(recipients: string[]) { return [...new Set(recipients.map((r) => r.trim().toLowerCase()))]; }
export function requestFingerprint(input: Omit<ScheduleInput, 'ownerId' | 'idempotencyKey'>) {
  return createHash('sha256').update(JSON.stringify({ ...((input.attachmentIds?.length) ? { attachmentIds: [...new Set(input.attachmentIds)].sort() } : {}), senderId: input.senderId, recipients: normalizeRecipients(input.recipients).sort(), subject: input.subject.trim(), body: input.body, startTime: input.startTime.toISOString(), delayBetweenEmailsMs: input.delayBetweenEmailsMs, maxEmailsPerHour: input.maxEmailsPerHour })).digest('hex');
}
const include = { emails: { orderBy: [{ scheduledTime: 'asc' as const }, { id: 'asc' as const }], include: { queueIntent: true } } };
type Stored = NonNullable<Awaited<ReturnType<typeof findSchedule>>>;
function findSchedule(ownerId: string, idempotencyKey: string, db: PrismaClient = prisma) {
  return db.schedule.findUnique({ where: { ownerId_idempotencyKey: { ownerId, idempotencyKey } }, include });
}
function replay(existing: Stored, fingerprint: string) {
  const legacy = existing.emails[0];
  const storedFingerprint = existing.requestFingerprint || (legacy && existing.emails.every((email) => email.subject === legacy.subject && email.body === legacy.body) ? requestFingerprint({ ...existing, recipients: existing.emails.map((email) => email.recipientEmail), subject: legacy.subject, body: legacy.body }) : null);
  if (storedFingerprint !== fingerprint) throw Object.assign(new Error('Idempotency key was already used with a different scheduling payload'), { statusCode: 409 });
  return response(existing, false);
}
function response(schedule: Stored, created: boolean) {
  const blocked = schedule.emails.some((email) => email.queueIntent?.blockedReason);
  const pending = schedule.emails.some((email) => !email.queueIntent?.enqueuedAt && !['sent', 'failed', 'uncertain'].includes(email.status));
  return { ...schedule, created, queueStatus: blocked ? 'review_required' as const : pending ? 'pending' as const : 'queued' as const };
}
export async function scheduleEmails(input: ScheduleInput, db: PrismaClient = prisma) {
  const attachmentIds = [...new Set(input.attachmentIds || [])].sort();
  if (attachmentIds.length > MAX_ATTACHMENTS) throw Object.assign(new Error('At most 5 attachments are allowed'), { statusCode: 400 });
  const fingerprint = requestFingerprint(input);
  const existing = await findSchedule(input.ownerId, input.idempotencyKey, db);
  if (existing) return replay(existing, fingerprint); // Replays remain valid after start time or sender deactivation.
  if (input.startTime.getTime() <= Date.now()) throw Object.assign(new Error('startTime must be in the future'), { statusCode: 400 });
  const sender = await db.sender.findFirst({ where: { id: input.senderId, ownerId: input.ownerId, active: true } });
  if (!sender) throw Object.assign(new Error('Sender not found or inactive'), { statusCode: 404 });
  try {
    const result = await db.$transaction(async (tx) => {
      const schedule = await tx.schedule.create({ data: { ownerId: input.ownerId, senderId: input.senderId, idempotencyKey: input.idempotencyKey, requestFingerprint: fingerprint, delayBetweenEmailsMs: input.delayBetweenEmailsMs, maxEmailsPerHour: Math.min(input.maxEmailsPerHour, env.MAX_EMAILS_PER_HOUR_PER_SENDER), startTime: input.startTime } });
      await bindAttachments(tx, input.ownerId, schedule.id, attachmentIds);
      const recipients = normalizeRecipients(input.recipients).sort();
      const times = executionTimes(input.startTime, input.delayBetweenEmailsMs, recipients.length);
      const emails = recipients.map((recipientEmail, i) => { const id = randomUUID(); return { id, ownerId: input.ownerId, scheduleId: schedule.id, senderId: input.senderId, recipientEmail, subject: input.subject.trim(), body: input.body, scheduledTime: times[i], bullmqJobId: stableJobId(id) }; });
      await tx.email.createMany({ data: emails });
      await tx.emailQueueOutbox.createMany({ data: emails.map((email) => ({ emailId: email.id })) });
      await tx.emailIndexOutbox.createMany({ data: emails.map((email) => ({ userId: input.ownerId, emailId: email.id })) });
      return tx.schedule.findUniqueOrThrow({ where: { id: schedule.id }, include });
    }, { timeout: 15000 });
    return response(result, true); // Redis is deliberately outside the request's commit boundary.
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      const concurrent = await findSchedule(input.ownerId, input.idempotencyKey, db);
      if (concurrent) return replay(concurrent, fingerprint);
    }
    throw error;
  }
}
