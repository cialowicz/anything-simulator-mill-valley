import { expect, test, type Page } from '@playwright/test';
import { Profile } from '../../src/world/ridge-profile';
import { advanceTime, driveFor, place, skipDrawing, startPlaying } from './controls';

type Simulator = {
  app: import('playcanvas').AppBase;
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  weather: { setting: string };
};
type View = [number, number, number];
async function capture(page: Page, name: string, eye: View, target: View) {
  await page.evaluate(
    ({ eye, target }) => {
      const { app } = (window as unknown as { simulator: Simulator }).simulator;
      const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
      camera.setPosition(...eye);
      camera.lookAt(...target);
      app.render();
    },
    { eye, target },
  );
  await page.screenshot({ path: test.info().outputPath(name + '.png') });
}

test('cross pit lane and the straight on foot above the racing surface', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=medium&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  const lap = new Profile(true);
  const p = lap.at(480, 30);
  await place(page, { ...p, yaw: p.yaw + Math.PI / 2 });
  await advanceTime(page, 500);
  await driveFor(page, ['w', 'Shift'], 6500);
  const pose = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Simulator }).simulator;
    const { x, y, z } = game.walker;
    const p = world.lagunitas!.lap.project(x, z)!;
    return { s: p.s, d: p.d, above: y - p.y };
  });
  expect(pose.s).toBeCloseTo(480, 0);
  expect(pose.d).toBeLessThan(9);
  expect(pose.above).toBeGreaterThan(6);
  const a = lap.at(435),
    b = lap.at(485);
  await capture(page, 'straight', [a.x, a.y + 2.5, a.z], [b.x, b.y + 4, b.z]);
  await capture(page, 'apron', [-5490, 512, -4382], [-5620, 376, -4340]);
  await place(page, { x: -5597, z: -4077 });
  await advanceTime(page, 1100);
  await capture(page, 'creek', [-5573, 370, -4074], [-5520, 365, -4087]);
  const approach = new Profile(false);
  const driver = approach.at(2036, 1.7);
  const turn = approach.at(2055, 5);
  await capture(page, 'sign', [driver.x, driver.y + 1.6, driver.z], [turn.x, turn.y + 1, turn.z]);
  await capture(page, 'grounds', [-5515, 510, -3940], [-5530, 365, -4190]);
  await page.evaluate(() => {
    (window as unknown as { simulator: Simulator }).simulator.weather.setting = 'stormy';
  });
  await advanceTime(page, 500);
  await capture(page, 'fork', [-5435, 382, -4064], [-5460, 368, -4052]);
});

test('the open inlet arch carries Fairfax–Bolinas Road', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=medium&traffic=off');
  await skipDrawing(page);
  await place(page, { x: -7752, z: -3772 });
  await advanceTime(page, 1700);
  const result = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Simulator }).simulator;
    const arch = world.inletArch!;
    return { height: game.walker.y, piers: world.piersOf(arch.edge).filter(p => p.along > 90 && p.along < 480).length };
  });
  expect(result.height).toBeGreaterThan(225);
  expect(result.piers).toBe(0);
  await capture(page, 'inlet', [-7520, 268, -3380], [-7760, 142, -3770]);
  await capture(page, 'other-bank', [-8010, 168, -4075], [-7760, 122, -3770]);
  await capture(page, 'channel', [-7790, 4, -3825], [-7760, 136, -3770]);
});
