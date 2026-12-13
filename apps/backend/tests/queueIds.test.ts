import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Job } from 'bullmq';
import { hasCanonicalJobId, stableJobId } from '../src/queues/jobIds.js';

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  sender: { findFirst: vi.fn() },
  email: { updateMany: vi.fn(), findMany: vi.fn() },
  transaction: vi.fn(),
}));
vi.mock('bullmq', async (importOriginal) => {
  const actual = await importOriginal<typeof import('bullmq')>();
  return { ...actual, Queue: class { add = mocks.add; } };
});
vi.mock('../src/queues/redis.js', () => ({ redisConnection: {}, producerRedis: {}, newRedisConnection: vi.fn() }));
vi.mock('../src/db.js', () => ({ prisma: { sender: mocks.sender, email: mocks.email, $transaction: mocks.transaction } }));
vi.mock('../src/services/mailer.js', () => ({ sendEmail: vi.fn(() => { throw new Error('SMTP forbidden in unit tests'); }) }));
vi.mock('../src/services/slack.js', () => ({ notifyRateLimit: vi.fn() }));
vi.mock('../src/services/search.js', () => ({ indexEmail: vi.fn(), processIndexOutbox: vi.fn() }));

import { enqueueEmail } from '../src/queues/emailQueue.js';

beforeEach(() => { vi.clearAllMocks(); });
describe('queue identity compatibility', () => {
  it('the installed BullMQ validator rejects the legacy format', () => {
    const job = new Job({ name: 'unit', toKey: (key: string) => key, opts: {}, keys: {}, qualifiedName: 'unit' } as never, 'send-email', {}, { jobId: 'email:legacy' });
    expect(() => (job as unknown as { validateOptions: (data: { data: string }) => void }).validateOptions({ data: '{}' })).toThrow('Custom Id cannot contain :');
  });
  it.each(['abc', '5356aa53-d937-40de-9b0a-d4134f99221d', 'id:with:separator'])('installed BullMQ accepts deterministic ID for %s', (id) => {
    // No Queue/Redis instance: exercise the installed Job's actual option validator.
    const job = new Job({ name: 'unit', toKey: (key: string) => key, opts: {}, keys: {}, qualifiedName: 'unit' } as never, 'send-email', {}, { jobId: stableJobId(id) });
    const validate = (job as unknown as { validateOptions: (data: { data: string }) => void }).validateOptions.bind(job);
    expect(() => validate({ data: '{}' })).not.toThrow();
    expect(stableJobId(id)).toBe(stableJobId(id));
  });
  it('recognizes legacy/unrecognized identities without rewriting them', () => {
    expect(hasCanonicalJobId('abc', 'email:abc')).toBe(false);
    expect(hasCanonicalJobId('abc', 'unrecognized')).toBe(false);
    expect(hasCanonicalJobId('abc', stableJobId('abc'))).toBe(true);
  });
  it('refuses to enqueue a stored legacy identity', async () => {
    await expect(enqueueEmail('abc', new Date(), 'email:abc')).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it('uses the shared helper for queue options', async () => {
    await enqueueEmail('abc', new Date(Date.now() + 60_000));
    expect(mocks.add).toHaveBeenCalledWith('send-email', { emailId: 'abc' }, expect.objectContaining({ jobId: stableJobId('abc') }));
  });
});
