import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { fork, execFileSync, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import nodemailer from 'nodemailer';
import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
const enabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => Promise<unknown>, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const value = await check(); if (value) return value; } catch { /* controlled reconnect */ } await sleep(50); }
  throw new Error('Rate limiting isolated condition timed out');
}

describe.skipIf(!enabled)('Rate limiting isolated quotas, spacing and SMTP accounts', () => {
  let db: typeof import('../src/db.js').prisma;
  let queue: typeof import('../src/queues/emailQueue.js').emailQueue;
  let redis: typeof import('../src/queues/redis.js').producerRedis;
  let makeRate: typeof import('../src/services/rateLimiter.js').createRateLimiter;
  let effective: typeof import('../src/services/rateLimiter.js').effectiveLimits;
  let schedule: typeof import('../src/services/scheduling.js').scheduleEmails;
  let reconcile: typeof import('../src/services/queueOutbox.js').createReconciler;
  let startWorker: typeof import('../src/workers/emailWorker.js').startWorker;
  let accounts: typeof import('../src/services/smtpAccounts.js');
  let gates: typeof import('../src/services/senderGate.js');
  let states: typeof import('../src/services/deliveryState.js');
  let senderService: typeof import('../src/services/senders.js');
  let owner: string; let sender: string; let namespace: string;
  let workers: ReturnType<typeof startWorker>[] = [];
  let children: ChildProcess[] = [];
  type Event = { event: string; to?: string; sender?: string; startedAt?: number; finishedAt?: number; reason?: string };
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const observations: { to: string; sender?: string; time: number; finish: number }[] = [];
  let active = 0; let peak = 0; let loadSampler: ReturnType<typeof setInterval> | undefined;
  const deliver = vi.fn(async (message: import('../src/services/mailer.js').EmailMessage, account?: import('../src/services/smtpAccounts.js').SmtpAccount) => {
    const row = { to: message.to, sender: account?.username, time: Date.now(), finish: 0 }; observations.push(row); active++; peak = Math.max(peak, active);
    try { const info = await transport.sendMail(message); await sleep(30); row.finish = Date.now(); return { messageId: info.messageId }; }
    finally { active--; }
  });
  function request(overrides: Partial<import('../src/services/rateLimiter.js').RateRequest> = {}) { return { token: randomUUID(), senderId: sender, campaignId: 'campaign', senderLimit: 2, campaignLimit: 2, globalLimit: 100, ...overrides }; }
  function controller(options: Partial<Parameters<typeof makeRate>[0]> = {}) { return makeRate({ redis, namespace, ...options }); }
  function docker(action: 'stop' | 'start' | 'restart') {
    assertIntegrationEnvironment(process.env);
    const project = process.env.COMPOSE_PROJECT_NAME || 'outreachos-integration';
    if (!/^outreachos-integration(?:-[a-z0-9-]+)?$/.test(project)) throw new Error('Refusing outage injection outside integration projects');
    execFileSync('docker', ['compose', '-p', project, '--env-file', '.env.integration', '-f', 'docker-compose.integration.yml', action, 'redis'], { stdio: 'pipe', timeout: 60000 });
  }
  async function addSender(label: string, limit = 100, delay = 0) {
    const result = await db.sender.create({ data: { ownerId: owner, name: label, email: `${randomUUID()}@rate-limiting.test`, maxEmailsPerHour: limit, minDelayMs: delay } });
    await senderService.configureSenderSmtp(owner, result.id, { username: label, password: `test-only-${randomUUID()}` });
    return result.id;
  }
  async function plan(senderId = sender, count = 1, hourly = 100, delay = 0, start = new Date(Date.now() + 1000)) {
    return schedule({ ownerId: owner, senderId, recipients: Array.from({ length: count }, (_, i) => `${randomUUID()}-${i}@example.com`), subject: 'Rate limiting controlled SMTP', body: 'In-memory transport', startTime: start, maxEmailsPerHour: hourly, delayBetweenEmailsMs: delay, idempotencyKey: randomUUID() });
  }
  async function enqueueAll() {
    const loop = reconcile({ batchSize: 250, recheckMs: 60000 });
    for (let i = 0; i < 20; i++) { await loop(); if (await db.emailQueueOutbox.count({ where: { email: { ownerId: owner }, enqueuedAt: null } }) === 0) return; }
    throw new Error('Test queue handoff incomplete');
  }
  function worker(options: import('../src/workers/emailWorker.js').ProcessorOptions = {}) {
    const instance = startWorker({ deliver, resolveTransport: accounts.resolveSenderSmtp, rate: controller(), notify: async () => undefined, ...options }); workers.push(instance); return instance;
  }
  async function child(mode = 'rate-limited-worker', extra: Record<string, string> = {}) {
    const instance = fork(fileURLToPath(new URL('./fixtures/process.ts', import.meta.url)), [mode], { execArgv: ['--import', 'tsx'], env: { ...process.env, RATE_LIMIT_NAMESPACE: namespace, DELIVERY_LEASE_MS: '10000', QUEUE_RECHECK_MS: '60000', RECONCILIATION_INTERVAL_MS: '1000', RECONCILIATION_BATCH_SIZE: '100', ...extra }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] }); children.push(instance);
    const events: Event[] = []; instance.on('message', (event) => events.push(event as Event));
    await until(async () => events.some((event) => event.event === 'ready'), 30000);
    return { instance, events };
  }
  async function closeChild(instance: ChildProcess) {
    if (instance.exitCode !== null || instance.signalCode !== null) return;
    instance.send('close'); await until(async () => instance.exitCode !== null, 20000);
  }
  beforeAll(async () => {
    assertIntegrationEnvironment(process.env);
    ({ prisma: db } = await import('../src/db.js')); ({ emailQueue: queue } = await import('../src/queues/emailQueue.js')); ({ producerRedis: redis } = await import('../src/queues/redis.js'));
    ({ createRateLimiter: makeRate, effectiveLimits: effective } = await import('../src/services/rateLimiter.js'));
    ({ scheduleEmails: schedule } = await import('../src/services/scheduling.js')); ({ createReconciler: reconcile } = await import('../src/services/queueOutbox.js'));
    ({ startWorker } = await import('../src/workers/emailWorker.js')); accounts = await import('../src/services/smtpAccounts.js'); gates = await import('../src/services/senderGate.js'); states = await import('../src/services/deliveryState.js'); senderService = await import('../src/services/senders.js');
    await queue.waitUntilReady();
  });
  beforeEach(async () => {
    namespace = `${process.env.RATE_LIMIT_NAMESPACE}-${randomUUID()}`;
    const user = await db.user.create({ data: { email: `${randomUUID()}@rate-limiting.test`, name: 'Rate limiting test' } }); owner = user.id;
    sender = await addSender('account-a'); observations.length = 0; deliver.mockClear(); active = 0; peak = 0;
  });
  afterEach(async () => {
    vi.restoreAllMocks(); if (loadSampler) clearInterval(loadSampler); loadSampler = undefined;
    for (const instance of children) if (instance.exitCode === null && instance.signalCode === null) { instance.kill('SIGKILL'); await until(async () => instance.exitCode !== null || instance.signalCode !== null); } children = [];
    for (const instance of workers) await instance.close(); workers = [];
    await until(async () => await queue.getJobCounts('waiting'));
    await queue.obliterate({ force: true });
    await db.schedule.deleteMany({ where: { ownerId: owner } }); await db.sender.deleteMany({ where: { ownerId: owner } }); await db.user.delete({ where: { id: owner } });
    let cursor = '0'; do { const result = await redis.scan(cursor, 'MATCH', `{${namespace}}:*`, 'COUNT', 1000); cursor = result[0]; if (result[1].length) await redis.del(...result[1]); } while (cursor !== '0');
  }, 30000);
  afterAll(async () => { if (!queue) return; await queue.close(); await (await import('../src/queues/redis.js')).closeRedisConnections(); await db.$disconnect(); transport.close(); });

  it('atomically enforces sender quota across concurrent grants and campaigns', async () => {
    const rate = controller(); const grants = await Promise.all(Array.from({ length: 30 }, (_, i) => rate.reserve(request({ campaignId: `campaign-${i}`, campaignLimit: 10 }))));
    expect(grants.filter((decision) => decision.allowed)).toHaveLength(2);
    expect(grants.filter((decision) => !decision.allowed).every((decision) => decision.reason === 'sender_hourly')).toBe(true);
    expect(grants[2].quota.sender).toBe(2);
    const raised = await rate.reserve(request({ senderLimit: 100, campaignLimit: 100 }));
    expect(raised.reason).toBe('sender_hourly'); expect(raised.limits.sender).toBe(2);
  });
  it('enforces the shared global ceiling while keeping independent sender quotas', async () => {
    const rate = controller(); const other = await addSender('account-b');
    expect((await rate.reserve(request({ senderLimit: 1, globalLimit: 2 }))).allowed).toBe(true);
    expect((await rate.reserve(request({ senderId: other, senderLimit: 1, globalLimit: 2 }))).allowed).toBe(true);
    expect((await rate.reserve(request({ senderId: 'third', globalLimit: 2 }))).reason).toBe('global_hourly');
  });
  it('enforces campaign limits and environment ceilings without bypassing the sender', async () => {
    expect(effective({ maxEmailsPerHour: 100000, minDelayMs: 10 }, { maxEmailsPerHour: 100000, delayBetweenEmailsMs: 20 })).toMatchObject({ senderLimit: 100, campaignLimit: 100, minDelayMs: 20 });
    const rate = controller();
    expect((await rate.reserve(request({ senderLimit: 3, campaignLimit: 1 }))).allowed).toBe(true);
    expect((await rate.reserve(request({ senderLimit: 3, campaignLimit: 1 }))).reason).toBe('campaign_hourly');
    expect((await rate.reserve(request({ senderLimit: 3, campaignId: 'other', campaignLimit: 3 }))).allowed).toBe(true);
  });
  it('uses rolling expiration and never expires in-flight or unused permits', async () => {
    let now = 10000000; const rate = controller({ clock: () => now }); const permit = request({ senderLimit: 1 });
    expect((await rate.reserve(permit)).allowed).toBe(true);
    expect((await rate.reserve(permit)).quota.sender).toBe(1); // idempotent pending grant
    now += 7200000; expect((await rate.check(request({ senderLimit: 1 }))).allowed).toBe(false);
    await rate.finish(permit);
    const denied = await rate.check(request({ senderLimit: 1 })); expect(denied.retryAt).toBe(now + 3600000);
    now += 3600000; expect((await rate.check(request({ senderLimit: 1 }))).allowed).toBe(true);
  });
  it('preserves quota counters over a real isolated Redis restart and denies outages', async () => {
    const rate = controller(); await rate.reserve(request({ senderLimit: 1 })); docker('restart');
    await until(async () => await redis.ping() === 'PONG'); expect((await rate.check(request({ senderLimit: 1 }))).reason).toBe('sender_hourly');
    docker('stop'); try { expect((await rate.reserve(request())).reason).toBe('redis_unavailable'); } finally { docker('start'); await until(async () => await redis.ping() === 'PONG'); }
  }, 120000);
  it('spaces actual SMTP starts across concurrent workers and independently progresses other senders', async () => {
    await db.sender.update({ where: { id: sender }, data: { minDelayMs: 80 } }); const other = await addSender('account-b', 100, 80);
    await plan(sender, 3); await plan(other, 3); await enqueueAll();
    const hourly = vi.fn(async () => undefined);
    const entrants = new Set<string>(); let release!: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    const parallelDeliver: typeof deliver = vi.fn(async (message, account) => {
      entrants.add(account!.username); if (entrants.size >= 2) release();
      await barrier; return deliver(message, account);
    });
    try {
      worker({ concurrency: 4, onHourlyLimit: hourly, deliver: parallelDeliver }); worker({ concurrency: 4, onHourlyLimit: hourly, deliver: parallelDeliver });
      await until(async () => await db.email.count({ where: { ownerId: owner, status: 'sent' } }) === 6, 40000);
      for (const account of ['account-a', 'account-b']) { const times = observations.filter((row) => row.sender === account).map((row) => row.time).sort((a,b) => a-b); expect(times).toHaveLength(3); for (let i=1;i<times.length;i++) expect(times[i]-times[i-1]).toBeGreaterThanOrEqual(80); }
      expect(peak).toBeGreaterThanOrEqual(2); expect(new Set(observations.map((row) => row.to)).size).toBe(6); expect(hourly).not.toHaveBeenCalled();
    } finally { release(); }
  }, 120000);
  it('holds a non-expiring gate through slow SMTP and worker lease renewal', async () => {
    await db.sender.update({ where: { id: sender }, data: { minDelayMs: 50 } }); await plan(sender, 2); await enqueueAll();
    const slow: typeof deliver = vi.fn(async (message, account) => { const result = await deliver(message, account); await sleep(2000); return result; });
    worker({ concurrency: 2, deliver: slow }); worker({ concurrency: 2, deliver: slow });
    await until(async () => await db.email.count({ where: { ownerId: owner, status: 'sent' } }) === 2, 30000);
    const times = observations.map((row) => row.time).sort((a,b) => a-b); expect(times[1]-times[0]).toBeGreaterThanOrEqual(2050); expect(peak).toBe(1);
  });
  it('supports intervals longer than an hour without waiting or pruning spacing history', async () => {
    const result = await plan(); await sleep(1100); const token = await states.claimEmail(db, result.emails[0].id, 'clock-test', 10000);
    let now = new Date(); const clock = () => now;
    expect((await gates.acquireSenderGate(db, sender, result.emails[0].id, token!, 7200000, clock)).allowed).toBe(true);
    await gates.releaseSenderGate(db, sender, token!, true, clock);
    now = new Date(now.getTime() + 3600000);
    expect((await gates.acquireSenderGate(db, sender, result.emails[0].id, 'next', 0, clock)).reason).toBe('minimum_spacing');
    now = new Date(now.getTime() + 3600000);
    expect((await gates.acquireSenderGate(db, sender, result.emails[0].id, 'next', 0, clock)).allowed).toBe(true);
  });
  it('defers hourly overflow without consuming retry budgets and isolates notification failures', async () => {
    const rate = controller(); await plan(sender, 4, 1); await enqueueAll(); const events: string[] = [];
    worker({ rate, onHourlyLimit: async (event) => { events.push(event.reason); throw new Error('Injected notification outage'); } });
    await until(async () => await db.email.count({ where: { ownerId: owner, status: 'sent' } }) === 1);
    await until(async () => await db.email.count({ where: { ownerId: owner, nextAttemptAt: { gt: new Date(Date.now() + 10000) } } }) === 3, 30000);
    const rows = await db.email.findMany({ where: { ownerId: owner }, include: { queueIntent: true } });
    expect(rows.filter((email) => email.status === 'scheduled')).toHaveLength(3); expect(rows.reduce((sum,email)=>sum+email.attemptCount,0)).toBe(1);
    const deferredJobs = await queue.getJobs(['delayed']); expect(deferredJobs.every(job => job.attemptsMade === 0)).toBe(true);
    expect(events.length).toBeGreaterThan(0); expect(events.every((event) => event === 'campaign_hourly')).toBe(true);
    expect(await db.emailIndexOutbox.count({ where: { userId: owner } })).toBeGreaterThan(4);
  }, 120000);
  it('repairs a partial deferral write/move failure without losing its database next time', async () => {
    const result = await plan(); const when = Date.now() + 60000;
    const { persistDeferral } = await import('../src/services/deferral.js');
    await persistDeferral(db, result.emails[0].id, when, 'global_hourly'); // Simulate crash before queue move/creation.
    await enqueueAll(); const job = await queue.getJob(result.emails[0].bullmqJobId);
    expect(job).toBeDefined(); expect(job!.timestamp + job!.delay).toBeGreaterThanOrEqual(when - 50);
    expect((await db.email.findUniqueOrThrow({ where: { id: result.emails[0].id } })).attemptCount).toBe(0);
  });
  it('settles known abandoned grants conservatively after recovery', async () => {
    const result = await plan(); await sleep(1100); const token = await states.claimEmail(db, result.emails[0].id, 'abandoned', 1); const rate = controller();
    await db.deliveryAttempt.update({ where: { id: token! }, data: { quotaPending: true, quotaNamespace: namespace } }); await rate.reserve(request({ token: token!, campaignId: result.id, senderLimit: 1 }));
    await sleep(20); await states.recoverExpiredClaims(db); await gates.repairSendingState(db, rate);
    expect((await db.deliveryAttempt.findUniqueOrThrow({ where: { id: token! } })).quotaPending).toBe(false);
    expect((await rate.check(request({ senderLimit: 1 }))).reason).toBe('sender_hourly');
  });
  it('secures separate account configuration, transport selection, ownership and API redaction', async () => {
    const other = await addSender('account-b');
    await expect(senderService.configureSenderSmtp('wrong-owner', sender, { username:'x', password:'x' })).rejects.toMatchObject({ statusCode: 404 });
    const stored = await db.sender.findUniqueOrThrow({ where: { id: sender } }); expect(stored.encryptedSmtpConfig).not.toContain('account-a');
    const publicList = await senderService.listSenders(owner); expect(JSON.stringify(publicList)).not.toContain('encrypted'); expect(JSON.stringify(publicList)).not.toContain('password');
    await plan(sender); await plan(other); await enqueueAll(); worker();
    await until(async () => await db.email.count({ where: { ownerId: owner, status: 'sent' } }) === 2);
    expect(new Set(observations.map((row)=>row.sender))).toEqual(new Set(['account-a','account-b']));
    const { emailRouter } = await import('../src/routes/emails.js'); const { senderRouter } = await import('../src/routes/senders.js');
    const app = express(); app.use(express.json()); app.use((req,_res,next)=>{ req.user = { id: owner } as never; next(); }); app.use('/emails',emailRouter); app.use('/senders',senderRouter);
    const server = createServer(app); await new Promise<void>((resolve)=>server.listen(0,'127.0.0.1',resolve));
    try { const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`; for (const path of ['/senders','/emails/sent']) { const body=await (await fetch(base+path)).text(); expect(body).not.toContain('encryptedSmtpConfig'); expect(body).not.toContain('password'); expect(body).not.toContain(stored.encryptedSmtpConfig!); } }
    finally { await new Promise<void>((resolve)=>server.close(()=>resolve())); }
  });
  it('fails invalid account material before granting quota or invoking SMTP', async () => {
    await db.sender.update({ where:{id:sender}, data:{encryptedSmtpConfig:'corrupted'} }); await plan(); await enqueueAll(); worker();
    await until(async()=>await db.email.count({where:{ownerId:owner,status:'failed'}})===1);
    expect(deliver).not.toHaveBeenCalled(); expect((await db.email.findFirstOrThrow({where:{ownerId:owner}})).attemptCount).toBe(0);
  });
  it('records rejected SMTP authentication definitively and charges the attempted permit once', async () => {
    await plan(); await enqueueAll(); const rejected = vi.fn(async () => { throw { code: 'EAUTH', command: 'AUTH', responseCode: 535 }; });
    worker({ deliver: rejected });
    await until(async () => await db.email.count({ where: { ownerId: owner, status: 'failed' } }) === 1);
    const email = await db.email.findFirstOrThrow({ where: { ownerId: owner } });
    expect(email.attemptCount).toBe(1); expect(rejected).toHaveBeenCalledTimes(1);
  });
  it('charges a fresh production-policy permit for each safe SMTP retry', async () => {
    await db.sender.update({ where: { id: sender }, data: { maxEmailsPerHour: 2 } });
    await plan(); await enqueueAll(); let attempts = 0;
    const { DeliveryFailure } = await import('../src/services/deliveryErrors.js');
    worker({ backoffMs: 100, deliver: async (message, account) => { if (++attempts === 1) throw new DeliveryFailure('retryable', 'TEST_SMTP_450'); return deliver(message, account); } });
    await until(async () => await db.email.count({ where: { ownerId: owner, status: 'sent' } }) === 1);
    expect(attempts).toBe(2); expect((await db.email.findFirstOrThrow({ where: { ownerId: owner } })).attemptCount).toBe(2);
    expect((await controller().check(request({ senderLimit: 2 }))).reason).toBe('sender_hourly');
  });
  it('repairs proven completed gates but retains uncertain in-flight gates after a real worker crash', async () => {
    await plan(); await enqueueAll(); const first=await child('rate-limited-crash'); await until(async()=>first.events.some(event=>event.event==='smtp'));
    first.instance.kill('SIGKILL'); await until(async()=>first.instance.signalCode!==null||first.instance.exitCode!==null);
    await db.email.updateMany({where:{ownerId:owner,status:'processing'},data:{claimExpiresAt:new Date(0)}}); await states.recoverExpiredClaims(db); await gates.repairSendingState(db,controller());
    expect((await db.sender.findUniqueOrThrow({where:{id:sender}})).smtpGateToken).not.toBeNull();
    const next=await plan(); await enqueueAll(); const replacement=await child();
    await until(async()=>(await db.email.findUniqueOrThrow({where:{id:next.emails[0].id}})).nextAttemptAt);
    expect(replacement.events.filter(event=>event.event==='smtp')).toHaveLength(0);
    expect((await controller().check(request({senderLimit:1}))).allowed).toBe(false);
    await closeChild(replacement.instance);
  },120000);
  it('persists cooldown across actual worker processes and Redis restarts', async()=>{
    await db.sender.update({where:{id:sender},data:{minDelayMs:10000}}); const firstPlan=await plan(); await enqueueAll(); const first=await child();
    await until(async()=>await db.email.count({where:{ownerId:owner,status:'sent'}})===1); await closeChild(first.instance);
    const secondPlan=await plan(); await enqueueAll(); docker('restart'); await until(async()=>await redis.ping()==='PONG'); const second=await child();
    await until(async()=>await db.email.count({where:{ownerId:owner,status:'sent'}})===2,30000);
    const starts=[...first.events,...second.events].filter(event=>event.event==='smtp_start').map(event=>event.startedAt!).sort((a,b)=>a-b);
    expect(starts).toHaveLength(2); expect(starts[1]-starts[0]).toBeGreaterThanOrEqual(10000); expect(firstPlan.id).not.toBe(secondPlan.id); await closeChild(second.instance);
  },120000);
  it('accounts for 1,000 emails with four worker processes under real one-hour limits',async()=>{
    const ids=[sender,await addSender('account-b',8,30),await addSender('account-c',8,30),await addSender('account-d',8,30)]; await db.sender.update({where:{id:sender},data:{maxEmailsPerHour:8,minDelayMs:30}});
    const plans=[]; for(const id of ids) plans.push(await plan(id,250,8));
    await db.emailQueueOutbox.updateMany({where:{email:{ownerId:owner}},data:{nextCheckAt:new Date(0)}}); // Common ready-time backlog, interleaved by deterministic email-ID ordering.
    await enqueueAll();
    const beforeJobs=await queue.getJobs(['delayed','waiting'],0,1100); expect(beforeJobs).toHaveLength(1000);
    const startup=performance.now(); const processes=[]; for(let i=0;i<4;i++) processes.push(await child('rate-limited-load',{WORKER_CONCURRENCY:'4',MAX_EMAILS_PER_HOUR_GLOBAL:'20'}));
    const started=performance.now(); let peakActiveJobs=0; let sampling=false;
    const sampler=setInterval(()=>{ if(sampling) return; sampling=true; void queue.getActiveCount().then(count=>{peakActiveJobs=Math.max(peakActiveJobs,count);}).catch(()=>undefined).finally(()=>{sampling=false;}); },100); loadSampler=sampler; sampler.unref();
    for (const process of processes) process.instance.send('begin');
    await until(async()=>await db.email.count({where:{ownerId:owner,status:'sent'}})===20,120000);
    await until(async()=>await db.email.count({where:{ownerId:owner,status:'scheduled',nextAttemptAt:{gt:new Date(Date.now()+10000)}}})===980,180000);
    clearInterval(sampler);
    for(const process of processes) await closeChild(process.instance);
    const durationMs=Math.round(performance.now()-started); const rows=await db.email.findMany({where:{ownerId:owner}}); const events=processes.flatMap(process=>process.events); const starts=events.filter(event=>event.event==='smtp_start'); const successes=events.filter(event=>event.event==='smtp');
    const duplicates=starts.length-new Set(starts.map(event=>event.to)).size; let senderViolations=0; let minInterval=Infinity;
    for(const identity of ['account-a','account-b','account-c','account-d']) { const times=starts.filter(event=>event.sender===identity).map(event=>event.startedAt!).sort((a,b)=>a-b); if(times.length>8) senderViolations++; for(let i=1;i<times.length;i++) minInterval=Math.min(minInterval,times[i]-times[i-1]); }
    const sweep=[...events.filter(event=>event.event==='smtp_start').map(event=>({time:event.startedAt!,delta:1})),...events.filter(event=>event.event==='smtp').map(event=>({time:event.finishedAt!,delta:-1}))].sort((a,b)=>a.time-b.time||a.delta-b.delta); let current=0; let observedPeak=0; for(const event of sweep){current+=event.delta;observedPeak=Math.max(observedPeak,current);}
    const counts={scheduled:rows.length,jobs:(await queue.getJobs(['delayed','waiting','active','completed','failed'],0,1100)).length,attempts:starts.length,accepted:successes.length,deferred:rows.filter(row=>row.status==='scheduled'&&row.nextAttemptAt).length,failed:rows.filter(row=>row.status==='failed').length,uncertain:rows.filter(row=>row.status==='uncertain').length,duplicates,senderViolations,globalViolations:starts.length>20?1:0,minIntervalMs:Number.isFinite(minInterval)?minInterval:null,durationMs,startupMs:Math.round(started-startup),peakWorkerConcurrency:peakActiveJobs,peakObservedConcurrency:observedPeak,workersWithSubmissions:processes.filter(process=>process.events.some(event=>event.event==='smtp_start')).length,accounted:rows.filter(row=>row.status==='sent'||(row.status==='scheduled'&&row.nextAttemptAt)).length};
    console.log('RATE_LIMIT_LOAD_EVIDENCE',JSON.stringify(counts)); expect(counts).toMatchObject({scheduled:1000,jobs:1000,attempts:20,accepted:20,deferred:980,failed:0,uncertain:0,duplicates:0,senderViolations:0,globalViolations:0,accounted:1000}); expect(minInterval).toBeGreaterThanOrEqual(30); expect(counts.workersWithSubmissions).toBeGreaterThanOrEqual(2);
  },600000);
});
