import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  weather: import('../../src/gameplay/weather').Weather;
  app: import('playcanvas').AppBase;
};

test('a storm brings rain and bigger waves, and you can dive into the bay and float back up', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.locator('#settings-panel summary').click();
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  const storm = await page.evaluate(() => {
    const { weather, app } = (window as unknown as { simulator: Sim }).simulator;
    return { wind: weather.wind, rain: weather.rain, falling: app.root.findByName('Rain')!.enabled };
  });
  expect(storm.wind).toBeGreaterThan(15);
  expect(storm.rain).toBeGreaterThan(0.9);
  expect(storm.falling).toBe(true);

  // Into deep water out in the bay.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const t = world.terrain;
    let best = { x: 0, z: 0, h: 0 };
    for (let x = t.minX; x < t.maxX; x += 40)
      for (let z = t.minZ; z < t.maxZ; z += 40) {
        const h = t.heightAt(x, z);
        if (h < best.h) best = { x, z, h };
      }
    Object.assign(game.walker, { x: best.x, z: best.z, y: -1.25 });
  });
  await advanceTime(page, 300);
  await page.keyboard.down('c');
  await advanceTime(page, 2500);
  await page.keyboard.up('c');
  await expect(page.locator('body')).toHaveClass(/underwater/);
  await expect(page.locator('#breath')).toBeVisible();
  await advanceTime(page, 12000);
  await expect(page.locator('body')).not.toHaveClass(/underwater/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming)).toBe(true);
});
