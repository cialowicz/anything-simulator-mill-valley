import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

const health = async (page: Page) => Number(await page.locator('#health').getAttribute('aria-valuenow'));

test('bail out of the Maluch at speed, recover, then take a car from traffic', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  await driveFor(page, ['w'], 3000);
  await expect(page.locator('#prompt')).toContainText('Jump out');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('On foot');
  await expect(page.locator('#speed')).toHaveText(/Rolling!|Tumbling!/);
  const hurt = await health(page);
  expect(hurt).toBeLessThan(100);
  // Lie still, get up, and rest until health creeps back.
  await advanceTime(page, 6000);
  await expect(page.locator('#speed')).toHaveText('Standing');
  await advanceTime(page, 4000);
  expect(await health(page)).toBeGreaterThan(hurt);

  // Step into the lane of a cautious driver and wait for them to stop.
  const car = await page.evaluate(() => {
    const { game, traffic, world } = (window as unknown as {
      simulator: {
        game: import('../../src/gameplay/simulation').Simulation;
        traffic: import('../../src/gameplay/traffic').Traffic;
        world: import('../../src/world/map').MillValley;
      };
    }).simulator;
    const w = game.walker;
    // A street that's gentle both along and across, so the taken car sits on all four wheels.
    const level = (c: { x: number; z: number; yaw: number }) => {
      const h = (x: number, z: number) => world.terrain.heightAt(x, z);
      const rx = Math.cos(c.yaw),
        rz = -Math.sin(c.yaw),
        fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      const across = Math.abs(h(c.x + rx * 1.5, c.z + rz * 1.5) - h(c.x - rx * 1.5, c.z - rz * 1.5)) / 3;
      const along = Math.abs(h(c.x + fx * 2.5, c.z + fz * 2.5) - h(c.x - fx * 2.5, c.z - fz * 2.5)) / 5;
      return across < 0.06 && along < 0.08;
    };
    // Where it will stop: about 6 m short of the player, who stands 35 m ahead.
    const stopsLevel = (c: (typeof traffic.cars)[number]) => {
      const q = traffic.pointAt(c.edge, c.forward, c.s + 29, c.lane);
      return level({ x: q.x, z: q.z, yaw: Math.atan2(-q.dx, -q.dz) });
    };
    const pick = traffic.cars
      .filter((c) => c.temper === 'cautious' && c.speed > 3 && !c.turning && c.edge.length - c.s > 45 && stopsLevel(c))
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    const p = traffic.pointAt(pick.edge, pick.forward, pick.s + 35, pick.lane);
    Object.assign(w, { x: p.x, z: p.z, y: world.ground(p.x, p.z, 1e4).y, yaw: pick.yaw + Math.PI });
    return pick.id;
  });
  await advanceTime(page, 6000);
  // Walk around to the driver's door.
  await page.evaluate((id) => {
    const { game, traffic } = (window as unknown as {
      simulator: { game: import('../../src/gameplay/simulation').Simulation; traffic: import('../../src/gameplay/traffic').Traffic };
    }).simulator;
    const c = traffic.cars.find((x) => x.id === id)!;
    const door = traffic.driverDoor(c);
    Object.assign(game.walker, { x: door.x, z: door.z });
  }, car);
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E · Take the');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toHaveText("Hey, that's my car!");
  const taken = await state(page);
  expect(taken.mode).toMatch(/^taken-/);
  await driveFor(page, ['w'], 1500);
  expect((await state(page)).speed).toBeGreaterThan(3);
});
