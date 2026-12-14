import { assertIntegrationEnvironment } from '../../src/config/integrationGuard.js';
assertIntegrationEnvironment(process.env);
const { prisma } = await import('../../src/db.js');
const { emailQueue } = await import('../../src/queues/emailQueue.js');
const { closeRedisConnections } = await import('../../src/queues/redis.js');
const { startQueueReconciler } = await import('../../src/services/queueOutbox.js');
const reconciler = startQueueReconciler({}, 100);
let closeWork: () => Promise<void>;
if (process.argv[2] === 'api') {
  const { app } = await import('../../src/app.js');
  const server = app.listen(0, '127.0.0.1', () => {
    const address = server.address();
    process.send?.({ event: 'ready', port: typeof address === 'object' ? address?.port : 0 });
  });
  closeWork = () => new Promise<void>((resolve) => server.close(() => resolve()));
} else {
  const nodemailer = (await import('nodemailer')).default;
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const { startWorker } = await import('../../src/workers/emailWorker.js');
  const rateLimited = process.argv[2].startsWith('rate-limited-');
  const { resolveSenderSmtp } = await import('../../src/services/smtpAccounts.js');
  const worker = startWorker({ autorun: !['rate-limited-load', 'paused-worker'].includes(process.argv[2]), deliver: async (input, account) => {
    const startedAt = Date.now();
    if (rateLimited) process.send?.({ event: 'smtp_start', to: input.to, sender: account?.username, startedAt });
    const result = await transport.sendMail(input);
    if (rateLimited) await new Promise((resolve) => setTimeout(resolve, 40));
    process.send?.({ event: 'smtp', messageId: result.messageId, to: input.to, startedAt, finishedAt: Date.now() });
    if (process.argv[2] === 'crash-after-smtp' || process.argv[2] === 'rate-limited-crash') await new Promise(() => undefined);
    return { messageId: result.messageId };
  }, ...(rateLimited ? { resolveTransport: resolveSenderSmtp } : { reserve: async () => ({ allowed: true, retryAt: Date.now() }) }), notify: async () => undefined, onHourlyLimit: async (event) => { process.send?.({ event: 'hourly_limit', reason: event.reason }); } });
  process.on('message', (message) => { if (message === 'begin' && process.argv[2] === 'rate-limited-load') void worker.run().catch(() => undefined); });
  await worker.waitUntilReady();
  process.send?.({ event: 'ready' });
  closeWork = () => worker.close();
}
let closing = false;
process.on('message', async (message) => {
  if (message !== 'close' || closing) return; closing = true;
  const stopped = reconciler.close(); await closeWork(); await stopped; await emailQueue.close();
  await closeRedisConnections(); await prisma.$disconnect();
  process.send?.({ event: 'closed' }); process.exit(0);
});
