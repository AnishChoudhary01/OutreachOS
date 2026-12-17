import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

// Keep the strict existing test guards and supported runners intact. Temporarily
// use fresh volumes at their dedicated test ports, preserving old test resources.
if(!process.argv.includes('--execute'))throw new Error('Pass --execute to temporarily switch dedicated test infrastructure');
const root=resolve(import.meta.dirname,'..');
const project='outreachos-integration-production-check-'+randomBytes(4).toString('hex');
const base=['compose','--env-file','.env.integration','-f','docker-compose.integration.yml'];
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{cwd:root,stdio:'inherit',env:{...process.env,INTEGRATION_COMPOSE_PROJECT_NAME:project}});if(r.error||r.status!==0)throw new Error('Regression subprocess failed: '+cmd);};
const compose=(p,args)=>run('docker',[...base,'-p',p,...args]);
const old='outreachos-integration';
const active=spawnSync('docker',[...base,'-p',old,'ps','--services','--status','running'],{cwd:root,encoding:'utf8'});
if(active.status!==0)throw new Error('Cannot inspect dedicated test infrastructure');
const services=active.stdout.trim().split(/\s+/).filter(Boolean);
if(services.some(s=>!['postgres','redis'].includes(s)))throw new Error('Unexpected test service');
const hash=()=>createHash('sha256').update(readFileSync(resolve(root,'.env.integration'))).digest('hex');
const before=hash();const evidence={project,checks:[],startedAt:new Date().toISOString()};
try{
  if(services.length)compose(old,['stop',...services]);
  compose(project,['up','-d','--wait']);
  for(const [name,args] of [
    ['migrations',['scripts/integration-prisma.mjs','deploy']],
    ['integration',['--import','tsx','scripts/run-integration.mjs']],
    ['browser',['--import','tsx','scripts/run-browser.mjs']],
    ['frontend build',['scripts/build-frontend.mjs']],
  ]){run(process.execPath,args);evidence.checks.push(name);}
  evidence.passed=true;
}catch(error){evidence.passed=false;evidence.error=error.message;process.exitCode=1;}
finally{
  try{compose(project,['stop','-t','30']);}finally{if(services.length)compose(old,['up','-d','--no-recreate','--wait',...services]);}
  evidence.originalIntegrationEnvironmentUnchanged=before===hash();
  evidence.finishedAt=new Date().toISOString();mkdirSync(resolve(root,'artifacts/production-validation'),{recursive:true});
  writeFileSync(resolve(root,'artifacts/production-validation/regression-evidence.json'),JSON.stringify(evidence,null,2));
  console.log('Original test services restored; fresh test volumes retained. Development services were untouched.');
}
