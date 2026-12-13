// Validation only: importing configuration does not construct DB, Redis, SMTP or API clients.
try {
  const { env } = await import('./env.js');
  console.log('Environment syntax and configuration combinations are valid. Connectivity is not tested.');
  const groups = {
    'Google OAuth (Phase 1B)': [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET],
    'Ethereal SMTP (Phase 1B)': [env.ETHEREAL_USER, env.ETHEREAL_PASSWORD],
    'Slack OAuth/alerts (later live integration)': [env.SLACK_CLIENT_ID, env.SLACK_CLIENT_SECRET, env.SLACK_NOTIFICATION_CHANNEL, env.TOKEN_ENCRYPTION_KEY],
    'Bull Board allowlist (optional monitoring access)': [env.BULL_BOARD_ADMIN_EMAILS],
  };
  for (const [name, values] of Object.entries(groups)) console.log(`${name}: ${values.every((value) => value && !/replace-with|placeholder/i.test(value)) ? 'nonempty; validity unverified' : 'missing, empty, or placeholder configuration'}`);
  for (const [name, value] of Object.entries({ SESSION_SECRET: env.SESSION_SECRET, TOKEN_ENCRYPTION_KEY: env.TOKEN_ENCRYPTION_KEY })) {
    if (value && /replace-with|placeholder/i.test(value)) console.warn(`${name}: replace the example value before live verification`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Configuration validation failed');
  process.exitCode = 1;
}
