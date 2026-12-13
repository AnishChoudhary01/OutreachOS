// Root .env describes the development backend; it must not enable React development code in a release bundle.
process.env.NODE_ENV = 'production';
const { build } = await import('vite');
await build({ configFile: 'apps/frontend/vite.config.ts' });
