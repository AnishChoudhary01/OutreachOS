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
  const worker = startWorker({ deliver: async (input) => {
    const result = await transport.sendMail(input);
    process.send?.({ event: 'smtp', messageId: result.messageId });
    if (process.argv[2] === 'crash-after-smtp') await new Promise(() => undefined);
    return { messageId: result.messageId };
  }, reserve: async () => ({ allowed: true, retryAt: Date.now() }), notify: async () => undefined });
  await worker.waitUntilReady();
  process.send?.({ event: 'ready' });
  closeWork = () => worker.close();
}
let closing = false;
process.on('message', async (message) => {
  if (message !== 'close' || closing) return; closing = true;
  await closeWork(); await reconciler.close(); await emailQueue.close();
  await closeRedisConnections(); await prisma.$disconnect();
  process.send?.({ event: 'closed' }); process.exit(0);
});
