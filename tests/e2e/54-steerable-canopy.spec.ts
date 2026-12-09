// The steerable canopy (specs/54-steerable-canopy.md): open it in free fall, turn, dive, brake
// and land, through the keyboard.
import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, jumpTo, skipDrawing, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

/** Your heading, ground speed and sink, the canopy's bank, and how far its drawn wing leans from upright (degrees). */
async function flight(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const wing = app.root.findByName('Parachute') as import('playcanvas').Entity | null;
    return {
      yaw: w.yaw,
      speed: w.fall ? Math.hypot(w.fall.vx, w.fall.vz) : 0,
      sink: -w.vy,
      bank: w.fall?.wing?.bank ?? 0,
      drawn: Boolean(wing?.enabled),
      lean: wing ? (Math.acos(Math.min(1, wing.up.y)) * 180) / Math.PI : 0,
      falling: Boolean(w.fall),
      opened: Boolean(w.fall?.opened),
    };
  });
}

test('open the canopy, turn with D, dive with W, brake with S, and land standing', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  // 300 m over the airfield, falling.
  const start = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    Object.assign(w, { y: world.ground(w.x, w.z, 1e4).y + 300, vy: -20, airborne: true, fall: { vx: 0, vz: 0, opened: false, open: 0 } });
    return { x: w.x, z: w.z };
  });
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Free fall');
  await page.keyboard.press('e');
  await advanceTime(page, 4000);
  await expect(page.locator('#mode')).toHaveText('Parachute');
  await expect(page.locator('#prompt')).toHaveText('A/D turn · W dive · S flare');
  await expect(page.locator('#details')).toContainText('above the ground');
  const settled = await flight(page);
  expect(settled.opened).toBe(true);
  expect(settled.drawn).toBe(true);
  expect(settled.sink).toBeLessThan(6);

  // D: a banked turn to the right, the wing drawn leaning into it.
  await page.keyboard.down('d');
  await advanceTime(page, 2500);
  const turning = await flight(page);
  await page.keyboard.up('d');
  expect(Math.atan2(Math.sin(turning.yaw - settled.yaw), Math.cos(turning.yaw - settled.yaw))).toBeLessThan(-0.8);
  expect(turning.bank).toBeGreaterThan(0.5);
  expect(turning.lean).toBeGreaterThan(20);
  await advanceTime(page, 3000);

  // W: a dive, faster and steeper.
  const level = await flight(page);
  await page.keyboard.down('w');
  await advanceTime(page, 4000);
  const diving = await flight(page);
  await page.keyboard.up('w');
  expect(diving.speed).toBeGreaterThan(level.speed + 3);
  expect(diving.sink).toBeGreaterThan(level.sink + 2);
  expect(diving.lean).toBeLessThan(15);

  // Back over the airfield, 30 m up, hands up; then S brakes it to a slow glide.
  await page.evaluate((at) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    Object.assign(w, { x: at.x, z: at.z, y: world.ground(at.x, at.z, 1e4).y + 30 });
  }, start);
  await advanceTime(page, 2500);
  await page.keyboard.down('s');
  await advanceTime(page, 2500);
  const braked = await flight(page);
  expect(braked.falling).toBe(true);
  expect(braked.speed).toBeLessThan(6);
  for (let i = 0; i < 20 && (await flight(page)).falling; i++) await advanceTime(page, 500);
  await page.keyboard.up('s');
  await expect(page.locator('#mode')).toHaveText('On foot');
  const landed = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { knocked: game.knockedOut, health: game.health, tumble: Boolean(game.walker.tumble) };
  });
  expect(landed.knocked).toBe(0);
  expect(landed.tumble).toBe(false);
  expect(landed.health).toBe(100);
});
