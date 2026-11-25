import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('choose a place for directions, follow the turn sign, and open the big map', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await page.getByLabel('Directions').selectOption({ label: 'Richardson Bay Airfield' });
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const sign = page.locator('#direction');
  await expect(sign).toBeVisible();
  await expect(sign.locator('.text')).toHaveText(/^(Turn (left|right)( onto .+)?|Arrive at Richardson Bay Airfield)$/);
  await expect(sign.locator('.distance')).toHaveText(/\d+(\.\d)? (ft|mi)/);
  const route = await page.evaluate(() => (window as unknown as { simulator: { nav: { route: { length: number } | null } } }).simulator.nav.route?.length ?? 0);
  expect(route).toBeGreaterThan(3000);

  await expect(page.locator('#bigmap')).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(page.locator('#bigmap')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#bigmap')).toBeHidden();
});
