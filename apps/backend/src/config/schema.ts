import { z } from 'zod';

const booleanEnv = (defaultValue: boolean) => z.enum(['true', 'false'], {
  error: 'Expected the literal string "true" or "false"',
}).transform((value) => value === 'true').default(defaultValue);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url().refine((value) => /^postgres(?:ql)?:\/\//.test(value), 'Expected a PostgreSQL URL'),
  REDIS_HOST: z.string().min(1).default('localhost'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().optional(),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  MIN_DELAY_BETWEEN_EMAILS_MS: z.coerce.number().int().nonnegative().max(86400000).default(2000),
  MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().positive().default(100),
  MAX_EMAILS_PER_HOUR_GLOBAL: z.coerce.number().int().positive().max(100000).default(1000),
  RATE_LIMIT_NAMESPACE: z.string().min(1).default('outreachos:limits:v3'),
  SMTP_ENCRYPTION_KEY: z.string().optional(),
  QUEUE_NAME: z.string().min(1).refine((value) => !value.includes(':'), 'Queue name must not contain :').default('outreachos-emails'),
  RECONCILIATION_BATCH_SIZE: z.coerce.number().int().positive().default(500),
  RECONCILIATION_INTERVAL_MS: z.coerce.number().int().min(100).default(1000),
  QUEUE_RECHECK_MS: z.coerce.number().int().min(100).default(30000),
  DELIVERY_LEASE_MS: z.coerce.number().int().min(1000).default(60000),
  DELIVERY_MAX_ATTEMPTS: z.coerce.number().int().positive().default(4),
  DELIVERY_BACKOFF_MS: z.coerce.number().int().positive().default(5000),
  ETHEREAL_HOST: z.string().min(1).default('smtp.ethereal.email'),
  ETHEREAL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  ETHEREAL_USER: z.string().optional(),
  ETHEREAL_PASSWORD: z.string().optional(),
  ETHEREAL_SECURE: booleanEnv(false),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().default('http://localhost:4000/api/auth/google/callback'),
  SESSION_SECRET: z.string().min(32),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  COOKIE_SECURE: booleanEnv(false),
  SLACK_CLIENT_ID: z.string().optional(),
  SLACK_CLIENT_SECRET: z.string().optional(),
  SLACK_REDIRECT_URI: z.string().url().default('http://localhost:4000/api/auth/slack/callback'),
  SLACK_NOTIFICATION_CHANNEL: z.string().optional(),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  ELASTICSEARCH_URL: z.string().url().default('http://localhost:9200'),
  ELASTICSEARCH_USERNAME: z.string().optional(),
  ELASTICSEARCH_PASSWORD: z.string().optional(),
  ELASTICSEARCH_INDEX: z.string().min(1).default('outreachos-emails-v2'),
  BULL_BOARD_ADMIN_EMAILS: z.string().default(''),
}).superRefine((config, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (config.ETHEREAL_PORT === 587 && config.ETHEREAL_SECURE) issue('ETHEREAL_SECURE', 'Port 587 uses STARTTLS; set ETHEREAL_SECURE=false');
  if (config.ETHEREAL_PORT === 465 && !config.ETHEREAL_SECURE) issue('ETHEREAL_SECURE', 'Port 465 uses implicit TLS; set ETHEREAL_SECURE=true');
  if (config.SMTP_ENCRYPTION_KEY && (config.SMTP_ENCRYPTION_KEY.length < 32 || /replace-with|placeholder/i.test(config.SMTP_ENCRYPTION_KEY))) issue('SMTP_ENCRYPTION_KEY', 'Use a strong independent SMTP encryption key of at least 32 characters');
  if ((config.ETHEREAL_USER || config.ETHEREAL_PASSWORD) && (config.ETHEREAL_HOST !== 'smtp.ethereal.email' || config.ETHEREAL_PORT !== 587 || config.ETHEREAL_SECURE)) issue('ETHEREAL_HOST', 'Only smtp.ethereal.email:587 with STARTTLS is approved');
  if (config.NODE_ENV === 'production') {
    if (!config.COOKIE_SECURE) issue('COOKIE_SECURE', 'Production requires COOKIE_SECURE=true and HTTPS');
    if (!config.FRONTEND_ORIGIN.startsWith('https://')) issue('FRONTEND_ORIGIN', 'Production frontend must use HTTPS');
    if (/replace-with|placeholder/i.test(config.SESSION_SECRET)) issue('SESSION_SECRET', 'Replace the example session secret before production');
    if (config.TOKEN_ENCRYPTION_KEY && (config.TOKEN_ENCRYPTION_KEY.length < 32 || /replace-with|placeholder/i.test(config.TOKEN_ENCRYPTION_KEY))) issue('TOKEN_ENCRYPTION_KEY', 'Use a strong generated encryption key in production');
    if (config.GOOGLE_CLIENT_ID && !config.GOOGLE_REDIRECT_URI.startsWith('https://')) issue('GOOGLE_REDIRECT_URI', 'Production OAuth callback must use HTTPS');
    if (config.SLACK_CLIENT_ID && !config.SLACK_REDIRECT_URI.startsWith('https://')) issue('SLACK_REDIRECT_URI', 'Production OAuth callback must use HTTPS');
  }
});

/** Errors contain field names and messages, never supplied configuration values. */
export function parseEnvironment(source: Record<string, string | undefined>) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n')}`);
  }
  return parsed.data;
}
