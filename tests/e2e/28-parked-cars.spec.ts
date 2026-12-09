import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
};

test('parked cars line the streets near the start; walk up to one, get in and drive it', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 500);
  // Drawn as scenery around town.
  const drawn = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    return { spots: game.parked.length, meshes: app.root.find((e) => e.name === 'Parked cars').length };
  });
  expect(drawn.spots).toBeGreaterThan(1000);
  expect(drawn.meshes).toBeGreaterThan(0);
  // The nearest street-parked car to the start: walk over to it.
  const target = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const s = game.layout.start;
    const c = game.parked
      .filter((p) => p.where === 'curb')
      .sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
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

test('a parked car 100 m off, shot with the rifle, becomes a real vehicle and takes the damage', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 500);
  // A curb car near the start with a clear line from 100 m behind it.
  const stand = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const s0 = game.layout.start;
    // The game's own vector, from any vehicle's position.
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    const near = game.parked.filter((c) => c.where === 'curb').sort((a, b) => Math.hypot(a.x - s0.x, a.z - s0.z) - Math.hypot(b.x - s0.x, b.z - s0.z));
    for (const c of near.slice(0, 200)) {
      const fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      const at = { x: c.x - fx * 100, z: c.z - fz * 100 };
      const y = world.ground(at.x, at.z, 1e4).y;
      const cy = world.ground(c.x, c.z, -1e4).y;
      const eye = { x: at.x, y: y + 1.55, z: at.z };
      const to = { x: c.x - eye.x, y: cy + 0.7 - eye.y, z: c.z - eye.z };
      const d = Math.hypot(to.x, to.y, to.z);
      const dir = { x: to.x / d, y: to.y / d, z: to.z / d };
      const hit = game.raycast(new V3(eye.x, eye.y, eye.z), new V3(dir.x, dir.y, dir.z), 120);
      if (hit?.target?.kind === 'vehicle' && Math.hypot(hit.point.x - c.x, hit.point.z - c.z) < 3) return { id: c.id, x: at.x, z: at.z, yaw: Math.atan2(-to.x, -to.z), pitch: Math.atan2(to.y, Math.hypot(to.x, to.z)), car: { x: c.x, z: c.z } };
    }
    return null;
  });
  expect(stand).not.toBeNull();
  await page.evaluate((s) => (window as unknown as { simulator: Sim }).simulator.game.travel({ x: s.x, z: s.z, yaw: s.yaw }), stand!);
  await advanceTime(page, 800);
  await page.keyboard.press('4');
  // First person aims straight from the eyes (no over-the-shoulder offset), matching the ray above.
  await page.keyboard.press('v');
  await advanceTime(page, 300);
  await expect(page.locator('#ammo')).toContainText('Rifle');
  await page.evaluate((s) => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    Object.assign(game.walker, { x: s.x, z: s.z, y: world.ground(s.x, s.z, 1e4).y, yaw: s.yaw, vy: 0, speed: 0, tumble: null, getUp: 1 });
    game.lookYaw = 0;
    game.lookPitch = s.pitch;
  }, stand!);
  await advanceTime(page, 300);
  // Still scenery from here, 100 m off.
  expect(await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.game.parkedLive.has(id), stand!.id)).toBe(false);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 300);
  const after = await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry('parked-' + id);
    const w = game.walker;
    return e ? { live: game.parkedLive.has(id), condition: e.condition, distance: Math.hypot(e.physics.body.position.x - w.x, e.physics.body.position.z - w.z) } : null;
  }, stand!.id);
  expect(after).not.toBeNull();
  expect(after!.live).toBe(true);
  expect(after!.condition).toBeLessThan(100);
  expect(after!.distance).toBeGreaterThan(80);
});
