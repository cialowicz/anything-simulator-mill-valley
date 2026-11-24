import { expect, test } from '@playwright/test';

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
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  for (const file of ['data/mill-valley.json', 'data/mill-valley.bin'])
    expect(resources.filter((url) => url.endsWith('/' + file))).toHaveLength(1);
  expect(errors).toEqual([]);
});
