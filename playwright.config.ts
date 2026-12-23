import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Some specs import game modules in Node to compare against the browser.
// Give their survey imports the same string export as Vite's ?raw loader.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith('file:') || !url.endsWith('.csv?raw')) return nextLoad(url, context);
    const csv = readFileSync(new URL(url), 'utf8');
    return { format: 'module', source: 'export default ' + JSON.stringify(csv), shortCircuit: true };
  },
});

const previewUrl = 'http://127.0.0.1:4175';
const ci = !!process.env.CI;
// GPU-less Linux (CI) draws WebGL in software. Mesa's llvmpipe is several times faster than
// Chromium's default SwiftShader, and headless Firefox on Linux has no WebGL at all, so it
// runs headed. CI wraps the tests in xvfb-run to give it a display.
const linux = process.platform === 'linux';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: previewUrl, trace: 'on-first-retry' },
  workers: 1,
  // Loading the game alone takes up to 30 s on a slow CI runner, Playwright's default for a whole
  // test. Leave room for the load (`loadTimeout` in controls.ts, 60 s) and a short test after it.
  timeout: 90_000,
  // Sharded by test rather than by file, so a file of long tests doesn't load one shard. The
  // multiplayer tests run in order on one LAN server, with individual retries. CI gives the
  // file a job of its own and leaves it out of the shards.
  fullyParallel: true,
  testIgnore: process.env.E2E_WITHOUT_MULTIPLAYER ? ['**/31-multiplayer.spec.ts'] : [],
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  // One line per test, so a stalled run shows where it stopped; failures become annotations.
  reporter: ci ? [['list'], ['github']] : 'list',
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // On Linux, run full Chromium in its new headless mode rather than Playwright's default
        // headless shell, which composites WebGL frames about twice as slowly on llvmpipe.
        ...(linux ? { channel: 'chromium' } : {}),
        launchOptions: linux ? { args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] } : {},
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        headless: !linux,
        // Firefox probes the GPU as it starts and blocks WebGL if the probe fails or is slow, as
        // on a cold CI runner now and then ("no WebGL 2" twice in seven runs on 8 December).
        // llvmpipe draws WebGL fine, so skip the blocklist.
        launchOptions: linux ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {},
      },
    },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4175 --strictPort',
    url: previewUrl,
  },
});
