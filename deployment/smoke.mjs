import assert from 'node:assert/strict';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';

const project=process.env.DEPLOYMENT_PROJECT||'';
const validation=process.env.DEPLOYMENT_KIND==='validation'&&/^outreachos-production-validation-[a-z0-9-]+$/.test(project)&&/^outreachos_production_validation_[a-z0-9_]+$/.test(process.env.POSTGRES_DB||'');
const recovery=process.env.DEPLOYMENT_KIND==='recovery'&&/^outreachos-recovery-[a-z0-9-]+$/.test(project);
if(!validation&&!recovery)throw new Error('Production smoke fixtures are restricted to isolated validation/recovery projects');
// Keep this guard ahead of application imports: constructing a BullMQ Queue
// can initialize Redis metadata even before a test makes its first request.
const [{prisma},{emailQueue},{closeRedisConnections,producerRedis},{elastic},{hashToken}]=await Promise.all([
  import('../dist/apps/backend/src/db.js'),import('../dist/apps/backend/src/queues/emailQueue.js'),import('../dist/apps/backend/src/queues/redis.js'),import('../dist/apps/backend/src/services/search.js'),import('../dist/apps/backend/src/services/crypto.js'),
]);
const marker='Production packaging smoke';
try {
  const [role]=await prisma.$queryRaw`SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname=current_user`;
  assert.equal(role.rolsuper,false);assert.equal(role.rolcreatedb,false);assert.equal(role.rolcreaterole,false);
  if(recovery){
    const id=await producerRedis.get('outreachos-production-smoke-email');assert.ok(id);
    const emails=await prisma.email.findMany({where:{id,subject:marker},include:{schedule:{include:{attachments:{include:{attachment:true}}}}}});
    assert.equal(emails.length,1);assert.equal(emails[0].attemptCount,0);assert.equal(emails[0].status,'scheduled');
    assert.equal(Buffer.from(emails[0].schedule.attachments[0].attachment.data).toString(),'Persistent production smoke attachment');
    assert.equal(await producerRedis.get('outreachos-production-smoke-backup'),'restore-preserved');
    const {processIndexOutbox}=await import('../dist/apps/backend/src/services/search.js');
    for(let i=0;i<10;i++)if(!await processIndexOutbox())break;
    await elastic.indices.refresh({index:process.env.ELASTICSEARCH_INDEX});
    const document=await elastic.get({index:process.env.ELASTICSEARCH_INDEX,id});
    assert.equal(document._source.status,'scheduled');
    assert.equal(document._source.ownerId,emails[0].ownerId);
    console.log('Recovery verified: DB record, attachment bytes, Redis key and rebuilt search document preserved; zero SMTP attempts.');
  }else{
    const origin=new URL(process.env.FRONTEND_ORIGIN);const ca=readFileSync('/tmp/validation-ca.crt');
    const raw=randomBytes(32).toString('base64url');const user=await prisma.user.create({data:{email:randomUUID()+'@production-smoke.test',name:'Isolated production smoke'}});
    const sender=await prisma.sender.create({data:{ownerId:user.id,email:randomUUID()+'@production-smoke.test',name:'SMTP disabled fixture'}});
    await prisma.session.create({data:{userId:user.id,tokenHash:hashToken(raw),expiresAt:new Date(Date.now()+3600000)}});
    async function request(path,{method='GET',body,cookie=true,requestOrigin=origin.origin,headers={}}={}){
      const data=body===undefined?undefined:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
      return new Promise((resolve,reject)=>{const req=https.request({hostname:'frontend',port:443,servername:origin.hostname,path,method,ca,headers:{Host:origin.host,Origin:requestOrigin,...(cookie?{Cookie:'outreachos_session='+raw}:{}),...(data?{'Content-Type':'application/json','Content-Length':String(data.length)}:{}),...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});req.setTimeout(15000,()=>req.destroy(new Error('Smoke request timeout')));req.on('error',reject);req.end(data);});
    }
    assert.equal((await request('/login',{cookie:false})).status,200);
    assert.equal((await request('/api/health',{cookie:false})).status,200);
    assert.equal((await request('/api/auth/me',{cookie:false})).status,401);
    assert.equal((await request('/admin/queues',{cookie:false})).status,403);
    assert.equal((await request('/admin/queues')).status,403);
    assert.equal((await request('/api/auth/me')).status,200);
    const bytes=Buffer.from('Persistent production smoke attachment');
    const upload=await request('/api/attachments',{method:'POST',body:bytes,headers:{'Content-Type':'application/octet-stream','X-Filename':'production-smoke.txt'}});
    assert.equal(upload.status,201);const attachment=JSON.parse(upload.body).attachment;assert.ok(!('data' in attachment));
    const download=await request('/api/attachments/'+attachment.id);assert.deepEqual(download.body,bytes);assert.match(download.headers['content-disposition'],/^attachment;/);
    assert.equal((await request('/api/attachments/'+attachment.id,{cookie:false})).status,401);
    const payload={senderId:sender.id,recipients:['production-smoke@example.test'],subject:marker,body:'Isolated production container verification; external SMTP credentials absent.',startTime:new Date(Date.now()+3600000).toISOString(),delayBetweenEmailsMs:2000,maxEmailsPerHour:100,idempotencyKey:randomUUID(),attachmentIds:[attachment.id]};
    assert.equal((await request('/api/emails/schedule',{method:'POST',body:payload,requestOrigin:'https://untrusted.example.test'})).status,403);
    const scheduled=await request('/api/emails/schedule',{method:'POST',body:payload});assert.equal(scheduled.status,202);
    const result=JSON.parse(scheduled.body);const replay=await request('/api/emails/schedule',{method:'POST',body:payload});assert.equal(replay.status,200);assert.deepEqual(JSON.parse(replay.body).emailIds,result.emailIds);
    assert.equal(await prisma.email.count({where:{scheduleId:result.scheduleId}}),1);
    assert.equal((await request('/api/emails/schedule',{method:'POST',body:{...payload,body:'Conflicting payload'}})).status,409);
    const detail=await request('/api/emails/'+result.emailIds[0]);assert.equal(detail.status,200);assert.equal(JSON.parse(detail.body).attachments[0].filename,'production-smoke.txt');
    const end=Date.now()+30000;let indexed=false;let delayed=false;
    while(Date.now()<end){const email=await prisma.email.findUniqueOrThrow({where:{id:result.emailIds[0]}});const job=await emailQueue.getJob(email.bullmqJobId);delayed=await job?.getState()==='delayed';
      const search=await request('/api/search/emails?q=packaging%20smoke');indexed=search.status===200&&JSON.parse(search.body).items.some(e=>e.id===email.id);if(delayed&&indexed)break;await new Promise(r=>setTimeout(r,300));}
    assert.ok(indexed&&delayed);assert.equal(await prisma.deliveryAttempt.count({where:{emailId:result.emailIds[0]}}),0);
    await producerRedis.set('outreachos-production-smoke-backup','restore-preserved');
    await producerRedis.set('outreachos-production-smoke-email',result.emailIds[0]);
    assert.equal((await request('/api/auth/logout',{method:'POST'})).status,204);assert.equal((await request('/api/auth/me')).status,401);
    console.log('HTTPS production smoke passed: SPA, TLS trust, session/ownership, protected Bull Board, CSRF, attachment bytes, scheduling/idempotency, delayed BullMQ, real search indexing, logout; zero SMTP attempts.');
  }
} finally {await emailQueue.close();await closeRedisConnections();await elastic.close();await prisma.$disconnect();}
