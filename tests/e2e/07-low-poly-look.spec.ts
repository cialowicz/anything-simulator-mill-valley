import { expect, test } from '@playwright/test';

test('the game ships no image textures or model files', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  expect(resources.filter((url) => /\.(jpe?g|png|webp|ktx2|glb|gltf|wasm)(\?|$)/.test(url))).toEqual([]);
});
