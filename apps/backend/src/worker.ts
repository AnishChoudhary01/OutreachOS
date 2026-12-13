import { prisma } from './db.js';
import { startWorker } from './workers/emailWorker.js';
import { startQueueReconciler } from './services/queueOutbox.js';
import { emailQueue } from './queues/emailQueue.js';
import { closeRedisConnections } from './queues/redis.js';
import { processIndexOutbox, elastic } from './services/search.js';
const reconciler = startQueueReconciler();
const worker = startWorker();
const indexRecovery = processIndexOutbox().catch(() => console.warn('Index recovery deferred; delivery state is unaffected'));
console.log('Email worker started');
let closing = false;
async function shutdown() {
  if (closing) return; closing = true;
  const reconciliationStopped = reconciler.close();
  await worker.close(); // Drain accepted work and its DB commit before releasing shared resources.
  await reconciliationStopped;
  await emailQueue.close();
  await closeRedisConnections();
  await elastic.close();
  await indexRecovery;
  await prisma.$disconnect();
}
process.on('SIGINT', () => void shutdown()); process.on('SIGTERM', () => void shutdown());
