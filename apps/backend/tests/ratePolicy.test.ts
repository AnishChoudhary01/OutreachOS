import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/config/env.js', () => ({ env: { MAX_EMAILS_PER_HOUR_PER_SENDER: 100, MAX_EMAILS_PER_HOUR_GLOBAL: 1000, MIN_DELAY_BETWEEN_EMAILS_MS: 2000, RATE_LIMIT_NAMESPACE: 'unit' } }));
vi.mock('../src/queues/redis.js', () => ({ producerRedis: {} }));
import { createRateLimiter, effectiveLimits } from '../src/services/rateLimiter.js';
import { dispersedRetryAt } from '../src/services/deferral.js';
describe('rate policy', () => {
  it('keeps campaign quota distinct from the shared sender ceiling', () => expect(effectiveLimits({ maxEmailsPerHour: 80, minDelayMs: 100 }, { maxEmailsPerHour: 5, delayBetweenEmailsMs: 1000 })).toEqual({ senderLimit: 80, campaignLimit: 5, globalLimit: 1000, minDelayMs: 2000 }));
  it('caps higher configured sender/campaign values at environment ceilings', () => expect(effectiveLimits({ maxEmailsPerHour: 1000, minDelayMs: 0 }, { maxEmailsPerHour: 500, delayBetweenEmailsMs: 3000 })).toMatchObject({ senderLimit: 100, campaignLimit: 100, minDelayMs: 3000 }));
  it('rejects invalid test windows', () => { expect(() => createRateLimiter({ windowMs: 0 })).toThrow(); });
  it('retains long compose/sender intervals', () => expect(effectiveLimits({ maxEmailsPerHour: null, minDelayMs: 7200000 }, { maxEmailsPerHour: 10, delayBetweenEmailsMs: 3600000 }).minDelayMs).toBe(7200000));
  it.each([0, -1, 1.5, Number.NaN])('rejects invalid quota %s before Redis', async (value) => {
    const evalSpy = vi.fn(); const rate = createRateLimiter({ redis: { eval: evalSpy } as never });
    await expect(rate.reserve({ senderId: 's', campaignId: 'c', token: 't', senderLimit: value, campaignLimit: 1 })).rejects.toThrow();
    expect(evalSpy).not.toHaveBeenCalled();
  });
  it('disperses retries deterministically without moving them before eligibility', () => {
    vi.useFakeTimers(); vi.setSystemTime(100000);
    try { const a = dispersedRetryAt('a', 200000); expect(a).toBe(dispersedRetryAt('a', 200000)); expect(a).toBeGreaterThanOrEqual(200000); expect(a).not.toBe(dispersedRetryAt('b', 200000)); }
    finally { vi.useRealTimers(); }
  });
});
