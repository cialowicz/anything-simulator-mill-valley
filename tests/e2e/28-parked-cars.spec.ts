import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
};

test('parked cars line the streets near the start; walk up to one, get in and drive it', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 500);
  // Drawn as scenery around town.
  const drawn = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    return { spots: game.parked.length, meshes: app.root.find((e) => e.name === 'Parked cars').length };
  });
  expect(drawn.spots).toBeGreaterThan(1000);
  expect(drawn.meshes).toBeGreaterThan(0);
  // The nearest parked car to the start: walk over to it.
  const target = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const s = game.layout.start;
    const c = game.parked.slice().sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    game.travel({ x: c.x + Math.cos(c.yaw) * 4, z: c.z - Math.sin(c.yaw) * 4, yaw: c.yaw });
    return c.id;
  });
  await advanceTime(page, 800);
  const live = await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry('parked-' + id);
    if (!e) return null;
    Object.assign(game.walker, game.entryPoint(e.id, -1));
    return { model: e.spec.name, live: game.parkedLive.has(id) };
  }, target);
  expect(live).not.toBeNull();
  expect(live!.live).toBe(true);
  // (A discovery's message may cover the prompt for a moment.)
  for (let i = 0; i < 20 && !(await page.locator('#prompt').textContent())?.includes('Enter'); i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E · Enter ' + live!.model);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText(live!.model);
  const before = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  await driveFor(page, ['w'], 2000);
  const after = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(2);
});
