import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { emailQueue, type EmailJob } from '../queues/emailQueue.js';
import { hasCanonicalJobId } from '../queues/jobIds.js';
import { producerRedis } from '../queues/redis.js';
import { repairSendingState } from './senderGate.js';
import { rateLimiter } from './rateLimiter.js';
import { recoverExpiredClaims, terminalStatuses } from './deliveryState.js';

async function bounded<T>(operation: Promise<T>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('QUEUE_TIMEOUT')), timeoutMs); })]); }
  finally { clearTimeout(timer!); }
}
export function createReconciler({ db = prisma, queue = emailQueue, batchSize = env.RECONCILIATION_BATCH_SIZE, recheckMs = env.QUEUE_RECHECK_MS, timeoutMs = 2000, afterInsert, signal }: { db?: PrismaClient; queue?: Queue<EmailJob>; batchSize?: number; recheckMs?: number; timeoutMs?: number; afterInsert?: () => Promise<void>; signal?: AbortSignal } = {}) {
  return async function reconcile() {
    if (signal?.aborted) return { checked: 0, inserted: 0, backfilled: 0 };
    await recoverExpiredClaims(db, batchSize);
    await repairSendingState(db, rateLimiter, batchSize);
    // The durable relation is the cursor: newly inserted intents leave this query permanently.
    const missing = await db.email.findMany({ where: { status: { in: ['scheduled', 'retry_wait'] }, queueIntent: { is: null } }, orderBy: { id: 'asc' }, take: batchSize, select: { id: true } });
    if (missing.length) await db.emailQueueOutbox.createMany({ data: missing.map((email) => ({ emailId: email.id })), skipDuplicates: true });
    const now = new Date();
    const pending = await db.emailQueueOutbox.findMany({ where: { finishedAt: null, blockedReason: null, nextCheckAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, orderBy: [{ nextCheckAt: 'asc' }, { emailId: 'asc' }], take: batchSize });
    let checked = 0; let inserted = 0;
    for (const intent of pending) {
      if (signal?.aborted) break;
      const token = randomUUID(); const leaseUntil = new Date(Date.now() + Math.max(10000, timeoutMs * 3));
      const claim = await db.emailQueueOutbox.updateMany({ where: { emailId: intent.emailId, finishedAt: null, blockedReason: null, nextCheckAt: { lte: new Date() }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }] }, data: { leaseToken: token, leaseUntil, nextCheckAt: leaseUntil } });
      if (!claim.count) continue;
      const where = { emailId: intent.emailId, leaseToken: token };
      try {
        const email = await db.email.findUniqueOrThrow({ where: { id: intent.emailId }, include: { deliveryAttempts: { take: 1 } } });
        if (terminalStatuses.includes(email.status)) {
          await db.emailQueueOutbox.updateMany({ where, data: { finishedAt: new Date(), leaseToken: null, leaseUntil: null } });
          continue;
        }
        if (!hasCanonicalJobId(email.id, email.bullmqJobId) || (email.attemptCount > 0 && !email.deliveryAttempts.length)) {
          await db.emailQueueOutbox.updateMany({ where, data: { blockedReason: 'LEGACY_ID_OR_ATTEMPT_REQUIRES_REVIEW', leaseToken: null, leaseUntil: null } });
          console.warn('Queue intent requires manual review', { emailId: email.id });
          continue;
        }
        if (email.status === 'processing') {
          await db.emailQueueOutbox.updateMany({ where, data: { nextCheckAt: new Date(Date.now() + recheckMs), leaseToken: null, leaseUntil: null } });
          continue;
        }
        if (queue === emailQueue && producerRedis.status !== 'ready') throw new Error('QUEUE_CONNECTION_UNAVAILABLE');
        const job = await bounded(queue.getJob(email.bullmqJobId), timeoutMs);
        if (!job) {
          await bounded(queue.add('send-email', { emailId: email.id }, { jobId: email.bullmqJobId, delay: Math.max(0, (email.nextAttemptAt || email.scheduledTime).getTime() - Date.now()) }), timeoutMs);
          inserted++;
          await afterInsert?.(); // Controlled fault-injection boundary; production has no hook.
        } else {
          const state = await bounded(job.getState(), timeoutMs);
          if (state === 'failed') await bounded(job.retry('failed'), timeoutMs);
          else if (state === 'delayed' && email.nextAttemptAt) await bounded(job.changeDelay(Math.max(0, Math.max(email.scheduledTime.getTime(), email.nextAttemptAt.getTime()) - Date.now())), timeoutMs);
          else if (state === 'completed' || state === 'unknown') {
            await db.emailQueueOutbox.updateMany({ where, data: { blockedReason: 'QUEUE_TERMINAL_STATE_REQUIRES_REVIEW', leaseToken: null, leaseUntil: null } });
            continue;
          }
          // Waiting, active, delayed and prioritized jobs already own this deterministic identity.
        }
        await db.emailQueueOutbox.updateMany({ where, data: { enqueuedAt: new Date(), nextCheckAt: new Date(Date.now() + recheckMs), failures: 0, leaseToken: null, leaseUntil: null } });
        checked++;
      } catch {
        await db.emailQueueOutbox.updateMany({ where, data: { failures: { increment: 1 }, nextCheckAt: new Date(Date.now() + Math.min(30000, 1000 * 2 ** Math.min(intent.failures, 5))), leaseToken: null, leaseUntil: null } });
        console.warn('Queue handoff deferred; durable intent retained', { emailId: intent.emailId });
        break; // Do not spend a full batch repeatedly opening work against an unavailable Redis.
      }
    }
    if (checked || inserted || missing.length) console.info('Queue reconciliation batch', { backfilled: missing.length, checked, inserted });
    return { checked, inserted, backfilled: missing.length };
  };
}
export function startQueueReconciler(options: Parameters<typeof createReconciler>[0] = {}, intervalMs = env.RECONCILIATION_INTERVAL_MS) {
  const controller = new AbortController();
  const reconcile = createReconciler({ ...options, signal: controller.signal });
  let stopping = false; let timer: ReturnType<typeof setTimeout> | undefined; let running: Promise<unknown> = Promise.resolve();
  const tick = () => {
    running = reconcile().catch(() => console.warn('Queue reconciliation unavailable; will retry')).finally(() => {
      if (!stopping) { timer = setTimeout(tick, intervalMs); timer.unref(); }
    });
  };
  tick();
  return { async close() { stopping = true; controller.abort(); clearTimeout(timer); await running; } };
}
