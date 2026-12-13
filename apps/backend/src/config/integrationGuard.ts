export function assertIntegrationEnvironment(config: Record<string, string | undefined>) {
  let url: URL;
  try { url = new URL(config.DATABASE_URL || ''); } catch { throw new Error('Integration database URL is missing or invalid'); }
  if (config.NODE_ENV !== 'test' || config.INTEGRATION_RUN_AUTHORIZED !== 'true' || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '5433' || url.pathname !== '/outreachos_integration' || url.username !== 'outreachos_test' || !['127.0.0.1', 'localhost'].includes(config.REDIS_HOST || '') || config.REDIS_PORT !== '6380' || !config.QUEUE_NAME?.startsWith('outreachos-integration-')) throw new Error('Refusing integration execution outside dedicated PostgreSQL/Redis test infrastructure');
  if (config.RATE_LIMIT_NAMESPACE && !config.RATE_LIMIT_NAMESPACE.startsWith('outreachos-integration-')) throw new Error('Integration rate namespace must be isolated');
  if (config.ETHEREAL_USER || config.ETHEREAL_PASSWORD || config.SLACK_CLIENT_ID || config.SLACK_CLIENT_SECRET || config.SLACK_NOTIFICATION_CHANNEL || config.GOOGLE_CLIENT_SECRET) throw new Error('External credentials are forbidden in automated integration tests');
}
