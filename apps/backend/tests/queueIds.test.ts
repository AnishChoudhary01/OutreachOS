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
vi.mock('../src/queues/redis.js', () => ({ redisConnection: {}, newRedisConnection: vi.fn() }));
vi.mock('../src/db.js', () => ({ prisma: { sender: mocks.sender, email: mocks.email, $transaction: mocks.transaction } }));
vi.mock('../src/services/mailer.js', () => ({ sendEmail: vi.fn(() => { throw new Error('SMTP forbidden in unit tests'); }) }));
vi.mock('../src/services/slack.js', () => ({ notifyRateLimit: vi.fn() }));
vi.mock('../src/services/search.js', () => ({ indexEmail: vi.fn(), processIndexOutbox: vi.fn() }));

import { enqueueEmail } from '../src/queues/emailQueue.js';
import { scheduleEmails } from '../src/services/scheduling.js';
import { reconcilePendingJobs } from '../src/workers/emailWorker.js';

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
  it('persists the same ID during scheduling and does not enqueue terminal rows', async () => {
    mocks.sender.findFirst.mockResolvedValue({ id: 'sender' });
    const createMany = vi.fn();
    const tx = {
      schedule: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: 'schedule' }), findUniqueOrThrow: vi.fn().mockImplementation(async () => ({ emails: [...createMany.mock.calls[0][0].data.map((row: object) => ({ ...row, status: 'scheduled' })), { id: 'sent-row', status: 'sent' }] })) },
      email: { createMany }, emailIndexOutbox: { createMany: vi.fn() },
    };
    mocks.transaction.mockImplementation((callback) => callback(tx));
    await scheduleEmails({ ownerId: 'owner', senderId: 'sender', recipients: ['one@example.com'], subject: 'Test', body: 'Test', startTime: new Date(Date.now() + 60_000), delayBetweenEmailsMs: 2000, maxEmailsPerHour: 100, idempotencyKey: 'test-key' });
    const row = createMany.mock.calls[0][0].data[0];
    expect(row.bullmqJobId).toBe(stableJobId(row.id));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenCalledWith('send-email', { emailId: row.id }, expect.objectContaining({ jobId: row.bullmqJobId }));
    expect(mocks.sender.findFirst).toHaveBeenCalledWith({ where: { id: 'sender', ownerId: 'owner', active: true } });
  });
  it('reconciliation skips legacy records and shares the enqueue path', async () => {
    mocks.email.findMany.mockResolvedValue([{ id: 'legacy', bullmqJobId: 'email:legacy', scheduledTime: new Date() }, { id: 'new', bullmqJobId: stableJobId('new'), scheduledTime: new Date() }]);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(await reconcilePendingJobs()).toBe(1);
      expect(mocks.add).toHaveBeenCalledTimes(1);
      expect(mocks.add).toHaveBeenCalledWith('send-email', { emailId: 'new' }, expect.objectContaining({ jobId: stableJobId('new') }));
    } finally { warning.mockRestore(); }
  });
  it.each(['another-owner', 'inactive'])('rejects unavailable sender (%s) before persistence', async () => {
    mocks.sender.findFirst.mockResolvedValue(null);
    await expect(scheduleEmails({ ownerId: 'owner', senderId: 'sender', recipients: ['one@example.com'], subject: 'Test', body: 'Test', startTime: new Date(), delayBetweenEmailsMs: 0, maxEmailsPerHour: 1, idempotencyKey: 'test-key' })).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
  });
});
