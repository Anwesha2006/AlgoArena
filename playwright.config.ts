import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  outputDir: '.local/playwright',
  timeout: 90000,
  workers: 1,
  use: {
    baseURL: process.env.WEB_TEST_URL || 'http://localhost:3000',
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    viewport: { width: 1440, height: 960 },
  },
  expect: { timeout: 18000 },
});
