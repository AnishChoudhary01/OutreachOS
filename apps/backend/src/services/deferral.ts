import type { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { RateReason } from './rateLimiter.js';
export function dispersedRetryAt(emailId: string, eligibleAt: number, minimum = 100) {
  const offset = createHash('sha256').update(emailId).digest().readUInt32BE(0) % 2000;
  return Math.max(eligibleAt, Date.now() + minimum) + offset;
}
export async function persistDeferral(db: PrismaClient, emailId: string, nextAt: number, reason: RateReason, token?: string, previousStatus: 'scheduled' | 'retry_wait' = 'scheduled') {
  return db.$transaction(async (tx) => {
    const changed = await tx.email.updateMany({ where: { id: emailId, ...(token ? { status: 'processing' as const, claimToken: token, smtpStartedAt: null, claimExpiresAt: { gt: new Date() } } : { status: { in: ['scheduled', 'retry_wait'] as ('scheduled' | 'retry_wait')[] } }) }, data: { status: previousStatus, nextAttemptAt: new Date(nextAt), ...(token ? { claimToken: null, workerId: null, claimExpiresAt: null } : {}) } });
    if (!changed.count) return false;
    const email = await tx.email.findUniqueOrThrow({ where: { id: emailId } });
    if (token) await tx.deliveryAttempt.update({ where: { id: token }, data: { finishedAt: new Date(), outcome: 'deferred', errorCode: reason } });
    await tx.emailIndexOutbox.create({ data: { userId: email.ownerId, emailId } });
    await tx.emailQueueOutbox.updateMany({ where: { emailId }, data: { nextCheckAt: new Date() } });
    return true;
  });
}
export async function oldestEligible(db: PrismaClient, senderId: string) {
  const now = new Date();
  return db.email.findFirst({ where: { senderId, status: { in: ['scheduled', 'retry_wait'] }, scheduledTime: { lte: now }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }], NOT: { queueIntent: { is: { blockedReason: { not: null } } } } }, orderBy: [{ scheduledTime: 'asc' }, { id: 'asc' }], select: { id: true } });
}
