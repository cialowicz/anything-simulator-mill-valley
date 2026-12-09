import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
  audio: { state: { rustle: number; lastSample: string | null } };
};

test('knock a streetlight flat with the Maluch, then rustle through a bush', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  // Into your car, 20 m from the streetlight nearest the start, heading for it at 15 m/s.
  const id = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const s = game.layout.start;
    const light = game.furniture!.poles.filter((p) => p.kind === 'streetlight').sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    const e = game.entry(game.layout.yours)!;
    const dir = { x: Math.cos(light.yaw), z: -Math.sin(light.yaw) };
    e.physics.place(world, light.x - dir.x * 20, light.z - dir.z * 20, Math.atan2(-dir.x, -dir.z));
    Object.assign(game.walker, game.entryPoint(e.id, -1));
    game.interact();
    e.physics.body.velocity = e.physics.body.velocity.scale(0).add({ x: dir.x * 15, y: 0, z: dir.z * 15 } as never);
    e.physics.body.wake();
    return light.id;
  });
  await advanceTime(page, 2500);
  const after = await page.evaluate((poleId) => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.furniture!.poles[poleId];
    return { state: p.state, speed: game.active.speed, condition: game.current!.condition, drawn: app.root.findByName('Fallen streetlight') !== null };
  }, id);
  expect(after.state).toBe('down');
  expect(after.drawn).toBe(true);
  expect(after.speed).toBeGreaterThan(5);
  expect(after.condition).toBeLessThan(100);

  // Through a bush near the start: the leaves rustle.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const forest = (window as unknown as { simulator: { forest: import('../../src/world/trees').Forest } }).simulator.forest;
    const s = game.layout.start;
    let bush: { x: number; z: number } | null = null;
    for (let r = 50; !bush && r < 2000; r += 50) bush = [...forest.within(s.x - r, s.z - r, s.x + r, s.z + r)].find((t) => t.kind === 'bush' && !world.roadAt(t.x, t.z)) ?? null;
    const e = game.current!;
    e.physics.place(world, bush!.x, bush!.z + 1, 0);
    e.physics.body.velocity = e.physics.body.velocity.scale(0).add({ x: 0, y: 0, z: -6 } as never);
    e.physics.body.wake();
  });
  let loudest = 0;
  for (let i = 0; i < 15; i++) {
    await advanceTime(page, 80);
    loudest = Math.max(loudest, await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.rustle));
  }
  expect(loudest).toBeGreaterThan(0);
});
