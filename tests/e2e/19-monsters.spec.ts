import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  monsters: import('../../src/gameplay/monsters').Monsters;
};

test('monsters roam the Old Railroad Grade at night, and a rifle shot makes one disappear', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  // Fast travel appears once the game has run a frame.
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.locator('#settings-panel summary').click();
  await page.getByLabel('Time of day').selectOption('night');
  await page.getByRole('button', { name: 'Old Railroad Grade' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.monsters.groups.length)).toBeGreaterThan(0);

  // A zombie shambles up 14 m ahead.
  const id = await page.evaluate(() => {
    const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const fx = -Math.sin(w.yaw),
      fz = -Math.cos(w.yaw);
    const [z] = monsters.addGroup('zombie', w.x + fx * 14, w.z + fz * 14, 1);
    game.lookPitch = Math.atan2(z.y + 1.1 - (w.y + 1.5), 14);
    return z.id;
  });
  await advanceTime(page, 300);
  await expect(page.locator('#threat')).toBeVisible();
  await page.keyboard.press('4');
  // First person, so the crosshair looks straight out from the eyes.
  await page.keyboard.press('v');
  await advanceTime(page, 200);
  // Aim at it, wherever it has shambled to.
  await page.evaluate((zid) => {
    const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
    const z = monsters.monsters.find((m) => m.id === zid)!;
    const w = game.walker;
    const dx = z.x - w.x,
      dz = z.z - w.z;
    w.yaw = Math.atan2(-dx, -dz);
    game.lookPitch = Math.atan2(z.y + 1.1 - (w.y + 1.5), Math.hypot(dx, dz));
  }, id);
  await advanceTime(page, 100);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 100);
  const state = await page.evaluate((zid) => (window as unknown as { simulator: Sim }).simulator.monsters.monsters.find((m) => m.id === zid)?.state, id);
  expect(state).toBe('defeated');
  await advanceTime(page, 2400);
  const gone = await page.evaluate((zid) => !(window as unknown as { simulator: Sim }).simulator.monsters.monsters.some((m) => m.id === zid), id);
  expect(gone).toBe(true);
});
