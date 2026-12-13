import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
if (process.env.RUN_INTEGRATION_TESTS === 'true') assertIntegrationEnvironment(process.env);
process.env.NODE_ENV ??= 'test';
// Unit tests have no permission to connect to application infrastructure.
process.env.DATABASE_URL ??= 'postgresql://unit:unit@127.0.0.1:1/unit_tests_no_database';
process.env.SESSION_SECRET ??= 'test-session-secret-that-is-long-enough-123';
process.env.REDIS_HOST ??= '127.0.0.1';
process.env.REDIS_PORT ??= '1';
