import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { configuration, compose, root } from './manage.mjs';

const supplied=process.argv.indexOf('--env');
const directory=resolve(root,'artifacts/production-validation');mkdirSync(directory,{recursive:true,mode:0o700});
const envPath=supplied<0?join(directory,'production.env'):resolve(process.argv[supplied+1]);
if(!existsSync(envPath)){
  const id=randomBytes(4).toString('hex');let source=readFileSync(join(root,'deployment/production.env.example'),'utf8');
  const values={DEPLOYMENT_KIND:'validation',COMPOSE_PROJECT_NAME:'outreachos-production-validation-'+id,RELEASE_ID:'validation-'+id,SECRETS_DIR:join(dirname(envPath),'secrets').replaceAll('\\','/'),STATE_DIR:join(dirname(envPath),'operations').replaceAll('\\','/'),APP_DOMAIN:'localhost',PUBLIC_ORIGIN:'https://localhost:18443',ACME_EMAIL:'validation@example.test',HTTP_BIND:'127.0.0.1',HTTP_PORT:'18080',HTTPS_PORT:'18443',CADDY_TLS_DIRECTIVE:'tls internal',POSTGRES_DB:'outreachos_production_validation_'+id,QUEUE_NAME:'outreachos-production-validation-'+id,RATE_LIMIT_NAMESPACE:'outreachos-production-validation-'+id,ELASTICSEARCH_INDEX:'outreachos-production-validation-'+id};
  for(const[k,v]of Object.entries(values))source=source.replace(new RegExp('^'+k+'=.*$','m'),k+'='+v);writeFileSync(envPath,source,{mode:0o600});
}
const config=configuration(envPath);
if(config.env.DEPLOYMENT_KIND!=='validation')throw new Error('Production validation refuses non-isolated targets');
const hashes=()=>Object.fromEntries(['.env','.env.integration'].filter(p=>existsSync(join(root,p))).map(p=>[p,createHash('sha256').update(readFileSync(join(root,p))).digest('hex')]));
const before=hashes();const evidence={project:config.env.COMPOSE_PROJECT_NAME,checks:[],startedAt:new Date().toISOString()};
const invoke=(args)=>{const r=spawnSync(process.execPath,[join(root,'deployment/manage.mjs'),...args,'--env',envPath,'--execute'],{cwd:root,stdio:'inherit'});if(r.status!==0)throw new Error('Production validation management step failed');};
let recovery;
try{
  invoke(['prepare']);invoke(['validate']);
  if(!process.argv.includes('--skip-build'))invoke(['build']);
  const model=JSON.parse(compose(config,['config','--format','json'],{capture:true}));
  for(const[name,service]of Object.entries(model.services))if(name!=='frontend'&&service.ports?.length)throw new Error('Internal service port was published');
  if(model.networks.data.internal!==true||model.services.redis.mem_limit>268435456||model.services.elasticsearch.mem_limit>2147483648)throw new Error('Production resource/network contract failed');
  evidence.checks.push('Compose isolation, no data/API port exposure, and memory limits');
  invoke(['up']);invoke(['enable-worker','--pending-reviewed']);
  const ca=join(directory,'validation-ca.crt');compose(config,['cp','frontend:/data/caddy/pki/authorities/local/root.crt',ca]);
  compose(config,['run','--rm','-T','--no-deps','-v',ca.replaceAll('\\','/')+':/tmp/validation-ca.crt:ro','migrate','smoke']);
  evidence.checks.push('Real production HTTPS/CA, app/session/access controls, attachment persistence, scheduling/idempotency, queue/index, logout; no external SMTP');
  invoke(['backup']);
  const backupDir=join(config.env.STATE_DIR,'backups');const backupFiles=readdirSync(backupDir).filter(n=>n.endsWith('.enc')).sort();const backup=join(backupDir,backupFiles.at(-1));
  evidence.checks.push('Quiesced PostgreSQL + Redis + secrets backup, archive decode, authenticated encryption round trip');
  const originalRelease=config.env.RELEASE_ID;const nextRelease=originalRelease+'-update';
  for(const service of ['api','worker','migrate','frontend']){
    const r=spawnSync('docker',['tag',`outreachos-${service}:${originalRelease}`,`outreachos-${service}:${nextRelease}`],{stdio:'inherit'});if(r.status)throw new Error('Validation image alias failed');
  }
  const oldEnv=readFileSync(envPath,'utf8');writeFileSync(envPath,oldEnv.replace(/^RELEASE_ID=.*$/m,'RELEASE_ID='+nextRelease));
  try{invoke(['update']);invoke(['rollback','--release',originalRelease]);}finally{writeFileSync(envPath,oldEnv);}
  evidence.checks.push('Update and same-schema image rollback orchestration (identical binaries under isolated release tags)');
  // Free test RAM before starting another independent Elasticsearch for recovery.
  compose(config,['stop','-t','120']);
  const recoveryDir=join(directory,'recovery-'+randomBytes(4).toString('hex'));mkdirSync(recoveryDir,{recursive:true,mode:0o700});
  const recoveryId='outreachos-recovery-'+randomBytes(4).toString('hex');
  let recoveryEnv=oldEnv.replace(/^DEPLOYMENT_KIND=.*$/m,'DEPLOYMENT_KIND=recovery').replace(/^COMPOSE_PROJECT_NAME=.*$/m,'COMPOSE_PROJECT_NAME='+recoveryId).replace(/^SECRETS_DIR=.*$/m,'SECRETS_DIR='+join(recoveryDir,'secrets').replaceAll('\\','/')).replace(/^STATE_DIR=.*$/m,'STATE_DIR='+join(recoveryDir,'operations').replaceAll('\\','/'));
  // Full 1 GiB production heap is exercised above. Reduce only the second,
  // independent recovery cluster on memory-constrained Windows test hosts.
  if(process.platform==='win32')recoveryEnv=recoveryEnv.replace(/^ES_JAVA_OPTS=.*$/m,'ES_JAVA_OPTS=-Xms512m -Xmx512m');
  const recoveryPath=join(recoveryDir,'production.env');writeFileSync(recoveryPath,recoveryEnv,{mode:0o600});recovery=configuration(recoveryPath);
  const r=spawnSync(process.execPath,[join(root,'deployment/manage.mjs'),'restore','--env',recoveryPath,'--archive',backup,'--key-file',join(config.env.SECRETS_DIR,'backup_encryption_key'),'--execute'],{cwd:root,stdio:'inherit'});if(r.status)throw new Error('Isolated encrypted restore failed');
  compose(recovery,['run','--rm','-T','--no-deps','migrate','smoke']);
  evidence.checks.push('Fresh-project recovery preserved PostgreSQL attachment bytes, pending status and Redis state; API/worker stayed off');
  evidence.localEnvironmentsUnchanged=JSON.stringify(before)===JSON.stringify(hashes());if(!evidence.localEnvironmentsUnchanged)throw new Error('Original environment changed');
  evidence.passed=true;
}catch(error){evidence.passed=false;evidence.error=error.message;throw error;}
finally{
  if(recovery)try{compose(recovery,['stop','-t','120']);}catch{}
  try{compose(config,['stop','-t','120']);}catch{}
  evidence.finishedAt=new Date().toISOString();writeFileSync(join(directory,'evidence.json'),JSON.stringify(evidence,null,2));
  console.log('Isolated validation/recovery containers stopped; their volumes and encrypted backup retained. Original development services untouched.');
}
