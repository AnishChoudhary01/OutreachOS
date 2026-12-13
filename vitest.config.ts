import { defineConfig } from 'vitest/config';
export default defineConfig({ esbuild: { jsx: 'automatic' }, test: { setupFiles: ['./apps/backend/tests/setup.ts'] } });
