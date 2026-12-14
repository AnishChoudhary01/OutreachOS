import type { PrismaClient, Prisma } from '@prisma/client';
import { randomUUID, createHash } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { rateLimiter, type RateDecision, type RateController } from './rateLimiter.js';
import { decryptSlackToken } from './slackConnections.js';
import { startBackgroundLoop } from './backgroundLoop.js';

export type HourlyEvent = { ownerId: string; senderId: string; campaignId: string; decision: RateDecision };
export function limitMessage(payload: any) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `OutreachOS: ${escape(payload.senderName)} <${escape(payload.senderEmail)}> reached its sender hourly limit (${payload.used}/${payload.limit}) at ${payload.at}. Capacity will be checked again around ${payload.retryAt}; this is an estimate, not a delivery promise, and unsettled attempts may extend the wait. Remaining emails are deferred, not dropped.`;
}
export async function persistHourlyNotification(event: HourlyEvent, db: PrismaClient = prisma, namespace = rateLimiter.namespace) {
  const d = event.decision;
  if (!d.episodeId || d.quota.sender < d.limits.sender || !['allowed', 'sender_hourly', 'global_hourly', 'campaign_hourly'].includes(d.reason)) return;
  const sender = await db.sender.findFirst({ where: { id: event.senderId, ownerId: event.ownerId }, select: { name: true, email: true } });
  if (!sender) return;
  // A single active workspace is selected by OAuth replacement, never a process cache.
  const connection = await db.slackConnection.findFirst({ where: { userId: event.ownerId, active: true, channelId: { not: null } }, orderBy: { updatedAt: 'desc' } });
  if (!connection?.channelId) return;
  const episodeKey = createHash('sha256').update(`${namespace}:${event.senderId}:${d.episodeId}`).digest('hex');
  await db.slackNotificationOutbox.createMany({ skipDuplicates: true, data: [{ id: randomUUID(),
    episodeKey, ownerId: event.ownerId, senderId: event.senderId, connectionId: connection.id, connectionRevision: connection.revision, channelId: connection.channelId,
    payload: { senderName: sender.name, senderEmail: sender.email, limit: d.limits.sender, used: d.quota.sender, at: new Date(d.now).toISOString(), retryAt: new Date((d.retryAt > d.now ? d.retryAt : d.now + 3600000)).toISOString() },
  }] });
}
/** Legacy callback remains injectable for delivery-reliability tests; production uses durable events. */
export async function notifyRateLimit(_userId: string, _senderEmail: string, _retryAt: number) { /* No direct provider calls. */ }
export async function captureReservationAlert(db: PrismaClient, controller: RateController, request: { senderId: string; campaignId: string; token: string }, ownerId: string) {
  const decision = await controller.inspectAlert?.(request);
  if (decision) await persistHourlyNotification({ ownerId, senderId: request.senderId, campaignId: request.campaignId, decision }, db, controller.namespace);
  if (!decision) {
    const attempt = await db.deliveryAttempt.findUnique({ where: { id: request.token } });
    if (!attempt?.finishedAt) return; // A reservation may still be in progress.
  }
  await controller.acknowledgeAlert?.(request);
  await db.deliveryAttempt.updateMany({ where: { id: request.token }, data: { limitNotificationChecked: true } });
}
export function createSlackConsumer({ db = prisma, provider = fetch, rate = rateLimiter }: { db?: PrismaClient; provider?: typeof fetch; rate?: RateController } = {}) {
  let observationCursor: string | undefined;
  async function recoverObservations(batch = 100, signal?: AbortSignal) {
    const rows = await db.deliveryAttempt.findMany({ where: { quotaNamespace: rate.namespace, limitNotificationChecked: false, ...(observationCursor ? { id: { gt: observationCursor } } : {}) }, include: { email: { select: { ownerId: true, senderId: true, scheduleId: true } } }, orderBy: { id: 'asc' }, take: batch });
    observationCursor = rows.at(-1)?.id;
    for (const row of rows) {
      if (signal?.aborted) break;
      try { await captureReservationAlert(db, rate, { senderId: row.email.senderId, campaignId: row.email.scheduleId, token: row.id }, row.email.ownerId); }
      catch { /* Retry durable observation later. */ }
    }
  }
  async function process(batch = 50, signal?: AbortSignal) {
    const now = new Date();
    const rows = await db.slackNotificationOutbox.findMany({ where: { status: 'pending', nextAttemptAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: batch });
    for (const row of rows) {
      if (signal?.aborted) break;
      const token = randomUUID();
      const claimed = await db.slackNotificationOutbox.updateMany({ where: { id: row.id, status: 'pending', OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, data: { leaseToken: token, leaseUntil: new Date(Date.now() + 30000), attempts: { increment: 1 } } });
      if (!claimed.count) continue;
      try {
        await db.$transaction(async (tx) => {
          // Lock connection through the bounded request. Disconnect/replacement waits, then invalidates pending work.
          await tx.$queryRaw`SELECT id FROM "SlackConnection" WHERE id=${row.connectionId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "SlackNotificationOutbox" WHERE id=${row.id} FOR UPDATE`;
          const current = await tx.slackNotificationOutbox.findUnique({ where: { id: row.id } });
          if (current?.leaseToken !== token || current.status !== 'pending') return;
          const connection = await tx.slackConnection.findFirst({ where: { id: row.connectionId, userId: row.ownerId, active: true, revision: row.connectionRevision, channelId: row.channelId } });
          const finish = (data: Prisma.SlackNotificationOutboxUpdateManyMutationInput) => tx.slackNotificationOutbox.updateMany({ where: { id: row.id, leaseToken: token }, data: { ...data, leaseToken: null, leaseUntil: null } });
          if (current.attempts > 12) { await finish({ status: 'failed', lastError: 'NOTIFICATION_RETRY_BUDGET_EXHAUSTED' }); return; }
          if (!connection) { await finish({ status: 'cancelled', lastError: 'CONNECTION_CHANGED' }); return; }
          let accessToken: string;
          try { accessToken = decryptSlackToken(connection.encryptedAccessToken, row.ownerId, connection.teamId); }
          catch { await tx.slackConnection.update({ where: { id: connection.id }, data: { active: false, revision: { increment: 1 }, lastError: 'AUTHORIZATION_REQUIRED' } }); await finish({ status: 'failed', lastError: 'TOKEN_UNAVAILABLE' }); return; }
          let status = 0; let data: { ok?: boolean; error?: string } = {}; let retryAfter = 0;
          try {
            if (env.NODE_ENV === 'test' && provider === fetch) throw new Error('EXTERNAL_SLACK_DISABLED_IN_TESTS');
            const response = await provider('https://slack.com/api/chat.postMessage', { method: 'POST', signal: AbortSignal.timeout(5000), headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ channel: row.channelId, text: limitMessage(row.payload), client_msg_id: row.id, unfurl_links: false, unfurl_media: false }) });
            status = response.status; retryAfter = Math.max(0, Number(response.headers.get('retry-after')) || 0);
            data = await response.json() as typeof data;
          } catch { /* Ambiguous acceptance retries with stable identity; duplicates remain possible. */ }
          if (status >= 200 && status < 300 && data.ok) { await finish({ status: 'delivered', deliveredAt: new Date(), lastError: null }); return; }
          const revoked = ['invalid_auth', 'token_revoked', 'account_inactive', 'token_expired'].includes(data.error || '');
          if (revoked) await tx.slackConnection.update({ where: { id: connection.id }, data: { active: false, revision: { increment: 1 }, lastError: 'AUTHORIZATION_REQUIRED' } });
          const permanent = revoked || ['channel_not_found', 'not_in_channel', 'is_archived', 'missing_scope', 'no_permission', 'restricted_action'].includes(data.error || '') || (status >= 400 && status < 500 && status !== 429);
          if (permanent && !revoked) await tx.slackConnection.update({ where: { id: connection.id }, data: { lastError: 'CHANNEL_CONFIGURATION_REQUIRED' } });
          const exhausted = row.attempts >= 11;
          await finish({ status: permanent || exhausted ? 'failed' : 'pending', lastError: revoked ? 'AUTHORIZATION_REQUIRED' : permanent ? 'SLACK_CONFIGURATION_REJECTED' : status === 429 ? 'SLACK_RATE_LIMITED' : 'SLACK_TEMPORARILY_UNAVAILABLE', nextAttemptAt: new Date(Date.now() + Math.max(retryAfter * 1000, Math.min(300000, 1000 * 2 ** Math.min(row.attempts, 8)))) });
        }, { timeout: 15000, maxWait: 5000 });
      } catch { await db.slackNotificationOutbox.updateMany({ where: { id: row.id, leaseToken: token }, data: { leaseToken: null, leaseUntil: null, nextAttemptAt: new Date(Date.now() + 5000), lastError: 'NOTIFICATION_COMMIT_UNKNOWN' } }); }
    }
    return rows.length;
  }
  return { process, recoverObservations, start: (intervalMs = 1000) => startBackgroundLoop(async (signal) => { await recoverObservations(100, signal); if (!signal.aborted) await process(50, signal); }, intervalMs) };
}
export const startSlackConsumer = () => createSlackConsumer().start();
