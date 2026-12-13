import { DelayedError, Job, UnrecoverableError, Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { prisma } from '../db.js';
import { type EmailJob } from '../queues/emailQueue.js';
import { hasCanonicalJobId } from '../queues/jobIds.js';
import { redisConnection } from '../queues/redis.js';
import { reserveSend } from '../services/rateLimiter.js';
import { sendEmail, type DeliveryResult, type EmailMessage } from '../services/mailer.js';
import { classifyDeliveryFailure } from '../services/deliveryErrors.js';
import { claimEmail, finishAttempt, recoverExpiredClaims, terminalStatuses } from '../services/deliveryState.js';
import { notifyRateLimit } from '../services/slack.js';

export const isTransient = (error: unknown) => classifyDeliveryFailure(error).kind === 'retryable';
export type ProcessorOptions = {
  db?: PrismaClient;
  deliver?: (message: EmailMessage) => Promise<DeliveryResult>;
  reserve?: typeof reserveSend;
  notify?: typeof notifyRateLimit;
  workerId?: string;
  leaseMs?: number;
  commit?: typeof finishAttempt;
  maxAttempts?: number;
  backoffMs?: number;
};
async function defer(job: Job<EmailJob>, time: number): Promise<never> {
  await job.moveToDelayed(Math.max(time, Date.now() + 50), job.token);
  throw new DelayedError();
}
export function createEmailProcessor({ db = prisma, deliver = sendEmail, reserve = reserveSend, notify = notifyRateLimit, workerId = randomUUID(), leaseMs = env.DELIVERY_LEASE_MS, maxAttempts = env.DELIVERY_MAX_ATTEMPTS, backoffMs = env.DELIVERY_BACKOFF_MS, commit = finishAttempt }: ProcessorOptions = {}) {
  return async function processJob(job: Job<EmailJob>) {
    let email = await db.email.findUnique({ where: { id: job.data.emailId }, include: { sender: true, schedule: true } });
    if (!email || email.status === 'sent') return;
    if (email.status === 'failed' || email.status === 'uncertain') throw new UnrecoverableError(`Delivery is ${email.status}; automatic send prohibited`);
    if (!hasCanonicalJobId(email.id, email.bullmqJobId) || (email.attemptCount > 0 && await db.deliveryAttempt.count({ where: { emailId: email.id } }) === 0)) {
      throw new UnrecoverableError('Legacy identity or undocumented attempt requires manual review');
    }
    if (email.status === 'processing') {
      await recoverExpiredClaims(db);
      email = await db.email.findUniqueOrThrow({ where: { id: email.id }, include: { sender: true, schedule: true } });
      if (email.status === 'processing') return defer(job, email.claimExpiresAt?.getTime() || Date.now() + leaseMs);
      if (terminalStatuses.includes(email.status)) throw new UnrecoverableError('Abandoned SMTP outcome requires manual review');
    }
    const dueAt = Math.max(email.scheduledTime.getTime(), email.nextAttemptAt?.getTime() || 0);
    if (dueAt > Date.now()) return defer(job, dueAt);
    const decision = await reserve(email.senderId, Math.max(env.MIN_DELAY_BETWEEN_EMAILS_MS, email.schedule.delayBetweenEmailsMs), Math.min(email.schedule.maxEmailsPerHour, env.MAX_EMAILS_PER_HOUR_PER_SENDER));
    if (!decision.allowed) {
      // The notification boundary cannot change delivery state or fail a delivery attempt.
      void notify(email.ownerId, email.sender.email, decision.retryAt).catch(() => undefined);
      await db.email.updateMany({ where: { id: email.id, status: { in: ['scheduled', 'retry_wait'] } }, data: { nextAttemptAt: new Date(decision.retryAt) } });
      return defer(job, decision.retryAt);
    }
    const token = await claimEmail(db, email.id, workerId, leaseMs);
    if (!token) return defer(job, Date.now() + 1000);
    let lost = false; let heartbeatRunning: Promise<void> = Promise.resolve(); let heartbeatBusy = false;
    const heartbeat = async () => {
      try {
        const result = await db.email.updateMany({ where: { id: email!.id, status: 'processing', claimToken: token, claimExpiresAt: { gt: new Date() } }, data: { claimExpiresAt: new Date(Date.now() + leaseMs) } });
        if (!result.count) lost = true;
      } catch { lost = true; }
    };
    const timer = setInterval(() => {
      if (heartbeatBusy) return;
      heartbeatBusy = true;
      heartbeatRunning = heartbeat().finally(() => { heartbeatBusy = false; });
    }, Math.max(100, Math.floor(leaseMs / 3)));
    timer.unref();
    try {
      if (!email.sender.active) {
        await commit(db, email.id, token, { status: 'failed', lastError: 'SENDER_INACTIVE' }, 'failed_before_smtp');
        throw new UnrecoverableError('Sender inactive');
      }
      if (email.attemptCount >= maxAttempts) {
        await commit(db, email.id, token, { status: 'failed', lastError: 'DELIVERY_ATTEMPTS_EXHAUSTED' }, 'exhausted');
        throw new UnrecoverableError('Delivery attempts exhausted');
      }
      await heartbeat();
      if (lost) throw new Error('Delivery ownership unavailable before SMTP');
      const started = await db.$transaction(async (tx) => {
        const result = await tx.email.updateMany({ where: { id: email!.id, status: 'processing', claimToken: token, claimExpiresAt: { gt: new Date() } }, data: { smtpStartedAt: new Date(), attemptCount: { increment: 1 } } });
        if (result.count) await tx.deliveryAttempt.update({ where: { id: token }, data: { smtpStartedAt: new Date(), outcome: 'smtp_started' } });
        return result.count;
      });
      if (!started || lost) throw new Error('Delivery ownership lost before SMTP');
      let result: DeliveryResult;
      try {
        result = await deliver({ from: `${email.sender.name} <${email.sender.email}>`, to: email.recipientEmail, subject: email.subject, text: email.body });
      } catch (error) {
        const failure = classifyDeliveryFailure(error);
        const retry = failure.kind === 'retryable' && email.attemptCount + 1 < maxAttempts;
        const nextAttemptAt = new Date(Date.now() + backoffMs * 2 ** email.attemptCount);
        const status = retry ? 'retry_wait' : failure.kind === 'uncertain' ? 'uncertain' : 'failed';
        const committed = await commit(db, email.id, token, { status, lastError: failure.code, ...(retry ? { nextAttemptAt } : {}) }, status);
        if (!committed) throw new UnrecoverableError('Delivery ownership expired; outcome requires reconciliation');
        if (retry) return defer(job, nextAttemptAt.getTime());
        throw new UnrecoverableError(failure.code);
      }
      // SMTP has returned success. No error after this point may route back to a retryable send.
      try {
        const committed = await commit(db, email.id, token, { status: 'sent', sentTime: new Date(), messageId: result.messageId, previewUrl: result.previewUrl, lastError: null }, 'accepted');
        if (!committed) throw new Error('Delivery ownership expired after SMTP acceptance');
      } catch {
        try { await commit(db, email.id, token, { status: 'uncertain', messageId: result.messageId, lastError: 'SMTP_ACCEPTED_DATABASE_COMMIT_UNKNOWN' }, 'uncertain'); } catch { /* Expired lease recovery preserves uncertainty if PostgreSQL is still unavailable. */ }
        throw new UnrecoverableError('SMTP accepted; database outcome uncertain. Automatic resend prohibited');
      }
    } finally { clearInterval(timer); await heartbeatRunning; }
  };
}
export function startWorker(options: ProcessorOptions = {}) {
  const worker = new Worker<EmailJob>(env.QUEUE_NAME, createEmailProcessor(options), { connection: redisConnection, concurrency: env.WORKER_CONCURRENCY, lockDuration: env.DELIVERY_LEASE_MS, stalledInterval: Math.max(1000, Math.min(30000, env.DELIVERY_LEASE_MS)) });
  worker.on('error', () => console.warn('Email worker connection error; BullMQ will reconnect'));
  worker.on('failed', (job) => console.warn('Email job failed; database state remains authoritative', { emailId: job?.data.emailId }));
  return worker; // Startup never rewrites another worker's claims.
}
