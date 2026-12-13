import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../src/config/schema.js';
import { repositoryRoot } from '../src/config/root.js';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const base = { DATABASE_URL: 'postgresql://localhost/test', SESSION_SECRET: 'unit-test-session-secret-at-least-32-characters' };
describe('environment configuration', () => {
  it('locates the root from both source and compiled module locations', () => {
    const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
    expect(repositoryRoot(new URL('../src/config/env.ts', import.meta.url).href)).toBe(root);
    expect(repositoryRoot(new URL('../../../dist/apps/backend/src/config/env.js', import.meta.url).href)).toBe(root);
  });
  it.each(['ETHEREAL_SECURE', 'COOKIE_SECURE'] as const)('%s uses false when absent', (key) => {
    expect(parseEnvironment(base)[key]).toBe(false);
  });
  it.each(['true', 'false'] as const)('parses %s literally', (value) => {
    expect(parseEnvironment({ ...base, COOKIE_SECURE: value }).COOKIE_SECURE).toBe(value === 'true');
    expect(parseEnvironment({ ...base, ETHEREAL_SECURE: value, ETHEREAL_PORT: value === 'true' ? '465' : '587' }).ETHEREAL_SECURE).toBe(value === 'true');
  });
  it.each(['', '0', '1', 'FALSE', 'yes', ' false '])('rejects invalid boolean %j', (value) => {
    expect(() => parseEnvironment({ ...base, COOKIE_SECURE: value })).toThrow(/COOKIE_SECURE.*literal string/);
    expect(() => parseEnvironment({ ...base, ETHEREAL_SECURE: value })).toThrow(/ETHEREAL_SECURE.*literal string/);
  });
  it('rejects incompatible standard SMTP port/TLS combinations', () => {
    expect(() => parseEnvironment({ ...base, ETHEREAL_PORT: '587', ETHEREAL_SECURE: 'true' })).toThrow(/STARTTLS/);
    expect(() => parseEnvironment({ ...base, ETHEREAL_PORT: '465', ETHEREAL_SECURE: 'false' })).toThrow(/implicit TLS/);
  });
  it('requires secure cookies and HTTPS in production', () => {
    expect(() => parseEnvironment({ ...base, NODE_ENV: 'production' })).toThrow(/COOKIE_SECURE/);
    expect(parseEnvironment({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true', FRONTEND_ORIGIN: 'https://app.example.com' }).COOKIE_SECURE).toBe(true);
  });
  it('validates configured production callbacks and placeholder secrets', () => {
    const production = { ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true', FRONTEND_ORIGIN: 'https://app.example.com' };
    expect(() => parseEnvironment({ ...production, GOOGLE_CLIENT_ID: 'test-client' })).toThrow(/GOOGLE_REDIRECT_URI/);
    expect(() => parseEnvironment({ ...production, SLACK_CLIENT_ID: 'test-client' })).toThrow(/SLACK_REDIRECT_URI/);
    expect(() => parseEnvironment({ ...production, SESSION_SECRET: 'replace-with-at-least-32-random-characters' })).toThrow(/SESSION_SECRET/);
    expect(() => parseEnvironment({ ...production, TOKEN_ENCRYPTION_KEY: 'placeholder' })).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
  it.each([{ DATABASE_URL: 'invalid-sensitive-value' }, { REDIS_PORT: '0' }, { WORKER_CONCURRENCY: '0' }, { QUEUE_NAME: 'invalid:name' }, { SESSION_SECRET: 'short' }])('rejects invalid configuration without echoing values', (override) => {
    expect(() => parseEnvironment({ ...base, ...override })).toThrow(/Invalid environment configuration/);
    try { parseEnvironment({ ...base, ...override }); } catch (error) { expect(String(error)).not.toContain('invalid-sensitive-value'); }
  });
});
