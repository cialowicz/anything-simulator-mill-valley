import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, keepDrawing, skipDrawing, startPlaying, until } from './controls';

const zip = promisify(gzip);

// CI runners have no GPU. Without Mesa's llvmpipe, Chromium quietly falls back to SwiftShader,
// which is too slow for the gameplay tests to finish in time. Say so up front instead.
test('Linux CI draws WebGL with llvmpipe', async ({ page }) => {
  test.skip(!process.env.CI || process.platform !== 'linux', 'Only GPU-less Linux CI uses llvmpipe');
  await page.setContent('<canvas></canvas>');
  const renderer = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    // The browser says why it gave no context, if it does.
    let why = '';
    canvas.addEventListener('webglcontextcreationerror', (event) => (why = (event as WebGLContextEvent).statusMessage));
    const gl = canvas.getContext('webgl2');
    if (!gl) return 'no WebGL 2' + (why ? ': ' + why : '');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  });
  expect(renderer, 'install libegl1 and libgl1-mesa-dri, and launch Chromium with ANGLE on EGL').toContain('llvmpipe');
});

test('the static build starts PlayCanvas and loads the Mill Valley map', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  await page.goto('/?quality=low');
  await expect(page).toHaveTitle('Anything Simulator');
  await expect(page.getByRole('status')).toHaveText('Ready to play', { timeout: 30_000 });
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  for (const file of ['data/mill-valley.json', 'data/mill-valley.pack.bin'])
    // Asked for once, by the map's version (`?v=…`).
    expect(resources.filter((url) => new URL(url).pathname.endsWith('/' + file) && /^\?v=\w+$/.test(new URL(url).search))).toHaveLength(1);
  expect(errors).toEqual([]);
});

/**
 * As GitHub Pages serves a project: the built files under /<repository>/, compressed on the way
 * (so the length sent is the compressed one), and a 404 for everything else. `missed` lists what
 * was asked for and not there.
 */
async function serveAsPages(folder: string, missed: string[]) {
  const root = resolve(process.env.LAN_OUT_DIR ?? 'dist');
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wav': 'audio/wav' };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    try {
      if (!path.startsWith(folder)) throw new Error('outside');
      const file = path.slice(folder.length) || 'index.html';
      const body = await zip(await readFile(join(root, file)), { level: 1 });
      const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-encoding': 'gzip', 'content-length': body.length };
      res.writeHead(200, headers).end(body);
    } catch {
      missed.push(path);
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${folder}`, server };
}

test('the build plays from a subfolder, as on GitHub Pages', async ({ page }) => {
  // Loads the map and plays: close to the usual 30 s on a busy or GPU-less machine.
  test.slow();
  const folder = '/anything-simulator-mill-valley/';
  const missed: string[] = [];
  const { url, server } = await serveAsPages(folder, missed);
  try {
    // What the status line says as the map downloads.
    await page.addInitScript(() => {
      const said: string[] = [];
      (window as unknown as { said: string[] }).said = said;
      document.addEventListener('DOMContentLoaded', () => {
        const status = document.getElementById('startup-status')!;
        new MutationObserver(() => said.push(status.textContent ?? '')).observe(status, { childList: true, characterData: true, subtree: true });
      });
    });
    await page.goto(url + '?quality=low');
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Join game' })).toBeHidden();
    // The loading bar knows how much is coming, though the server doesn't say.
    const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    const downloading = said.filter((text) => text.startsWith('Downloading'));
    expect(downloading.length).toBeGreaterThan(0);
    for (const text of downloading) expect(text).toMatch(/^Downloading Mill Valley… \d+ of \d+ MB$/);
    await page.getByRole('button', { name: 'Play' }).click();
    // The recordings load once you play.
    await page.waitForLoadState('networkidle');
    // Nothing is asked for outside the folder, or missing from it, except the lobby check
    // (there is no lobby here) and the favicon browsers ask a site's root for by themselves.
    expect(missed.filter((path) => path !== folder + 'net' && path !== '/favicon.ico')).toEqual([]);
    // A shared link's picture is where the page says it is on Pages, and players don't download it.
    const picture = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!).pathname;
    expect(picture.startsWith(folder)).toBe(true);
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname));
    expect(loaded).not.toContain(picture);
    expect((await page.request.get(new URL(picture, url).href)).ok()).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('?stats shows the frame rate and draw calls', async ({ page }) => {
  await page.goto('/?quality=low&stats');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  const overlay = page.locator('#stats');
  await expect(overlay).toContainText(/\d+ fps/);
  await expect(overlay).toContainText(/worst \d+\.\d ms/);
  await expect(overlay).toContainText(/[1-9]\d* draw calls/);
  await expect(overlay).toHaveCSS('pointer-events', 'none');
});

test('without ?stats there is no overlay', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('#stats')).toHaveCount(0);
});

// The browser-test helpers (specs/00-project-scaffold.md#browser-test-tools).
type Counted = { simulator: { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation }; drawn: number };
const drawn = (page: Page) => page.evaluate(() => (window as unknown as Counted).drawn);
const gameTime = (page: Page) => page.evaluate(() => (window as unknown as Counted).simulator.game.time);

test('skipDrawing steps the game without drawing it, drawNow draws once, and keepDrawing draws again', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const w = window as unknown as Counted;
    w.drawn = 0;
    w.simulator.app.on('postrender', () => w.drawn++);
  });
  await advanceTime(page, 480);
  expect(await drawn(page)).toBeGreaterThan(3);
  await skipDrawing(page);
  const [frames, time] = [await drawn(page), await gameTime(page)];
  await advanceTime(page, 1000);
  expect(await drawn(page)).toBe(frames);
  expect(await gameTime(page)).toBeCloseTo(time + 1, 1);
  const before = await gameTime(page);
  await drawNow(page);
  expect(await drawn(page)).toBe(frames + 1);
  expect(await gameTime(page)).toBe(before);
  await keepDrawing(page);
  await advanceTime(page, 480);
  expect(await drawn(page)).toBeGreaterThan(frames + 3);
});

test('until waits in game time, and fails once the game seconds given have passed', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const from = await gameTime(page);
  const took = await until(page, (from) => (window as unknown as Counted).simulator.game.time >= from + 2, 10, from);
  expect(took).toBeGreaterThanOrEqual(2);
  expect(took).toBeLessThan(2.5);
  const before = await gameTime(page);
  await expect(until(page, () => false, 3)).rejects.toThrow(/after 3 s of game time/);
  expect(await gameTime(page)).toBeCloseTo(before + 3, 0);
});
