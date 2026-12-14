import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Client } from '@elastic/elasticsearch';
import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
const enabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => Promise<unknown>, timeout = 20000) { const end = Date.now() + timeout; while (Date.now() < end) { if (await check()) return; await sleep(50); } throw new Error('Slack/search integration condition timed out'); }
describe.skipIf(!enabled)('Slack/search integration isolated Slack and real Elasticsearch', () => {
  let db: typeof import('../src/db.js').prisma;
  let searchModule: typeof import('../src/services/search.js');
  let slack: typeof import('../src/services/slack.js');
  let connections: typeof import('../src/services/slackConnections.js');
  let rates: typeof import('../src/services/rateLimiter.js');
  let redis: typeof import('../src/queues/redis.js').producerRedis;
  let schedule: typeof import('../src/services/scheduling.js').scheduleEmails;
  let crypto: typeof import('../src/services/crypto.js');
  let owner: string; let other: string; let sender: string; let index: string; let namespace: string;
  let client: Client; let service: ReturnType<typeof searchModule.createSearchService>;
  let loops: { close: () => Promise<void> }[] = [];
  let workers: import('bullmq').Worker[] = [];
  const channelId = 'C123456789';
  const provider = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: true, ts: '123.456' }), { status: 200 }));
  async function connect() { const row = await connections.saveSlackConnection(owner, { teamId: 'T123456789', teamName: 'Controlled workspace', token: 'test-only-bot-token' }); await connections.changeSlackConnection(owner, row.id, channelId); return db.slackConnection.findUniqueOrThrow({ where: { id: row.id } }); }
  function decision(overrides: Partial<import('../src/services/rateLimiter.js').RateDecision> = {}) { return { allowed: true, reason: 'allowed' as const, episodeId: randomUUID(), retryAt: Date.now() + 3600000, now: Date.now(), quota: { global: 5, sender: 2, campaign: 2 }, limits: { global: 100, sender: 2, campaign: 2 }, ...overrides }; }
  async function intent(d: import('../src/services/rateLimiter.js').RateDecision = decision()) { await slack.persistHourlyNotification({ ownerId: owner, senderId: sender, campaignId: 'controlled', decision: d }, db, namespace); return db.slackNotificationOutbox.findFirstOrThrow({ where: { ownerId: owner }, orderBy: { createdAt: 'desc' } }); }
  async function plan(count = 1, start = new Date(Date.now() + 3600000)) { return schedule({ ownerId: owner, senderId: sender, recipients: Array.from({ length: count }, (_, i) => `${i}-${randomUUID()}@search.test`), subject: 'Copper telescope launch', body: 'Distinctive zirconium body text', startTime: start, delayBetweenEmailsMs: 0, maxEmailsPerHour: 100, idempotencyKey: randomUUID() }); }
  async function refresh() { await client.indices.refresh({ index }); }
  async function drain() { while (await db.emailIndexOutbox.count({ where: { userId: owner, processedAt: null } })) { await db.emailIndexOutbox.updateMany({ where: { userId: owner, processedAt: null }, data: { nextAttemptAt: new Date(0) } }); await service.process(100); } await refresh(); }
  beforeAll(async () => {
    assertIntegrationEnvironment(process.env);
    ({ prisma: db } = await import('../src/db.js')); searchModule = await import('../src/services/search.js'); slack = await import('../src/services/slack.js'); connections = await import('../src/services/slackConnections.js'); crypto = await import('../src/services/crypto.js'); rates = await import('../src/services/rateLimiter.js');
    ({ producerRedis: redis } = await import('../src/queues/redis.js')); ({ scheduleEmails: schedule } = await import('../src/services/scheduling.js'));
    if (redis.status === 'wait') await redis.connect();
    client = new Client({ node: process.env.ELASTICSEARCH_URL || 'http://127.0.0.1:9200', requestTimeout: 5000, maxRetries: 0 });
  });
  beforeEach(async () => {
    owner = (await db.user.create({ data: { email: `${randomUUID()}@integrations.test`, name: 'Owner' } })).id;
    other = (await db.user.create({ data: { email: `${randomUUID()}@integrations.test`, name: 'Other' } })).id;
    sender = (await db.sender.create({ data: { ownerId: owner, name: 'Copper Sender', email: `${randomUUID()}@integrations.test` } })).id;
    index = `outreachos-integration-${randomUUID()}`; namespace = `${process.env.RATE_LIMIT_NAMESPACE}-${randomUUID()}`;
    service = searchModule.createSearchService({ db, client, index }); provider.mockReset(); provider.mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
  });
  afterEach(async () => {
    await Promise.all(workers.map((worker) => worker.close())); workers = [];
    await Promise.all(loops.map((loop) => loop.close())); loops = []; vi.restoreAllMocks();
    searchModule.assertTestIndex(index); if (await client.indices.exists({ index })) await client.indices.delete({ index });
    await db.slackNotificationOutbox.deleteMany({ where: { ownerId: { in: [owner, other] } } });
    await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
    let cursor = '0'; do { const result = await redis.scan(cursor, 'MATCH', `{${namespace}}:*`, 'COUNT', 1000); cursor = result[0]; if (result[1].length) await redis.del(...result[1]); } while (cursor !== '0');
  });
  afterAll(async () => { await client.close(); await searchModule.elastic.close(); await (await import('../src/queues/emailQueue.js')).emailQueue.close(); await (await import('../src/queues/redis.js')).closeRedisConnections(); await db.$disconnect(); });

  it('consumes owner-bound OAuth state atomically and rejects expiry, cookie mismatch and replay', async () => {
    const raw = randomUUID(); await db.oAuthState.create({ data: { stateHash: crypto.hashToken(raw), provider: 'slack', userId: owner, expiresAt: new Date(Date.now() + 60000) } });
    expect(await connections.consumeSlackState(raw, raw, other, db)).toBe(false);
    expect(await connections.consumeSlackState(raw, 'wrong', owner, db)).toBe(false);
    const consumed = await Promise.all([connections.consumeSlackState(raw, raw, owner, db), connections.consumeSlackState(raw, raw, owner, db)]); expect(consumed.filter(Boolean)).toHaveLength(1);
    await db.oAuthState.create({ data: { stateHash: crypto.hashToken(raw), provider: 'slack', userId: owner, expiresAt: new Date(0) } });
    expect(await connections.consumeSlackState(raw, raw, owner, db)).toBe(false);
  });
  it('exchanges controlled OAuth responses and rejects missing scope or provider denial', async () => {
    const mock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: true, access_token: 'test-only', team: { id: 'T123' }, scope: 'chat:write' })));
    expect((await connections.exchangeSlackCode('code', mock)).teamId).toBe('T123');
    mock.mockResolvedValue(new Response(JSON.stringify({ ok: false, error: 'invalid_code' })));
    await expect(connections.exchangeSlackCode('code', mock)).rejects.toThrow('Slack authorization failed');
    await expect(connections.exchangeSlackCode('code')).rejects.toThrow('EXTERNAL_SLACK_DISABLED');
  });
  it('encrypts tokens, binds owners, redacts public fields, and replaces connections without restart', async () => {
    const first = await connect(); expect(first.encryptedAccessToken).not.toContain('test-only'); expect(connections.decryptSlackToken(first.encryptedAccessToken, owner, first.teamId)).toBe('test-only-bot-token');
    expect(() => connections.decryptSlackToken(first.encryptedAccessToken, other, first.teamId)).toThrow();
    const publicRow = await db.slackConnection.findUnique({ where: { id: first.id }, select: connections.publicSlackFields }); expect(JSON.stringify(publicRow)).not.toMatch(/encryptedAccessToken|test-only/);
    await connections.saveSlackConnection(owner, { teamId: 'TOTHER123', token: 'replacement-test-token' }, db);
    expect((await db.slackConnection.findUniqueOrThrow({ where: { id: first.id } })).active).toBe(false);
    await expect(connections.changeSlackConnection(other, first.id, channelId, db)).rejects.toMatchObject({ statusCode: 404 });
    await expect(connections.changeSlackConnection(owner, first.id, 'https://unsafe', db)).rejects.toThrow();
  });
  it('produces no notification for disconnected owners, spacing or global-only exhaustion', async () => {
    await slack.persistHourlyNotification({ ownerId: owner, senderId: sender, campaignId: 'c', decision: decision() }, db, namespace);
    await connect();
    await intent(decision({ episodeId: undefined, reason: 'minimum_spacing' })).catch(() => undefined);
    await slack.persistHourlyNotification({ ownerId: owner, senderId: sender, campaignId: 'c', decision: decision({ reason: 'global_hourly', quota: { sender: 1, global: 100, campaign: 1 } }) }, db, namespace);
    expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(0);
  });
  it('creates one intent at the exact quota-filling reservation and permits a new recovered episode', async () => {
    await connect(); let now = Date.now(); const rate = rates.createRateLimiter({ redis, namespace, clock: () => now, windowMs: 1000 });
    const base = { senderId: sender, campaignId: 'c', senderLimit: 2, campaignLimit: 10, globalLimit: 100 };
    const a = { ...base, token: randomUUID() }; const b = { ...base, token: randomUUID() };
    expect((await rate.reserve(a)).episodeId).toBeUndefined(); const full = await rate.reserve(b); expect(full.episodeId).toBeTruthy();
    await Promise.all(Array.from({ length: 8 }, () => slack.persistHourlyNotification({ ownerId: owner, senderId: sender, campaignId: 'c', decision: full }, db, namespace)));
    expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(1);
    await rate.finish(a); await rate.finish(b); now += 1001;
    await rate.reserve({ ...base, token: randomUUID() }); const again = await rate.reserve({ ...base, token: randomUUID() }); expect(again.episodeId).not.toBe(full.episodeId);
    await intent(again); expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(2);
  });
  it('recovers a quota-filling notification after a simulated crash before PostgreSQL intent capture', async () => {
    await connect(); const result = await plan(); const email = result.emails[0]; const token = randomUUID(); const rate = rates.createRateLimiter({ redis, namespace });
    await db.deliveryAttempt.create({ data: { id: token, emailId: email.id, workerId: 'crash-test', quotaNamespace: namespace, quotaPending: true } });
    const request = { token, senderId: sender, campaignId: result.id, senderLimit: 1, campaignLimit: 1, globalLimit: 100 };
    await rate.reserve(request); await rate.finish(request);
    const consumer = slack.createSlackConsumer({ db, provider, rate }); await consumer.recoverObservations(); await consumer.recoverObservations();
    expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(1);
    expect(await rate.inspectAlert!(request)).toBeNull();
  });
  it('delivers accepted messages once with concurrent consumers and meaningful private content', async () => {
    await connect(); const row = await intent(); const consumer = slack.createSlackConsumer({ db, provider });
    await Promise.all([consumer.process(), consumer.process()]); expect(provider).toHaveBeenCalledTimes(1);
    expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('delivered');
    const body = JSON.parse(provider.mock.calls[0][1]!.body as string); expect(body.client_msg_id).toBe(row.id); expect(body.text).toContain('deferred, not dropped'); expect(body.text).not.toContain('zirconium');
  });
  it('records the alert when the final allowed SMTP attempt fills quota without an overflow job', async () => {
    await connect(); await db.sender.update({ where: { id: sender }, data: { maxEmailsPerHour: 2 } });
    const rate = rates.createRateLimiter({ redis, namespace });
    const workerModule = await import('../src/workers/emailWorker.js'); const queueModule = await import('../src/queues/emailQueue.js');
    const deliver = vi.fn(async () => ({ messageId: 'controlled-no-external-smtp' }));
    workers.push(workerModule.startWorker({ rate, deliver, notify: async () => undefined }));
    const result = await plan(2, new Date(Date.now() + 500));
    await (await import('../src/services/queueOutbox.js')).createReconciler()();
    await until(async () => await db.email.count({ where: { scheduleId: result.id, status: 'sent' } }) === 2);
    expect(deliver).toHaveBeenCalledTimes(2); expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(1);
    expect(provider).not.toHaveBeenCalled();
    await workers.pop()!.close();
    for (const email of result.emails) await (await queueModule.emailQueue.getJob(email.bullmqJobId))?.remove();
  });
  it('continues SMTP when notification persistence fails and subsequently repairs the intent', async () => {
    await connect(); await db.sender.update({ where: { id: sender }, data: { maxEmailsPerHour: 1 } });
    const rate = rates.createRateLimiter({ redis, namespace });
    const faultDb = new Proxy(db, { get(target, key) {
      if (key === 'slackNotificationOutbox') return new Proxy(target.slackNotificationOutbox, { get(delegate, method) { if (method === 'createMany') return async () => { throw new Error('controlled notification storage outage'); }; return Reflect.get(delegate, method); } });
      return Reflect.get(target, key);
    } });
    const deliver = vi.fn(async () => ({ messageId: 'controlled-success' }));
    workers.push((await import('../src/workers/emailWorker.js')).startWorker({ db: faultDb, rate, deliver, notify: async () => undefined }));
    const result = await plan(1, new Date(Date.now() + 500)); await (await import('../src/services/queueOutbox.js')).createReconciler()();
    await until(async () => await db.email.count({ where: { scheduleId: result.id, status: 'sent' } }) === 1); expect(deliver).toHaveBeenCalledTimes(1);
    await workers.pop()!.close(); await slack.createSlackConsumer({ db, provider, rate }).recoverObservations();
    expect(await db.slackNotificationOutbox.count({ where: { ownerId: owner } })).toBe(1);
    await (await (await import('../src/queues/emailQueue.js')).emailQueue.getJob(result.emails[0].bullmqJobId))?.remove();
  });
  it('serializes disconnect with an in-flight bounded Slack request', async () => {
    const connection = await connect(); await intent(); let release!: () => void; let entered = false;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    provider.mockImplementationOnce(async () => { entered = true; await gate; return new Response(JSON.stringify({ ok: true })); });
    const processing = slack.createSlackConsumer({ db, provider }).process(); await until(async () => entered);
    let disconnected = false; const disconnecting = connections.changeSlackConnection(owner, connection.id, null, db).then(() => { disconnected = true; });
    try { await sleep(50); expect(disconnected).toBe(false); } finally { release(); }
    await processing; await disconnecting; expect(disconnected).toBe(true);
  });
  it.each(['disconnect', 'reconnect', 'channel'])('cancels obsolete notifications after %s', async (action) => {
    const connection = await connect(); const row = await intent();
    if (action === 'disconnect') await connections.changeSlackConnection(owner, connection.id, null, db);
    if (action === 'reconnect') await connections.saveSlackConnection(owner, { teamId: connection.teamId, token: 'new-test-token' }, db);
    if (action === 'channel') await connections.changeSlackConnection(owner, connection.id, 'C987654321', db);
    await slack.createSlackConsumer({ db, provider }).process(); expect(provider).not.toHaveBeenCalled();
    expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('cancelled');
  });
  it('honors Slack 429 Retry-After and then retries without changing email state', async () => {
    await connect(); const planResult = await plan(); const row = await intent(); const consumer = slack.createSlackConsumer({ db, provider });
    provider.mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'retry-after': '120' } }));
    await consumer.process(); const pending = await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } }); expect(pending.status).toBe('pending'); expect(pending.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 115000);
    await db.slackNotificationOutbox.update({ where: { id: row.id }, data: { nextAttemptAt: new Date(0) } }); await consumer.process();
    expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('delivered');
    expect((await db.email.findUniqueOrThrow({ where: { id: planResult.emails[0].id } })).status).toBe('scheduled');
  });
  it.each(['network', 'server'])('retries temporary %s failures with stable identity and bounded backoff', async (failure) => {
    await connect(); const row = await intent(); const consumer = slack.createSlackConsumer({ db, provider });
    if (failure === 'network') provider.mockRejectedValueOnce(new Error('controlled timeout')); else provider.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    await consumer.process(); expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('pending');
    await db.slackNotificationOutbox.update({ where: { id: row.id }, data: { nextAttemptAt: new Date(0) } }); await consumer.process();
    expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('delivered'); expect(provider).toHaveBeenCalledTimes(2);
  });
  it('disables revoked credentials and permanently fails invalid channel configuration', async () => {
    const connection = await connect(); const row = await intent(); provider.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: 'token_revoked' })));
    await slack.createSlackConsumer({ db, provider }).process(); expect((await db.slackConnection.findUniqueOrThrow({ where: { id: connection.id } })).active).toBe(false);
    expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('failed');
    await connect(); const next = await intent(); provider.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: 'not_in_channel' })));
    await slack.createSlackConsumer({ db, provider }).process(); expect((await db.slackNotificationOutbox.findUniqueOrThrow({ where: { id: next.id } })).status).toBe('failed');
  });
  it('continuously indexes new schedules, mapped body text and independent owner-filtered searches', async () => {
    await service.ensure(); const mapping = await client.indices.getMapping({ index }); expect(mapping[index].mappings.properties?.body.type).toBe('text');
    loops.push(service.start(50)); await plan(); await until(async () => { await refresh(); return (await service.search(owner, 'zirconium', undefined, 1, 20))?.total === 1; });
    expect((await service.search(other, 'zirconium', undefined, 1, 20))?.total).toBe(0);
    expect((await service.search(owner, 'telescope', undefined, 1, 20))?.total).toBe(1);
    expect((await service.search(owner, 'Copper Sender', undefined, 1, 20))?.total).toBe(1);
    expect(await service.search(owner, '"<>:*\\', undefined, 1, 20)).not.toBeNull();
  });
  it('indexes processing, retries, sent, failed, uncertain and effective deferred execution times', async () => {
    const result = await plan(); const id = result.emails[0].id; const states = await import('../src/services/deliveryState.js');
    await db.email.update({ where: { id }, data: { scheduledTime: new Date(0) } }); const token = await states.claimEmail(db, id, 'index-test', 60000); await drain();
    expect((await service.search(owner, '', 'processing', 1, 20))?.total).toBe(1);
    await states.finishAttempt(db, id, token!, { status: 'retry_wait', nextAttemptAt: new Date(Date.now() + 60000) }, 'retry_wait'); await drain();
    expect((await service.search(owner, '', 'retry_wait', 1, 20))?.items[0].nextAttemptAt).toBeTruthy();
    for (const status of ['sent', 'failed', 'uncertain'] as const) { await db.$transaction(async (tx) => { await tx.email.update({ where: { id }, data: { status, sentTime: status === 'sent' ? new Date() : null } }); await tx.emailIndexOutbox.create({ data: { userId: owner, emailId: id } }); }); await drain(); expect((await service.search(owner, '', status, 1, 20))?.total).toBe(1); }
  });
  it('rejects out-of-order snapshots and safely handles duplicate intents and concurrent consumers', async () => {
    const result = await plan(6); const old = await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id }, include: { sender: true } });
    const newer = await db.email.update({ where: { id: old.id }, data: { status: 'sent', sentTime: new Date() }, include: { sender: true } });
    expect(newer.searchVersion).toBeGreaterThan(old.searchVersion); expect(await service.indexEmail(newer)).toBe(true); expect(await service.indexEmail(old)).toBe(true);
    await db.emailIndexOutbox.createMany({ data: result.emails.map((e) => ({ userId: owner, emailId: e.id })) });
    await Promise.all([service.process(), service.process()]); await drain();
    expect((await client.count({ index })).count).toBe(6); expect((await service.search(owner, '', 'sent', 1, 20))?.total).toBe(1);
  });
  it('supports predictable pagination, empty search, recipient search and safe projections', async () => {
    const result = await plan(7); await drain(); const first = await service.search(owner, '', undefined, 1, 3); const second = await service.search(owner, '', undefined, 2, 3);
    expect(first?.total).toBe(7); expect(first?.items).toHaveLength(3); expect(new Set([...first!.items, ...second!.items].map((e) => e.id)).size).toBe(6);
    expect((await service.search(owner, result.emails[0].recipientEmail, undefined, 1, 20))?.total).toBeGreaterThan(0);
    expect(JSON.stringify(first)).not.toMatch(/encrypted|claimToken|smtpGate|ownerId/);
    await expect(service.search(owner, '', undefined, 10001, 20)).rejects.toMatchObject({ statusCode: 400 });
  });
  it('handles partial bulk rejection and recovers only failed indexing intents', async () => {
    await plan(3); const actual = client.bulk.bind(client); let injected = false;
    vi.spyOn(client, 'bulk').mockImplementation((async (args: any) => { if (!injected) { injected = true; args.operations[1] = { ...args.operations[1], forbiddenUnmappedField: 'controlled real mapping rejection' }; } return actual(args); }) as any);
    await service.process(); await refresh(); expect((await client.count({ index })).count).toBe(2); expect(await db.emailIndexOutbox.count({ where: { userId: owner, processedAt: null } })).toBe(1); await drain(); expect((await client.count({ index })).count).toBe(3);
  });
  it('automatically recovers indexing after controlled connectivity failure without SMTP state changes', async () => {
    const result = await plan(); let down = true; const actual = client.bulk.bind(client);
    vi.spyOn(client, 'bulk').mockImplementation((async (args: any) => { if (down) throw new Error('controlled connectivity loss'); return actual(args); }) as any);
    loops.push(service.start(50)); await until(async () => await db.emailIndexOutbox.count({ where: { userId: owner, lastError: 'INDEX_TEMPORARILY_UNAVAILABLE' } }) === 1);
    down = false; await until(async () => { await refresh(); return (await service.search(owner, '', undefined, 1, 20))?.total === 1; });
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).status).toBe('scheduled');
  });
  it('returns meaningful unavailability instead of database search fallback', async () => {
    const broken = new Client({ node: 'http://127.0.0.1:1', requestTimeout: 100, maxRetries: 0 });
    const unavailable = searchModule.createSearchService({ db, client: broken, index }); expect(await unavailable.search(owner, 'anything', undefined, 1, 20)).toBeNull(); await broken.close();
    await service.ensure(); vi.spyOn(client, 'search').mockRejectedValueOnce(Object.assign(new Error('private provider diagnostics'), { statusCode: 400 }));
    expect(await service.search(owner, 'anything', undefined, 1, 20)).toBeNull();
  });
  it('reindexes through small keyset pages without deleting indexes or crossing owners', async () => {
    await plan(11); await db.emailIndexOutbox.deleteMany({ where: { userId: owner } });
    expect(await service.reindex(owner, 3)).toMatchObject({ queued: 11, total: 11 }); expect(await db.emailIndexOutbox.count({ where: { userId: other } })).toBe(0); await drain(); expect((await client.count({ index })).count).toBe(11);
    await expect(service.reindex('', 3)).rejects.toMatchObject({ statusCode: 403 });
  });
  it('accounts for 1,000 real Elasticsearch documents including failure recovery and search consistency', async () => {
    const result = await plan(1000); const started = Date.now(); const actual = client.bulk.bind(client); let failedOperations = 0;
    vi.spyOn(client, 'bulk').mockImplementationOnce((async () => { failedOperations += 100; throw new Error('controlled initial outage'); }) as any);
    await service.process(100); const recoveryStart = Date.now();
    const intents = await db.emailIndexOutbox.count({ where: { userId: owner } });
    await drain(); const recoveredAt = Date.now(); const count = (await client.count({ index })).count;
    const documents = await client.search({ index, size: 1000, query: { term: { ownerId: owner } } }); const ids = documents.hits.hits.map((h) => h._id);
    const wrongStatus = documents.hits.hits.filter((h) => (h._source as any).status !== 'scheduled').length;
    const indexedIds = new Set(ids); const missingIds = result.emails.filter((email) => !indexedIds.has(email.id)).length;
    const searchable = (await service.search(owner, 'telescope', undefined, 1, 100))!.total;
    const evidence = { postgresEmails: result.emails.length, indexingIntents: intents, indexed: count, missing: missingIds, duplicateIdentities: ids.length - new Set(ids).size, injectedFailedOperations: failedOperations, remainingFailedIntents: await db.emailIndexOutbox.count({ where: { userId: owner, processedAt: null } }), statusMismatches: wrongStatus, searchMatches: searchable, durationMs: recoveredAt - started, recoveryMs: recoveredAt - recoveryStart };
    console.log('SEARCH_INDEX_EVIDENCE', JSON.stringify(evidence)); expect(evidence).toMatchObject({ postgresEmails: 1000, indexed: 1000, missing: 0, duplicateIdentities: 0, remainingFailedIntents: 0, statusMismatches: 0, searchMatches: 1000 });
  }, 120000);
});
