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
  await page.getByRole('button', { name: 'Looks' }).click();
  await page.getByLabel('Yellow checker cab').check();
  await expect(page.getByLabel('Yellow', { exact: true })).toBeChecked();
  await page.locator('#garage-done').click();
  const fitted = await page.evaluate(() => {
    const e = (window as unknown as { simulator: Sim }).simulator.game.entry('pickup')!;
    return { badge: e.loadout?.badge, paint: e.paint };
  });
  expect(fitted).toEqual({ badge: 'checker', paint: 0xf2c230 });
});

test('dress a car: flames, wheels, a finish and a plate, still on after a reload', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const toGarage = () =>
    page.evaluate(() => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const g = game.garages[0];
      game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
      const e = game.entry('pickup')!;
      e.physics.place(world, g.x, g.z, g.yaw);
      e.physics.body.wake();
      Object.assign(game.walker, game.entryPoint('pickup', -1));
      game.interact();
    });
  await toGarage();
  await advanceTime(page, 2000);
  await expect(page.locator('#garage')).toBeVisible();
  await expect(page.getByLabel('Flames')).toBeHidden();
  await page.getByRole('button', { name: 'Looks' }).click();
  await expect(page.getByLabel('Twin machine guns')).toBeHidden();
  await expect(page.getByLabel('Orange stripes')).toBeHidden();
  await page.getByLabel('Flames').check();
  await expect(page.getByLabel('Orange stripes')).toBeChecked();
  await page.getByLabel('Deep dish').check();
  await page.getByLabel('Gold wheels').check();
  await page.getByLabel('Chrome').check();
  // Typing drives nothing: W is a letter here.
  await page.getByLabel('License plate', { exact: true }).fill('wow 88!');
  await page.locator('#garage-mine').click();
  await page.locator('#garage-done').click();
  await advanceTime(page, 200);
  const worn = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return game.yourCar();
    });
  expect(await worn()).toMatchObject({ model: 'pickup', look: '44464-WOW 88' });
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { simulator?: Sim }).simulator?.game.yourCar()?.model === 'pickup', null, { timeout: 60_000 });
  expect(await worn()).toMatchObject({ model: 'pickup', look: '44464-WOW 88' });
});
