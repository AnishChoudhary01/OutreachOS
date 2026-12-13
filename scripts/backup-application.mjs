import { mkdirSync, openSync, closeSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { applicationEnvironment, emptyApplication } from './application-target.mjs';
const config = applicationEnvironment();
const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL });
try {
  const counts = await emptyApplication(db);
  const migrations = await db.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
  mkdirSync('artifacts/local-deployment/backups', { recursive: true });
  const path = `artifacts/local-deployment/backups/outreachos-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}-${randomUUID().slice(0,8)}.dump`;
  const descriptor = openSync(path, 'wx');
  let result;
  try { result = spawnSync('docker', ['exec', 'outreachos-postgres-1', 'pg_dump', '-U', 'postgres', '-d', 'outreachos', '--format=custom', '--no-owner', '--no-acl'], { stdio: ['ignore', descriptor, 'pipe'] }); }
  finally { closeSync(descriptor); }
  if (result.status !== 0) throw new Error('Application backup creation failed');
  const archive = readFileSync(path);
  const list = spawnSync('docker', ['exec', '-i', 'outreachos-postgres-1', 'pg_restore', '--list'], { input: archive, encoding: 'utf8' });
  const decode = spawnSync('docker', ['exec', '-i', 'outreachos-postgres-1', 'pg_restore', '--no-owner', '--no-acl', '--file=/dev/null'], { input: archive });
  if (list.status !== 0 || decode.status !== 0 || !list.stdout.includes('TABLE DATA public _prisma_migrations')) throw new Error('Application backup verification failed');
  const manifest = { target: 'localhost:5432/outreachos', path, bytes: archive.length, sha256: createHash('sha256').update(archive).digest('hex'), readable: true, decodedFully: true, counts, appliedMigrations: migrations.map((row) => row.migration_name), pending: {} };
  for (const name of ['0003_delivery_reliability','0004_smtp_accounts_and_limits','0005_slack_and_search_outboxes','0006_notification_observation']) manifest.pending[name] = createHash('sha256').update(readFileSync(`prisma/migrations/${name}/migration.sql`)).digest('hex');
  writeFileSync(path + '.json', JSON.stringify(manifest, null, 2));
  writeFileSync('artifacts/local-deployment/latest-backup.json', JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest, null, 2));
} finally { await db.$disconnect(); }
