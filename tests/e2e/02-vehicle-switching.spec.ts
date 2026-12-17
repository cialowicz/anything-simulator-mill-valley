import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('a car stays where you park it and can be entered again', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  // No traffic: a passing motorcycle could shove you off your walk back to the car.
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  await driveFor(page, ['w'], 2500);
  await driveFor(page, ['Space'], 3000);
  await advanceTime(page, 1000);
  const parked = await state(page);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('On foot');
  // Walk a few steps away and back again.
  await driveFor(page, ['s'], 1200);
  await expect(page.locator('#prompt')).not.toContainText('Maluch');
  await driveFor(page, ['w'], 1200);
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Maluch');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  const again = await state(page);
  expect(again.mode).toBe('mine');
  expect(Math.hypot(again.x - parked.x, again.z - parked.z)).toBeLessThan(0.3);
});

test('turning in the gap between lab cars changes the E prompt and the car entered', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab');
  await skipDrawing(page);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation };
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const a = game.entry('lab-maluch')!.physics.body.position;
    const b = game.entry('lab-compact')!.physics.body.position;
    // Slightly nearer the Maluch, with a door of each car in reach.
    const x = a.x + (b.x - a.x) * 0.45;
    const z = a.z + (b.z - a.z) * 0.45;
    const y = game.world.ground(x, z, a.y + 1).y;
    Object.assign(game.walker, { x, y, z, yaw: Math.atan2(x - a.x, z - a.z) });
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Maluch');
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.walker.yaw += Math.PI;
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Compact');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  expect((await state(page)).mode).toBe('lab-compact');
});
