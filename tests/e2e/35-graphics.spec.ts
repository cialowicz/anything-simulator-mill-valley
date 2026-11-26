import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  clock: { follow: (hour: number, time: string) => void };
  post: { active: boolean; frame: { bloom: { intensity: number } } | null };
  surfaceEffects: {
    marks: { segments: unknown[] };
    roadSpray: { list: unknown[] };
    bits: { list: { kind: string }[] };
  };
  world: import('../../src/world/map').MillValley;
  game: import('../../src/gameplay/simulation').Simulation;
};
// How many bytes of the town's terrain, roads, buildings and trees are still copied in ordinary memory.
const sceneryCopies = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const town = app.root.findByName('Mill Valley')!;
    const seen = new Set<unknown>();
    let copies = 0,
      chunks = 0;
    for (const chunk of town.children) {
      if (!/^(Terrain|Detail|Homes|Trees) /.test(chunk.name)) continue;
      chunks++;
      for (const render of (chunk as import('playcanvas').Entity).findComponents('render') as import('playcanvas').RenderComponent[])
        for (const mi of render.meshInstances) {
          const buffers = [mi.mesh?.vertexBuffer, ...(mi.mesh?.indexBuffer ?? []), mi.instancingData?.vertexBuffer];
          for (const b of buffers) {
            if (!b || seen.has(b) || !(b.storage instanceof ArrayBuffer)) continue;
            seen.add(b);
            copies += b.storage.byteLength;
          }
        }
    }
    return { copies, chunks, onChip: app.graphicsDevice._vram.vb };
  });

const sim = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.active);

test('High graphics blooms the lights at night, and Low draws without the extra pass', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=high');
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 600);
  expect(await sim(page)).toBe(true);
  const bloom = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.frame!.bloom.intensity);
  expect(bloom).toBeGreaterThan(0.02);
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  expect(await sim(page)).toBe(false);
});

type Light = { enabled: boolean; light: { castShadows: boolean; shadowResolution: number } };
const headlights = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: { root: { find: (f: (e: { name: string; enabled: boolean }) => boolean) => Light[] } } } }).simulator;
    const beams = app.root.find((e) => e.name === 'Headlights' && e.enabled);
    const pools = app.root.find((e) => e.name === 'Headlight pool' && e.enabled);
    return { beams: beams.map((b) => ({ shadows: b.light.castShadows, size: b.light.shadowResolution })), pools: pools.length };
  });

test('your headlights cast shadows on High, and traffic lights the road ahead of it at night', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=high');
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  const night = await headlights(page);
  expect(night.beams).toEqual([{ shadows: true, size: 2048 }]);
  expect(night.pools).toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(12, 'cycle'));
  await advanceTime(page, 600);
  const day = await headlights(page);
  expect(day.beams).toEqual([]);
  expect(day.pools).toBe(0);
});

test('on Low your headlights light the road without shadows', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low');
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  expect((await headlights(page)).beams).toEqual([{ shadows: false, size: expect.any(Number) }]);
});

test('a handbrake turn in the Maluch leaves skid marks on the road', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const b = game.car!.body;
    b.wake();
    b.velocity = b.forward.scale(16);
  });
  await page.keyboard.down('Space');
  await page.keyboard.down('a');
  await advanceTime(page, 1200);
  await page.keyboard.up('a');
  await page.keyboard.up('Space');
  const marks = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.surfaceEffects.marks.segments.length);
  expect(marks).toBeGreaterThan(3);
});

test('the wheels throw grass in clear weather and spray off a wet road in a storm', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  /** Sends the car along at `speed` m/s, from (x, z) when given. */
  const run = (at?: { x: number; z: number }, speed = 12) =>
    page.evaluate(
      ([at, speed]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const car = game.car!;
        if (at) car.place(world, at.x, at.z, 0);
        car.body.wake();
        car.body.velocity = car.body.forward.scale(speed);
      },
      [at, speed] as const,
    );
  const road = await page.evaluate(() => {
    const a = (window as unknown as { simulator: Sim }).simulator.game.active;
    return { x: a.x, z: a.z };
  });
  // Clear and dry: a long stretch of open grass nearby.
  const grass = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = game.active;
    const grassy = (x: number, z: number) => world.ground(x, z, 500).surface === 'grass';
    for (let r = 20; r < 1500; r += 10)
      for (let k = 0; k < 64; k++) {
        const x = a.x + r * Math.cos((k / 64) * 2 * Math.PI),
          z = a.z + r * Math.sin((k / 64) * 2 * Math.PI);
        // The car heads toward -z: grass all the way along 30 m.
        let ok = true;
        for (let d = -4; d <= 30 && ok; d += 2) ok = grassy(x, z - d) && grassy(x - 2, z - d) && grassy(x + 2, z - d);
        if (ok) return { x, z };
      }
    return null;
  });
  expect(grass).not.toBeNull();
  await run(grass!);
  await advanceTime(page, 80);
  await run();
  let clippings = 0;
  for (let i = 0; i < 12 && !clippings; i++) {
    await advanceTime(page, 80);
    clippings = await page.evaluate(
      () => (window as unknown as { simulator: Sim }).simulator.surfaceEffects.bits.list.filter((b) => b.kind === 'clipping').length,
    );
  }
  expect(clippings).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.surfaceEffects.roadSpray.list.length)).toBe(0);

  // A storm soaks the road, and the tires throw spray.
  await page.keyboard.press('Escape');
  await page.locator('#settings-panel summary').click();
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await run(road, 0);
  await advanceTime(page, 8000);
  await run(road);
  await advanceTime(page, 80);
  await run();
  let spray = 0;
  for (let i = 0; i < 12 && !spray; i++) {
    await advanceTime(page, 80);
    spray = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.surfaceEffects.roadSpray.list.length);
  }
  expect(spray).toBeGreaterThan(0);
});

test('the town keeps no copy of its scenery in memory, and rebuilds it after a graphics reset', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 1000);
  const built = await sceneryCopies(page);
  expect(built.chunks).toBeGreaterThan(20);
  expect(built.onChip).toBeGreaterThan(20e6);
  expect(built.copies).toBeLessThan(10e6);
  // Tag what's built now, then lose and restore the graphics as Safari can.
  const lost = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    for (const e of app.root.findByName('Mill Valley')!.children) (e as unknown as { old: boolean }).old = true;
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    // Kept: a lost context hands out no extensions.
    const ext = gl.getExtension('WEBGL_lose_context');
    (window as unknown as { lose: unknown }).lose = ext;
    ext?.loseContext();
    return !!ext;
  });
  expect(lost).toBe(true);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    (window as unknown as { lose: WEBGL_lose_context }).lose.restoreContext();
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: { app: { graphicsDevice: { contextLost: boolean } } } }).simulator.app.graphicsDevice.contextLost)).toBe(false);
  await advanceTime(page, 1000);
  const rebuilt = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const chunks = app.root.findByName('Mill Valley')!.children.filter((e) => /^(Terrain|Detail) /.test(e.name));
    return { chunks: chunks.length, old: chunks.filter((e) => (e as unknown as { old?: boolean }).old).length };
  });
  expect(rebuilt.chunks).toBeGreaterThan(20);
  expect(rebuilt.old).toBe(0);
  expect((await sceneryCopies(page)).copies).toBeLessThan(10e6);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('after-reset.png') });
});
