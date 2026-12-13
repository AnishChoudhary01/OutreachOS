import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { applicationEnvironment } from './application-target.mjs';
const config = applicationEnvironment();
let source = readFileSync('.env', 'utf8'); const changed = [];
const set = (key, value) => {
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  source = pattern.test(source) ? source.replace(pattern, () => `${key}=${value}`) : source.trimEnd() + `\n${key}=${value}\n`;
  changed.push(key);
};
for (const key of ['SESSION_SECRET','SMTP_ENCRYPTION_KEY','TOKEN_ENCRYPTION_KEY']) {
  const value = config[key];
  if (!value || value.length < 32 || /replace-with|placeholder/i.test(value)) set(key, randomBytes(48).toString('base64url'));
}
const defaults = { NODE_ENV:'development', PORT:'4000', REDIS_HOST:'localhost', REDIS_PORT:'6379', ELASTICSEARCH_URL:'http://localhost:9200', FRONTEND_ORIGIN:'http://localhost:5173', VITE_API_URL:'http://localhost:4000', COOKIE_SECURE:'false', WORKER_CONCURRENCY:'5', MAX_EMAILS_PER_HOUR_PER_SENDER:'100', MAX_EMAILS_PER_HOUR_GLOBAL:'1000', MIN_DELAY_BETWEEN_EMAILS_MS:'2000', RATE_LIMIT_NAMESPACE:'outreachos:limits:v3', QUEUE_NAME:'outreachos-emails', BULL_BOARD_ADMIN_EMAILS:'' };
for (const [key, value] of Object.entries(defaults)) if (config[key] === undefined) set(key, value);
if (config.ELASTICSEARCH_INDEX !== 'outreachos-emails-v2') set('ELASTICSEARCH_INDEX','outreachos-emails-v2');
if (changed.length) {
  mkdirSync('artifacts/local-deployment', { recursive:true });
  copyFileSync('.env', `artifacts/local-deployment/env-before-${Date.now()}.env`);
  writeFileSync('.env', source);
}
console.log(JSON.stringify({ changedKeys:changed, secretsPrinted:false, existingValidSecretsPreserved:true, providerCredentialsChanged:false, adminAccess:config.BULL_BOARD_ADMIN_EMAILS?'existing allowlist preserved':'disabled until an administrator is explicitly chosen' }));
