import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { redisConnection } from './redis.js';
import { hasCanonicalJobId, stableJobId } from './jobIds.js';
export { stableJobId } from './jobIds.js';
export type EmailJob = { emailId: string };
export const emailQueue = new Queue<EmailJob>(env.QUEUE_NAME, { connection: redisConnection, defaultJobOptions: { attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: { count: 1000 }, removeOnFail: { count: 5000 } } });
export async function enqueueEmail(emailId: string, scheduledTime: Date, storedJobId = stableJobId(emailId)) {
  if (!hasCanonicalJobId(emailId, storedJobId)) {
    throw Object.assign(new Error('Legacy queue identity requires operator review; no job was created'), { statusCode: 409 });
  }
  return emailQueue.add('send-email', { emailId }, { jobId: stableJobId(emailId), delay: Math.max(0, scheduledTime.getTime() - Date.now()) });
}
