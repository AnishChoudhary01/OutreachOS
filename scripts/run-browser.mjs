import { readFileSync, mkdirSync } from 'node:fs';
import { spawn, fork, spawnSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { assertIntegrationEnvironment } from '../apps/backend/src/config/integrationGuard.ts';
const isolated = parse(readFileSync('.env.integration'));
const tag = randomUUID(); const adminEmail = `queue-admin-${tag}@example.test`;
Object.assign(process.env, isolated, { NODE_ENV: 'test', INTEGRATION_RUN_AUTHORIZED: 'true', BROWSER_TEST_AUTHORIZED: 'true',
  QUEUE_NAME: `outreachos-integration-browser-${tag}`, RATE_LIMIT_NAMESPACE: `outreachos-integration-browser-${tag}`, ELASTICSEARCH_INDEX: `outreachos-integration-browser-${tag}`,
  SMTP_ENCRYPTION_KEY: randomUUID() + randomUUID(), TOKEN_ENCRYPTION_KEY: randomUUID() + randomUUID(), BULL_BOARD_ADMIN_EMAILS: adminEmail,
  FRONTEND_ORIGIN: 'http://127.0.0.1:5174', VITE_API_URL: 'http://127.0.0.1:4100', PORT: '4100', DELIVERY_LEASE_MS: '10000',
});
const browserDatabase = new URL(process.env.DATABASE_URL); browserDatabase.searchParams.set('connection_limit', '4'); process.env.DATABASE_URL = browserDatabase.toString();
assertIntegrationEnvironment(process.env);
const { prisma } = await import('../apps/backend/src/db.ts');
const { hashToken } = await import('../apps/backend/src/services/crypto.ts');
const { scheduleEmails } = await import('../apps/backend/src/services/scheduling.ts');
const { emailQueue } = await import('../apps/backend/src/queues/emailQueue.ts');
const { closeRedisConnections } = await import('../apps/backend/src/queues/redis.ts');
const { elastic, assertTestIndex } = await import('../apps/backend/src/services/search.ts');
const users = []; let backend; let frontend; let exitCode = 1;
const browserOutput = fileURLToPath(new URL('../artifacts/browser-verification/current/frontend/', import.meta.url));
const waitExit = (child) => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); });
try {
  mkdirSync('artifacts/browser-verification/current', { recursive: true });
  const owner = await prisma.user.create({ data: { name: 'Oliver Brown', email: `oliver-${tag.slice(0,8)}@example.test` } }); users.push(owner.id);
  const admin = await prisma.user.create({ data: { name: 'Queue administrator', email: adminEmail } }); users.push(admin.id);
  const raw = randomBytes(32).toString('base64url'); const adminRaw = randomBytes(32).toString('base64url');
  await prisma.session.createMany({ data: [{ userId: owner.id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now()+3600000) }, { userId: admin.id, tokenHash: hashToken(adminRaw), expiresAt: new Date(Date.now()+3600000) }] });
  const sender = await prisma.sender.create({ data: { ownerId: owner.id, name: 'Oliver Brown', email: `oliver-sender-${tag.slice(0,8)}@example.test`, maxEmailsPerHour: 50 } });
  const input = { ownerId: owner.id, senderId: sender.id, recipients: Array.from({length:22},(_,i)=>`contact-${String(i).padStart(2,'0')}@example.test`), subject: 'Meeting follow-up', body: 'Hi there, just wanted to follow up on our meeting. Let me know what works for you.', startTime: new Date(Date.now()+3600000), delayBetweenEmailsMs: 2000, maxEmailsPerHour: 50, idempotencyKey: tag };
  const planned = await scheduleEmails(input);
  await prisma.email.update({ where: { id: planned.emails[0].id }, data: { nextAttemptAt: new Date(Date.now()+7200000), lastError: 'Deferred by sender hourly limit' } });
  const history = await scheduleEmails({ ...input, recipients: ['sarah@example.test','support@example.test','review@example.test'], subject: 'Re: Project update', idempotencyKey: randomUUID() });
  const statuses = ['sent','failed','uncertain'];
  for(let i=0;i<3;i++) await prisma.email.update({ where: { id: history.emails[i].id }, data: { status: statuses[i], scheduledTime: new Date(Date.now()-7200000), sentTime: i===0 ? new Date(Date.now()-3600000) : null } });
  await prisma.emailIndexOutbox.createMany({ data: [...planned.emails,...history.emails].map((e)=>({userId:owner.id,emailId:e.id})) });
  Object.assign(process.env,{ BROWSER_SESSION_TOKEN: raw, BROWSER_ADMIN_TOKEN: adminRaw, BROWSER_OWNER_ID: owner.id, BROWSER_ADMIN_OWNER_ID: admin.id, BROWSER_SENDER_ID: sender.id, BROWSER_SEEDED_EMAIL: planned.emails[0].id });
  backend = fork('apps/backend/tests/fixtures/browserServer.ts', { execArgv:['--import','tsx'], env:process.env, stdio:['ignore','pipe','pipe','ipc'] });
  backend.stdout.on('data',()=>{});
  backend.stderr.on('data',(chunk)=>{ for(const line of chunk.toString().split(/\r?\n/)) if(/^API failure code: [A-Za-z0-9_]+$/.test(line)) process.stderr.write(line+'\n'); });
  await new Promise((resolve,reject)=>{ const timer=setTimeout(()=>reject(new Error('Isolated browser API startup timed out')),30000); backend.once('message',()=>{clearTimeout(timer);resolve();}); backend.once('exit',()=>{clearTimeout(timer);reject(new Error('Isolated browser API did not start'));}); });
  // Keep the isolated API URL out of the running application's production bundle.
  const built = spawnSync(process.execPath, ['--input-type=module', '-e', "import { build } from 'vite'; await build({ configFile: 'apps/frontend/vite.config.ts', build: { outDir: process.env.BROWSER_BUILD_DIR } });"], { env: { ...process.env, NODE_ENV: 'production', BROWSER_BUILD_DIR: browserOutput }, stdio: 'pipe' });
  if (built.status !== 0) throw new Error('Isolated browser production build failed');
  frontend = spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','apps/frontend/vite.config.ts','--outDir',browserOutput,'--host','127.0.0.1','--port','5174','--strictPort'],{env:process.env,stdio:['ignore','pipe','pipe']});
  frontend.stdout.on('data',()=>{}); frontend.stderr.on('data',()=>{});
  let ready=false; for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:5174')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,100));} if(!ready)throw new Error('Isolated browser frontend did not start');
  const test = spawn(process.execPath,['node_modules/@playwright/test/cli.js','test',...process.argv.slice(2)],{env:process.env,stdio:'inherit'});
  exitCode=await new Promise((resolve)=>test.once('exit',(code)=>resolve(code??1)));
} finally {
  frontend?.kill(); if(backend?.exitCode===null){ backend.send('close'); await Promise.race([waitExit(backend),new Promise(r=>setTimeout(r,20000))]); if(backend.exitCode===null){backend.kill();await waitExit(backend);} }
  await emailQueue.obliterate({force:true}); await emailQueue.close();
  await prisma.slackNotificationOutbox.deleteMany({where:{ownerId:{in:users}}}); await prisma.user.deleteMany({where:{id:{in:users}}});
  assertTestIndex(process.env.ELASTICSEARCH_INDEX); if(await elastic.indices.exists({index:process.env.ELASTICSEARCH_INDEX})) await elastic.indices.delete({index:process.env.ELASTICSEARCH_INDEX});
  await closeRedisConnections(); await elastic.close(); await prisma.$disconnect();
}
process.exitCode=exitCode;
