import { config } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { Client } from '@elastic/elasticsearch';
import { fileURLToPath } from 'node:url';

config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const prisma = new PrismaClient();
const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: Number(process.env.REDIS_PORT || 6379), password: process.env.REDIS_PASSWORD || undefined, lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 5000, retryStrategy: () => null });
redis.on('error', () => undefined);
const elastic = new Client({ node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200', requestTimeout: 10000, auth: process.env.ELASTICSEARCH_USERNAME ? { username: process.env.ELASTICSEARCH_USERNAME, password: process.env.ELASTICSEARCH_PASSWORD || '' } : undefined });
let service = 'PostgreSQL';
try {
  const [row] = await prisma.$queryRaw`SELECT 1 AS connected, current_setting('server_version') AS version`;
  if (row.connected !== 1) throw new Error('Unexpected PostgreSQL response');
  console.log(`PostgreSQL ${row.version}: SELECT 1 passed`);
  service = 'Redis';
  await redis.connect();
  if (await redis.ping() !== 'PONG') throw new Error('Unexpected Redis response');
  const aof = await redis.config('GET', 'appendonly');
  if (aof[1] !== 'yes') throw new Error('Redis AOF is not enabled');
  const info = await redis.info('server');
  console.log(`Redis ${info.match(/redis_version:([^\r\n]+)/)?.[1] || 'unknown'}: PONG; AOF enabled`);
  service = 'Elasticsearch';
  const infoResponse = await elastic.info();
  const health = await elastic.cluster.health({ wait_for_status: 'yellow', timeout: '10s' });
  if (health.timed_out || !['green', 'yellow'].includes(health.status)) throw new Error('Elasticsearch is not ready');
  console.log(`Elasticsearch ${infoResponse.version.number}: ${health.status}; ${health.number_of_nodes} node(s); JavaScript client connection passed`);
} catch (error) {
  // Do not echo URLs, authentication material or raw provider errors.
  console.error(`${service} connectivity check failed (${error?.code || error?.name || 'unknown error'}). Inspect service health/logs.`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
  redis.disconnect();
  await elastic.close();
}
