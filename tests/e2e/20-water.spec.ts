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
  // The water's shaders compile (a shader that doesn't only logs an error and draws nothing).
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text());
  });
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
  expect(shaderErrors).toEqual([]);
});

test('the Pacific swell lifts a swimmer in the surf at Stinson Beach, more than the bay does', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  // Swim 2.5–3 m deep off a beach and watch how far the water lifts and drops you over 8 s.
  const bob = async (where: 'pacific' | 'bay') => {
    await page.evaluate((w) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      let x: number, z: number;
      if (w === 'pacific') {
        const town = game.layout.places.find((p) => p.name === 'Stinson Beach')!.place;
        // Out from the town toward the south-south-west until the water is 2.5 m deep.
        let s = 0;
        do {
          s += 2;
          x = town.x - 0.43 * s;
          z = town.z + 0.9 * s;
        } while (-world.terrain.heightAt(x, z) < 2.5);
      } else {
        // Out in Richardson Bay, east of the airfield, 12 m deep.
        x = 5000;
        z = 3000;
      }
      Object.assign(game.walker, { x, z, y: 0, vy: 0, swimming: true, underwater: false });
    }, where);
    let low = Infinity,
      high = -Infinity;
    for (let i = 0; i < 20; i++) {
      await advanceTime(page, 400);
      const y = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const swimming = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming);
    return { range: high - low, swimming };
  };
  const pacific = await bob('pacific');
  const bay = await bob('bay');
  expect(pacific.swimming).toBe(true);
  expect(bay.swimming).toBe(true);
  expect(pacific.range).toBeGreaterThan(0.35);
  expect(pacific.range).toBeGreaterThan(bay.range * 1.8);
});
