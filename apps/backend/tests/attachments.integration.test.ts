import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
import { DeliveryFailure } from '../src/services/deliveryErrors.js';

describe.skipIf(process.env.RUN_INTEGRATION_TESTS !== 'true')('Persistent owned email attachments', () => {
  let db: typeof import('../src/db.js').prisma;
  let queue: typeof import('../src/queues/emailQueue.js').emailQueue;
  let schedule: typeof import('../src/services/scheduling.js').scheduleEmails;
  let startWorker: typeof import('../src/workers/emailWorker.js').startWorker;
  let server: Server; let base: string; let owner: string; let sender: string; let cookie: string;
  let workers: ReturnType<typeof startWorker>[] = []; let owners: string[] = [];
  const until = async (check: () => Promise<unknown>) => {
    const end = Date.now() + 15000;
    while (Date.now() < end) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); }
    throw new Error('Attachment condition timed out');
  };
  const headers = () => ({ cookie, origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' });
  const input = (attachmentIds: string[]) => ({ ownerId: owner, senderId: sender, recipients: ['attachment@example.test'], subject: 'Isolated attachment verification', body: 'No external SMTP', startTime: new Date(Date.now()+300), delayBetweenEmailsMs: 0, maxEmailsPerHour: 100, idempotencyKey: randomUUID(), attachmentIds });
  const upload = async (name = 'notes.txt', data = Buffer.from('Persistent test attachment')) => {
    const res = await fetch(base+'/api/attachments', { method:'POST', headers:{...headers(),'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(name)}, body:new Uint8Array(data) });
    expect(res.status).toBe(201); const body = await res.json(); expect(Object.keys(body.attachment).sort()).toEqual(['contentType','createdAt','filename','id','size']); return body.attachment;
  };
  beforeAll(async () => {
    assertIntegrationEnvironment(process.env);
    ({ prisma: db } = await import('../src/db.js')); ({ emailQueue: queue } = await import('../src/queues/emailQueue.js'));
    ({ scheduleEmails: schedule } = await import('../src/services/scheduling.js')); ({ startWorker } = await import('../src/workers/emailWorker.js'));
    await queue.waitUntilReady(); const { app } = await import('../src/app.js'); server=createServer(app);
    await new Promise<void>((r)=>server.listen(0,'127.0.0.1',r)); base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  });
  beforeEach(async () => {
    const user = await db.user.create({data:{email:randomUUID()+'@attachments.test',name:'Attachment test'}}); owner=user.id; owners.push(owner);
    sender=(await db.sender.create({data:{ownerId:owner,email:randomUUID()+'@attachments.test',name:'Controlled sender'}})).id;
    const raw=randomUUID(); const {hashToken}=await import('../src/services/crypto.js');
    await db.session.create({data:{userId:owner,tokenHash:hashToken(raw),expiresAt:new Date(Date.now()+600000)}}); cookie='outreachos_session='+raw;
  });
  afterEach(async () => {
    for (const worker of workers) await worker.close(); workers=[];
    await queue.obliterate({force:true});
    await db.schedule.deleteMany({where:{ownerId:{in:owners}}});
    await db.user.deleteMany({where:{id:{in:owners.splice(0)}}});
  });
  afterAll(async () => {
    await new Promise<void>((r)=>server.close(()=>r())); await queue.close();
    await (await import('../src/queues/redis.js')).closeRedisConnections();
    await (await import('../src/services/search.js')).elastic.close(); await db.$disconnect();
  });
  it('requires sessions, rejects foreign ownership and does not expose bytes in metadata', async () => {
    expect((await fetch(base+'/api/attachments',{method:'POST'})).status).toBe(401);
    const a=await upload(); const bytes=await fetch(base+'/api/attachments/'+a.id,{headers:headers()});
    expect(await bytes.text()).toBe('Persistent test attachment'); expect(bytes.headers.get('content-disposition')).toContain('attachment;'); expect(bytes.headers.get('x-content-type-options')).toBe('nosniff');
    const other=await db.user.create({data:{email:randomUUID()+'@attachments.test',name:'Other owner'}}); owners.push(other.id);
    const {uploadAttachment}=await import('../src/services/attachments.js'); const foreign=await uploadAttachment(other.id,'other.txt',Buffer.from('Other'));
    for(const suffix of ['', '/metadata']) expect((await fetch(base+'/api/attachments/'+foreign.id+suffix,{headers:headers()})).status).toBe(404);
    expect((await fetch(base+'/api/attachments/'+foreign.id,{method:'DELETE',headers:headers()})).status).toBe(404);
    await expect(schedule(input([foreign.id]))).rejects.toMatchObject({statusCode:404});
  });
  it('rejects invalid bytes, expired uploads and count/aggregate limits atomically', async () => {
    const bad=await fetch(base+'/api/attachments',{method:'POST',headers:{...headers(),'Content-Type':'application/octet-stream','X-Filename':'fake.png'},body:'fake'}); expect(bad.status).toBe(415);
    const a=await upload(); await db.attachment.update({where:{id:a.id},data:{createdAt:new Date(0)}});
    await expect(schedule(input([a.id]))).rejects.toMatchObject({statusCode:400});
    await expect(schedule(input(Array.from({length:6},()=>randomUUID())))).rejects.toMatchObject({statusCode:400});
    const ids=[]; for(let i=0;i<3;i++) ids.push((await upload('large.txt',Buffer.alloc(4*1024*1024,97))).id);
    await expect(schedule(input(ids))).rejects.toMatchObject({statusCode:413});
    expect(await db.schedule.count({where:{ownerId:owner}})).toBe(0);
  });
  it('binds immutable files to the campaign fingerprint and protects them from deletion', async () => {
    const a=await upload(); const request=input([a.id]); const first=await schedule(request);
    expect(first.created).toBe(true); expect((await schedule(request)).created).toBe(false);
    const b=await upload('different.txt',Buffer.from('different'));
    await expect(schedule({...request,attachmentIds:[b.id]})).rejects.toMatchObject({statusCode:409});
    expect((await fetch(base+'/api/attachments/'+a.id,{method:'DELETE',headers:headers()})).status).toBe(409);
    expect((await fetch(base+'/api/attachments/'+b.id,{method:'DELETE',headers:headers()})).status).toBe(204);
    const detail=await (await fetch(base+'/api/emails/'+first.emails[0].id,{headers:headers()})).json();
    expect(detail.attachments).toHaveLength(1); expect(detail.attachments[0]).not.toHaveProperty('data');
  });
  it('reloads durable attachment bytes after a pre-acceptance retry and worker restart, without resending completed jobs', async () => {
    const a=await upload(); const planned=await schedule(input([a.id])); const id=planned.emails[0].id;
    const received: string[]=[];
    const deliver=vi.fn(async (message: import('../src/services/mailer.js').EmailMessage) => {
      received.push(message.attachments![0].content.toString());
      if(received.length===1) throw new DeliveryFailure('retryable','SMTP_451');
      return {messageId:'<attachment-controlled@test>'};
    });
    const options={deliver,reserve:async()=>({allowed:true,retryAt:Date.now()}),notify:async()=>undefined,backoffMs:2000};
    const worker=startWorker(options); workers.push(worker);
    await (await import('../src/services/queueOutbox.js')).createReconciler()();
    await until(async()=> (await db.email.findUniqueOrThrow({where:{id}})).status==='retry_wait');
    await worker.close(); workers=[]; workers.push(startWorker(options));
    await until(async()=> (await db.email.findUniqueOrThrow({where:{id}})).status==='sent');
    const job=await queue.getJob(planned.emails[0].bullmqJobId); await until(async()=> (await job!.getState())==='completed');
    expect(received).toEqual(['Persistent test attachment','Persistent test attachment']);
    await (await import('../src/workers/emailWorker.js')).createEmailProcessor(options)(job!);
    expect(deliver).toHaveBeenCalledTimes(2);
    expect((await db.email.findUniqueOrThrow({where:{id}})).attemptCount).toBe(2);
  });
  it('fails before SMTP when stored file integrity is invalid', async () => {
    const a=await upload(); const planned=await schedule(input([a.id]));
    await db.attachment.update({where:{id:a.id},data:{sha256:'corrupted-test-hash'}});
    const deliver=vi.fn(async()=>({messageId:'should-not-send'}));
    workers.push(startWorker({deliver,reserve:async()=>({allowed:true,retryAt:Date.now()}),notify:async()=>undefined}));
    await (await import('../src/services/queueOutbox.js')).createReconciler()();
    await until(async()=> (await db.email.findUniqueOrThrow({where:{id:planned.emails[0].id}})).status==='failed');
    expect(deliver).not.toHaveBeenCalled();
    expect(await db.email.findUniqueOrThrow({where:{id:planned.emails[0].id}})).toMatchObject({attemptCount:0,lastError:'ATTACHMENT_UNAVAILABLE'});
  });
  it.each([
    { error: { code: 'P2024', message: 'private database connection details' }, code: 'P2024' },
    { error: { name: 'PrismaClientValidationError', message: 'private query values' }, code: 'PRISMA_VALIDATION' },
    { error: { code: 'private-secret', message: 'private SMTP credentials' }, code: 'UNKNOWN_COMMIT_FAILURE' },
  ])('preserves accepted attachment evidence and prohibits resend on $code', async ({ error, code }) => {
    const a=await upload(); const planned=await schedule(input([a.id])); const id=planned.emails[0].id;
    const { finishAttempt }=await import('../src/services/deliveryState.js');
    const deliver=vi.fn(async()=>({messageId:'<accepted-attachment@test>',previewUrl:'https://ethereal.email/message/controlled-private-preview'}));
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>undefined);
    try {
      const options={deliver,leaseMs:10000,reserve:async()=>({allowed:true,retryAt:Date.now()}),notify:async()=>undefined,
        commit:async (...args: Parameters<typeof finishAttempt>)=>{if(args[3].status==='sent')throw error;return finishAttempt(...args);}};
      workers.push(startWorker(options));
      await (await import('../src/services/queueOutbox.js')).createReconciler()();
      await until(async()=> (await db.email.findUniqueOrThrow({where:{id}})).status==='uncertain');
      const job=await queue.getJob(planned.emails[0].bullmqJobId);
      await until(async()=> (await job!.getState())==='failed');
      const record=await db.email.findUniqueOrThrow({where:{id},include:{deliveryAttempts:true}});
      expect(record).toMatchObject({status:'uncertain',sentTime:null,attemptCount:1,messageId:'<accepted-attachment@test>',previewUrl:'https://ethereal.email/message/controlled-private-preview',lastError:'SMTP_ACCEPTED_DATABASE_COMMIT_UNKNOWN'});
      expect(record.deliveryAttempts).toHaveLength(1);
      await expect((await import('../src/workers/emailWorker.js')).createEmailProcessor(options)(job!)).rejects.toThrow('automatic send prohibited');
      expect(deliver).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith('SMTP acceptance persistence failed',{emailId:id,code});
      expect(JSON.stringify(warn.mock.calls)).not.toContain('private');
    } finally { warn.mockRestore(); }
  });
});
