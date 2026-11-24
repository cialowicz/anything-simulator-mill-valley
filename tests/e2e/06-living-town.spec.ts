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
