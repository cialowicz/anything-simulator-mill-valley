import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  vehicles: Map<string, { exhaust: 'steam' | 'smoke' | null; panesBroken: number }>;
};

test('crash the Maluch into a wall: it loses condition and smokes, and R tows it back', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#condition-value')).toHaveText('100%');
  // Point the Maluch at the nearest building wall, 25 m away, and floor it.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const body = game.car!.body;
    const p = body.position;
    let best: { x: number; z: number; d: number } | null = null;
    for (const b of world.buildings)
      for (const q of b.ring) {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (b.height > 3 && d > 20 && d < 60 && (!best || d < best.d)) best = { x: q.x, z: q.z, d };
      }
    // Mark the target so the test can drive at it.
    (window as unknown as { target: unknown }).target = best;
  });
  // Drive at full speed into the wall several times until the engine is hurting.
  for (let attempt = 0; attempt < 4; attempt++) {
    const condition = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('mine')!.condition);
    if (condition < 60) break;
    await page.evaluate(() => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const t = (window as unknown as { target: { x: number; z: number } }).target;
      const car = game.car!;
      const p = car.body.position;
      // Back off 25 m from the corner and face it.
      const dx = t.x - p.x,
        dz = t.z - p.z;
      const l = Math.hypot(dx, dz);
      const x = t.x - (dx / l) * 25,
        z = t.z - (dz / l) * 25;
      car.resetState();
      car.place(world, x, z, Math.atan2(-dx, -dz));
      car.body.wake();
      car.body.velocity = car.body.forward.scale(16);
    });
    await driveFor(page, ['w'], 2500);
  }
  const hurt = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('mine')!.condition);
  expect(hurt).toBeLessThan(60);
  await expect(page.locator('#condition-value')).toHaveText(`${Math.round(hurt)}%`);
  await expect(page.locator('#condition')).toHaveClass(/hurt|low/);
  // The telemetry shows only speed and the surface; the condition has its own bar.
  await expect(page.locator('#details')).not.toContainText('condition');
  const exhaust = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.vehicles.get('mine')!.exhaust);
  expect(['steam', 'smoke']).toContain(exhaust);
  // Hitting a wall that hard breaks glass.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.vehicles.get('mine')!.panesBroken)).toBeGreaterThan(0);

  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  await expect(page.locator('#condition-value')).toHaveText('100%');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('mine')!.dents.length)).toBe(0);
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.vehicles.get('mine')!.panesBroken)).toBe(0);
});
