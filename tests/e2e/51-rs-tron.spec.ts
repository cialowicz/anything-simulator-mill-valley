import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation };

test('the RS Tron waits at the trailhead: walk up, get in and take off up the fire road', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Parked within 60 m of the Old Railroad Grade trailhead.
  const parked = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const v = game.layout.vehicles.find((s) => s.id === 'rstron')!;
    const trail = game.layout.places.find((p) => p.name === 'Old Railroad Grade')!.place;
    game.travel({ x: v.x + Math.cos(v.yaw) * 4, z: v.z - Math.sin(v.yaw) * 4, yaw: v.yaw });
    return { model: v.model, away: Math.hypot(v.x - trail.x, v.z - trail.z) };
  });
  expect(parked.model).toBe('rstron');
  expect(parked.away).toBeLessThan(60);
  await advanceTime(page, 800);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('rstron', -1));
  });
  for (let i = 0; i < 20 && !(await page.locator('#prompt').textContent())?.includes('Enter'); i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E · Enter RS Tron');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('RS Tron');
  const before = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  await driveFor(page, ['w'], 2500);
  const after = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { ...game.active, up: game.current!.physics.body.up.y };
  });
  // Quick off the line, and still on its wheels.
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(8);
  expect(after.up).toBeGreaterThan(0.8);
});
