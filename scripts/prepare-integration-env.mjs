import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../.env.integration', import.meta.url));
if (existsSync(path)) {
  console.log('Existing .env.integration preserved. No credentials were changed.');
} else {
  const password = randomBytes(32).toString('hex');
  const values = {
    NODE_ENV: 'test',
    TEST_POSTGRES_PASSWORD: password,
    DATABASE_URL: `postgresql://outreachos_test:${password}@127.0.0.1:5433/outreachos_integration`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    REDIS_HOST: '127.0.0.1', REDIS_PORT: '6380', REDIS_PASSWORD: '',
    QUEUE_NAME: 'outreachos-integration-emails',
    ELASTICSEARCH_URL: 'http://localhost:9200', ELASTICSEARCH_INDEX: 'outreachos-integration-emails',
    ELASTICSEARCH_USERNAME: '', ELASTICSEARCH_PASSWORD: '',
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '',
    SLACK_CLIENT_ID: '', SLACK_CLIENT_SECRET: '', SLACK_NOTIFICATION_CHANNEL: '',
    ETHEREAL_USER: '', ETHEREAL_PASSWORD: '', ETHEREAL_SECURE: 'false',
    TOKEN_ENCRYPTION_KEY: '', COOKIE_SECURE: 'false', BULL_BOARD_ADMIN_EMAILS: '',
    RUN_INTEGRATION_TESTS: 'false',
  };
  writeFileSync(path, '# Generated local test-only configuration. Never commit.\n' + Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Created ignored .env.integration with independent test-only credentials. No application settings were changed.');
}
