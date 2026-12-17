import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Standalone, opt-in Docker regression. Never connects to existing Redis/data.
if (!process.argv.includes('--execute')) throw new Error('Pass --execute to create new isolated test resources');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const name = 'outreachos-redis-restart-' + randomUUID().slice(0, 8);
const dir = join(root, 'artifacts', name);
mkdirSync(dir, { recursive: true, mode: 0o700 });
const secret = join(dir, 'redis_password');
writeFileSync(secret, randomBytes(32).toString('hex'), { mode: 0o400 });
if (process.platform !== 'win32') chmodSync(secret, 0o400);
const image = readFileSync(join(root, 'docker-compose.production.yml'), 'utf8').match(/\n  redis:\r?\n    image: ([^\r\n]+)/)?.[1];
if (!image?.includes('@sha256:')) throw new Error('Pinned production Redis image required');
function run(args) {
  const r = spawnSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
  if (r.status !== 0 || r.error) throw new Error('Isolated Redis regression command failed; raw diagnostics suppressed');
  return r.stdout.trim();
}
const cli = (...args) => run(['exec', name, 'sh', '-c', 'export REDISCLI_AUTH="$(cat /run/secrets/redis_password)"; exec redis-cli --raw "$@"', 'sh', ...args]);
async function ready() {
  for (let i = 0; i < 50; i++) {
    try { if (cli('PING') === 'PONG') return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Isolated Redis failed readiness after startup/restart');
}
let created = false;
try {
  for (const kind of ['container', 'volume']) {
    if (spawnSync('docker', [kind, 'inspect', name], { stdio: 'ignore' }).status === 0) throw new Error('Refusing existing test resources');
  }
  run(['volume', 'create', name]);
  run(['run', '-d', '--name', name, '--network', 'none', '--memory', '128m',
    '-v', name + ':/data', '-v', secret + ':/run/secrets/redis_password:ro',
    '-v', join(root, 'deployment', 'redis-entrypoint.sh') + ':/opt/outreachos/redis-entrypoint.sh:ro',
    '--entrypoint', 'sh', image, '/opt/outreachos/redis-entrypoint.sh']);
  created = true;
  await ready();
  if (cli('SET', 'outreachos:restart-proof', 'preserved-across-restart') !== 'OK') throw new Error('Test write failed');
  for (let i = 0; i < 2; i++) {
    run(['restart', '-t', '30', name]);
    await ready();
    if (cli('GET', 'outreachos:restart-proof') !== 'preserved-across-restart') throw new Error('AOF did not preserve test data');
  }
  const options = cli('CONFIG', 'GET', 'appendonly', 'appendfsync', 'maxmemory-policy').split(/\r?\n/);
  const config = Object.fromEntries(Array.from({ length: options.length / 2 }, (_, i) => [options[2 * i], options[2 * i + 1]]));
  if (config.appendonly !== 'yes' || config.appendfsync !== 'always' || config['maxmemory-policy'] !== 'noeviction') throw new Error('Persistence policy changed');
  const permissions = run(['exec', name, 'stat', '-c', '%U:%G:%a', '/run/outreachos-redis/redis.conf']);
  if (permissions !== 'root:redis:640') throw new Error('Runtime config permissions invalid');
  writeFileSync(join(dir, 'result.json'), JSON.stringify({ passed: true, sameContainerRestarts: 2, aofDataPreserved: true, config, permissions, container: name, volume: name }), { mode: 0o600 });
  console.log('PASS: two same-container Redis restarts, AOF data preserved, authentication/configuration unchanged, private root-owned config.');
} finally {
  if (created) run(['stop', '-t', '30', name]);
  // Retain the stopped test container/volume and private evidence; no deletion.
}
