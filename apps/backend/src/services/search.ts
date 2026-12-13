import { Client } from '@elastic/elasticsearch';
import type { Email, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { prisma } from '../db.js';
import { startBackgroundLoop } from './backgroundLoop.js';

export const elastic = new Client({ node: env.ELASTICSEARCH_URL, requestTimeout: 5000, maxRetries: 0, auth: env.ELASTICSEARCH_USERNAME ? { username: env.ELASTICSEARCH_USERNAME, password: env.ELASTICSEARCH_PASSWORD || '' } : undefined });
type IndexedEmail = Email & { sender: { email: string; name: string } };
export function assertTestIndex(index: string) {
  if (!/^outreachos-integration-[a-z0-9-]+$/.test(index)) throw new Error('Refusing non-isolated Elasticsearch test index');
}
export function emailDocument(e: IndexedEmail) {
  return { emailId: e.id, ownerId: e.ownerId, recipientEmail: e.recipientEmail, subject: e.subject, body: e.body, status: e.status,
    scheduledTime: e.scheduledTime, nextAttemptAt: e.nextAttemptAt, effectiveExecutionTime: e.nextAttemptAt && e.nextAttemptAt > e.scheduledTime ? e.nextAttemptAt : e.scheduledTime,
    sentTime: e.sentTime, senderEmail: e.sender.email, senderName: e.sender.name, senderId: e.senderId };
}
export function createSearchService({ db = prisma, client = elastic, index = env.ELASTICSEARCH_INDEX }: { db?: PrismaClient; client?: Client; index?: string } = {}) {
  const guard = () => { if (env.NODE_ENV === 'test') assertTestIndex(index); };
  async function ensure() {
    guard();
    if (await client.indices.exists({ index })) return;
    try { await client.indices.create({ index, mappings: { dynamic: 'strict', properties: {
      emailId: { type: 'keyword' }, ownerId: { type: 'keyword' }, senderId: { type: 'keyword' }, recipientEmail: { type: 'text', fields: { exact: { type: 'keyword' } } },
      subject: { type: 'text' }, body: { type: 'text' }, senderEmail: { type: 'text' }, senderName: { type: 'text' }, status: { type: 'keyword' },
      scheduledTime: { type: 'date' }, nextAttemptAt: { type: 'date' }, effectiveExecutionTime: { type: 'date' }, sentTime: { type: 'date' },
    } } }); } catch (error: any) { if (error?.meta?.body?.error?.type !== 'resource_already_exists_exception') throw error; }
  }
  async function indexEmail(email: IndexedEmail) {
    try { await ensure(); await client.index({ index, id: email.id, version: email.searchVersion, version_type: 'external', document: emailDocument(email) }); return true; }
    catch (error: any) { return error?.meta?.statusCode === 409; }
  }
  async function process(batchSize = 100) {
    guard(); const now = new Date(); const token = randomUUID();
    const rows = await db.emailIndexOutbox.findMany({ where: { processedAt: null, nextAttemptAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: batchSize });
    const claimed: typeof rows = [];
    for (const row of rows) {
      const result = await db.emailIndexOutbox.updateMany({ where: { id: row.id, processedAt: null, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, data: { leaseToken: token, leaseUntil: new Date(Date.now() + 30000) } });
      if (result.count) claimed.push(row);
    }
    if (!claimed.length) return 0;
    const emails = await db.email.findMany({ where: { id: { in: claimed.map((r) => r.emailId) } }, include: { sender: { select: { email: true, name: true } } } });
    const byId = new Map(emails.map((e) => [e.id, e]));
    const unique = [...byId.values()]; const results = new Map<string, { ok: boolean; permanent: boolean }>();
    try {
      await ensure();
      if (unique.length) {
        const response = await client.bulk({ operations: unique.flatMap((email) => [{ index: { _index: index, _id: email.id, version: email.searchVersion, version_type: 'external' as const } }, emailDocument(email)]) });
        response.items.forEach((item, i) => { const status = item.index?.status || 503; results.set(unique[i].id, { ok: status < 300 || status === 409, permanent: status === 400 }); });
      }
    } catch { /* Retain every failed intent; no SMTP state changes. */ }
    for (const row of claimed) {
      const outcome = byId.has(row.emailId) ? results.get(row.emailId) : { ok: true, permanent: false };
      const delay = Math.min(300000, 1000 * 2 ** Math.min(row.attempts, 8));
      await db.emailIndexOutbox.updateMany({ where: { id: row.id, leaseToken: token }, data: {
        attempts: { increment: 1 }, processedAt: outcome?.ok ? new Date() : null, leaseToken: null, leaseUntil: null,
        nextAttemptAt: new Date(Date.now() + (outcome?.permanent ? 300000 : delay)), lastError: outcome?.ok ? null : outcome?.permanent ? 'INDEX_DOCUMENT_REJECTED' : 'INDEX_TEMPORARILY_UNAVAILABLE',
      } });
    }
    return claimed.length;
  }
  async function search(ownerId: string, query: string, status: string | undefined, page: number, limit: number) {
    if (!ownerId || !Number.isInteger(page) || page < 1 || limit < 1 || limit > 100 || page * limit > 10000) throw Object.assign(new Error('Search pagination exceeds supported range'), { statusCode: 400 });
    try {
      await ensure(); const filter: any[] = [{ term: { ownerId } }];
      if (status) filter.push({ terms: { status: status === 'scheduled_group' ? ['scheduled', 'processing', 'retry_wait'] : status === 'sent_group' ? ['sent', 'failed', 'uncertain'] : [status] } });
      const response = await client.search<Record<string, unknown>>({ index, from: (page - 1) * limit, size: limit, track_total_hits: true,
        query: { bool: { filter, must: query.trim() ? [{ multi_match: { query: query.trim(), fields: ['recipientEmail', 'subject', 'body', 'senderEmail', 'senderName'] } }] : [{ match_all: {} }] } },
        sort: [{ effectiveExecutionTime: 'asc' }, { emailId: 'asc' }],
        _source: ['recipientEmail', 'subject', 'body', 'status', 'scheduledTime', 'nextAttemptAt', 'effectiveExecutionTime', 'sentTime', 'senderEmail', 'senderName', 'senderId'],
      });
      return { items: response.hits.hits.map((hit) => ({ id: hit._id!, ...hit._source } as Record<string, unknown> & { id: string })), total: typeof response.hits.total === 'number' ? response.hits.total : response.hits.total?.value || 0 };
    } catch { return null; }
  }
  async function reindex(ownerId: string, batchSize = 250) {
    if (!ownerId) throw Object.assign(new Error('An owner is required for reindexing'), { statusCode: 403 });
    guard(); let cursor: string | undefined; let queued = 0;
    while (true) {
      const rows = await db.email.findMany({ where: { ownerId, ...(cursor ? { id: { gt: cursor } } : {}) }, select: { id: true }, orderBy: { id: 'asc' }, take: batchSize });
      if (!rows.length) break;
      await db.emailIndexOutbox.createMany({ data: rows.map((row) => ({ userId: ownerId, emailId: row.id })) });
      queued += rows.length; cursor = rows.at(-1)!.id;
    }
    return { queued, total: queued, status: 'pending' };
  }
  return { ensure, indexEmail, process, search, reindex, start: (intervalMs = 1000) => startBackgroundLoop(() => process(), intervalMs) };
}
const service = createSearchService();
export const ensureEmailIndex = service.ensure;
export const indexEmail = service.indexEmail;
export const searchEmails = service.search;
export const reindexOwner = service.reindex;
export const processIndexOutbox = service.process;
export const startIndexConsumer = service.start;
