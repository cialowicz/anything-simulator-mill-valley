import { defineConfig, devices } from '@playwright/test';

const previewUrl = 'http://127.0.0.1:4175';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: previewUrl },
  workers: 1,
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4175 --strictPort',
    url: previewUrl,
  },
});
