import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = parse(readFileSync(new URL('../.env.integration', import.meta.url)));
const target = new URL(config.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.port !== '5433' || target.pathname !== '/outreachos_integration' || config.REDIS_PORT !== '6380' || config.NODE_ENV !== 'test') {
  throw new Error('Refusing non-isolated integration configuration');
}
const action = process.argv[2] || 'status';
if (!['status', 'deploy', 'diff'].includes(action)) throw new Error('Only migration status/deploy and read-only schema diff are supported');
const args = action === 'diff' ? ['migrate', 'diff', '--from-schema-datasource', 'prisma/schema.prisma', '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code'] : ['migrate', action, '--schema', 'prisma/schema.prisma'];
const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], {
  cwd: root, env: { ...process.env, ...config }, stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
