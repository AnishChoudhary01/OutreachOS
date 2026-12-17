import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import { assertIntegrationEnvironment } from '../apps/backend/src/config/integrationGuard.ts';
const root = fileURLToPath(new URL('../', import.meta.url));
const isolated = parse(readFileSync(new URL('../.env.integration', import.meta.url)));
const composeProject = process.env.INTEGRATION_COMPOSE_PROJECT_NAME || 'outreachos-integration';
if (!/^outreachos-integration(?:-[a-z0-9-]+)?$/.test(composeProject)) throw new Error('Refusing an unrecognized integration Compose project');
// The existing queue prefix is a compatibility identifier, not a suite label.
const env = { ...process.env, ...isolated, NODE_ENV: 'test', COMPOSE_PROJECT_NAME: composeProject, INTEGRATION_RUN_AUTHORIZED: 'true', RUN_INTEGRATION_TESTS: 'true', QUEUE_NAME: `outreachos-integration-phase3-${randomUUID()}`, RATE_LIMIT_NAMESPACE: `outreachos-integration-rate-${randomUUID()}`, SMTP_ENCRYPTION_KEY: randomUUID() + randomUUID(), TOKEN_ENCRYPTION_KEY: randomUUID() + randomUUID(), ELASTICSEARCH_INDEX: `outreachos-integration-${randomUUID()}`, DELIVERY_LEASE_MS: '1500', DELIVERY_BACKOFF_MS: '100', RECONCILIATION_INTERVAL_MS: '100', QUEUE_RECHECK_MS: '200', MIN_DELAY_BETWEEN_EMAILS_MS: '0' };
const target = new URL(env.DATABASE_URL); target.searchParams.set('connection_limit', '4'); env.DATABASE_URL = target.toString();
assertIntegrationEnvironment(env);
// Retain the original selectors as aliases for existing automation.
const legacySuites = { phase2: 'delivery', phase3: 'rate-limiting', phase4: 'integrations', phase5: 'authentication' };
const requested = process.argv[2] || 'all';
const suite = legacySuites[requested] || requested;
const suites = {
  attachments: ['apps/backend/tests/attachments.integration.test.ts'],
  delivery: ['apps/backend/tests/delivery.integration.test.ts'],
  'rate-limiting': ['apps/backend/tests/rate-limiting.integration.test.ts'],
  integrations: ['apps/backend/tests/slack-search.integration.test.ts'],
  authentication: ['apps/backend/tests/authentication.integration.test.ts'],
};
if (suite !== 'all' && !Object.hasOwn(suites, suite)) throw new Error('Expected all, attachments, delivery, rate-limiting, integrations, or authentication');
const files = suite === 'all' ? Object.values(suites).flat() : suites[suite];
const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...files, '--maxWorkers=1', '--no-file-parallelism', ...process.argv.slice(3)], { cwd: root, env, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
