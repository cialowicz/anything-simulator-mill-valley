// Measures how high the game's memory goes while it loads in Safari's engine, as an iPhone,
// and fails over the budget (specs/35-graphics.md#memory).
//
//   npm run memory                                   build, serve and measure three loads
//   npm run memory -- --runs 5                       more loads
//   MEMORY_URL=http://127.0.0.1:4173/ npm run memory  against a build already served (or the live site)
//
// An iPhone closes a tab that goes over its memory even for a moment, so what counts is the
// peak, not what the page settles to. macOS keeps each process's peak physical footprint (the
// number iOS goes by), so `footprint` reads the exact peak instead of sampling and missing a
// short spike. Playwright's WebKit on a Mac stands in for Safari on an iPhone: the numbers
// aren't the phone's, but they move with it. macOS only. Run `npx playwright install webkit`
// first if Playwright's browsers aren't installed.
import { devices, webkit } from '@playwright/test';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The median peak of a fresh load, in MB, the game must stay under (about 2.2 GB on 5 December 2026, 2.6 GB before). */
const budget = 2400;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vite = join(root, 'node_modules', '.bin', 'vite');
const runsArg = process.argv.indexOf('--runs');
const runs = runsArg > 0 ? Number(process.argv[runsArg + 1]) : 3;

if (process.platform !== 'darwin') {
  console.error('npm run memory reads the peak with macOS `footprint`; run it on a Mac.');
  process.exit(2);
}

/** A free TCP port on this machine. */
function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Starts `vite preview` and resolves once it's answering. */
async function preview(dist, port) {
  const server = spawn(vite, ['preview', '--outDir', dist, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('vite preview stopped');
    try {
      if ((await fetch(url)).ok) return { server, url };
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  throw new Error('vite preview did not start');
}

/** Playwright's WebKit page processes now running. */
function pagePids() {
  const out = spawnSync('pgrep', ['-f', 'WebContent.Development'], { encoding: 'utf8' }).stdout;
  return out.split('\n').filter(Boolean);
}

/** A process's peak and current physical footprint, in MB. */
function footprint(pid, file) {
  execFileSync('footprint', ['-j', file, pid], { stdio: 'ignore' });
  const p = JSON.parse(readFileSync(file, 'utf8')).processes[0];
  return { peak: p.auxiliary.phys_footprint_peak / 1048576, now: p.footprint / 1048576 };
}

/** One fresh load to Ready to play, and a few seconds of the menu: the page's peak, in MB. */
async function measure(url, scratch) {
  const before = new Set(pagePids());
  const browser = await webkit.launch();
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro'] });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('#startup-status')?.textContent === 'Ready to play', null, { timeout: 180_000 });
    await page.waitForTimeout(5000);
    // The page's process is the one that grew; another session's WebKit would show up as a second.
    const grown = pagePids()
      .filter((pid) => !before.has(pid))
      .map((pid) => ({ pid, ...footprint(pid, join(scratch, `footprint-${pid}.json`)) }))
      .filter((p) => p.peak > 300);
    if (grown.length !== 1) throw new Error(`expected one page process over 300 MB, found ${grown.length}: is another WebKit running?`);
    return grown[0];
  } finally {
    await browser.close();
  }
}

const scratch = mkdtempSync(join(tmpdir(), 'anything-simulator-memory-'));
let server;
let failed = false;
try {
  let url = process.env.MEMORY_URL;
  if (!url) {
    console.log('Building the game…');
    const build = spawnSync(vite, ['build', '--outDir', join(scratch, 'dist'), '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
    if (build.status !== 0) throw new Error('vite build failed');
    const started = await preview(join(scratch, 'dist'), await freePort());
    server = started.server;
    url = started.url;
  }
  const peaks = [];
  for (let i = 0; i < runs; i++) {
    const { peak, now } = await measure(url, scratch);
    peaks.push(peak);
    console.log(`load ${i + 1}: peak ${Math.round(peak)} MB, ${Math.round(now)} MB after`);
  }
  const median = [...peaks].sort((a, b) => a - b)[Math.floor(peaks.length / 2)];
  failed = median > budget;
  console.log(`median peak ${Math.round(median)} MB; budget ${budget} MB: ${failed ? 'OVER' : 'ok'}`);
} finally {
  server?.kill();
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
