// Measures the game's memory in Safari's engine, as an iPhone at Medium: how high it goes while
// loading and what it settles to, with its graphics memory, and fails over the budgets
// (specs/35-graphics.md#memory). An iPhone 15 Pro gives a Safari page 2 GiB, graphics included.
//
//   npm run memory                                   build, serve and measure three loads
//   npm run memory -- --runs 5                       more loads
//   MEMORY_URL=http://127.0.0.1:4173/ npm run memory  against a build already served (or the live site)
//   npm run memory -- --quality low                  another graphics level
//
// An iPhone closes a tab that goes over its memory even for a moment, so what counts is the
// peak, not what the page settles to. macOS keeps each process's peak physical footprint (the
// number iOS goes by), so `footprint` reads the exact peak instead of sampling and missing a
// short spike. On a Mac the page's graphics memory sits in another process, so the engine's own
// count of it is added, as an iPhone counts it against the page. Playwright's WebKit on a Mac
// stands in for Safari on an iPhone: the numbers aren't the phone's, but they move with it.
// macOS only. Run `npx playwright install webkit`
// first if Playwright's browsers aren't installed.
import { devices, webkit } from '@playwright/test';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The median peak of a fresh load, in MB (about 1.8 GB on 6 December 2026, 3.3 GB on 5 December). */
const peakBudget = 2100;
/** The median settled size plus graphics memory, in MB (about 1.4 GB on 6 December 2026, 1.8–2.3 GB with the lights' leak). */
const keptBudget = 1600;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vite = join(root, 'node_modules', '.bin', 'vite');
const runsArg = process.argv.indexOf('--runs');
const runs = runsArg > 0 ? Number(process.argv[runsArg + 1]) : 3;
const qualityArg = process.argv.indexOf('--quality');
const quality = qualityArg > 0 ? process.argv[qualityArg + 1] : 'medium';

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

/** One fresh load to Ready to play, and a few seconds of the menu: the page's peak and settled size, and the graphics memory, in MB. */
async function measure(url, scratch) {
  const before = new Set(pagePids());
  const browser = await webkit.launch();
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro'] });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
    const address = new URL(url);
    address.searchParams.set('quality', quality);
    await page.goto(address.href);
    await page.waitForFunction(() => document.querySelector('#startup-status')?.textContent === 'Ready to play', null, { timeout: 180_000 });
    await page.waitForTimeout(8000);
    const graphics = await page.evaluate(() => {
      const v = window.simulator.app.graphicsDevice._vram;
      return (v.vb + v.ib + v.tex) / 1048576;
    });
    // The page's process is the one that grew; another session's WebKit would show up as a second.
    const grown = pagePids()
      .filter((pid) => !before.has(pid))
      .map((pid) => ({ pid, ...footprint(pid, join(scratch, `footprint-${pid}.json`)) }))
      .filter((p) => p.peak > 300);
    if (grown.length !== 1) throw new Error(`expected one page process over 300 MB, found ${grown.length}: is another WebKit running?`);
    return { ...grown[0], graphics };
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
  const peaks = [],
    kept = [];
  for (let i = 0; i < runs; i++) {
    const { peak, now, graphics } = await measure(url, scratch);
    peaks.push(peak);
    kept.push(now + graphics);
    console.log(`load ${i + 1} (${quality}): peak ${Math.round(peak)} MB, settled ${Math.round(now)} MB + ${Math.round(graphics)} MB of graphics`);
  }
  const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const peak = median(peaks),
    held = median(kept);
  failed = peak > peakBudget || held > keptBudget;
  console.log(`median peak ${Math.round(peak)} MB (budget ${peakBudget}): ${peak > peakBudget ? 'OVER' : 'ok'}`);
  console.log(`median settled with graphics ${Math.round(held)} MB (budget ${keptBudget}): ${held > keptBudget ? 'OVER' : 'ok'}`);
} finally {
  server?.kill();
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
