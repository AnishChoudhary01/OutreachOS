import { PrismaClient, EmailStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';

export const terminalStatuses: EmailStatus[] = ['sent', 'failed', 'uncertain'];
export async function recoverExpiredClaims(db: PrismaClient, batchSize = 100) {
  const now = new Date();
  const rows = await db.email.findMany({ where: { status: 'processing', OR: [{ claimExpiresAt: { lte: now } }, { claimExpiresAt: null }] }, orderBy: { id: 'asc' }, take: batchSize });
  let recovered = 0;
  for (const email of rows) {
    const uncertain = !email.claimToken || !!email.smtpStartedAt;
    await db.$transaction(async (tx) => {
      const changed = await tx.email.updateMany({ where: { id: email.id, status: 'processing', claimToken: email.claimToken, OR: [{ claimExpiresAt: { lte: now } }, { claimExpiresAt: null }] }, data: { status: uncertain ? 'uncertain' : 'retry_wait', nextAttemptAt: uncertain ? null : now, claimToken: null, workerId: null, claimExpiresAt: null, lastError: uncertain ? 'Uncertain delivery after abandoned SMTP attempt; manual review required' : 'Abandoned claim recovered before SMTP started' } });
      if (!changed.count) return;
      if (email.claimToken) await tx.deliveryAttempt.updateMany({ where: { id: email.claimToken, finishedAt: null }, data: { finishedAt: now, outcome: uncertain ? 'uncertain' : 'abandoned_before_smtp' } });
      await tx.emailIndexOutbox.create({ data: { userId: email.ownerId, emailId: email.id } });
      await tx.emailQueueOutbox.upsert({ where: { emailId: email.id }, create: { emailId: email.id, finishedAt: uncertain ? now : null }, update: { nextCheckAt: now, finishedAt: uncertain ? now : null } });
      recovered++;
    });
  }
  return recovered;
}
export async function claimEmail(db: PrismaClient, emailId: string, workerId: string, leaseMs: number) {
  const token = randomUUID(); const now = new Date();
  return db.$transaction(async (tx) => {
    const claimed = await tx.email.updateMany({ where: { id: emailId, status: { in: ['scheduled', 'retry_wait'] }, scheduledTime: { lte: now }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }, data: { status: 'processing', claimToken: token, workerId, claimedAt: now, claimExpiresAt: new Date(now.getTime() + leaseMs), smtpStartedAt: null } });
    if (!claimed.count) return null;
    await tx.deliveryAttempt.create({ data: { id: token, emailId, workerId } });
    const email = await tx.email.findUniqueOrThrow({ where: { id: emailId }, select: { ownerId: true } });
    await tx.emailIndexOutbox.create({ data: { userId: email.ownerId, emailId } });
    return token;
  });
}
export async function finishAttempt(db: PrismaClient, emailId: string, token: string, data: { status: 'sent' | 'failed' | 'uncertain' | 'retry_wait'; lastError?: string | null; sentTime?: Date; messageId?: string; previewUrl?: string; nextAttemptAt?: Date }, outcome: string) {
  return db.$transaction(async (tx) => {
    const changed = await tx.email.updateMany({ where: { id: emailId, status: 'processing', claimToken: token, claimExpiresAt: { gt: new Date() } }, data: { ...data, claimToken: null, workerId: null, claimExpiresAt: null } });
    if (!changed.count) return false; // Expired/stale workers may never overwrite newer outcomes.
    const email = await tx.email.findUniqueOrThrow({ where: { id: emailId } });
    await tx.deliveryAttempt.update({ where: { id: token }, data: { finishedAt: new Date(), outcome, errorCode: data.lastError, messageId: data.messageId } });
    await tx.emailIndexOutbox.create({ data: { userId: email.ownerId, emailId } });
    await tx.emailQueueOutbox.updateMany({ where: { emailId }, data: { nextCheckAt: data.nextAttemptAt || new Date(), finishedAt: terminalStatuses.includes(data.status) ? new Date() : null } });
    return true;
  });
}
