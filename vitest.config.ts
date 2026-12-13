import { defineConfig } from 'vitest/config';
export default defineConfig({ esbuild: { jsx: 'automatic' }, test: { include: ['apps/**/*.test.{ts,tsx}'], testTimeout: 30000, hookTimeout: 30000, setupFiles: ['./apps/backend/tests/setup.ts'] } });
