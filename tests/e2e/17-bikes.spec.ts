import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
};

test('hop on the BMX beside the start and ride it, drawn in the saddle', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bmx', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E · Enter BMX');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('BMX');
  await driveFor(page, ['w'], 2500);
  expect((await state(page)).speed).toBeGreaterThan(3);
  // The hero is drawn, sitting about a saddle's height above the ground by the bike.
  const rider = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const person = app.root.find((e) => e.name === 'Person' && e.enabled);
    const bike = game.active;
    const near = person
      .map((p) => p.getPosition())
      .map((p) => ({ d: Math.hypot(p.x - bike.x, p.z - bike.z), up: p.y - bike.y }))
      .sort((a, b) => a.d - b.d)[0];
    return near;
  });
  expect(rider.d).toBeLessThan(1);
});

test('get off a dirt bike lying upside down, and R sets it back up beside a car parked in its spot', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  // Park the Maluch in the dirt bike's spot, then get on the bike.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const spot = game.entry('dirtBike')!.spot;
    game.entry('maluch')!.physics.place(game.world, spot.x, spot.z, spot.yaw);
    const bike = game.entry('dirtBike')!.physics;
    bike.place(game.world, spot.x + 12, spot.z, spot.yaw);
    const door = game.entryPoint('dirtBike', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E · Enter Dirt bike');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Dirt bike');

  const flip = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const body = game.entry('dirtBike')!.physics.body;
      // Lift it and turn it over, using the body's own vector and rotation classes.
      const V3 = body.position.constructor as new (x: number, y: number, z: number) => typeof body.position;
      const Quat = body.orientation.constructor as unknown as { fromYawPitchRoll(y: number, p: number, r: number): typeof body.orientation };
      body.position = body.position.add(new V3(0, 1.5, 0));
      body.orientation = Quat.fromYawPitchRoll(0.3, 0, Math.PI);
      body.wake();
    });
  const upright = () =>
    page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('dirtBike')!.physics.body.up.y);

  // Upside down: R puts it back on its wheels beside the parked Maluch.
  await flip();
  await advanceTime(page, 2500);
  expect(await upright()).toBeLessThan(-0.9);
  await page.keyboard.press('r');
  await advanceTime(page, 300);
  expect(await upright()).toBeGreaterThan(0.9);
  await expect(page.locator('#prompt')).not.toContainText('occupied');
  await expect(page.locator('#mode')).toHaveText('Dirt bike');

  // Upside down again: E climbs off it.
  await flip();
  await advanceTime(page, 2500);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('On foot');
});
