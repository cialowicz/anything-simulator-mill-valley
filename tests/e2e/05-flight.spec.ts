import { expect, test } from '@playwright/test';
import { aimSpeed } from '../../src/gameplay/simulation';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('taxi the A-37B onto the runway, take off with the mouse, turn, then reset', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await expect(page.locator('#prompt')).toContainText('Cessna A-37B');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Cessna A-37B');
  await expect(page.locator('#objective')).toContainText('take off');
  // The jet faces the runway. Aim a quarter turn right, along runway 30, and taxi onto it.
  const parked = await state(page);
  await look(page, Math.PI / 2 / aimSpeed, 0);
  await driveFor(page, ['w'], 500);
  for (let i = 0; i < 40; i++) {
    await advanceTime(page, 400);
    const s = await state(page);
    const turned = Math.atan2(Math.sin(s.yaw - parked.yaw), Math.cos(s.yaw - parked.yaw));
    if (turned < -1.4) break;
  }
  // Full power, and pull the mouse back (down) to raise the aim 10°, like a yoke.
  await look(page, 0, (10 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2000);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#objective').textContent())?.includes('Fly anywhere')) break;
  }
  await expect(page.locator('#objective')).toContainText('Fly anywhere');
  await advanceTime(page, 6000);
  const climbing = await state(page);
  expect(climbing.y).toBeGreaterThan(40);
  // Aim left and a little down: the airplane banks and turns.
  await look(page, -1 / aimSpeed, -0.1 / aimSpeed);
  await advanceTime(page, 8000);
  const turned = await state(page);
  expect(Math.cos(turned.yaw - climbing.yaw)).toBeLessThan(0.7);
  // Hold D: the rudder swings the nose right.
  const before = await state(page);
  await driveFor(page, ['d'], 3000);
  const after = await state(page);
  expect(Math.atan2(Math.sin(after.yaw - before.yaw), Math.cos(after.yaw - before.yaw))).toBeLessThan(-0.25);
  // Let go: the wings stay near level, with no rocking from side to side.
  let bank = 0;
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 500);
    bank = Math.max(
      bank,
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        return Math.abs(Math.asin(game.entry(game.mode)!.physics.body.right.y));
      }),
    );
  }
  expect(bank).toBeLessThan((15 * Math.PI) / 180);
  await expect(page.locator('#overlay')).toBeVisible();
  await page.keyboard.press('r');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('take off');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('On foot');
});
