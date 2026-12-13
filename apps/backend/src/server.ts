import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db.js';
import { startQueueReconciler } from './services/queueOutbox.js';
import { emailQueue } from './queues/emailQueue.js';
import { closeRedisConnections } from './queues/redis.js';
import { startSlackConsumer } from './services/slack.js';
import { elastic, startIndexConsumer } from './services/search.js';
const reconciler = startQueueReconciler();
const indexing = startIndexConsumer();
const notifications = startSlackConsumer();
const server = app.listen(env.PORT, () => console.log(`API listening on ${env.PORT}`));
let closing = false;
async function shutdown() {
  if (closing) return; closing = true;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await reconciler.close();
  await Promise.all([indexing.close(), notifications.close()]);
  await emailQueue.close();
  await closeRedisConnections();
  await elastic.close();
  await prisma.$disconnect();
}
process.on('SIGINT', () => void shutdown()); process.on('SIGTERM', () => void shutdown());
