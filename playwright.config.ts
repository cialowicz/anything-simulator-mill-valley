import { defineConfig, devices } from '@playwright/test';

const previewUrl = 'http://127.0.0.1:4175';
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: previewUrl, trace: 'on-first-retry' },
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  // One line per test, so a stalled run shows where it stopped; failures become annotations.
  reporter: ci ? [['list'], ['github']] : 'list',
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4175 --strictPort',
    url: previewUrl,
  },
});
