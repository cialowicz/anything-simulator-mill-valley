import { expect, test } from '@playwright/test';

test('the game ships no image textures or model files', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  expect(resources.filter((url) => /\.(jpe?g|png|webp|ktx2|glb|gltf|wasm)(\?|$)/.test(url))).toEqual([]);
});

test('buildings near you are drawn in full detail, and simple ones farther away', async ({ page }) => {
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  const counts = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const named = (name: string) => app.root.find((e) => e.name === name) as import('playcanvas').Entity[];
    return {
      detailed: named('Detailed buildings').filter((e) => e.enabled).length,
      far: named('Far buildings').filter((e) => e.enabled).length,
      hidden: named('Far buildings').filter((e) => !e.enabled).length,
    };
  });
  expect(counts.detailed).toBeGreaterThan(0);
  // Where detailed buildings show, the simple ones are hidden, and the rest stay simple.
  expect(counts.hidden).toBeGreaterThan(0);
  expect(counts.far).toBeGreaterThan(0);
});
