import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('the Maluch accelerates, brakes, reverses and stays upright on Miller Avenue', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  const start = await state(page);
  await driveFor(page, ['w'], 3000);
  const moving = await state(page);
  expect(moving.speed).toBeGreaterThan(8);
  expect(Math.hypot(moving.x - start.x, moving.z - start.z)).toBeGreaterThan(10);
  await expect(page.locator('#details')).toContainText('Pavement');
  await driveFor(page, ['s'], 2500);
  expect((await state(page)).speed).toBeLessThan(0.5);
  await driveFor(page, ['s'], 1500);
  expect((await state(page)).speed).toBeLessThan(-0.5);
  await driveFor(page, ['w'], 1200);
  await driveFor(page, ['Space'], 2500);
  await expect(page.locator('#speed')).toHaveText(/^[0-3] km\/h$/);
  // Still on its wheels.
  const upright = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return game.current!.physics.body.up.y;
  });
  expect(upright).toBeGreaterThan(0.9);
});
