import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';
// @ts-expect-error The build scripts are plain JavaScript modules.
import { decodePng } from '../../scripts/png.mjs';

test.use({ deviceScaleFactor: 0.5 });

/** Average brightness of the 3D view, 0–255. */
async function brightness(page: Page) {
  const png = decodePng(await page.locator('#game').screenshot()) as { pixels: Uint8Array; channels: number };
  let sum = 0;
  for (let i = 0; i < png.pixels.length; i += png.channels) sum += png.pixels[i] + png.pixels[i + 1] + png.pixels[i + 2];
  return sum / ((png.pixels.length / png.channels) * 3);
}

async function chooseTime(page: Page, time: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  const panel = page.locator('#settings-panel');
  if (!(await panel.evaluate((d) => (d as HTMLDetailsElement).open))) await panel.locator('summary').click();
  await page.getByLabel('Time of day').selectOption(time);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('night falls when chosen: darker, lights on, and the clock reads 11 pm', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await chooseTime(page, 'noon');
  await expect(page.locator('#location')).toContainText('12:00 pm');
  const day = await brightness(page);
  await chooseTime(page, 'night');
  await expect(page.locator('#location')).toContainText('11:00 pm');
  const night = await brightness(page);
  expect(night).toBeLessThan(day * 0.6);
  const lights = await page.evaluate(() => (window as unknown as { simulator: { sky: () => { lightsOn: boolean } } }).simulator.sky().lightsOn);
  expect(lights).toBe(true);
});

test('sunset holds the sun low at 7:45 pm with the lights coming on', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await chooseTime(page, 'sunset');
  await expect(page.locator('#location')).toContainText('7:45 pm');
  const sky = await page.evaluate(
    () => (window as unknown as { simulator: { sky: () => { lightsOn: boolean; daylight: number } } }).simulator.sky(),
  );
  expect(sky.lightsOn).toBe(true);
  expect(sky.daylight).toBeGreaterThan(0.5);
  expect(sky.daylight).toBeLessThan(1);
});
