import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

// Load Compose file secrets before importing application modules/dotenv validation.
const action = process.argv[2];
const privileged = action === 'migrate' || action === 'setup';
const files = { POSTGRES_PASSWORD: privileged ? 'postgres_password' : 'postgres_app_password', REDIS_PASSWORD: 'redis_password', ELASTICSEARCH_PASSWORD: 'elasticsearch_app_password', SESSION_SECRET: 'session_secret', SMTP_ENCRYPTION_KEY: 'smtp_encryption_key', TOKEN_ENCRYPTION_KEY: 'token_encryption_key', GOOGLE_CLIENT_SECRET: 'google_client_secret', SLACK_CLIENT_SECRET: 'slack_client_secret' };
for (const [key, name] of Object.entries(files)) process.env[key] = readFileSync('/run/secrets/' + name, 'utf8').replace(/\r?\n$/, '');
const database = new URL('postgresql://postgres:5432');
database.username = privileged ? (process.env.POSTGRES_USER || 'outreachos') : (process.env.POSTGRES_APP_USER || 'outreachos_runtime'); database.password = process.env.POSTGRES_PASSWORD;
database.pathname = '/' + (process.env.POSTGRES_DB || 'outreachos'); database.searchParams.set('connection_limit', process.env.DATABASE_CONNECTION_LIMIT || '3');
process.env.DATABASE_URL = database.toString();
delete process.env.POSTGRES_PASSWORD;
try {
  if (action === 'api' || action === 'worker') await import(`../dist/apps/backend/src/${action === 'api' ? 'server' : 'worker'}.js`);
  else if (action === 'migrate') {
    const child = spawn(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'inherit', env: process.env });
    process.exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve(code ?? 1)); });
  } else if (action === 'setup') await import('./setup.mjs');
  else if (action === 'health' || action === 'health-worker') await import('./health.mjs');
  else if (action === 'smoke') await import('./smoke.mjs');
  else throw new Error('Unsupported runtime action');
} catch (error) {
  // Do not emit Prisma connection URLs, request payloads or raw provider errors.
  const safeCode = /^P\d{4}$|^E[A-Z_]+$|^SEARCH_BOOTSTRAP_HTTP_[1-5]\d{2}$/.test(error?.code || error?.cause?.code || '') ? (error.code || error.cause.code) : 'CHECK_PRIVATE_DIAGNOSTICS';
  console.error('Production operation failed: ' + safeCode);
  // Call sites aid operator diagnosis without logging exception messages/payloads.
  const frames=String(error?.stack||'').split('\n').filter(line=>/^\s+at .*file:\/\/\/app\/(deployment|dist)\//.test(line));
  if(frames.length)console.error(frames.join('\n'));
  process.exitCode = 1;
}
