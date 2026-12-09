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
