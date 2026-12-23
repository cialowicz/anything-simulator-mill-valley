import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

test('stop at a garage, fit twin machine guns, and fire them', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // Park the pickup on a garage pad and get in.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const g = game.garages[0];
    game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
    const e = game.entry('pickup')!;
    e.physics.place(world, g.x, g.z, g.yaw);
    e.physics.body.wake();
    Object.assign(game.walker, game.entryPoint('pickup', -1));
    game.interact();
  });
  await advanceTime(page, 2000);
  await expect(page.locator('#garage')).toBeVisible();
  await page.getByLabel('Twin machine guns').check();
  await page.locator('#garage-done').click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await expect(page.locator('#ammo')).toHaveText('Twin machine guns · 300 / 300');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.findByName('Garage parts') !== null)).toBe(true);
  await page.mouse.down();
  await advanceTime(page, 400);
  await page.mouse.up();
  await advanceTime(page, 100);
  const left = Number((await page.locator('#ammo').textContent())!.match(/(\d+) \/ 300/)![1]);
  expect(left).toBeLessThan(300);
  expect(left).toBeGreaterThan(280);
});

test('fit a sign earned at the taxi job, and find the pizza scooter by Gio', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.setItem('anything-simulator.activities.v1', JSON.stringify({ taxi: { runs: 20, stars: 45, bestShift: 5 }, pizzas: { delivered: 20, stars: 45, bestShift: 5 } }));
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('pizza-scooter')?.loadout?.badge)).toBe('pizza');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const g = game.garages[0];
    game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
    const e = game.entry('pickup')!;
    e.physics.place(world, g.x, g.z, g.yaw);
    e.physics.body.wake();
    Object.assign(game.walker, game.entryPoint('pickup', -1));
    game.interact();
  });
  await advanceTime(page, 2000);
  await expect(page.locator('#garage')).toBeVisible();
  await page.getByLabel('Yellow checker cab').check();
  await expect(page.getByLabel('Yellow', { exact: true })).toBeChecked();
  await page.locator('#garage-done').click();
  const fitted = await page.evaluate(() => {
    const e = (window as unknown as { simulator: Sim }).simulator.game.entry('pickup')!;
    return { badge: e.loadout?.badge, paint: e.paint };
  });
  expect(fitted).toEqual({ badge: 'checker', paint: 0xf2c230 });
});
