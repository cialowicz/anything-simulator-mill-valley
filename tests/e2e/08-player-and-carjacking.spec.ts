import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

const health = async (page: Page) => Number(await page.locator('#health').getAttribute('aria-valuenow'));

test('bail out of the Maluch at speed, recover, then take a car from traffic', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  await driveFor(page, ['w'], 3000);
  await expect(page.locator('#prompt')).toContainText('Jump out');
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('On foot');
  // A rag doll, not a tuck and roll (specs/34-ragdolls.md#you).
  await expect(page.locator('#speed')).toHaveText('Tumbling!');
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
  // The model and grade vary with the driver selected above.
  await driveFor(page, ['w'], 2500);
  expect((await state(page)).speed).toBeGreaterThan(3);
});

test('thrown down a steep hillside, you stop and are up within seconds, not at the bottom', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  // The steepest open grass on Mt. Tam's flank near the Panoramic Highway, thrown straight down it at 9 m/s.
  const start = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const h = (x: number, z: number) => world.terrain.heightAt(x, z);
    let best = { x: 0, z: 0, grade: 0, dx: 0, dz: 0 };
    for (let x = -4300; x <= -3300; x += 20)
      for (let z = -700; z <= 300; z += 20) {
        const gx = (h(x + 4, z) - h(x - 4, z)) / 8,
          gz = (h(x, z + 4) - h(x, z - 4)) / 8;
        const grade = Math.hypot(gx, gz);
        // Steady for 40 m down, so it's a hillside, not a bank.
        const dx = -gx / grade,
          dz = -gz / grade;
        const fall = (h(x, z) - h(x + dx * 40, z + dz * 40)) / 40;
        if (grade > best.grade && grade < 0.7 && fall > 0.35 && h(x, z) > 1 && !world.solid(x, z, 3, h(x, z), h(x, z) + 2)) best = { x, z, grade, dx, dz };
      }
    game.travel({ x: best.x, z: best.z, yaw: Math.atan2(-best.dx, -best.dz) });
    return best;
  });
  expect(start.grade).toBeGreaterThan(0.35);
  await advanceTime(page, 300);
  await page.evaluate(({ dx, dz }) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    game.tumble(new V3(dx * 9, 1.5, dz * 9));
  }, start);
  await advanceTime(page, 200);
  await expect(page.locator('#speed')).toHaveText('Tumbling!');
  // 4 s down at most, a second to get up.
  await advanceTime(page, 5200);
  await expect(page.locator('#speed')).toHaveText('Standing');
  const at = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { x: game.walker.x, z: game.walker.z };
  });
  expect(Math.hypot(at.x - start.x, at.z - start.z)).toBeLessThan(40);
});
