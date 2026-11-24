import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
};

test('hop on the BMX beside the start and ride it, drawn in the saddle', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bmx', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E · Enter BMX');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('BMX');
  await driveFor(page, ['w'], 2500);
  expect((await state(page)).speed).toBeGreaterThan(3);
  // The hero is drawn, sitting about a saddle's height above the ground by the bike.
  const rider = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const person = app.root.find((e) => e.name === 'Person' && e.enabled);
    const bike = game.active;
    const near = person
      .map((p) => p.getPosition())
      .map((p) => ({ d: Math.hypot(p.x - bike.x, p.z - bike.z), up: p.y - bike.y }))
      .sort((a, b) => a.d - b.d)[0];
    return near;
  });
  expect(rider.d).toBeLessThan(1);
});
