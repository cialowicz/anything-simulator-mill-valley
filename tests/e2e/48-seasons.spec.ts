import { expect, test, type Page } from '@playwright/test';
import { advanceTime, openSettings, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sky = { lightsOn: boolean; daylight: number; sunElevation: number };
const skyNow = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { sky: () => Sky } }).simulator.sky());

/** Picks a setting in the menu's Settings and plays on. */
async function choose(page: Page, label: string, value: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await openSettings(page);
  await page.getByLabel(label).selectOption(value);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('winter brings an earlier sunset and a low noon sun, and summer brings them back', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await choose(page, 'Time of day', 'sunset');
  await expect(page.locator('#location')).toContainText('7:45 pm');

  await choose(page, 'Season', 'winter');
  await expect(page.locator('#location')).toContainText('4:40 pm');
  let sky = await skyNow(page);
  expect(sky.lightsOn).toBe(true);
  expect(sky.daylight).toBeGreaterThan(0.5);

  await choose(page, 'Time of day', 'noon');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeLessThan(30);

  await choose(page, 'Season', 'summer');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeGreaterThan(55);
  // The choice is remembered.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings') ?? '{}').season)).toBe('summer');
});
