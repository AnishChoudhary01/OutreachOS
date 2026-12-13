import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
export function applicationEnvironment() {
  const config = parse(readFileSync(new URL('../.env', import.meta.url)));
  const target = new URL(config.DATABASE_URL || '');
  if (!['localhost', '127.0.0.1'].includes(target.hostname) || (target.port || '5432') !== '5432' || target.pathname !== '/outreachos' || config.NODE_ENV === 'test' || (config.REDIS_PORT && config.REDIS_PORT !== '6379') || config.QUEUE_NAME?.startsWith('outreachos-integration-')) throw new Error('Refusing a target other than the original local application environment');
  return config;
}
export const originalTables = ['User', 'Session', 'OAuthState', 'Sender', 'Schedule', 'Email', 'SlackConnection', 'EmailIndexOutbox'];
export async function emptyApplication(db) {
  const counts = {};
  for (const table of originalTables) {
    const [row] = await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}"`);
    counts[table] = row.count;
  }
  if (Object.values(counts).some((count) => count !== 0)) throw new Error('Unexpected application records exist; stop deployment and review counts before proceeding');
  return counts;
}
