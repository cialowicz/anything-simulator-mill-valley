import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('cars, people and airplanes are out and about downtown', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 5000);
  const counts = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as {
      simulator: {
        game: import('../../src/gameplay/simulation').Simulation;
        traffic: import('../../src/gameplay/traffic').Traffic;
      };
    }).simulator;
    const p = game.active;
    const near = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z) < 150;
    return {
      cars: traffic.cars.filter(near).length,
      moving: traffic.cars.filter((c) => c.speed > 1).length,
      people: traffic.people.filter(near).length,
      planesAloft: traffic.air!.planes.filter((a: { y: number }) => a.y > 50).length,
    };
  });
  expect(counts.cars).toBeGreaterThanOrEqual(1);
  expect(counts.moving).toBeGreaterThan(5);
  expect(counts.people).toBeGreaterThanOrEqual(1);
  expect(counts.planesAloft).toBeGreaterThanOrEqual(1);
});

test('out on the open Pacific, far from every road, the town keeps up without slowing the game', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 1000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    traffic: import('../../src/gameplay/traffic').Traffic;
    world: import('../../src/world/map').MillValley;
  };
  // Swimming 8 km west of downtown, miles from the nearest road.
  const depth = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const sea = { x: -8400, z: 3500 };
    (window as unknown as { home: { x: number; z: number } }).home = { x: game.walker.x, z: game.walker.z };
    Object.assign(game.walker, { x: sea.x, y: 0, z: sea.z, vy: 0 });
    return -world.terrain.heightAt(sea.x, sea.z);
  });
  expect(depth).toBeGreaterThan(5);
  // The page's clock is the test's, so time the steps from outside.
  const steps = 120;
  const start = Date.now();
  const cars = await page.evaluate((steps) => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    for (let i = 0; i < steps; i++) game.step(1 / 60, new Set());
    return traffic.cars.length;
  }, steps);
  // A step stays quick: looking for respawn spots no longer scans every road for every car.
  expect((Date.now() - start) / steps).toBeLessThan(8);
  // Back downtown, the traffic comes back around you.
  const near = await page.evaluate(() => {
    const { game, traffic, world } = (window as unknown as { simulator: Sim }).simulator;
    const home = (window as unknown as { home: { x: number; z: number } }).home;
    Object.assign(game.walker, { x: home.x, y: world.terrain.heightAt(home.x, home.z), z: home.z, vy: 0 });
    for (let i = 0; i < 60; i++) game.step(1 / 60, new Set());
    return traffic.cars.filter((c) => Math.hypot(c.x - home.x, c.z - home.z) < 900).length;
  });
  expect(near).toBeGreaterThanOrEqual(0.8 * cars);
});

test('downtown traffic keeps to one-way streets and to its lanes', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName);
  type Sim = { traffic: import('../../src/gameplay/traffic').Traffic };
  let checked = 0;
  for (let i = 0; i < 4; i++) {
    await advanceTime(page, 5000);
    const cars = await page.evaluate(() => {
      const { traffic } = (window as unknown as { simulator: Sim }).simulator;
      return traffic.cars.map((c) => {
        const p = traffic.lanePoint(c);
        return {
          backward: c.edge.oneway && !c.forward,
          offLane: !c.turning && Math.abs(c.avoid) < 0.01 ? Math.hypot(p.x - c.x, p.z - c.z) : 0,
          lanes: c.edge.lanes[c.forward ? 0 : 1],
          laneIndex: c.laneIndex,
        };
      });
    });
    for (const c of cars) {
      expect(c.backward).toBe(false);
      expect(c.offLane).toBeLessThan(0.5);
      expect(c.laneIndex).toBeLessThan(Math.max(1, c.lanes));
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(100);
});
