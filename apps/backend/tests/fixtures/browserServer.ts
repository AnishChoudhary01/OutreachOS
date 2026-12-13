import { assertIntegrationEnvironment } from '../../src/config/integrationGuard.js';
assertIntegrationEnvironment(process.env);
if (process.env.BROWSER_TEST_AUTHORIZED !== 'true') throw new Error('Browser fixture launcher required');
const { app } = await import('../../src/app.js');
const { prisma } = await import('../../src/db.js');
const { startQueueReconciler } = await import('../../src/services/queueOutbox.js');
const { startIndexConsumer, elastic } = await import('../../src/services/search.js');
const { emailQueue } = await import('../../src/queues/emailQueue.js');
const { closeRedisConnections } = await import('../../src/queues/redis.js');
const reconciler = startQueueReconciler({}, 200); const indexing = startIndexConsumer(200);
// Real API, sessions, queue and search; no email worker or notification consumer.
const server = app.listen(4100, '127.0.0.1', () => process.send?.('ready'));
process.on('message', async (message) => { if (message !== 'close') return;
  await new Promise<void>((resolve) => server.close(() => resolve())); await reconciler.close(); await indexing.close();
  await emailQueue.close(); await closeRedisConnections(); await elastic.close(); await prisma.$disconnect(); process.exit(0);
});
