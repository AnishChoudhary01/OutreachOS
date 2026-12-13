import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const health = await fetch('http://localhost:4000/api/health');
assert.equal(health.status, 200);
assert.equal((await health.json()).status, 'ok');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort();
  });
  await page.goto('http://localhost:5173/login');
  const login = page.getByRole('link', { name: 'Login with Google' });
  await login.waitFor();
  assert.equal(await login.getAttribute('href'), 'http://localhost:4000/api/auth/google');
  await login.click();
  await page.waitForURL('**/login?auth=unavailable');
  await page.getByText('Google sign-in is not configured yet.', { exact: false }).waitFor();
  mkdirSync('artifacts/local-deployment', { recursive: true });
  await page.screenshot({ path: 'artifacts/local-deployment/login-unconfigured.png', fullPage: true });
  console.log('Original API health, frontend login and missing-Google feedback passed; external requests blocked.');
} finally { await browser.close(); }
