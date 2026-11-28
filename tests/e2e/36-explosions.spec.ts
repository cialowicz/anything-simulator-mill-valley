import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  world: import('../../src/world/map').MillValley;
  effects: import('../../src/engine/effects').Effects;
};

test('shoot an NPC car until it burns and blows up in a fireball', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('2');
  await advanceTime(page, 160);
  // Stand 10 m down the road from the nearest car, facing it; it's one shot from stalling.
  const carId = await page.evaluate(() => {
    const { game, traffic, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const car = [...traffic.cars].filter((c) => c.width > 1.2).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    car.stunned = 1e9;
    car.speed = 0;
    car.health = 10;
    const p = traffic.pointAt(car.edge, car.forward, car.s + 10, car.lane);
    const y = world.ground(p.x, p.z, car.y + 3).y;
    Object.assign(w, { x: p.x, z: p.z, y, yaw: Math.atan2(-(car.x - p.x), -(car.z - p.z)) });
    game.lookPitch = Math.atan2(car.y + 0.7 - (y + 1.5), Math.hypot(car.x - p.x, car.z - p.z));
    return car.id;
  });
  await advanceTime(page, 300);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const car = () =>
    page.evaluate((id) => {
      const { traffic, effects } = (window as unknown as { simulator: Sim }).simulator;
      const c = traffic.cars.find((q) => q.id === id)!;
      return { disabled: c.disabled, fire: c.fire, burnt: c.burnt, explosions: effects.explosions };
    }, carId);
  const lit = await car();
  expect(lit.disabled).toBe(true);
  expect(lit.fire).toBeGreaterThan(0);
  expect(lit.explosions).toBe(0);
  // Five seconds later it goes up.
  await advanceTime(page, 5400);
  const after = await car();
  expect(after.burnt).toBe(true);
  expect(after.explosions).toBeGreaterThanOrEqual(1);
});

test('your car catches fire, throws you out when it explodes, and Delete tows it back', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#details')).toContainText('100% condition');
  // A wreck's worth of damage at once: it's at 0% and burning.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.current!;
    game.damageVehicle(e, 300);
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('On fire');
  await advanceTime(page, 5400);
  const out = await page.evaluate(() => {
    const { game, effects } = (window as unknown as { simulator: Sim }).simulator;
    return { mode: game.mode, health: game.health, burnt: game.entry('mine')!.burnt, explosions: effects.explosions };
  });
  expect(out.mode).toBe('foot');
  expect(out.burnt).toBe(true);
  expect(out.health).toBeLessThan(100);
  expect(out.explosions).toBe(1);
  // Up again, back into the shell, and tow it home.
  await advanceTime(page, 5000);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('mine', -1));
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Burnt out');
  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  await expect(page.locator('#details')).toContainText('100% condition');
});

test('a blast nearby shakes the view, a far one barely does, and it settles', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  type Shaky = Sim & { cameraRig: { shake: { trauma: number } } };
  const blastAt = (meters: number) =>
    page.evaluate((d) => {
      const { game } = (window as unknown as { simulator: Shaky }).simulator;
      const w = game.walker;
      game.blasts.push({ at: { x: w.x + d, y: w.y + 1, z: w.z } as never, big: true } as never);
    }, meters);
  const trauma = () => page.evaluate(() => (window as unknown as { simulator: Shaky }).simulator.cameraRig.shake.trauma);
  await blastAt(8);
  await advanceTime(page, 50);
  expect(await trauma()).toBeGreaterThan(0.5);
  await advanceTime(page, 2500);
  expect(await trauma()).toBe(0);
  await blastAt(200);
  await advanceTime(page, 50);
  expect(await trauma()).toBe(0);
});
