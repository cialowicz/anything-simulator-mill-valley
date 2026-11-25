import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  world: import('../../src/world/map').MillValley;
};

test('fire the pistol at a car, then knock someone over with the bat', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('2');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 12 / 12');

  // Stand 10 m down the road from the nearest NPC car, facing it.
  const carId = await page.evaluate(() => {
    const { game, traffic, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    // The nearest car (not a motorcycle: its rider would take the shot).
    const car = [...traffic.cars].filter((c) => c.width > 1.2).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    car.stunned = 1e9;
    car.speed = 0;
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
  await expect(page.locator('#ammo')).toHaveText('Pistol · 11 / 12');
  const health = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.cars.find((c) => c.id === id)!.health, carId);
  expect(health).toBeLessThan(100);

  // Bat: someone right in front of you goes down.
  await page.keyboard.press('1');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('Bat');
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 1.3, z: p.z + Math.cos(yaw) * 1.3, y: p.y, yaw });
    return p.id;
  });
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((p) => p.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);
});
