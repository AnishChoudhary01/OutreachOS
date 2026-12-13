import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import viteConfig from '../../frontend/vite.config.js';

afterEach(() => vi.unstubAllEnvs());
describe('Vite root environment configuration', () => {
  it('uses repository root for env files and an absolute frontend root', () => {
    const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
    if (typeof viteConfig.envDir !== 'string') throw new Error('Vite envDir must point to the repository root');
    expect(resolve(viteConfig.envDir)).toBe(root);
    expect(resolve(viteConfig.root!)).toBe(resolve(root, 'apps/frontend'));
  });
  it('loads public overrides without exporting backend-only variables', () => {
    vi.stubEnv('VITE_API_URL', 'https://unit-api.example.com');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-only-private-value');
    const env = loadEnv('development', viteConfig.envDir!, viteConfig.envPrefix);
    expect(env.VITE_API_URL).toBe('https://unit-api.example.com');
    expect(env.GOOGLE_CLIENT_SECRET).toBeUndefined();
    expect(env.DATABASE_URL).toBeUndefined();
    expect(Object.keys(env).every((key) => key.startsWith('VITE_'))).toBe(true);
  });
});
