import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying } from './controls';

// Mesozoic Mountain (specs/45-mesozoic-mountain.md): the landing on Angel Island, its tour
// cars, and the paddock fences.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

const read = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.current;
    return { mode: game.mode, model: e?.model ?? null, paint: e?.paint ?? null, x: game.active.x, z: game.active.z };
  });

test('fast-travel to the landing, take a tour car, and drive it into a paddock fence', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Angel Island Barracks' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mesozoic Mountain Landing', exact: true }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  await expect(page.locator('#location')).toHaveText(/^(Mesozoic Mountain|Perimeter Road) · /);
  // The park is drawn.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.findByName('Mesozoic Mountain') !== null)).toBe(true);

  // Walk up to a tour car and get in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-tour-0', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const seated = await read(page);
  expect(seated).toMatchObject({ mode: 'park-tour-0', model: 'suv', paint: 0xe0b81e });

  // Set down 14 m from Brachiosaur Valley's fence, on the outside, facing it.
  const post = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const paddock = world.mesozoic!.paddocks[0];
    const runs = world.mesozoic!.fences[0];
    // The run whose ground is gentlest coming up to it from outside.
    const approach = runs.map(({ a, b }) => {
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const d = Math.hypot(m.x - paddock.x, m.z - paddock.z);
      const out = { x: (m.x - paddock.x) / d, z: (m.z - paddock.z) / d };
      const heights = [0, 4, 8, 12, 16].map((s) => world.terrain.heightAt(m.x + out.x * s, m.z + out.z * s));
      return { m, out, rise: Math.max(...heights) - Math.min(...heights) };
    });
    const { m, out } = approach.reduce((best, q) => (q.rise < best.rise ? q : best));
    // Forward is (−sin yaw, −cos yaw): toward the paddock.
    game.placeVehicle(m.x + out.x * 14, m.z + out.z * 14, Math.atan2(out.x, out.z));
    return { x: m.x, z: m.z, cx: paddock.x, cz: paddock.z };
  });
  await advanceTime(page, 1000);
  await driveFor(page, ['w'], 6000);
  const end = await read(page);
  // It reached the fence and stayed outside it.
  const fromMiddle = (p: { x: number; z: number }) => Math.hypot(p.x - post.cx, p.z - post.cz);
  expect(Math.hypot(end.x - post.x, end.z - post.z)).toBeLessThan(8);
  expect(fromMiddle(end)).toBeGreaterThan(fromMiddle(post));
});
