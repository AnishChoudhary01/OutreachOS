import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { configuration, mutationGuard, withDeploymentLock, root } from './manage.mjs';
import { restore } from './backup.mjs';

const parent=join(root,'artifacts');mkdirSync(parent,{recursive:true});
function fixture(changes={}){
  const dir=mkdtempSync(join(parent,'deployment-guard-'));const path=join(dir,'production.env');
  const env={DEPLOYMENT_KIND:'validation',COMPOSE_PROJECT_NAME:'outreachos-production-validation-fixture',RELEASE_ID:'fixture-001',POSTGRES_DB:'outreachos_production_validation_fixture',HTTP_BIND:'127.0.0.1',APP_DOMAIN:'localhost',PUBLIC_ORIGIN:'https://localhost:18443',SECRETS_DIR:'./secrets',STATE_DIR:'./operations',...changes};
  writeFileSync(path,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'));
  return{path,cleanup(){assert.equal(dirname(resolve(dir)),resolve(parent));assert.ok(dir.startsWith(join(parent,'deployment-guard-')));rmSync(dir,{recursive:true});}};
}
test('accepts only a separately namespaced validation configuration',()=>{const f=fixture();try{assert.equal(configuration(f.path).env.DEPLOYMENT_KIND,'validation');}finally{f.cleanup();}});
test('refuses original development Compose projects',()=>{const f=fixture({COMPOSE_PROJECT_NAME:'outreachos'});try{assert.throws(()=>configuration(f.path),/project/);}finally{f.cleanup();}});
test('refuses a validation database outside its isolated namespace',()=>{const f=fixture({POSTGRES_DB:'outreachos'});try{assert.throws(()=>configuration(f.path),/isolation/);}finally{f.cleanup();}});
test('refuses path traversal in release identifiers',()=>{const f=fixture({RELEASE_ID:'../../original'});try{assert.throws(()=>configuration(f.path),/release/);}finally{f.cleanup();}});
test('rejects public origins with credentials or unmatched hosts',()=>{for(const origin of ['https://private:secret@localhost:18443','https://elsewhere.test']){const f=fixture({PUBLIC_ORIGIN:origin});try{assert.throws(()=>configuration(f.path),/origin|hostname/);}finally{f.cleanup();}}});
test('production mutations require a second explicit approval',()=>{const original=[...process.argv];try{process.argv.push('--execute');assert.throws(()=>mutationGuard({env:{DEPLOYMENT_KIND:'production'}}),/approval/);}finally{process.argv=original;}});
test('restore rejects production targets before any Docker access',async()=>{await assert.rejects(restore({env:{DEPLOYMENT_KIND:'production',COMPOSE_PROJECT_NAME:'outreachos-production'}}),/brand-new/);});
test('concurrent backup/deployment cannot enter the same target and the lock is released',async()=>{
  const f=fixture();let release;let entered=false;
  try{const config=configuration(f.path);const first=withDeploymentLock(config,()=>new Promise(resolve=>{release=resolve;}));
    await assert.rejects(withDeploymentLock(config,()=>{entered=true;}),/owns the lock/);assert.equal(entered,false);
    release();await first;assert.equal(await withDeploymentLock(config,()=>42),42);
  }finally{f.cleanup();}
});
test('production smoke rejects a real environment before importing any application clients',()=>{
  const result=spawnSync(process.execPath,[join(root,'deployment/smoke.mjs')],{env:{...process.env,NODE_ENV:'test',DEPLOYMENT_KIND:'production',DEPLOYMENT_PROJECT:'outreachos-production',DATABASE_URL:'postgresql://guard:guard@127.0.0.1:9/guard',REDIS_HOST:'127.0.0.1',REDIS_PORT:'9',ELASTICSEARCH_URL:'http://127.0.0.1:9',SESSION_SECRET:'x'.repeat(64)},timeout:10000});
  assert.equal(result.status,1);assert.match(result.stderr.toString(),/restricted to isolated validation\/recovery/);
});
