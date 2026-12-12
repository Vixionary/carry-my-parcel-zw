import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: 1,
  use: {
    baseURL: process.env.WEB_APP_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
  },
});
