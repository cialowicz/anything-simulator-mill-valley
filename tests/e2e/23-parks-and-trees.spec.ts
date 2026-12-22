import { expect, test } from '@playwright/test';
import { watershedCamera } from '../../scripts/perf-stats.ts';
import { advanceTime, pickGraphics, startPlaying, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  scenery: unknown;
  app: import('playcanvas').AppBase;
};

test('on Low a forest beside the circuit switches crowns without replacing its instance buffers', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const result = await page.evaluate(() => {
    type Chunk = { center: { x: number; z: number }; trees: import('playcanvas').Entity | null };
    type View = { chunks: Chunk[]; update: (eye: import('playcanvas').Vec3, budget: number) => void };
    const { scenery, app } = (window as unknown as { simulator: Sim & { scenery: View } }).simulator;
    const chunk = scenery.chunks.find(c => c.trees?.render?.meshInstances.length)!;
    const trees = chunk.trees!;
    const draws = trees.render!.meshInstances;
    const original = draws.map(d => ({ mesh: d.mesh, buffer: d.instancingData!.vertexBuffer }));
    const triangles = () => draws.reduce((n, d) => n + d.instancingCount * d.mesh!.primitive[0].count / 3, 0);
    const full = triangles();
    const eye = app.root.findByName('Camera')!.getPosition().clone();
    function move(meters: number) {
      eye.set(chunk.center.x + meters, eye.y, chunk.center.z);
      scenery.update(eye, 0);
      return chunk.trees === trees && draws.every((d, i) => d.instancingData!.vertexBuffer === original[i].buffer);
    }
    // Distances to the center include the chunk's half diagonal of 226 m.
    const retained = move(750);
    const simpler = triangles() < full;
    const returned = move(400);
    const restored = draws.every((d, i) => d.mesh === original[i].mesh);
    move(1300);
    return { retained, simpler, returned, restored, released: chunk.trees === null };
  });
  expect(result).toEqual({ retained: true, simpler: true, returned: true, restored: true, released: true });
});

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
    // A chunk with multiple variants should have separate world bounds for
    // its batches even after the render component takes ownership of them.
    const independent = chunks.some(c => {
      const draws = c.render?.meshInstances ?? [];
      return draws.some(mi => mi.cull && mi.aabb.center.distance(draws[0].aabb.center) > 1);
    });
    return { chunks: chunks.length, instances, independent, x: game.walker.x };
  });
  expect(trees.chunks).toBeGreaterThan(0);
  expect(trees.instances).toBeGreaterThan(500);
  expect(trees.independent).toBe(true);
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

test('a car driven corner-first into a tree stops at its drawn trunk', async ({ page, browserName }, info) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&hour=11');
  await skipDrawing(page);
  // The nearest big single-trunk tree to the start with a clear, level run-up from the south.
  const setup = await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { forest: import('../../src/world/trees').Forest } }).simulator;
    const { game, world, forest } = sim;
    const s = game.layout.start;
    const e = game.entry(game.layout.yours)!;
    const spec = e.spec as { width: number };
    for (let r = 60; r < 3000; r += 60)
      for (const t of forest.within(s.x - r, s.z - r, s.x + r, s.z + r)) {
        if ((t.kind !== 'eucalyptus' && t.kind !== 'redwood' && t.kind !== 'oak') || t.trunk < 0.5) continue;
        // Aim so the car's right front corner meets the trunk.
        const x = t.x - (spec.width / 2 - 0.15 + t.trunk);
        const y = world.terrain.heightAt(t.x, t.z);
        let clear = true;
        for (let d = 3; d <= 22 && clear; d += 1) {
          const z = t.z + t.trunk + d;
          if (Math.abs(world.terrain.heightAt(x, z) - y) > 1.2 || world.roadAt(x, z) || world.solid(x, z, 1.3, y + 0.3, y + 1.6)) clear = false;
        }
        if (!clear) continue;
        e.physics.place(world, x, t.z + t.trunk + 16, 0);
        Object.assign(game.walker, game.entryPoint(e.id, -1));
        game.interact();
        e.physics.body.velocity = e.physics.body.velocity.scale(0).add({ x: 0, y: 0, z: -8 } as never);
        e.physics.body.wake();
        return { x: t.x, z: t.z, kind: t.kind };
      }
    return null;
  });
  expect(setup).not.toBeNull();
  let deepest = -Infinity;
  for (let i = 0; i < 30; i++) {
    await advanceTime(page, 100);
    deepest = Math.max(
      deepest,
      await page.evaluate(([tx, tz]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const e = game.current!;
        const spec = e.spec as { width: number; length: number };
        const f = e.physics.footprint();
        const cx = f.reduce((s, c) => s + c.x, 0) / f.length,
          cz = f.reduce((s, c) => s + c.z, 0) / f.length;
        const fw = e.physics.body.forward;
        const l = Math.hypot(fw.x, fw.z);
        const ax = fw.x / l,
          az = fw.z / l;
        // How far each trunk collider at bumper height reaches inside the body's outline.
        let worst = -Infinity;
        for (const o of world.obstacles(tx, tz, 1)) {
          if (Math.hypot(o.x - tx, o.z - tz) > 3 || o.bottom !== undefined) continue;
          const dx = o.x - cx,
            dz = o.z - cz;
          const along = Math.abs(dx * ax + dz * az) - spec.length / 2,
            across = Math.abs(-dx * az + dz * ax) - spec.width / 2;
          const out = along > 0 || across > 0 ? Math.hypot(Math.max(along, 0), Math.max(across, 0)) : Math.max(along, across);
          worst = Math.max(worst, o.radius - out);
        }
        return worst;
      }, [setup!.x, setup!.z]),
    );
  }
  // The drawn trunk is the collider: the corner reaches it, never sinks in, and glances off
  // with some of its speed lost.
  expect(deepest).toBeGreaterThan(-0.05);
  expect(deepest).toBeLessThan(0.15);
  const after = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active.speed);
  expect(Math.abs(after)).toBeLessThan(7);
  await drawNow(page);
  await info.attach(`car-against-${setup!.kind}`, { body: await page.screenshot(), contentType: 'image/png' });
});

test('on High the trees close by get fuller crowns, gathered again as you move, on Medium too, and none on Low', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text().slice(0, 300));
  });
  await startPlaying(page, browserName, '?quality=high&traffic=off&hour=11');
  const park = await page.evaluate(() => {
    const { world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.pois.find((q) => q.name === 'Old Mill Park')!;
    return { x: p.x, z: p.z };
  });
  await standAt(page, park.x + 30, park.z, Math.PI / 2);
  const count = () =>
    page.evaluate(() => {
      const { app, scenery } = (window as unknown as { simulator: Sim }).simulator;
      const sum = (es: import('playcanvas').Entity[]) => {
        let n = 0;
        for (const e of es) for (const mi of e.render?.meshInstances ?? []) n += mi.instancingCount;
        return n;
      };
      const close = app.root.find((e) => e.name === 'Close trees') as import('playcanvas').Entity[];
      const at = (scenery as { closeSet: { at: { x: number; z: number } | null } }).closeSet.at;
      return { close: sum(close), usual: sum(app.root.find((e) => e.name.startsWith('Trees ')) as import('playcanvas').Entity[]), at };
    });
  const wind = () => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    return Array.from(app.graphicsDevice.scope.resolve('uTreeWind').getValue() as Float32Array);
  });
  const initial = await wind();
  await advanceTime(page, 250);
  const later = await wind();
  expect(Math.hypot(later[0], later[1])).toBeLessThanOrEqual(0.421);
  expect(later[2]).not.toBe(initial[2]);
  const first = await count();
  expect(first.close).toBeGreaterThan(20);
  expect(first.close).toBeLessThan(first.usual);
  await info.attach('close-trees', { body: await page.screenshot(), contentType: 'image/png' });
  // Moving on 40 m gathers them again around where you are.
  await standAt(page, park.x + 70, park.z, Math.PI / 2);
  const moved = await count();
  expect(Math.hypot(moved.at!.x - first.at!.x, moved.at!.z - first.at!.z)).toBeGreaterThan(30);
  expect(moved.close).toBeGreaterThan(20);
  expect(shaderErrors).toEqual([]);
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Medium');
  await advanceTime(page, 500);
  expect((await count()).close).toBeGreaterThan(20);
  // Low draws none.
  await pickGraphics(page, 'Low');
  await advanceTime(page, 500);
  expect((await count()).close).toBe(0);
  expect(shaderErrors).toEqual([]);
});

test('crowns are drawn as one softly shaded mass, lighter on top', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=high&traffic=off&hour=11');
  const park = await page.evaluate(() => {
    const { world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.pois.find((q) => q.name === 'Old Mill Park')!;
    return { x: p.x, z: p.z };
  });
  await standAt(page, park.x + 30, park.z, Math.PI / 2);
  // Every tree mesh the renderer draws, read back from its buffers: how many of its crown's
  // triangles (the green ones, not the bark) shade softly across (corners with different
  // normals), and its crown's top quarter's color against its bottom quarter's.
  const meshes = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const out: { name: string; triangles: number; soft: number; leafy: number; topOverBottom: number }[] = [];
    const seen = new Set<import('playcanvas').Mesh>();
    for (const e of app.root.find((e) => e.name === 'Close trees' || e.name.startsWith('Trees ')) as import('playcanvas').Entity[])
      for (const mi of e.render?.meshInstances ?? []) {
        const mesh = mi.mesh;
        if (!mesh || seen.has(mesh) || !mi.instancingCount) continue;
        seen.add(mesh);
        const p: number[] = [],
          n: number[] = [],
          c: number[] = [];
        mesh.getPositions(p);
        mesh.getNormals(n);
        mesh.getColors(c);
        const count = p.length / 3;
        const green = (v: number) => c[v * 4 + 1] > c[v * 4] && c[v * 4 + 1] >= c[v * 4 + 2];
        let soft = 0,
          leafy = 0;
        for (let t = 0; t < count; t += 3) {
          if (!green(t) || !green(t + 1) || !green(t + 2)) continue;
          leafy++;
          const differs = (a: number, b: number) => Math.abs(n[a * 3] - n[b * 3]) + Math.abs(n[a * 3 + 1] - n[b * 3 + 1]) + Math.abs(n[a * 3 + 2] - n[b * 3 + 2]) > 3e-3;
          if (differs(t, t + 1) || differs(t, t + 2)) soft++;
        }
        const crown = Array.from({ length: count }, (_, v) => v).filter(green);
        const ys = crown.map((v) => p[v * 3 + 1]).sort((a, b) => a - b);
        const lo = ys[Math.floor(ys.length / 4)],
          hi = ys[Math.floor((ys.length * 3) / 4)];
        const lum = (keep: (y: number) => boolean) => {
          let sum = 0,
            k = 0;
          for (const v of crown)
            if (keep(p[v * 3 + 1])) {
              sum += 0.3 * c[v * 4] + 0.59 * c[v * 4 + 1] + 0.11 * c[v * 4 + 2];
              k++;
            }
          return sum / k;
        };
        out.push({ name: e.name, triangles: count / 3, leafy, soft: soft / leafy, topOverBottom: lum((y) => y >= hi) / lum((y) => y <= lo) });
      }
    return out;
  });
  await info.attach('tree-meshes', { body: JSON.stringify(meshes, null, 1), contentType: 'application/json' });
  await info.attach('crowns', { body: await page.screenshot(), contentType: 'image/png' });
  // The usual trees and the close ones, several kinds of each.
  expect(meshes.filter((m) => m.name === 'Close trees').length).toBeGreaterThan(3);
  expect(meshes.filter((m) => m.name !== 'Close trees').length).toBeGreaterThan(3);
  // Each distant redwood has three overlapping skirts (4 + 4 + 5 faces)
  // and a two-face underside. Check the actual streamed meshes.
  const redwoods = meshes.filter((m) => m.triangles === 18);
  expect(redwoods.length).toBeGreaterThan(0);
  for (const m of redwoods) {
    expect(m.leafy).toBe(15);
    expect(m.soft).toBeGreaterThan(0.9);
    expect(m.topOverBottom).toBeGreaterThan(1.15);
  }
  // Full trees (not the far stand-ins, about a fifth of a tree): crowns shaded softly, and
  // lighter high in the crown than low in it.
  for (const m of meshes.filter((m) => m.triangles > 60)) {
    expect(m.soft, m.name).toBeGreaterThan(0.8);
    expect(m.topOverBottom, m.name).toBeGreaterThan(1.1);
  }
});

test('a clear watershed flyover draws layered redwoods and separates the ridges', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => {
    if (m.type() === 'error' && /shader|GLSL|semantic/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await startPlaying(page, browserName, '?quality=high&traffic=off&hour=12');
  await page.evaluate(() => {
    type Flight = Sim & { cameraRig: import('../../src/engine/camera').CameraRig; weather: { setting: string } };
    const { app, cameraRig, game, weather } = (window as unknown as { simulator: Flight }).simulator;
    weather.setting = 'clear';
    game.travel({ x: -7836, z: -3760, yaw: 0 });
    const camera = app.root.findByName('Camera')!;
    cameraRig.update = () => {
      camera.setPosition(-7850, 170, -3590);
      camera.lookAt(-7900, 190, -3120);
    };
  });
  await advanceTime(page, 4000);
  await drawNow(page);
  const flight = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const chunks = app.root.find(e => e.name.startsWith('Trees ')) as import('playcanvas').Entity[];
    const visible = chunks.flatMap(e => e.render?.meshInstances ?? []).filter(mi => mi.visibleThisFrame);
    const redwoods = visible.filter(mi => (mi.material as import('playcanvas').StandardMaterial).getShaderChunks('glsl').has('transformInstancingVS'));
    const bank = app.root.findByName('Clouds') as import('playcanvas').Entity;
    const clouds = (window as unknown as { simulator: { scenery: { clouds: unknown[] } } }).simulator.scenery.clouds;
    const draws = bank.render!.meshInstances;
    return {
      cloudDraws: draws.length,
      cloudTriangles: draws[0].mesh!.primitive[0].count / (3 * clouds.length),
      layered: redwoods.filter(mi => mi.mesh?.primitive[0].count === 54).reduce((n, mi) => n + mi.instancingCount, 0),
      usual: redwoods.filter(mi => mi.mesh!.primitive[0].count > 54).length,
      start: app.scene.fog.start,
      end: app.scene.fog.end,
    };
  });
  await info.attach('watershed', { body: await page.screenshot(), contentType: 'image/png' });
  expect(errors).toEqual([]);
  expect(flight.cloudDraws).toBe(1);
  expect(flight.cloudTriangles).toBeGreaterThan(0);
  expect(flight.cloudTriangles).toBeLessThan(128);
  expect(flight.layered).toBeGreaterThan(100);
  expect(flight.usual).toBeGreaterThan(0);
  expect(flight.start).toBeGreaterThan(300);
  expect(flight.start).toBeLessThan(500);
  expect(flight.end).toBeGreaterThan(4500);

  // Every frame in the paired flyover should clear the hillside, even
  // after a map rebuild. Check against the shipped terrain.
  const path = Array.from({ length: 241 }, (_, i) => watershedCamera(i / 24).position);
  const clearance = await page.evaluate((points) => {
    const { world } = (window as unknown as { simulator: Sim }).simulator;
    return Math.min(...points.map(([x, y, z]) => y - world.terrain.heightAt(x, z)));
  }, path);
  expect(clearance).toBeGreaterThan(60);
});
