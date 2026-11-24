import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  scenery: unknown;
  app: import('playcanvas').AppBase;
};

/** Puts you on foot at a point, facing a direction, and lets the world build around you. */
async function standAt(page: import('@playwright/test').Page, x: number, z: number, yaw: number) {
  await page.evaluate(
    ([x, z, yaw]) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y, yaw });
    },
    [x, z, yaw],
  );
  await advanceTime(page, 1500);
}

test("Old Mill Park's real redwoods and a playground full of equipment", async ({ page, browserName }, info) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&hour=11');
  const park = await page.evaluate(() => {
    const { world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.pois.find((q) => q.name === 'Old Mill Park')!;
    return { x: p.x, z: p.z };
  });
  await standAt(page, park.x + 30, park.z, Math.PI / 2);
  const trees = await page.evaluate(() => {
    const { app, game } = (window as unknown as { simulator: Sim }).simulator;
    const chunks = app.root.find((e) => e.name.startsWith('Trees ')) as import('playcanvas').Entity[];
    let instances = 0;
    for (const c of chunks) for (const mi of c.render?.meshInstances ?? []) instances += mi.instancingCount;
    return { chunks: chunks.length, instances, x: game.walker.x };
  });
  expect(trees.chunks).toBeGreaterThan(0);
  expect(trees.instances).toBeGreaterThan(500);
  await info.attach('old-mill-park', { body: await page.screenshot(), contentType: 'image/png' });

  // A playground: its chunk is built with equipment in it, and the swing frame is solid.
  const playground = await page.evaluate(() => {
    const { world, scenery } = (window as unknown as { simulator: Sim }).simulator;
    const chunks = (scenery as { chunks: { pieces: { kind: string; x: number; z: number }[] }[] }).chunks;
    const swings = chunks.flatMap((c) => c.pieces).find((p) => p.kind === 'swings')!;
    return { x: swings.x, z: swings.z, ground: world.terrain.heightAt(swings.x, swings.z) };
  });
  await standAt(page, playground.x + 8, playground.z + 8, Math.PI / 4);
  const built = await page.evaluate(([x, z]) => {
    const { world, scenery } = (window as unknown as { simulator: Sim }).simulator;
    const chunks = (scenery as { chunks: { pieces: { x: number; z: number }[]; detail: unknown }[] }).chunks;
    const chunk = chunks.find((c) => c.pieces.some((p) => p.x === x && p.z === z))!;
    const y = world.terrain.heightAt(x, z);
    return { detail: chunk.detail !== null, solid: world.obstacles(x, z, 3).some((o) => o.height > y + 2) };
  }, [playground.x, playground.z]);
  expect(built.detail).toBe(true);
  expect(built.solid).toBe(true);
  await info.attach('playground', { body: await page.screenshot(), contentType: 'image/png' });
});
