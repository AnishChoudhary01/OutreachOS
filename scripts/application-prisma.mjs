import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { applicationEnvironment, emptyApplication } from './application-target.mjs';
const config = applicationEnvironment(); const action = process.argv[2] || 'status';
if (!['status','diff','deploy'].includes(action)) throw new Error('Only status, diff and approved migrate deploy are supported');
if (action === 'deploy') {
  if (!process.argv.includes('--approved')) throw new Error('Explicit user approval is required before application migration deployment');
  const backup = JSON.parse(readFileSync('artifacts/local-deployment/latest-backup.json', 'utf8'));
  if (backup.target !== 'localhost:5432/outreachos' || !backup.readable || !backup.decodedFully || createHash('sha256').update(readFileSync(backup.path)).digest('hex') !== backup.sha256) throw new Error('A verified original-database backup is required');
  for (const [name, hash] of Object.entries(backup.pending)) if (createHash('sha256').update(readFileSync(`prisma/migrations/${name}/migration.sql`)).digest('hex') !== hash) throw new Error('Migration SQL changed since backup/review; obtain a new review');
  const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL }); try { await emptyApplication(db); } finally { await db.$disconnect(); }
}
const args = action === 'diff' ? ['migrate','diff','--from-schema-datasource','prisma/schema.prisma','--to-schema-datamodel','prisma/schema.prisma','--exit-code'] : ['migrate', action, '--schema','prisma/schema.prisma'];
const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], { env: { ...process.env, ...config }, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
