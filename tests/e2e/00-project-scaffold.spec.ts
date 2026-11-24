import { expect, test } from '@playwright/test';

test('the static build starts PlayCanvas and loads local game assets', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  await page.goto('/');
  await expect(page).toHaveTitle('Anything Simulator');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready');
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((entry) => entry.name),
  );
  for (const texture of ['asphalt', 'concrete', 'mud', 'rock', 'dirt', 'bark']) {
    expect(resources.some((url) => url.endsWith('/' + texture + '.jpg'))).toBe(true);
  }
  for (const vehicle of [
    'maluch',
    'pickup',
    'plane',
    'jet',
    'compact',
    'coupe',
    'hatchback',
    'minivan',
    'offroad',
    'sedan',
    'sport',
    'suv',
    'wagon',
  ]) {
    expect(
      resources.filter((url) => url.endsWith('/assets/models/' + vehicle + '.glb')),
    ).toHaveLength(1);
  }
  expect(resources.some((url) => url.endsWith('ammo.wasm.wasm'))).toBe(true);
  expect(errors).toEqual([]);
});
