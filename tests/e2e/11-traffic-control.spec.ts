import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  control: import('../../src/gameplay/traffic-control').TrafficControl;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

test('downtown has stop signs, and a driver waits at a red light', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  const stops = await page.evaluate(() => {
    const { control, world } = (window as unknown as { simulator: Sim }).simulator;
    return control.approaches.filter((a) => a.kind === 'stop' && Math.hypot(world.nodes[a.node].x, world.nodes[a.node].z) < 400).length;
  });
  expect(stops).toBeGreaterThan(5);

  // Walk over to the nearest signalized intersection and watch a car come up to a red light.
  const id = await page.evaluate(() => {
    const { game, traffic, control, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    // The nearest signalized approach long enough to drive up to.
    const a = control.approaches
      .filter((x) => x.kind === 'signal' && x.edge.length > 90)
      .sort((x, y) => Math.hypot(world.nodes[x.node].x - w.x, world.nodes[x.node].z - w.z) - Math.hypot(world.nodes[y.node].x - w.x, world.nodes[y.node].z - w.z))[0];
    // Wait for the start of this approach's red.
    let t = traffic.time;
    while (control.light(a, t) !== 'red' || control.redFor(a, t) > 0.2) t += 0.1;
    traffic.time = t;
    const p = control.post(a);
    // Stand on the sidewalk, clear of the lane.
    Object.assign(w, { x: p.x - a.dz * 3, z: p.z + a.dx * 3, y: world.ground(p.x, p.z, 1e4).y });
    traffic.clear();
    const car = traffic.addCar(a.edge, a.forward, Math.max(3, control.stopLine(a) - 60), 'cautious');
    car.speed = 10;
    return car.id;
  });
  await advanceTime(page, 9000);
  const result = await page.evaluate((carId) => {
    const { traffic, control, app } = (window as unknown as { simulator: Sim }).simulator;
    const car = traffic.cars.find((c) => c.id === carId)!;
    const a = control.approach(car.edge, car.forward)!;
    const lit = app.root.find((e) => e.name === 'Signal lamps' && e.enabled && (e.parent?.enabled ?? false)).length;
    return { speed: car.speed, gap: control.stopLine(a) - (car.s + car.length / 2), light: control.light(a, traffic.time), lit };
  }, id);
  expect(result.light).toBe('red');
  expect(result.speed).toBeLessThan(0.3);
  expect(result.gap).toBeGreaterThanOrEqual(0);
  expect(result.gap).toBeLessThan(5);
  expect(result.lit).toBeGreaterThan(0);
});
