import { describe, expect, it } from 'vitest';
import { assertIntegrationEnvironment } from '../src/config/integrationGuard.js';
import { classifyDeliveryFailure, DeliveryFailure } from '../src/services/deliveryErrors.js';
const safe = { NODE_ENV: 'test', INTEGRATION_RUN_AUTHORIZED: 'true', DATABASE_URL: 'postgresql://outreachos_test:unit@127.0.0.1:5433/outreachos_integration', REDIS_HOST: '127.0.0.1', REDIS_PORT: '6380', QUEUE_NAME: 'outreachos-integration-unit' };
describe('integration isolation guards', () => {
  it('accepts only the dedicated local test resources', () => expect(() => assertIntegrationEnvironment(safe)).not.toThrow());
  it.each([{ DATABASE_URL: 'postgresql://outreachos_test:unit@localhost:5432/outreachos' }, { REDIS_PORT: '6379' }, { REDIS_HOST: 'remote.example.com' }, { QUEUE_NAME: 'outreachos-emails' }, { NODE_ENV: 'development' }, { INTEGRATION_RUN_AUTHORIZED: undefined }, { ETHEREAL_USER: 'configured' }, { SLACK_CLIENT_SECRET: 'configured' }])('rejects unsafe configuration %j', (override) => {
    expect(() => assertIntegrationEnvironment({ ...safe, ...override })).toThrow();
  });
});
describe('conservative SMTP failure classification', () => {
  it.each([400, 421, 450, 499])('permits retry after explicit SMTP %s rejection', (responseCode) => expect(classifyDeliveryFailure({ responseCode, command: 'DATA' }).kind).toBe('retryable'));
  it.each([500, 550, 599])('fails explicit SMTP %s rejection permanently', (responseCode) => expect(classifyDeliveryFailure({ responseCode, command: 'DATA' }).kind).toBe('permanent'));
  it('permits connection retry only with a proven pre-acceptance command', () => {
    expect(classifyDeliveryFailure({ command: 'CONN', code: 'ECONNREFUSED' }).kind).toBe('retryable');
    expect(classifyDeliveryFailure({ command: 'DATA', code: 'ETIMEDOUT' }).kind).toBe('uncertain');
    expect(classifyDeliveryFailure(new Error('SMTP 450 network timeout')).kind).toBe('uncertain');
    expect(classifyDeliveryFailure({ responseCode: 450, command: 'QUIT' }).kind).toBe('uncertain');
    expect(classifyDeliveryFailure({ responseCode: 450 }).kind).toBe('uncertain');
    expect(classifyDeliveryFailure({ code: 'EAUTH' }).kind).toBe('permanent');
  });
  it('supports explicitly controlled pre-acceptance test failures', () => expect(classifyDeliveryFailure(new DeliveryFailure('retryable', 'TEST_REJECTED'))).toEqual({ kind: 'retryable', code: 'TEST_REJECTED' }));
});
