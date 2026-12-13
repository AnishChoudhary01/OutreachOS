import type { PrismaClient, Sender } from '@prisma/client';
import type { RateController, RateReason } from './rateLimiter.js';

type GateResult = { allowed: boolean; reason: RateReason; retryAt: number };
async function serverNow(db: PrismaClient, clock?: () => Date) {
  if (clock) return clock();
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  return row.now;
}
export async function releaseSenderGate(db: PrismaClient, senderId: string, token: string, smtpSettled: boolean, clock?: () => Date) {
  const now = await serverNow(db, clock);
  const sender = await db.sender.findUnique({ where: { id: senderId } });
  if (!sender || sender.smtpGateToken !== token) return;
  await db.$transaction(async (tx) => {
    if (smtpSettled) await tx.deliveryAttempt.updateMany({ where: { id: token }, data: { smtpFinishedAt: now } });
    await tx.sender.updateMany({ where: { id: senderId, smtpGateToken: token }, data: { smtpGateToken: null, smtpGateEmailId: null, ...(smtpSettled ? { lastSmtpFinishedAt: now, nextSmtpAt: new Date(now.getTime() + sender.smtpGateDelayMs) } : {}) } });
  });
}
export async function repairSenderGate(db: PrismaClient, sender: Sender, clock?: () => Date) {
  if (!sender.smtpGateToken) return false;
  const attempt = await db.deliveryAttempt.findUnique({ where: { id: sender.smtpGateToken }, include: { email: true } });
  if (!attempt) return false;
  const completed = !!attempt.smtpFinishedAt || (!!attempt.finishedAt && ['accepted', 'failed', 'retry_wait'].includes(attempt.outcome));
  const abandonedBeforeSmtp = !attempt.smtpStartedAt && !!attempt.finishedAt && attempt.email.claimToken !== attempt.id;
  if (!completed && !abandonedBeforeSmtp) return false;
  await releaseSenderGate(db, sender.id, attempt.id, completed, clock);
  return true;
}
export async function acquireSenderGate(db: PrismaClient, senderId: string, emailId: string, token: string, delayMs: number, clock?: () => Date): Promise<GateResult> {
  let sender = await db.sender.findUniqueOrThrow({ where: { id: senderId } });
  if (sender.smtpGateToken) {
    await repairSenderGate(db, sender, clock);
    sender = await db.sender.findUniqueOrThrow({ where: { id: senderId } });
  }
  const now = await serverNow(db, clock);
  if (sender.smtpGateToken) {
    const held = sender.smtpGateEmailId ? await db.email.findUnique({ where: { id: sender.smtpGateEmailId }, select: { status: true } }) : null;
    return { allowed: false, reason: held?.status === 'uncertain' ? 'sender_review' : 'sender_busy', retryAt: now.getTime() + (held?.status === 'uncertain' ? 60000 : 500) };
  }
  const retryAt = Math.max(sender.nextSmtpAt?.getTime() || 0, (sender.lastSmtpFinishedAt?.getTime() || 0) + delayMs);
  if (retryAt > now.getTime()) return { allowed: false, reason: 'minimum_spacing', retryAt };
  const changed = await db.sender.updateMany({ where: { id: senderId, smtpGateToken: null, AND: [{ OR: [{ nextSmtpAt: null }, { nextSmtpAt: { lte: now } }] }, { OR: [{ lastSmtpFinishedAt: null }, { lastSmtpFinishedAt: { lte: new Date(now.getTime() - delayMs) } }] }] }, data: { smtpGateToken: token, smtpGateEmailId: emailId, smtpGateDelayMs: delayMs } });
  return { allowed: !!changed.count, reason: changed.count ? 'allowed' : 'sender_busy', retryAt: changed.count ? now.getTime() : now.getTime() + 500 };
}
export async function repairSendingState(db: PrismaClient, rate: RateController, batch = 100) {
  const gates = await db.sender.findMany({ where: { smtpGateToken: { not: null } }, orderBy: { id: 'asc' }, take: batch });
  for (const sender of gates) await repairSenderGate(db, sender);
  const permits = await db.deliveryAttempt.findMany({ where: { quotaPending: true, quotaNamespace: rate.namespace, finishedAt: { not: null }, OR: [{ smtpFinishedAt: { not: null } }, { smtpStartedAt: null }, { outcome: { in: ['accepted', 'retry_wait', 'failed'] } }] }, include: { email: true }, orderBy: [{ claimedAt: 'asc' }, { id: 'asc' }], take: batch });
  for (const attempt of permits) {
    try {
      await rate.finish({ token: attempt.id, senderId: attempt.email.senderId, campaignId: attempt.email.scheduleId });
      await db.deliveryAttempt.updateMany({ where: { id: attempt.id, quotaPending: true }, data: { quotaPending: false } });
    } catch { break; }
  }
}
