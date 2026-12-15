import { deliveryAttachments } from '../services/attachments.js';
import { DelayedError, Job, UnrecoverableError, Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { prisma } from '../db.js';
import { type EmailJob } from '../queues/emailQueue.js';
import { hasCanonicalJobId } from '../queues/jobIds.js';
import { redisConnection } from '../queues/redis.js';
import { rateLimiter, hourlyLimitEvents, effectiveLimits, type RateController, type LegacyReserve, type RateDecision } from '../services/rateLimiter.js';
import { acquireSenderGate, releaseSenderGate } from '../services/senderGate.js';
import { persistDeferral, dispersedRetryAt, oldestEligible } from '../services/deferral.js';
import { resolveSenderSmtp, type SmtpAccount } from '../services/smtpAccounts.js';
import { sendEmail, type DeliveryResult, type EmailMessage } from '../services/mailer.js';
import { DeliveryFailure, classifyDeliveryFailure } from '../services/deliveryErrors.js';
import { claimEmail, finishAttempt, recoverExpiredClaims, terminalStatuses } from '../services/deliveryState.js';
import { notifyRateLimit, captureReservationAlert, persistHourlyNotification } from '../services/slack.js';

export const isTransient = (error: unknown) => classifyDeliveryFailure(error).kind === 'retryable';
export type ProcessorOptions = {
  db?: PrismaClient;
  deliver?: (message: EmailMessage, account?: SmtpAccount) => Promise<DeliveryResult>;
  resolveTransport?: typeof resolveSenderSmtp;
  rate?: RateController;
  concurrency?: number;
  autorun?: boolean;
  onHourlyLimit?: (event: { reason: string; ownerId: string; senderId: string; campaignId: string; decision: RateDecision }) => Promise<void>;
  reserve?: LegacyReserve;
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
export function createEmailProcessor({ db = prisma, deliver = sendEmail, reserve, rate = rateLimiter, resolveTransport, onHourlyLimit, notify = notifyRateLimit, workerId = randomUUID(), leaseMs = env.DELIVERY_LEASE_MS, maxAttempts = env.DELIVERY_MAX_ATTEMPTS, backoffMs = env.DELIVERY_BACKOFF_MS, commit = finishAttempt }: ProcessorOptions = {}) {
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
      if (email.status === 'processing') return await defer(job, email.claimExpiresAt?.getTime() || Date.now() + leaseMs);
      if (terminalStatuses.includes(email.status)) throw new UnrecoverableError('Abandoned SMTP outcome requires manual review');
    }
    const dueAt = Math.max(email.scheduledTime.getTime(), email.nextAttemptAt?.getTime() || 0);
    if (dueAt > Date.now()) return await defer(job, dueAt);
    const policy = effectiveLimits(email.sender, email.schedule);
    const request = { senderId: email.senderId, campaignId: email.scheduleId, token: `check-${email.id}`, ...policy };
    const controller: RateController = reserve ? {
      namespace: 'controlled-phase2-test', // Preserve the existing controlled-transport namespace.
      check: async () => ({ allowed: true, reason: 'allowed', retryAt: Date.now(), now: Date.now(), quota: { global: 0, sender: 0, campaign: 0 }, limits: { global: policy.globalLimit, sender: policy.senderLimit, campaign: policy.campaignLimit } }),
      reserve: async () => { const decision = await reserve(email!.senderId, policy.minDelayMs, policy.senderLimit); return { ...decision, reason: decision.reason || (decision.allowed ? 'allowed' : 'sender_busy'), now: Date.now(), quota: { global: 0, sender: 0, campaign: 0 }, limits: { global: policy.globalLimit, sender: policy.senderLimit, campaign: policy.campaignLimit } }; },
      finish: async () => undefined,
    } : rate;
    const reportLimit = (decision: RateDecision) => {
      if (!['global_hourly', 'sender_hourly', 'campaign_hourly'].includes(decision.reason)) return;
      const event = { reason: decision.reason, ownerId: email!.ownerId, senderId: email!.senderId, campaignId: email!.scheduleId, decision };
      void persistHourlyNotification(event, db, controller.namespace).catch(() => undefined);
      for (const listener of hourlyLimitEvents.listeners('hourly_limit')) void Promise.resolve().then(() => listener(event)).catch(() => undefined);
      if (onHourlyLimit) void Promise.resolve().then(() => onHourlyLimit(event)).catch(() => undefined);
      else if (decision.reason === 'sender_hourly') void Promise.resolve().then(() => notify(email!.ownerId, email!.sender.email, decision.retryAt)).catch(() => undefined);
    };
    const previousStatus = email.status === 'retry_wait' ? 'retry_wait' : 'scheduled';
    const preliminary = await controller.check(request);
    if (!preliminary.allowed) {
      reportLimit(preliminary);
      const next = dispersedRetryAt(email.id, preliminary.retryAt);
      await persistDeferral(db, email.id, next, preliminary.reason, undefined, previousStatus);
      return await defer(job, next);
    }
    const oldest = await oldestEligible(db, email.senderId);
    if (oldest && oldest.id !== email.id) {
      const next = dispersedRetryAt(email.id, Date.now() + 500);
      await persistDeferral(db, email.id, next, 'ordering', undefined, previousStatus);
      return await defer(job, next);
    }
    const token = await claimEmail(db, email.id, workerId, leaseMs);
    if (!token) return await defer(job, Date.now() + 1000);
    let gateTaken = false; let smtpInvoked = false; let smtpSettled = false; let quotaTracked = false;
    request.token = token;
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
      if (!email.sender.active || email.sender.ownerId !== email.ownerId) {
        await commit(db, email.id, token, { status: 'failed', lastError: 'SENDER_INACTIVE' }, 'failed_before_smtp');
        throw new UnrecoverableError('Sender inactive');
      }
      if (email.attemptCount >= maxAttempts) {
        await commit(db, email.id, token, { status: 'failed', lastError: 'DELIVERY_ATTEMPTS_EXHAUSTED' }, 'exhausted');
        throw new UnrecoverableError('Delivery attempts exhausted');
      }
      let account: SmtpAccount | undefined;
      try { account = resolveTransport ? resolveTransport(email.sender) : deliver === sendEmail ? resolveSenderSmtp(email.sender) : undefined; }
      catch {
        await commit(db, email.id, token, { status: 'failed', lastError: 'SMTP_CREDENTIALS_UNAVAILABLE' }, 'failed_before_smtp');
        throw new UnrecoverableError('SMTP credentials unavailable');
      }
      let attachments: Awaited<ReturnType<typeof deliveryAttachments>>;
      try { attachments = await deliveryAttachments(email.scheduleId, email.ownerId, db); }
      catch (error) {
        if (!(error instanceof DeliveryFailure)) throw error;
        await commit(db, email.id, token, { status: 'failed', lastError: 'ATTACHMENT_UNAVAILABLE' }, 'failed_before_smtp');
        throw new UnrecoverableError('Attachment unavailable before SMTP');
      }
      const gate = await acquireSenderGate(db, email.senderId, email.id, token, policy.minDelayMs);
      gateTaken = gate.allowed;
      if (!gate.allowed) {
        const next = dispersedRetryAt(email.id, gate.retryAt);
        await persistDeferral(db, email.id, next, gate.reason, token, previousStatus);
        return await defer(job, next);
      }
      if (!reserve) {
        await db.deliveryAttempt.update({ where: { id: token }, data: { quotaPending: true, quotaNamespace: controller.namespace } });
        quotaTracked = true;
      }
      const quota = await controller.reserve(request);
      if (!quota.allowed) {
        reportLimit(quota);
        const next = dispersedRetryAt(email.id, quota.retryAt);
        await persistDeferral(db, email.id, next, quota.reason, token, previousStatus);
        return await defer(job, next);
      }
      if (!reserve) {
        try { await captureReservationAlert(db, controller, request, email.ownerId); } catch { /* Durable observation recovery runs separately from SMTP. */ }
        if (quota.quota.sender >= quota.limits.sender) reportLimit({ ...quota, reason: 'sender_hourly' });
      }
      await heartbeat();
      if (lost) throw new Error('Delivery ownership unavailable before SMTP');
      const started = await db.$transaction(async (tx) => {
        const result = await tx.email.updateMany({ where: { id: email!.id, status: 'processing', claimToken: token, claimExpiresAt: { gt: new Date() }, smtpStartedAt: null, sender: { smtpGateToken: token } }, data: { smtpStartedAt: new Date(), attemptCount: { increment: 1 } } });
        if (result.count) await tx.deliveryAttempt.update({ where: { id: token }, data: { smtpStartedAt: new Date(), outcome: 'smtp_started' } });
        return result.count;
      });
      if (!started || lost) throw new Error('Delivery ownership lost before SMTP');
      let result: DeliveryResult;
      try {
        smtpInvoked = true;
        try { result = await deliver({ from: `${email.sender.name} <${email.sender.email}>`, to: email.recipientEmail, subject: email.subject, text: email.body, ...(attachments.length ? { attachments } : {}) }, account); } finally { smtpSettled = true; }
      } catch (error) {
        const failure = classifyDeliveryFailure(error);
        const retry = failure.kind === 'retryable' && email.attemptCount + 1 < maxAttempts;
        const nextAttemptAt = new Date(Date.now() + backoffMs * 2 ** email.attemptCount);
        const status = retry ? 'retry_wait' : failure.kind === 'uncertain' ? 'uncertain' : 'failed';
        const committed = await commit(db, email.id, token, { status, lastError: failure.code, ...(retry ? { nextAttemptAt } : {}) }, status);
        if (!committed) throw new UnrecoverableError('Delivery ownership expired; outcome requires reconciliation');
        if (retry) return await defer(job, nextAttemptAt.getTime());
        throw new UnrecoverableError(failure.code);
      }
      // SMTP has returned success. No error after this point may route back to a retryable send.
      try {
        const committed = await commit(db, email.id, token, { status: 'sent', sentTime: new Date(), messageId: result.messageId, previewUrl: result.previewUrl, lastError: null }, 'accepted');
        if (!committed) throw Object.assign(new Error('Delivery ownership expired after SMTP acceptance'), { code: 'DELIVERY_CLAIM_LOST' });
      } catch (error) {
        // Log only bounded diagnostic categories: Prisma messages can contain queries or credentials.
        const failure = error as { code?: unknown; name?: unknown } | null;
        const code = typeof failure?.code === 'string' && /^(P\d{4}|DELIVERY_CLAIM_LOST)$/.test(failure.code) ? failure.code
          : failure?.name === 'PrismaClientValidationError' ? 'PRISMA_VALIDATION' : 'UNKNOWN_COMMIT_FAILURE';
        console.warn('SMTP acceptance persistence failed', { emailId: email.id, code });
        try { await commit(db, email.id, token, { status: 'uncertain', messageId: result.messageId, previewUrl: result.previewUrl, lastError: 'SMTP_ACCEPTED_DATABASE_COMMIT_UNKNOWN' }, 'uncertain'); } catch { /* Expired lease recovery preserves uncertainty if PostgreSQL is still unavailable. */ }
        throw new UnrecoverableError('SMTP accepted; database outcome uncertain. Automatic resend prohibited');
      }
    } finally {
      if (gateTaken && (!smtpInvoked || smtpSettled)) {
        try { await releaseSenderGate(db, email.senderId, token, smtpSettled); } catch { console.warn('Sender gate retained for conservative repair', { emailId: email.id }); }
      }
      if (quotaTracked && (!smtpInvoked || smtpSettled)) {
        try { await controller.finish(request); await db.deliveryAttempt.updateMany({ where: { id: token }, data: { quotaPending: false } }); }
        catch { console.warn('Quota permit retained for repair', { emailId: email.id }); }
      }
      clearInterval(timer); await heartbeatRunning;
    }
  };
}
export function startWorker(options: ProcessorOptions = {}) {
  const worker = new Worker<EmailJob>(env.QUEUE_NAME, createEmailProcessor(options), { connection: redisConnection, autorun: options.autorun ?? true, concurrency: options.concurrency ?? env.WORKER_CONCURRENCY, lockDuration: env.DELIVERY_LEASE_MS, stalledInterval: Math.max(1000, Math.min(30000, env.DELIVERY_LEASE_MS)) });
  worker.on('error', () => console.warn('Email worker connection error; BullMQ will reconnect'));
  worker.on('failed', (job) => console.warn('Email job failed; database state remains authoritative', { emailId: job?.data.emailId }));
  return worker; // Startup never rewrites another worker's claims.
}
