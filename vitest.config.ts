import { defineConfig } from 'vitest/config';
export default defineConfig({ esbuild: { jsx: 'automatic' }, test: { testTimeout: 30000, hookTimeout: 30000, setupFiles: ['./apps/backend/tests/setup.ts'] } });
