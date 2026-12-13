import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './apps/frontend/browser', testMatch: '**/*.spec.ts', workers: 1, fullyParallel: false,
  timeout: 30000, expect: { timeout: 10000 }, reporter: 'list', outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:5174', viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Kolkata', browserName: 'chromium', headless: true, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
});
