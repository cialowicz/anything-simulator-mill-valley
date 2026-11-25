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
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  for (const file of ['data/mill-valley.json', 'data/mill-valley.bin'])
    expect(resources.filter((url) => url.endsWith('/' + file))).toHaveLength(1);
  expect(errors).toEqual([]);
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
