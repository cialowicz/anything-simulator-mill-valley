import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

// CI runners have no GPU. Without Mesa's llvmpipe, Chromium quietly falls back to SwiftShader,
// which is too slow for the gameplay tests to finish in time. Say so up front instead.
test('Linux CI draws WebGL with llvmpipe', async ({ page }) => {
  test.skip(!process.env.CI || process.platform !== 'linux', 'Only GPU-less Linux CI uses llvmpipe');
  await page.setContent('<canvas></canvas>');
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('canvas')!.getContext('webgl2');
    if (!gl) return 'no WebGL 2';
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
    expect(resources.filter((url) => url.endsWith('/' + file))).toHaveLength(1);
  expect(errors).toEqual([]);
});

/**
 * As GitHub Pages serves a project: the built files under /<repository>/, nothing compressed on
 * the way, and a 404 for everything else. `missed` lists what was asked for and not there.
 */
async function serveAsPages(folder: string, missed: string[]) {
  const root = resolve(process.env.LAN_OUT_DIR ?? 'dist');
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wav': 'audio/wav' };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    try {
      if (!path.startsWith(folder)) throw new Error('outside');
      const file = path.slice(folder.length) || 'index.html';
      const body = await readFile(join(root, file));
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-length': body.length }).end(body);
    } catch {
      missed.push(path);
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${folder}`, server };
}

test('the build plays from a subfolder, as on GitHub Pages', async ({ page }) => {
  const folder = '/anything-simulator-mill-valley/';
  const missed: string[] = [];
  const { url, server } = await serveAsPages(folder, missed);
  try {
    await page.goto(url + '?quality=low');
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Join game' })).toBeHidden();
    await page.getByRole('button', { name: 'Play' }).click();
    // The recordings load once you play.
    await page.waitForLoadState('networkidle');
    // Nothing is asked for outside the folder, or missing from it, except the lobby check
    // (there is no lobby here) and the favicon browsers ask a site's root for by themselves.
    expect(missed.filter((path) => path !== folder + 'net' && path !== '/favicon.ico')).toEqual([]);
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
