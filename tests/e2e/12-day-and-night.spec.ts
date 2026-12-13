import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, openSettings, skipDrawing } from './controls';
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
  await openSettings(page);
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
  const fill = () => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const { r, g, b } = app.scene.ambientLight;
    return { r, g, b };
  });
  const noon = await fill();
  expect(noon.b - noon.r).toBeGreaterThan(0.08);
  const day = await brightness(page);
  await chooseTime(page, 'night');
  await expect(page.locator('#location')).toContainText('11:00 pm');
  const night = await brightness(page);
  const moon = await fill();
  expect(moon.b).toBeGreaterThan(moon.g);
  expect(moon.g).toBeGreaterThan(0.21);
  expect(moon.g).toBeLessThan(noon.g * 0.5);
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

test('the town at night: streetlight pools, windows going out through the night, stars and the moon', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  type Group = { glow: { entity: { enabled: boolean }; mesh: { primitive: { count: number }[] } } };
  const at = async (hour: number) => {
    await page.evaluate((h) => {
      const s = (window as unknown as { simulator: { clock: { follow: (h: number, t: string) => void }; weather: { setting: string } } }).simulator;
      s.clock.follow(h, 'cycle');
      s.weather.setting = 'clear';
    }, hour);
    await advanceTime(page, 400);
    return page.evaluate(() => {
      const s = (window as unknown as {
        simulator: {
          scenery: { lights: { groups: Set<Group> }; glows: Set<{ name: string; enabled: boolean }> };
          nightSky: { moon: { enabled: boolean }; turning: { enabled: boolean } };
        };
      }).simulator;
      let lit = 0;
      for (const g of s.scenery.lights.groups) if (g.glow.entity.enabled) lit += g.glow.mesh.primitive[0].count;
      const pools = [...s.scenery.glows].filter((e) => e.name === 'Streetlight light' && e.enabled).length;
      return { lit, pools, moon: s.nightSky.moon.enabled, stars: s.nightSky.turning.enabled };
    });
  };
  const nine = await at(21);
  expect(nine.lit).toBeGreaterThan(0);
  expect(nine.pools).toBeGreaterThan(0);
  const eleven = await at(23);
  expect(eleven.moon).toBe(true);
  expect(eleven.stars).toBe(true);
  const three = await at(3);
  expect(three.lit).toBeLessThan(nine.lit * 0.5);
  const noon = await at(12);
  expect(noon).toMatchObject({ lit: 0, pools: 0, moon: false, stars: false });
});
