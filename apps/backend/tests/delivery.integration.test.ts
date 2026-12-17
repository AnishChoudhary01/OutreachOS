import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { fork, execFileSync, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
import { DeliveryFailure } from '../src/services/deliveryErrors.js';

const enabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => Promise<unknown>, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { try { const value = await check(); if (value) return value; } catch { /* reconnect/restart */ } await sleep(50); }
  throw new Error('Timed out waiting for isolated test condition');
}

describe.skipIf(!enabled)('Delivery reliability isolated PostgreSQL/Redis reliability', () => {
  let db: typeof import('../src/db.js').prisma;
  let queue: typeof import('../src/queues/emailQueue.js').emailQueue;
  let redis: typeof import('../src/queues/redis.js').redisConnection;
  let schedule: typeof import('../src/services/scheduling.js').scheduleEmails;
  let reconcileFactory: typeof import('../src/services/queueOutbox.js').createReconciler;
  let startReconciler: typeof import('../src/services/queueOutbox.js').startQueueReconciler;
  let startWorker: typeof import('../src/workers/emailWorker.js').startWorker;
  let state: typeof import('../src/services/deliveryState.js');
  let workers: ReturnType<typeof startWorker>[] = [];
  let loops: ReturnType<typeof startReconciler>[] = [];
  let children: ChildProcess[] = [];
  let owners: string[] = [];
  let owner: string; let sender: string;
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const smtp = vi.fn(async (input: import('../src/services/mailer.js').EmailMessage) => {
    const result = await transport.sendMail(input);
    return { messageId: result.messageId };
  });
  function worker(options: import('../src/workers/emailWorker.js').ProcessorOptions = {}) {
    const instance = startWorker({ deliver: smtp, reserve: async () => ({ allowed: true, retryAt: Date.now() }), notify: async () => undefined, ...options });
    workers.push(instance); return instance;
  }
  function input(overrides: Partial<import('../src/services/scheduling.js').ScheduleInput> = {}) {
    return { ownerId: owner, senderId: sender, recipients: ['one@example.com'], subject: 'Delivery reliability controlled test', body: 'In-memory test transport only', startTime: new Date(Date.now() + 500), delayBetweenEmailsMs: 0, maxEmailsPerHour: 100, idempotencyKey: randomUUID(), ...overrides };
  }
  async function seedOwner() {
    const user = await db.user.create({ data: { email: `${randomUUID()}@delivery.test`, name: 'Delivery reliability isolated test' } });
    owners.push(user.id);
    const from = await db.sender.create({ data: { ownerId: user.id, email: `${randomUUID()}@delivery.test`, name: 'Test identity' } });
    return { owner: user.id, sender: from.id };
  }
  async function status(id: string, expected: string) { return (await db.email.findUniqueOrThrow({ where: { id } })).status === expected; }
  async function expireChecks() { await db.emailQueueOutbox.updateMany({ where: { email: { ownerId: { in: owners } }, finishedAt: null }, data: { nextCheckAt: new Date(), leaseUntil: null } }); }
  function docker(action: 'stop' | 'start' | 'restart', service: 'redis' | 'postgres') {
    assertIntegrationEnvironment(process.env);
    const project = process.env.COMPOSE_PROJECT_NAME || 'outreachos-integration';
    if (!/^outreachos-integration(?:-[a-z0-9-]+)?$/.test(project)) throw new Error('Refusing outage injection outside integration projects');
    execFileSync('docker', ['compose', '-p', project, '--env-file', '.env.integration', '-f', 'docker-compose.integration.yml', action, service], { stdio: 'pipe', timeout: 60000 });
  }
  async function child(mode: string) {
    const processChild = fork(fileURLToPath(new URL('./fixtures/process.ts', import.meta.url)), [mode], { execArgv: ['--import', 'tsx'], env: process.env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    children.push(processChild);
    const events: { event: string; port?: number }[] = [];
    processChild.on('message', (message) => events.push(message as { event: string; port?: number }));
    const ready = await until(async () => events.find((event) => event.event === 'ready'), 20000) as { port?: number };
    return { child: processChild, events, port: ready.port };
  }
  async function closeChild(processChild: ChildProcess) {
    if (processChild.exitCode !== null || processChild.signalCode !== null) return;
    processChild.send('close');
    await until(async () => processChild.exitCode !== null, 15000);
  }
  beforeAll(async () => {
    assertIntegrationEnvironment(process.env);
    ({ prisma: db } = await import('../src/db.js'));
    ({ emailQueue: queue } = await import('../src/queues/emailQueue.js'));
    ({ redisConnection: redis } = await import('../src/queues/redis.js'));
    ({ scheduleEmails: schedule } = await import('../src/services/scheduling.js'));
    ({ createReconciler: reconcileFactory, startQueueReconciler: startReconciler } = await import('../src/services/queueOutbox.js'));
    ({ startWorker } = await import('../src/workers/emailWorker.js'));
    state = await import('../src/services/deliveryState.js');
    await queue.waitUntilReady();
    await db.$queryRaw`SELECT 1`;
  }, 30000);
  beforeEach(async () => {
    assertIntegrationEnvironment(process.env);
    smtp.mockClear(); owners = [];
    ({ owner, sender } = await seedOwner());
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const processChild of children) if (processChild.exitCode === null && processChild.signalCode === null) { processChild.kill('SIGKILL'); await until(async () => processChild.exitCode !== null || processChild.signalCode !== null); }
    children = [];
    for (const instance of workers) await instance.close(); workers = [];
    for (const loop of loops) await loop.close(); loops = [];
    assertIntegrationEnvironment(process.env);
    await until(async () => await queue.getJobCounts('waiting'), 20000);
    await queue.obliterate({ force: true }); // This run's guarded, random, test-only queue; never FLUSHDB.
    await db.schedule.deleteMany({ where: { ownerId: { in: owners } } });
    await db.sender.deleteMany({ where: { ownerId: { in: owners } } });
    await db.user.deleteMany({ where: { id: { in: owners } } });
  }, 30000);
  afterAll(async () => {
    if (!queue) return;
    await queue.close();
    const { closeRedisConnections } = await import('../src/queues/redis.js'); await closeRedisConnections();
    await db.$disconnect(); transport.close();
  });

  it('commits emails and durable handoff intent atomically without Redis in the API boundary', async () => {
    const result = await schedule(input({ recipients: ['B@example.com', 'a@example.com', 'b@example.com'] }));
    expect(result.created).toBe(true); expect(result.queueStatus).toBe('pending'); expect(result.emails).toHaveLength(2);
    expect(await db.emailQueueOutbox.count()).toBe(2);
    expect(await queue.getJobCounts('delayed', 'waiting')).toMatchObject({ delayed: 0, waiting: 0 });
    await reconcileFactory()();
    expect(await queue.getJob(result.emails[0].bullmqJobId)).toBeDefined();
  });
  it('rolls back scheduling if enqueue-intent persistence fails', async () => {
    const original = db.$transaction.bind(db) as any;
    const faultDb = new Proxy(db, { get(target, key) {
      if (key === '$transaction') return (callback: any, options: any) => original((tx: any) => callback(new Proxy(tx, { get(client, field) { if (field === 'emailQueueOutbox') return { createMany: async () => { throw new Error('Injected outbox write failure'); } }; return client[field]; } })), options);
      return (target as any)[key];
    } });
    await expect(schedule(input(), faultDb)).rejects.toThrow('Injected outbox');
    expect(await db.schedule.count({ where: { ownerId: owner } })).toBe(0);
    expect(await db.email.count({ where: { ownerId: owner } })).toBe(0);
  });
  it('supports identical, conflicting, concurrent, cross-user and post-start idempotent replay', async () => {
    const payload = input({ startTime: new Date(Date.now() + 5000) });
    const results = await Promise.all(Array.from({ length: 6 }, () => schedule(payload)));
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    await expect(schedule({ ...payload, body: 'Different payload' })).rejects.toMatchObject({ statusCode: 409 });
    const second = await seedOwner();
    expect((await schedule({ ...payload, ownerId: second.owner, senderId: second.sender })).id).not.toBe(results[0].id);
    await sleep(Math.max(0, payload.startTime.getTime() - Date.now()) + 20);
    const replay = await schedule(payload);
    expect(replay.id).toBe(results[0].id); expect(replay.created).toBe(false);
    await expect(schedule({ ...payload, idempotencyKey: randomUUID() })).rejects.toMatchObject({ statusCode: 400 });
  });
  it('does not execute delayed jobs before their scheduled time', async () => {
    const payload = input({ startTime: new Date(Date.now() + 600) });
    const result = await schedule(payload); const id = result.emails[0].id;
    await worker().waitUntilReady(); await reconcileFactory()();
    await sleep(150); expect(smtp).not.toHaveBeenCalled();
    await until(() => status(id, 'sent'));
    const email = await db.email.findUniqueOrThrow({ where: { id } });
    expect(email.sentTime!.getTime()).toBeGreaterThanOrEqual(payload.startTime.getTime()); expect(smtp).toHaveBeenCalledTimes(1);
  });
  it('recovers a real Redis outage continuously without restarting the application loop', async () => {
    docker('stop', 'redis');
    try {
      const result = await schedule(input({ startTime: new Date(Date.now() + 60000) }));
      loops.push(startReconciler({ timeoutMs: 150, recheckMs: 100 }, 100));
      await sleep(500);
      expect(await db.emailQueueOutbox.count({ where: { emailId: result.emails[0].id, enqueuedAt: null } })).toBe(1);
      docker('start', 'redis');
      // Recovery can reach the production backoff cap of 30s during a real outage.
      await until(async () => (await queue.getJob(result.emails[0].bullmqJobId))?.id, 60000);
      await until(async () => (await db.emailQueueOutbox.findUniqueOrThrow({ where: { emailId: result.emails[0].id } })).enqueuedAt, 60000);
      expect((await queue.getJobs(['delayed', 'waiting'])).length).toBe(1);
    } finally { docker('start', 'redis'); }
  }, 180000);
  it('recovers insertion followed by lost acknowledgement without duplicate jobs', async () => {
    const result = await schedule(input({ startTime: new Date(Date.now() + 60000) }));
    await reconcileFactory({ afterInsert: async () => { throw new Error('Injected acknowledgement loss'); } })();
    expect((await db.emailQueueOutbox.findUniqueOrThrow({ where: { emailId: result.emails[0].id } })).enqueuedAt).toBeNull();
    await expireChecks(); await reconcileFactory()(); await expireChecks(); await reconcileFactory()();
    expect(await queue.getJobs(['delayed', 'waiting'])).toHaveLength(1);
    expect((await db.emailQueueOutbox.findUniqueOrThrow({ where: { emailId: result.emails[0].id } })).enqueuedAt).not.toBeNull();
  });
  it('reconciles 1,000 records fully with concurrent bounded consumers and no duplicates', async () => {
    const result = await schedule(input({ startTime: new Date(Date.now() + 3600000), recipients: Array.from({ length: 1000 }, (_, i) => `bulk${String(i).padStart(4, '0')}@example.com`) }));
    const reconcile = reconcileFactory({ batchSize: 137, recheckMs: 60000 });
    const started = performance.now();
    for (let round = 0; round < 20; round++) {
      await Promise.all([reconcile(), reconcile()]);
      if (await db.emailQueueOutbox.count({ where: { enqueuedAt: null, email: { ownerId: owner } } }) === 0) break;
    }
    const durationMs = Math.round(performance.now() - started);
    const jobs = await queue.getJobs(['delayed', 'waiting', 'active', 'completed', 'failed'], 0, 1100);
    const acknowledged = await db.emailQueueOutbox.count({ where: { email: { ownerId: owner }, enqueuedAt: { not: null } } });
    const duplicates = jobs.length - new Set(jobs.map((job) => job.id)).size;
    console.log('DELIVERY_BULK_EVIDENCE', JSON.stringify({ records: result.emails.length, acknowledged, jobs: jobs.length, duplicates, durationMs }));
    expect(result.emails).toHaveLength(1000); expect(acknowledged).toBe(1000); expect(jobs).toHaveLength(1000); expect(duplicates).toBe(0);
  }, 120000);
  it('detects missing jobs but never recreates terminal sent delivery', async () => {
    const result = await schedule(input()); const email = result.emails[0];
    await reconcileFactory()(); await (await queue.getJob(email.bullmqJobId))!.remove();
    await expireChecks(); await reconcileFactory()(); expect(await queue.getJob(email.bullmqJobId)).toBeDefined();
    await worker().waitUntilReady(); await until(() => status(email.id, 'sent'));
    await until(async () => await (await queue.getJob(email.bullmqJobId))?.getState() === 'completed');
    await (await queue.getJob(email.bullmqJobId))!.remove(); await reconcileFactory()();
    expect(await queue.getJob(email.bullmqJobId)).toBeUndefined(); expect(smtp).toHaveBeenCalledTimes(1);
  });
  it.each(['permanent', 'uncertain'] as const)('records a %s simulated SMTP failure without automatic resend', async (kind) => {
    const result = await schedule(input()); const id = result.emails[0].id;
    worker({ deliver: async () => { throw kind === 'permanent' ? { responseCode: 550, command: 'DATA' } : { code: 'ETIMEDOUT', command: 'DATA' }; } });
    await reconcileFactory()(); await until(() => status(id, kind === 'permanent' ? 'failed' : 'uncertain'));
    await expireChecks(); await reconcileFactory()();
    expect((await db.email.findUniqueOrThrow({ where: { id } })).attemptCount).toBe(1);
  });
  it('retries safe rejection with backoff and records accepted metadata', async () => {
    const result = await schedule(input()); let attempts = 0;
    worker({ backoffMs: 100, deliver: async (message) => { if (++attempts === 1) throw new DeliveryFailure('retryable', 'SMTP_450'); return smtp(message); } });
    await reconcileFactory()(); await until(() => status(result.emails[0].id, 'sent'));
    const email = await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id }, include: { deliveryAttempts: true } });
    expect(email.attemptCount).toBe(2); expect(email.messageId).toBeTruthy(); expect(email.deliveryAttempts.map((attempt) => attempt.outcome).sort()).toEqual(['accepted', 'retry_wait']);
    const attemptsByTime = [...email.deliveryAttempts].sort((a, b) => a.claimedAt.getTime() - b.claimedAt.getTime());
    expect(attemptsByTime[1].claimedAt.getTime() - attemptsByTime[0].finishedAt!.getTime()).toBeGreaterThanOrEqual(90);
  });
  it('exhausts bounded safe retries consistently', async () => {
    const result = await schedule(input());
    worker({ maxAttempts: 2, backoffMs: 50, deliver: async () => { throw new DeliveryFailure('retryable', 'SMTP_450'); } });
    await reconcileFactory()(); await until(() => status(result.emails[0].id, 'failed'));
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).attemptCount).toBe(2);
    await until(async () => await (await queue.getJob(result.emails[0].bullmqJobId))?.getState() === 'failed');
  });
  it('records uncertainty if SMTP acceptance is followed by a database commit failure', async () => {
    const result = await schedule(input());
    // Isolate the injected commit failure from incidental host stalls; lease expiry has dedicated coverage.
    worker({ leaseMs: 10000, commit: async (...args) => {
      if (args[3].status === 'sent') throw new Error('Injected post-acceptance database failure');
      return state.finishAttempt(...args);
    } });
    await reconcileFactory()(); await until(() => status(result.emails[0].id, 'uncertain'));
    await expireChecks(); await reconcileFactory()();
    expect(smtp).toHaveBeenCalledTimes(1);
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).messageId).toBeTruthy();
  });
  it('preserves sent delivery when Elasticsearch indexing fails', async () => {
    const result = await schedule(input()); worker(); await reconcileFactory()(); await until(() => status(result.emails[0].id, 'sent'));
    const search = await import('../src/services/search.js');
    vi.spyOn(search.elastic.indices, 'exists').mockResolvedValue(true);
    vi.spyOn(search.elastic, 'bulk').mockRejectedValue(new Error('Injected indexing outage'));
    await search.processIndexOutbox();
    expect(await status(result.emails[0].id, 'sent')).toBe(true);
    expect(await db.emailIndexOutbox.count({ where: { emailId: result.emails[0].id, processedAt: null } })).toBeGreaterThan(0);
    await reconcileFactory()(); expect(smtp).toHaveBeenCalledTimes(1); await search.elastic.close();
  });
  it('prevents concurrent duplicate deliveries and preserves a live claim when a second worker starts', async () => {
    const result = await schedule(input());
    let release!: () => void; const gate = new Promise<void>((resolve) => { release = resolve; });
    const deliver = vi.fn(async (message: import('../src/services/mailer.js').EmailMessage) => { await gate; return smtp(message); });
    worker({ deliver }); await reconcileFactory()(); await until(async () => deliver.mock.calls.length === 1);
    const claim = await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } });
    worker({ deliver });
    await queue.add('duplicate-test-job', { emailId: claim.id }, { jobId: `isolated-duplicate-${claim.id}` });
    try {
      await sleep(2000);
      expect((await db.email.findUniqueOrThrow({ where: { id: claim.id } })).claimToken).toBe(claim.claimToken);
      expect((await db.email.findUniqueOrThrow({ where: { id: claim.id } })).claimExpiresAt!.getTime()).toBeGreaterThan(claim.claimExpiresAt!.getTime());
      expect(deliver).toHaveBeenCalledTimes(1);
    } finally { release(); } await until(() => status(claim.id, 'sent'));
    expect(smtp).toHaveBeenCalledTimes(1);
  });
  it('recovers abandoned pre-SMTP claims but marks abandoned SMTP attempts uncertain', async () => {
    const result = await schedule(input({ recipients: ['a@example.com', 'b@example.com'] })); await sleep(600);
    await state.claimEmail(db, result.emails[0].id, 'abandoned-before', 1);
    const token = await state.claimEmail(db, result.emails[1].id, 'abandoned-during', 1);
    await db.email.update({ where: { id: result.emails[1].id }, data: { smtpStartedAt: new Date() } });
    await db.deliveryAttempt.update({ where: { id: token! }, data: { smtpStartedAt: new Date(), outcome: 'smtp_started' } });
    await sleep(20); expect(await state.recoverExpiredClaims(db)).toBe(2);
    expect(await status(result.emails[0].id, 'retry_wait')).toBe(true); expect(await status(result.emails[1].id, 'uncertain')).toBe(true);
    worker(); await reconcileFactory()(); await until(() => status(result.emails[0].id, 'sent')); expect(smtp).toHaveBeenCalledTimes(1);
  });
  it('rejects stale worker updates after ownership changes', async () => {
    const result = await schedule(input()); await sleep(600); const id = result.emails[0].id;
    const oldToken = await state.claimEmail(db, id, 'old', 1); await sleep(20); await state.recoverExpiredClaims(db);
    const newToken = await state.claimEmail(db, id, 'new', 5000);
    expect(await state.finishAttempt(db, id, oldToken!, { status: 'sent', messageId: 'stale' }, 'accepted')).toBe(false);
    expect((await db.email.findUniqueOrThrow({ where: { id } })).claimToken).toBe(newToken);
  });
  it('keeps rate deferrals and notification failures outside delivery attempts', async () => {
    const result = await schedule(input()); let reservations = 0;
    worker({ reserve: async () => ({ allowed: ++reservations > 1, retryAt: Date.now() + 150 }), notify: async () => { throw new Error('Injected notification failure'); } });
    await reconcileFactory()(); await until(() => status(result.emails[0].id, 'sent'));
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).attemptCount).toBe(1);
    expect(smtp).toHaveBeenCalledTimes(1); expect(reservations).toBe(2);
  });
  it('backfills missing intents through bounded pagination', async () => {
    const result = await schedule(input({ recipients: ['a@example.com', 'b@example.com', 'c@example.com'], startTime: new Date(Date.now() + 60000) }));
    await db.emailQueueOutbox.deleteMany({ where: { emailId: { in: result.emails.map((email) => email.id) } } });
    const reconcile = reconcileFactory({ batchSize: 1, recheckMs: 60000 });
    for (let i = 0; i < 3; i++) await reconcile();
    expect(await db.emailQueueOutbox.count({ where: { email: { ownerId: owner }, enqueuedAt: { not: null } } })).toBe(3);
    expect(await queue.getJobs(['delayed', 'waiting'])).toHaveLength(3);
  });
  it('blocks legacy identities and historical attempts without rewriting them', async () => {
    const result = await schedule(input({ recipients: ['a@example.com', 'b@example.com'] }));
    await db.email.update({ where: { id: result.emails[0].id }, data: { bullmqJobId: `email:${result.emails[0].id}` } });
    await db.email.update({ where: { id: result.emails[1].id }, data: { attemptCount: 1 } });
    await reconcileFactory()();
    expect(await db.emailQueueOutbox.count({ where: { blockedReason: { not: null } } })).toBe(2);
    expect(await queue.getJobs(['waiting', 'delayed'])).toHaveLength(0);
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).bullmqJobId).toContain(':');
    worker();
    for (const email of result.emails) await queue.add('legacy-review-test', { emailId: email.id }, { jobId: `legacy-review-${email.id}` });
    await until(async () => (await queue.getJobCounts('failed')).failed === 2);
    expect(smtp).not.toHaveBeenCalled();
  });
  it('persists scheduling across a real API process restart and a lost client response', async () => {
    const token = randomUUID(); await db.session.create({ data: { userId: owner, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60000) } });
    const payload = input({ startTime: new Date(Date.now() + 60000) });
    const api1 = await child('api');
    const post = (port: number) => fetch(`http://127.0.0.1:${port}/api/emails/schedule`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: `outreachos_session=${token}` }, body: JSON.stringify(payload) });
    const first = await post(api1.port!); expect(first.status).toBe(202);
    // Discard the response: simulate application code losing it after server persistence.
    await closeChild(api1.child);
    const api2 = await child('api'); const retry = await post(api2.port!); expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ replayed: true, created: false });
    expect(await db.schedule.count({ where: { ownerId: owner } })).toBe(1); await closeChild(api2.child);
  }, 60000);
  it('keeps future jobs across worker-process restart and Redis AOF restart', async () => {
    const result = await schedule(input({ startTime: new Date(Date.now() + 7000) })); await reconcileFactory()();
    // An explicitly idle first process makes the boundary independent of startup speed.
    const first = await child('paused-worker');
    expect(first.events.filter((event) => event.event === 'smtp')).toHaveLength(0);
    expect(await status(result.emails[0].id, 'scheduled')).toBe(true);
    await closeChild(first.child);
    docker('restart', 'redis');
    await until(async () => (await queue.getJob(result.emails[0].bullmqJobId))?.id, 20000);
    const second = await child('worker');
    await until(() => status(result.emails[0].id, 'sent'), 20000);
    await until(async () => second.events.some((event) => event.event === 'smtp'));
    expect(second.events.filter((event) => event.event === 'smtp')).toHaveLength(1); await closeChild(second.child);
  }, 60000);
  it('retains schedules through isolated PostgreSQL restart and executes overdue work after worker restart', async () => {
    const first = await child('worker'); await closeChild(first.child);
    const result = await schedule(input()); await reconcileFactory()(); docker('restart', 'postgres');
    await until(async () => await db.email.findUnique({ where: { id: result.emails[0].id } }), 20000);
    const second = await child('worker'); await until(() => status(result.emails[0].id, 'sent'), 20000);
    expect(second.events.filter((event) => event.event === 'smtp')).toHaveLength(1); await closeChild(second.child);
  }, 60000);
  it('handles a real worker crash/stalled job after simulated acceptance as uncertain', async () => {
    const result = await schedule(input()); await reconcileFactory()();
    const crashed = await child('crash-after-smtp'); await until(async () => crashed.events.some((event) => event.event === 'smtp'));
    crashed.child.kill('SIGKILL'); await until(async () => crashed.child.signalCode !== null || crashed.child.exitCode !== null);
    const replacement = await child('worker'); await until(() => status(result.emails[0].id, 'uncertain'), 20000);
    await until(async () => await (await queue.getJob(result.emails[0].bullmqJobId))?.getState() === 'failed', 20000);
    expect(replacement.events.filter((event) => event.event === 'smtp')).toHaveLength(0); await closeChild(replacement.child);
  }, 60000);
});
