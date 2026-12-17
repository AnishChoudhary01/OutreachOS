import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, existsSync, readdirSync, rmSync, openSync, closeSync, createReadStream, createWriteStream } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';
import { compose, option, running, secureFile, saveState, imageIds, root } from './manage.mjs';

const secrets = ['postgres_password','postgres_app_password','redis_password','elasticsearch_password','elasticsearch_app_password','session_secret','smtp_encryption_key','token_encryption_key','google_client_secret','slack_client_secret'];
const command = (cmd,args,options={})=>{const r=spawnSync(cmd,args,{stdio:['pipe','pipe','pipe'],maxBuffer:16*1024*1024,...options});if(r.status!==0||r.error)throw new Error('Backup/recovery subprocess failed');return r.stdout;};
function eraseStage(stage,parent) {
  if(dirname(resolve(stage))!==resolve(parent)||!stage.startsWith(join(resolve(parent),'.staging-')))throw new Error('Unsafe staging cleanup refused');
  rmSync(stage,{recursive:true,force:true});
}
async function hashFile(file) { const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex'); }
function keyFrom(file){const key=Buffer.from(readFileSync(file,'utf8').trim(),'hex');if(key.length!==32)throw new Error('Invalid backup encryption key');return key;}
function withInput(config,args,path){const input=openSync(path,'r');try{return compose(config,args,{stdio:[input,'pipe','pipe']});}finally{closeSync(input);}}
async function decrypt(archive,keyFile,target) {
  const meta=JSON.parse(readFileSync(archive+'.json','utf8'));
  if(meta.version!==1||await hashFile(archive)!==meta.sha256)throw new Error('Backup integrity check failed');
  const cipher=createDecipheriv('aes-256-gcm',keyFrom(keyFile),Buffer.from(meta.iv,'hex'));cipher.setAuthTag(Buffer.from(meta.tag,'hex'));
  await pipeline(createReadStream(archive),cipher,createWriteStream(target,{mode:0o600}));return meta;
}
function extract(archive,stage){
  const allowed=new Set(['postgres.dump','redis.rdb','production.env','release.json','secrets/']);for(const name of secrets)allowed.add('secrets/'+name);
  const list=command('tar',['-tf',archive]).toString().trim().split(/\r?\n/);
  if(list.some(n=>!allowed.has(n)))throw new Error('Unexpected archive path; extraction refused');
  // Reject symlink/hardlink entries before extraction, even for allowed names.
  const types=command('tar',['-tvf',archive]).toString().trim().split(/\r?\n/);
  if(types.some(line=>!['-','d'].includes(line[0])))throw new Error('Archive links are prohibited');
  command('tar',['-xf',archive,'-C',stage]);
}
export async function backup(config,{resume=true}={}){
  const parent=join(config.env.STATE_DIR,'backups');mkdirSync(parent,{recursive:true,mode:0o700});const stage=mkdtempSync(join(parent,'.staging-'));
  const active=running(config).filter(n=>['api','worker'].includes(n));let success=false;
  const target=join(parent,new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(3).toString('hex')+'.enc');
  try{
    if(active.length)compose(config,['stop','-t','120',...active]);
    // No API or delivery/background consumers can mutate the snapshot during this window.
    const output=openSync(join(stage,'postgres.dump'),'wx',0o600);
    try{compose(config,['exec','-T','postgres','sh','-c','export PGPASSWORD="$(cat /run/secrets/postgres_password)"; exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],{stdio:['ignore',output,'pipe']});}finally{closeSync(output);}
    withInput(config,['exec','-T','postgres','pg_restore','--list'],join(stage,'postgres.dump'));
    withInput(config,['exec','-T','postgres','pg_restore','--file=/dev/null'],join(stage,'postgres.dump'));
    compose(config,['exec','-T','redis','sh','-c','export REDISCLI_AUTH="$(cat /run/secrets/redis_password)"; redis-cli --rdb /tmp/outreachos-backup.rdb'],{capture:true});
    compose(config,['cp','redis:/tmp/outreachos-backup.rdb',join(stage,'redis.rdb')],{capture:true});
    mkdirSync(join(stage,'secrets'),{mode:0o700});for(const name of secrets)copyFileSync(join(config.env.SECRETS_DIR,name),join(stage,'secrets',name));
    copyFileSync(config.path,join(stage,'production.env'));
    const stateFile=join(config.env.STATE_DIR,'current.json');if(!existsSync(stateFile))throw new Error('A release manifest is required for backup');copyFileSync(stateFile,join(stage,'release.json'));
    command('tar',['-cf',join(stage,'bundle.tar'),'-C',stage,'postgres.dump','redis.rdb','production.env','release.json','secrets']);
    const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',keyFrom(join(config.env.SECRETS_DIR,'backup_encryption_key')),iv);
    await pipeline(createReadStream(join(stage,'bundle.tar')),cipher,createWriteStream(target,{mode:0o600}));
    writeFileSync(target+'.json',JSON.stringify({version:1,createdAt:new Date().toISOString(),release:JSON.parse(readFileSync(stateFile)).release,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),sha256:await hashFile(target)},null,2),{mode:0o600});
    // Authenticate/decrypt the complete encrypted archive and recheck its paths before success.
    await decrypt(target,join(config.env.SECRETS_DIR,'backup_encryption_key'),join(stage,'verified.tar'));
    command('tar',['-tf',join(stage,'verified.tar')]);success=true;console.log('Encrypted PostgreSQL/Redis/configuration backup verified: '+target);return target;
  } finally {
    eraseStage(stage,parent);
    if((resume||!success)&&active.length)compose(config,['up','-d','--no-deps','--wait',...active]);
  }
}
export async function restore(config){
  if(config.env.DEPLOYMENT_KIND!=='recovery'||!/^outreachos-recovery-[a-z0-9-]+$/.test(config.env.COMPOSE_PROJECT_NAME))throw new Error('Restore only supports a brand-new dedicated recovery project');
  const archive=option('archive');const keyFile=option('key-file');if(!archive||!keyFile)throw new Error('Pass --archive and the separately protected --key-file');
  if(command('docker',['ps','-aq','--filter','label=com.docker.compose.project='+config.env.COMPOSE_PROJECT_NAME]).toString().trim()||command('docker',['volume','ls','--filter','label=com.docker.compose.project='+config.env.COMPOSE_PROJECT_NAME,'-q']).toString().trim())throw new Error('Recovery target already has resources; restore refused');
  if(existsSync(config.env.STATE_DIR)&&readdirSync(config.env.STATE_DIR).length)throw new Error('Recovery operations directory must be new/empty');
  if(existsSync(config.env.SECRETS_DIR)&&readdirSync(config.env.SECRETS_DIR).length)throw new Error('Recovery secrets directory must be new/empty');
  const parent=config.env.STATE_DIR;mkdirSync(parent,{recursive:true,mode:0o700});const stage=mkdtempSync(join(parent,'.staging-'));
  try{
    const meta=await decrypt(resolve(archive),resolve(keyFile),join(stage,'bundle.tar'));
    if(meta.release!==config.env.RELEASE_ID)throw new Error('Use the backed-up application release for recovery');
    extract(join(stage,'bundle.tar'),stage);
    const snapshot=JSON.parse(readFileSync(join(stage,'release.json')));
    if(JSON.stringify(imageIds(config))!==JSON.stringify(snapshot.images))throw new Error('Load the exact backed-up image IDs before recovery');
    mkdirSync(config.env.SECRETS_DIR,{recursive:true,mode:0o700});
    for(const name of secrets)secureFile(join(config.env.SECRETS_DIR,name),readFileSync(join(stage,'secrets',name)));
    secureFile(join(config.env.SECRETS_DIR,'backup_encryption_key'),readFileSync(keyFile));
    compose(config,['up','-d','--wait','postgres']);
    // A regular-file stdin handle can stall docker compose exec on Windows.
    // Copy the verified binary archive, then restore by filename with no stdin.
    compose(config,['cp',join(stage,'postgres.dump'),'postgres:/tmp/outreachos-restore.dump'],{capture:true});
    compose(config,['exec','-T','postgres','sh','-c','export PGPASSWORD="$(cat /run/secrets/postgres_password)"; exec pg_restore --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/outreachos-restore.dump'],{capture:true});
    compose(config,['exec','-T','postgres','rm','-f','/tmp/outreachos-restore.dump'],{capture:true});
    compose(config,['run','--rm','--no-deps','-v',stage.replaceAll('\\','/')+':/restore:ro','--entrypoint','sh','redis','/opt/outreachos/redis-restore.sh'],{capture:true});
    compose(config,['up','-d','--wait','redis']);
    compose(config,['up','-d','--wait','elasticsearch']);
    compose(config,['run','--rm','--no-deps','migrate','setup']);
    const manifest=JSON.parse(readFileSync(join(stage,'release.json')));saveState(config,{...manifest,deliveryEnabled:false,recoveredAt:new Date().toISOString()});
    console.log('Restored into NEW recovery resources. API and worker remain stopped; review pending work before enabling delivery.');
  }finally{eraseStage(stage,parent);}
}
