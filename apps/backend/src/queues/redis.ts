import { Redis } from 'ioredis';
import { env } from '../config/env.js';
const options = { host: env.REDIS_HOST, port: env.REDIS_PORT, password: env.REDIS_PASSWORD || undefined };
export const redisConnection = new Redis({ ...options, maxRetriesPerRequest: null, lazyConnect: env.NODE_ENV === 'test' });
export const producerRedis = new Redis({ ...options, maxRetriesPerRequest: 1, commandTimeout: 5000, enableOfflineQueue: false, lazyConnect: env.NODE_ENV === 'test' });
for (const connection of [redisConnection, producerRedis]) connection.on('error', () => undefined);
export const newRedisConnection = () => { const connection = redisConnection.duplicate(); connection.on('error', () => undefined); return connection; };
export async function closeRedisConnections() { producerRedis.disconnect(); redisConnection.disconnect(); }
