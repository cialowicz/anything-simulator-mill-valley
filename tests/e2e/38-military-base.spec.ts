import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

test('fast-travel to Bolinas Ridge Air Base and arrive by its gate', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Ridge Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 600);
  const where = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const base = world.airfields.find((f) => f.military)!;
    // The gate: where the road along the runway meets the flight line's west end.
    const gate = { x: (base.apron[0].x + base.apron[3].x) / 2, z: (base.apron[0].z + base.apron[3].z) / 2 };
    const a = game.active;
    return { mode: game.mode, gate: Math.hypot(a.x - gate.x, a.z - gate.z), height: a.y - base.apronElevation };
  });
  expect(where.mode).toBe('foot');
  // By the gate, standing on the base's level ground.
  expect(where.gate).toBeLessThan(60);
  expect(Math.abs(where.height)).toBeLessThan(0.6);
  await page.screenshot({ path: test.info().outputPath('arrival.png') });
});
