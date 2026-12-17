import { prisma } from '../dist/apps/backend/src/db.js';
import { emailQueue } from '../dist/apps/backend/src/queues/emailQueue.js';
import { closeRedisConnections, producerRedis } from '../dist/apps/backend/src/queues/redis.js';
import { elastic } from '../dist/apps/backend/src/services/search.js';
const timeout = setTimeout(() => process.exit(1), 12000); timeout.unref();
try {
  await prisma.$queryRaw`SELECT 1`;
  if (await producerRedis.ping() !== 'PONG') throw new Error('Redis readiness failed');
  const health = await elastic.cluster.health(); if (health.status === 'red') throw new Error('Search readiness failed');
  if (process.argv[2] === 'health-worker') { if (!(await emailQueue.getWorkers()).length) throw new Error('Worker not registered'); }
  else if (!(await fetch('http://127.0.0.1:4000/api/health', { signal: AbortSignal.timeout(3000) })).ok) throw new Error('API readiness failed');
} finally { await emailQueue.close(); await closeRedisConnections(); await elastic.close(); await prisma.$disconnect(); clearTimeout(timeout); }
