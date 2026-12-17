import { readFileSync } from 'node:fs';
import { setupDatabaseAccount } from './setup-database.mjs';
console.log('Setup: database runtime grants');
await setupDatabaseAccount();
console.log('Setup: search role and account');
const rootPassword = readFileSync('/run/secrets/elasticsearch_password', 'utf8').replace(/\r?\n$/, '');
const base = 'http://elasticsearch:9200';
async function put(path, data) {
  const response = await fetch(base + path, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from('elastic:' + rootPassword).toString('base64') }, body: JSON.stringify(data), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Object.assign(new Error('Search bootstrap failed'), { code: `SEARCH_BOOTSTRAP_HTTP_${response.status}` });
}
const index = process.env.ELASTICSEARCH_INDEX;
if (!/^[a-z0-9][a-z0-9_-]+$/.test(index || '')) throw new Error('Invalid index');
await put('/_security/role/outreachos_app', { cluster: ['monitor'], indices: [{ names: [index], privileges: ['read', 'write', 'create_index', 'manage'] }] });
await put('/_security/user/outreachos_app', { password: process.env.ELASTICSEARCH_PASSWORD, roles: ['outreachos_app'] });
const { ensureEmailIndex, elastic } = await import('../dist/apps/backend/src/services/search.js');
const { prisma } = await import('../dist/apps/backend/src/db.js');
try {
  console.log('Setup: index mapping and settings');
  await ensureEmailIndex(); await elastic.indices.putSettings({ index, settings: { number_of_replicas: 0 } });
  if(process.env.DEPLOYMENT_KIND==='recovery'){
    console.log('Setup: recovery search rebuild intents');
    let cursor;
    while(true){const rows=await prisma.email.findMany({where:cursor?{id:{gt:cursor}}:{},select:{id:true,ownerId:true},orderBy:{id:'asc'},take:250});if(!rows.length)break;
      await prisma.emailIndexOutbox.createMany({data:rows.map(e=>({emailId:e.id,userId:e.ownerId}))});cursor=rows.at(-1).id;}
  }
}
finally { await elastic.close(); await prisma.$disconnect(); }
console.log('Authenticated search account and single-node index prepared');
