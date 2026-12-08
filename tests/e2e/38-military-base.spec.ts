import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

test('fast-travel to Bolinas Mesa Air Base and arrive by its Humvees and tanks', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 600);
  const where = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const base = world.airfields.find((f) => f.military)!;
    const a = game.active;
    const nearest = (model: string) =>
      Math.min(...game.vehicles.filter((v) => v.model === model && v.id.startsWith('base-')).map((v) => Math.hypot(v.physics.body.position.x - a.x, v.physics.body.position.z - a.z)));
    return { mode: game.mode, humvee: nearest('humvee'), tank: nearest('tank'), height: a.y - base.apronElevation };
  });
  expect(where.mode).toBe('foot');
  // Beside the row, standing on the base's level ground.
  expect(where.humvee).toBeLessThan(20);
  expect(where.tank).toBeLessThan(20);
  expect(Math.abs(where.height)).toBeLessThan(0.6);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('arrival.png') });
});
