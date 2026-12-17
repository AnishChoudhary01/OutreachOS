import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, chownSync, readdirSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { resolve, dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parseEnv as parse } from 'node:util';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const action = process.argv[2] || 'help';
export function option(name) { const i = process.argv.indexOf('--' + name); return i < 0 ? undefined : process.argv[i + 1]; }
const envPath = option('env');
const secretNames = ['postgres_password','postgres_app_password','redis_password','elasticsearch_password','elasticsearch_app_password','session_secret','smtp_encryption_key','token_encryption_key','google_client_secret','slack_client_secret','backup_encryption_key'];
export function secureFile(path, content) {
  writeFileSync(path, content, { mode: 0o600, flag: 'wx' });
  if (process.platform !== 'win32') { if (process.getuid() === 0) chownSync(path, 1000, 1000); chmodSync(path, 0o400); }
}
export function configuration(path) {
  if (!path) throw new Error('Pass --env /absolute/path/to/production.env');
  const absolute = resolve(path); const env = parse(readFileSync(absolute, 'utf8'));
  if (!/^outreachos-(production(?:-[a-z0-9-]+)?|recovery-[a-z0-9-]+)$/.test(env.COMPOSE_PROJECT_NAME || '')) throw new Error('Refusing a non-production-specific Compose project');
  if (!['production','validation','recovery'].includes(env.DEPLOYMENT_KIND)) throw new Error('Invalid deployment kind');
  if (env.DEPLOYMENT_KIND === 'validation' && (!/^outreachos-production-validation-[a-z0-9-]+$/.test(env.COMPOSE_PROJECT_NAME) || !/^outreachos_production_validation_[a-z0-9_]+$/.test(env.POSTGRES_DB || '') || env.HTTP_BIND !== '127.0.0.1')) throw new Error('Validation isolation guard failed');
  if (env.DEPLOYMENT_KIND === 'recovery' && !/^outreachos-recovery-[a-z0-9-]+$/.test(env.COMPOSE_PROJECT_NAME)) throw new Error('Recovery project guard failed');
  if (!/^[a-z0-9][a-z0-9.-]{0,79}$/.test(env.RELEASE_ID || '')) throw new Error('Invalid immutable release ID');
  if (!/^https:\/\//.test(env.PUBLIC_ORIGIN || '') || !/^[a-z0-9.-]+$/.test(env.APP_DOMAIN || '') || !env.SECRETS_DIR || !env.STATE_DIR) throw new Error('Invalid production hostname/origin/paths');
  const publicUrl=new URL(env.PUBLIC_ORIGIN);
  if(publicUrl.origin!==env.PUBLIC_ORIGIN||publicUrl.hostname!==env.APP_DOMAIN||publicUrl.username||publicUrl.password)throw new Error('Use an exact same-origin HTTPS hostname without path, credentials or query');
  if(env.DEPLOYMENT_KIND==='production'&&(/(^|\.)example\.(com|net|org)$|^localhost$/.test(env.APP_DOMAIN)||env.CADDY_TLS_DIRECTIVE))throw new Error('Production requires a real hostname and automatic publicly trusted TLS');
  env.SECRETS_DIR = resolve(dirname(absolute), env.SECRETS_DIR); env.STATE_DIR = resolve(dirname(absolute), env.STATE_DIR);
  return { path: absolute, env };
}
export function compose(config, args, options = {}) {
  // Pass only the specified deployment env, never inherit local application/AWS settings.
  const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(AWS_|COMPOSE_|POSTGRES_|REDIS_|ELASTIC|QUEUE_|RATE_LIMIT|NODE_ENV|GOOGLE_|SLACK_|SMTP_|SESSION_|TOKEN_|FRONTEND_|VITE_)/.test(key)));
  const result = spawnSync('docker', ['compose', '--env-file', config.path, '-f', join(root,'docker-compose.production.yml'), '--profile','operations','--profile','delivery', ...args], { cwd: root, env: { ...childEnv, ...config.env }, stdio: options.capture ? ['pipe','pipe','pipe'] : 'inherit', maxBuffer: 16*1024*1024, ...options });
  if (result.error || result.status !== 0) {
    let details=(result.stderr||'').toString()+(result.error?'\n'+result.error.message:'');
    if(existsSync(config.env.SECRETS_DIR))for(const name of readdirSync(config.env.SECRETS_DIR)){
      const secret=readFileSync(join(config.env.SECRETS_DIR,name),'utf8').replace(/\r?\n$/,'');if(secret)for(const value of [secret,encodeURIComponent(secret)])details=details.replaceAll(value,'[REDACTED]');
    }
    mkdirSync(config.env.STATE_DIR,{recursive:true,mode:0o700});writeFileSync(join(config.env.STATE_DIR,'private-operation-error.log'),details,{mode:0o600});
    throw new Error('Production Compose operation failed; redacted diagnostics saved in private operations directory');
  }
  return result.stdout;
}
export function schemaDigest() {
  const files=['prisma/schema.prisma',...readdirSync(join(root,'prisma/migrations')).filter(n=>existsSync(join(root,'prisma/migrations',n,'migration.sql'))).sort().map(n=>'prisma/migrations/'+n+'/migration.sql')];
  return createHash('sha256').update(files.map(f=>readFileSync(join(root,f))).join('\n')).digest('hex');
}
export function imageIds(config) {
  return Object.fromEntries(['api','worker','migrate','frontend'].map(service=>{
    const r=spawnSync('docker',['image','inspect',`outreachos-${service}:${config.env.RELEASE_ID}`,'--format','{{.Id}}'],{stdio:['ignore','pipe','pipe']});
    if(r.status!==0)throw new Error('Build/load all reviewed release images before deployment');return[service,r.stdout.toString().trim()];
  }));
}
export function mutationGuard(config) {
  if (!process.argv.includes('--execute')) throw new Error('Mutation requires --execute; no resources changed');
  if (config.env.DEPLOYMENT_KIND === 'production' && !process.argv.includes('--approved')) throw new Error('Production execution requires explicit deployment approval (--approved)');
}
export function running(config) { return compose(config,['ps','--status','running','--services'],{capture:true}).toString().trim().split(/\s+/).filter(Boolean); }
export function saveState(config, data) { mkdirSync(config.env.STATE_DIR,{recursive:true,mode:0o700}); writeFileSync(join(config.env.STATE_DIR,'current.json'),JSON.stringify(data,null,2),{mode:0o600}); }
export async function withDeploymentLock(config, operation) {
  const parent=dirname(config.env.STATE_DIR);mkdirSync(parent,{recursive:true,mode:0o700});
  const path=join(parent,'.'+basename(config.env.STATE_DIR)+'-'+config.env.COMPOSE_PROJECT_NAME+'.lock');
  let lock;try{lock=openSync(path,'wx',0o600);}catch{throw new Error('Another deployment/backup operation owns the lock; do not interrupt or remove it without checking its process');}
  try{writeFileSync(lock,JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));return await operation();}finally{closeSync(lock);unlinkSync(path);}
}

async function main() {
  if (action === 'help') { console.log('Actions: prepare, validate, build, up, enable-worker, update, rollback, backup, restore, stop. Pass --env PATH. Mutations need --execute; production also needs --approved.'); return; }
  const config=configuration(envPath);
  if (action === 'prepare') {
    mutationGuard(config); mkdirSync(config.env.SECRETS_DIR,{recursive:true,mode:0o700});
    for(const name of secretNames){const path=join(config.env.SECRETS_DIR,name);if(!existsSync(path))secureFile(path,/^(google|slack)_client_secret$/.test(name)?'':randomBytes(32).toString('hex'));}
    console.log('Missing secret files prepared; existing values preserved. No secrets printed.'); return;
  }
  if(action === 'restore'){mutationGuard(config);await (await import('./backup.mjs')).restore(config);return;}
  for(const name of secretNames)if(!existsSync(join(config.env.SECRETS_DIR,name)))throw new Error('Prepare private secret files before validation');
  if (action === 'validate') { compose(config,['config','--quiet']); console.log('Production Compose configuration valid; secret values suppressed.'); return; }
  mutationGuard(config);
  if (action === 'build') {
    mkdirSync(config.env.STATE_DIR,{recursive:true,mode:0o700});const path=join(config.env.STATE_DIR,config.env.RELEASE_ID+'.build.json');
    if(config.env.DEPLOYMENT_KIND==='production'&&existsSync(path))throw new Error('Release already built; use a new immutable release ID');
    for(const service of ['api','worker','migrate','frontend'])compose(config,['build',service]);
    writeFileSync(path,JSON.stringify({release:config.env.RELEASE_ID,schemaDigest:schemaDigest(),images:imageIds(config)},null,2),{mode:0o600});return;
  }
  if (action === 'backup' || action === 'restore') { const backup=await import('./backup.mjs'); await backup[action](config); return; }
  if (action === 'stop') { compose(config,['stop','-t','120','worker','api','frontend']); return; }
  if (action === 'enable-worker') {
    // This reads state and requires explicit confirmation after reviewing pending work.
    if(!process.argv.includes('--pending-reviewed'))throw new Error('Review pending DB/queue work and pass --pending-reviewed');
    const path=join(config.env.STATE_DIR,'current.json');const state=JSON.parse(readFileSync(path));
    if(state.release!==config.env.RELEASE_ID||JSON.stringify(state.images)!==JSON.stringify(imageIds(config)))throw new Error('Worker requires the current reviewed deployed release');
    compose(config,['up','-d','--no-deps','--wait','worker']);
    saveState(config,{...state,deliveryEnabled:true});return;
  }
  if (action === 'rollback') {
    const release=option('release');if(!/^[a-z0-9][a-z0-9.-]{0,79}$/.test(release||''))throw new Error('Pass reviewed --release');
    const current=JSON.parse(readFileSync(join(config.env.STATE_DIR,'current.json')));const previous=JSON.parse(readFileSync(join(config.env.STATE_DIR,release+'.json')));
    if(current.schemaDigest!==previous.schemaDigest)throw new Error('Schema changed: automated rollback prohibited; review compatibility separately');
    config.env.RELEASE_ID=release;if(JSON.stringify(imageIds(config))!==JSON.stringify(previous.images))throw new Error('Release image tags changed; rollback refused');
    compose(config,['stop','-t','120','worker','api']);
    compose(config,['up','-d','--no-deps','--wait','api','frontend']);if(current.deliveryEnabled)compose(config,['up','-d','--no-deps','--wait','worker']);saveState(config,{...previous,deliveryEnabled:current.deliveryEnabled});console.log('Application images rolled back; database/queue untouched');return;
  }
  if (!['up','update'].includes(action)) throw new Error('Unsupported management action');
  if(config.env.DEPLOYMENT_KIND==='recovery'&&!process.argv.includes('--pending-reviewed'))throw new Error('Review restored pending emails AND notification outboxes before starting the recovered API');
  const buildPath=join(config.env.STATE_DIR,config.env.RELEASE_ID+'.build.json');
  // Early validation also leaves existing services running if a target release is missing.
  const images=imageIds(config);
  const build=existsSync(buildPath)?JSON.parse(readFileSync(buildPath)):null;
  if(config.env.DEPLOYMENT_KIND==='production'&&(!build||JSON.stringify(build.images)!==JSON.stringify(images)))throw new Error('A matching reviewed build manifest is required');
  let previous;const statePath=join(config.env.STATE_DIR,'current.json');if(existsSync(statePath))previous=JSON.parse(readFileSync(statePath));
  if(action==='up'&&previous&&previous.release!==config.env.RELEASE_ID)throw new Error('Use update (with backup) to change the deployed release');
  if(action==='update'){
    if(!previous)throw new Error('No deployed release manifest to update');
    const {backup}=await import('./backup.mjs');await backup(config,{resume:false});
  }
  compose(config,['up','-d','--wait','postgres','redis','elasticsearch']);
  compose(config,['run','--rm','--no-deps','migrate']);
  compose(config,['run','--rm','--no-deps','migrate','setup']);
  compose(config,['up','-d','--no-deps','--wait','api','frontend']);
  if(previous?.deliveryEnabled)compose(config,['up','-d','--no-deps','--wait','worker']);
  const state={release:config.env.RELEASE_ID,schemaDigest:build?.schemaDigest||schemaDigest(),images,deliveryEnabled:!!previous?.deliveryEnabled,updatedAt:new Date().toISOString()};
  saveState(config,state);writeFileSync(join(config.env.STATE_DIR,config.env.RELEASE_ID+'.json'),JSON.stringify(state,null,2),{mode:0o600});
  console.log('Application ready. Delivery stays off until explicitly enabled or previously approved.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run=async()=>{if(['help','validate'].includes(action))return main();const config=configuration(envPath);mutationGuard(config);return withDeploymentLock(config,main);};
  run().catch(e=>{console.error(e.message);process.exitCode=1;});
}
