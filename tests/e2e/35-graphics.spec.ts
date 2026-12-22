import { expect, test } from '@playwright/test';
import { shadowRules } from '../../src/world/ground-shadows';
import { advanceTime, captureMouse, jumpTo, skipDrawing, startPlaying, openSettings, pickGraphics, until, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  clock: { follow: (hour: number, time: string) => void };
  post: { active: boolean; frame: { bloom: { intensity: number }; rendering: { samples: number }; effects: { id: string; active: boolean }[] } | null };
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

// Bloom cost 2–3 ms of the graphics card's frame at any hour (docs/performance-findings-2026-12-04.md).
test('High graphics draws through its pass at night with no bloom, its edges smoothed by SMAA, and Low draws without the extra pass', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) shaderErrors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=high');
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 600);
  expect(await sim(page)).toBe(true);
  const bloom = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.frame!.bloom.intensity);
  expect(bloom).toBe(0);
  // Not multisampled: any multisampling makes ambient occlusion draw the whole scene twice.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.frame!.rendering.samples)).toBe(1);
  // Smoothed by SMAA instead, on the finished picture: no extra draw calls (specs/35-graphics.md#by-graphics-level).
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.frame!.effects.filter((e) => e.active).map((e) => e.id))).toContain('smaa');
  expect(shaderErrors).toEqual([]);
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

test('the Viewtower glass stays out of the Low race view until the haze clears or the camera approaches', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const visible = await page.evaluate(() => {
    const { app, world } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const glass = app.root.findByName('Hero Headquarters glass') as import('playcanvas').Entity;
    const pane = glass.render!.meshInstances[0];
    const layer = app.scene.layers.getLayerByName('World')!;
    const eye = world.lagunitas!.lap.at(1670);
    const target = pane.aabb.center.clone();
    camera.setPosition(eye.x, eye.y + 3, eye.z);
    camera.lookAt(target);
    camera.camera!.farClip = 8000;
    function draws(end: number) {
      app.scene.fog.end = end;
      app.render();
      return layer.getCulledInstances(camera.camera!.camera).transparent.includes(pane);
    }
    const race = draws(900), clear = draws(6400), hazy = draws(900);
    camera.setPosition(target.x, target.y, target.z + 100);
    camera.lookAt(target);
    return { race, clear, hazy, close: draws(900) };
  });
  expect(visible).toEqual({ race: false, clear: true, hazy: false, close: true });
});

test('the parking ramps at both airfields use the textured taxiway material', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=high&traffic=off&at=Richardson-Bay-Airfield');
  await skipDrawing(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const field of ['Richardson Bay Airfield', 'Bolinas Mesa Air Base']) {
    if (field === 'Bolinas Mesa Air Base') {
      await page.keyboard.press('Escape');
      await jumpTo(page, field);
      await captureMouse(page, 'Resume');
    }
    await advanceTime(page, 500);
    const pavement = await page.evaluate((name) => {
      const { app, world } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
      const af = world.airfields.find(f => f.name === name)!;
      const apron = app.root.findByName('Apron ' + name) as import('playcanvas').Entity;
      const material = apron.render!.meshInstances[0].material as import('playcanvas').StandardMaterial;
      const roads = app.root.find(e => e.name.startsWith('Detail ')) as import('playcanvas').Entity[];
      const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
      const [a, b, , d] = af.apron;
      const x = a.x + (b.x - a.x) * 0.4, z = a.z + (b.z - a.z) * 0.4;
      camera.setPosition(x - (d.x - a.x) * 0.25, af.apronElevation + 10, z - (d.z - a.z) * 0.25);
      camera.lookAt(x + (d.x - a.x) * 0.15, af.apronElevation, z + (d.z - a.z) * 0.15);
      app.render();
      return {
        textured: material.getShaderChunks('glsl').get('diffusePS')?.includes('sdAsphalt'),
        shared: roads.some(e => e.render?.meshInstances.some(mi => mi.material === material)),
      };
    }, field);
    expect(pavement).toEqual({ textured: true, shared: true });
    await page.screenshot({ path: test.info().outputPath(field + '.png') });
    await page.evaluate((name) => {
      const { app, world } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
      const af = world.airfields.find(f => f.name === name)!;
      const [a, b] = af.taxiways[0];
      const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
      const x = a.x + (b.x - a.x) * 0.33, z = a.z + (b.z - a.z) * 0.33;
      const scale = 15 / Math.hypot(b.x - a.x, b.z - a.z);
      camera.setPosition(x, world.terrain.heightAt(x, z) + 2.8, z);
      camera.lookAt(x + scale * (b.x - a.x), af.apronElevation, z + scale * (b.z - a.z));
      app.render();
    }, field);
    await page.screenshot({ path: test.info().outputPath(field + '-taxi.png') });
  }
});

test('High works surface detail into the ground, roads and houses, with no shader errors, Medium too, and Low paints them flat', async ({ page, browserName }) => {
  // High draws slowly in software (headless macOS, Linux CI).
  test.setTimeout(240_000);
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await advanceTime(page, 400);
  const detail = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      // Textures, paint and glass, water, shops.
      return [...((app.graphicsDevice.scope.resolve('uDetail').value as Float32Array | undefined) ?? [])];
    });
  expect(await detail()).toEqual([1, 1, 1, 1]);
  // The textures are painted and on the graphics chip; until they're wanted, a stand-in is.
  const sheet = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      const t = app.graphicsDevice.scope.resolve('uSurfaceTex').value as unknown as import('playcanvas').Texture;
      return [t.width, t.height, t.arrayLength];
    });
  expect(await sheet()).toEqual([256, 256, 13]);
  // The ground, the roads, the houses, the trees and the street furniture near you are drawn by materials that carry it.
  const carriers = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const has = (pattern: RegExp, chunk = 'surfaceDetail(dAlbedo)') =>
      (app.root.find((e) => pattern.test(e.name)) as import('playcanvas').Entity[]).some((e) =>
        e.render?.meshInstances.some((mi) => ((mi.material as import('playcanvas').StandardMaterial).getShaderChunks('glsl').get('diffusePS') ?? '').includes(chunk)),
      );
    // Steep ground shows rock (specs/35-graphics.md#rock-faces); roads don't.
    return { ground: has(/^Terrain /), roads: has(/^Detail /), buildings: has(/^Detailed buildings$/), trees: has(/^Trees /), props: has(/^Poles$/), people: has(/^Body$/), rock: has(/^Terrain /, 'rockFace('), roadRock: has(/^Detail /, 'rockFace(') };
  });
  expect(carriers).toEqual({ ground: true, roads: true, buildings: true, trees: true, props: true, people: false, rock: true, roadRock: false });
  // Down a street among houses: the same frame has more fine contrast with the detail than without.
  await page.evaluate(() => {
    type Sim = { app: import('playcanvas').AppBase; world: import('../../src/world/map').MillValley };
    const { app, world } = (window as unknown as { simulator: Sim }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const start = world.places.start;
    const house = world.buildings
      .filter((b) => b.type === 'house')
      .map((b) => ({ b, d: Math.hypot((b.minX + b.maxX) / 2 - start.x, (b.minZ + b.maxZ) / 2 - start.z) }))
      .sort((p, q) => p.d - q.d)[0].b;
    const cx = (house.minX + house.maxX) / 2,
      cz = (house.minZ + house.maxZ) / 2;
    const ground = (x: number, z: number) => world.ground(x, z, 1e4).y;
    app.on('update', () => {
      camera.setPosition(cx + 10, ground(cx, cz) + 6, cz + 12);
      camera.lookAt(cx, ground(cx, cz) + 1, cz);
    });
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    const read = () =>
      new Promise<number>((resolve) => {
        let count = 3;
        const after = () => {
          if (--count > 0) return;
          app.off('postrender', after);
          const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
          const w = gl.drawingBufferWidth,
            h = gl.drawingBufferHeight;
          const px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
          // The summed step in brightness from each pixel to the next across.
          let sum = 0;
          for (let y = 0; y < h; y++)
            for (let x = 0; x + 1 < w; x++) {
              const i = (y * w + x) * 4;
              sum += Math.abs(px[i] + px[i + 1] + px[i + 2] - px[i + 4] - px[i + 5] - px[i + 6]);
            }
          resolve(sum / (w * h));
        };
        app.on('postrender', after);
      });
    (window as unknown as { contrastRead: () => Promise<number> }).contrastRead = read;
    const scope = app.graphicsDevice.scope.resolve('uDetail');
    (window as unknown as { setDetail: (on: number) => void }).setDetail = (on: number) => scope.setValue(new Float32Array([on, 0, 0, 0]));
  });
  const measure = async (on: number) => {
    await page.evaluate((on) => (window as unknown as { setDetail: (on: number) => void }).setDetail(on), on);
    const reading = page.evaluate(() => (window as unknown as { contrastRead: () => Promise<number> }).contrastRead());
    await advanceTime(page, 200);
    return reading;
  };
  await advanceTime(page, 1500);
  const flat = await measure(0),
    detailed = await measure(1);
  expect(detailed).toBeGreaterThan(flat * 1.05);
  expect(shaderErrors).toEqual([]);
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Medium');
  await advanceTime(page, 200);
  expect(await detail()).toEqual([1, 1, 1, 1]);
  expect(await sheet()).toEqual([256, 256, 13]);
  // Low paints the scenery flat, but its paint, glass and water still reflect.
  await pickGraphics(page, 'Low');
  await advanceTime(page, 200);
  expect(await detail()).toEqual([0, 1, 1, 0]);
  expect(await sheet()).toEqual([1, 1, 13]);
  expect(shaderErrors).toEqual([]);
});

test('High has soft smoke, curbs and grass tufts, with no shader errors; Medium keeps the tufts, and Low has none of them', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)|GL_INVALID/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await startPlaying(page, browserName, '?quality=high&traffic=off&hour=15');
  // The smoke, fire and dust are drawn, so their shaders are built.
  await page.evaluate(() => {
    const { effects, walker } = (window as unknown as { simulator: { effects: { explosion: (at: object) => void; pound: (at: object, size: number) => void }; walker: { x: number; y: number; z: number } } }).simulator;
    effects.explosion({ x: walker.x + 12, y: walker.y, z: walker.z });
    effects.pound({ x: walker.x - 8, y: walker.y, z: walker.z }, 4);
  });
  await advanceTime(page, 700);
  const look = () =>
    page.evaluate(() => {
      const { app, scenery } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; scenery: { tufts?: { count: number } | null } } }).simulator;
      return {
        soft: Number(app.graphicsDevice.scope.resolve('uSoft').value ?? 0),
        curbs: app.root.find((e) => e.name === 'Curbs').length,
        tufts: scenery.tufts?.count ?? 0,
      };
    });
  const high = await look();
  await info.attach('high', { body: await page.screenshot(), contentType: 'image/png' });
  expect(high.soft).toBe(1);
  expect(high.curbs).toBeGreaterThan(0);
  expect(high.tufts).toBeGreaterThan(100);
  expect(errors).toEqual([]);
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Medium');
  await page.getByRole('button', { name: 'Resume' }).click();
  await advanceTime(page, 500);
  // The curbs go with the detailed houses as each block is built again: a few houses a frame while
  // playing, which takes a slow machine minutes, so here all at once.
  await page.evaluate(() => {
    type Scenery = { update: (camera: import('playcanvas').Vec3, budget: number) => void };
    const { app, scenery } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; scenery: Scenery } }).simulator;
    scenery.update(app.root.findByName('Camera')!.getPosition(), 1000);
  });
  await advanceTime(page, 200);
  expect(await look()).toEqual({ soft: 0, curbs: 0, tufts: high.tufts });
  await info.attach('medium', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Low');
  await page.getByRole('button', { name: 'Resume' }).click();
  await advanceTime(page, 500);
  expect(await look()).toEqual({ soft: 0, curbs: 0, tufts: 0 });
  await info.attach('low', { body: await page.screenshot(), contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('?detail=on shows the textures on Low, with no shader errors, to try them on a device', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off&detail=on');
  await advanceTime(page, 200);
  const on = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return [(app.graphicsDevice.scope.resolve('uDetail').value as Float32Array)[0], (app.graphicsDevice.scope.resolve('uSurfaceTex').value as unknown as import('playcanvas').Texture).width];
  });
  expect(on).toEqual([1, 256]);
  expect(errors).toEqual([]);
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

test('on Low, with no shadow map, soft shadows sit on the ground under you and the townspeople; on High there are none', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low');
  await advanceTime(page, 600);
  const shadows = () => page.evaluate(() => {
    const { app, groundShadows } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; groundShadows: { count: number } } }).simulator;
    const entity = app.root.findByName('Ground shadows') as import('playcanvas').Entity;
    return { count: groundShadows.count, enabled: entity.enabled, indices: entity.render!.meshInstances[0].mesh!.primitive[0].count };
  });
  // You on foot, the Maluch beside you and whoever is about downtown.
  const low = await shadows();
  expect(low.count).toBeGreaterThanOrEqual(2);
  expect(low.enabled).toBe(true);
  expect(low.indices).toBe(low.count * shadowRules.indicesPerBlob);
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await pickGraphics(page, 'High');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  expect(await shadows()).toMatchObject({ count: 0, enabled: false });
});

test('braking visibly brightens the lit rear lenses at night', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 350);
  await page.keyboard.press('e');
  await advanceTime(page, 500);
  const result = await page.evaluate(() => {
    type VehicleScene = Sim & {
      app: import('playcanvas').AppBase;
      vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
    };
    const { app, vehicles } = (window as unknown as { simulator: VehicleScene }).simulator;
    const root = vehicles.get('mine')!.root;
    const tail = root.findByName('Lamps')!, brake = root.findByName('Brake lamps')!;
    const bothLit = tail.enabled && brake.enabled;
    const camera = app.root.findByName('Camera')!;
    const at = (y: number, z: number) => root.getWorldTransform().transformPoint(root.getPosition().clone().set(0, y, z));
    camera.setPosition(at(1.65, 5.5));
    camera.lookAt(at(0.8, 1.5));
    // Freeze the camera and compare the same pixels while only the brake layer changes.
    const canvas = document.createElement('canvas');
    const source = document.querySelector<HTMLCanvasElement>('#game')!;
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d')!;
    const pixels = (on: boolean) => {
      brake.enabled = on;
      app.render();
      ctx.drawImage(source, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const running = pixels(false), braking = pixels(true);
    // Additive halos can clip red alone. Check how much the whole lens
    // brightens after rendering, using a gamma 2.2 approximation.
    const luminance = (data: Uint8ClampedArray, i: number) =>
      0.2126 * data[i] ** 2.2 + 0.7152 * data[i + 1] ** 2.2 + 0.0722 * data[i + 2] ** 2.2;
    const sides: number[][] = [[], []];
    for (let i = 0; i < running.length; i += 4) {
      if (running[i] < 160 || running[i] < 2 * running[i + 1] || braking[i] < 210) continue;
      sides[(i / 4) % canvas.width < canvas.width / 2 ? 0 : 1].push(luminance(braking, i) / luminance(running, i));
    }
    return { bothLit, sides: sides.map(values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]) };
  });
  expect(result.bothLit).toBe(true);
  expect(Math.min(...result.sides)).toBeGreaterThan(1.3);
});

test('your brake lamps light while you brake and go out as you drive on, and traffic lights theirs', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low');
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // Lit brake lamps in the town, and whether the car you drive has its own lit.
  const brakes = () =>
    page.evaluate(() => {
      const { app, game } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const lit = app.root.find((e) => e.name === 'Brake lamps' && (e as import('playcanvas').Entity).enabled) as import('playcanvas').Entity[];
      const car = game.car!.body.position;
      const mine = lit.some((e) => {
        const p = e.getPosition();
        return Math.hypot(p.x - car.x, p.z - car.z) < 4;
      });
      return { lit: lit.length, mine };
    });
  // Standing at the wheel, the driver holds the brake.
  expect((await brakes()).mine).toBe(true);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const b = game.car!.body;
    b.wake();
    b.velocity = b.forward.scale(14);
  });
  await page.keyboard.down('w');
  await advanceTime(page, 600);
  expect((await brakes()).mine).toBe(false);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 200);
  expect((await brakes()).mine).toBe(true);
  await page.keyboard.up('s');
  // A car in traffic that stops lights its lamps too.
  const stopped = await page.evaluate(() => {
    const { traffic, game } = (window as unknown as { simulator: { traffic: { cars: { x: number; z: number; yaw: number; pitch: number; speed: number; stunned: number; width: number }[] }; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const me = game.car!.body.position;
    const car = [...traffic.cars].filter((c) => c.width > 1.2).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    car.stunned = 1e9;
    car.speed = 0;
    return { x: car.x, z: car.z, yaw: car.yaw, pitch: car.pitch };
  });
  await advanceTime(page, 300);
  const near = await page.evaluate((at) => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const lit = app.root.find((e) => e.name === 'Brake lamps' && (e as import('playcanvas').Entity).enabled) as import('playcanvas').Entity[];
    const lamps = lit.find(e => Math.hypot(e.getPosition().x - at.x, e.getPosition().z - at.z) < 1);
    // Even under braking the four hub centers stay parallel to the road.
    const heights = lamps?.parent?.children.filter(e => e.name === 'Wheel').map(w => {
      const p = w.getPosition();
      const along = (p.x - at.x) * Math.sin(at.yaw) + (p.z - at.z) * Math.cos(at.yaw);
      return p.y * Math.cos(at.pitch) + along * Math.sin(at.pitch);
    }) ?? [];
    return { count: heights.length, spread: Math.max(...heights) - Math.min(...heights) };
  }, stopped);
  expect(near.count).toBeGreaterThanOrEqual(4);
  expect(near.spread).toBeLessThan(0.01);
});

test('flat out, the view widens and speed lines streak past its edges, and both ease away when you slow', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  type Rushing = { cameraRig: { rush: number; camera: { camera: { fov: number } } }; game: import('../../src/gameplay/simulation').Simulation };
  const view = () =>
    page.evaluate(() => {
      const { cameraRig } = (window as unknown as { simulator: Rushing }).simulator;
      return { rush: cameraRig.rush, fov: cameraRig.camera.camera.fov, lines: Number(getComputedStyle(document.getElementById('speedlines')!).opacity) };
    });
  const calm = await view();
  expect(calm.rush).toBe(0);
  expect(calm.lines).toBe(0);
  // Kept at 60 m/s (about 135 mph) for a couple of seconds, down the airfield's runway.
  const pace = (speed: number) =>
    page.evaluate((v) => {
      const { game, world } = (window as unknown as { simulator: Rushing & { world: import('../../src/world/map').MillValley } }).simulator;
      const [a, b] = world.airfields[0].centerline;
      const car = game.car!;
      car.place(game.world, a.x + (b.x - a.x) * 0.2, a.z + (b.z - a.z) * 0.2, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
      car.body.wake();
      car.body.velocity = car.body.forward.scale(v);
    }, speed);
  for (let i = 0; i < 6; i++) {
    await pace(60);
    await advanceTime(page, 400);
  }
  const fast = await view();
  expect(fast.rush).toBeGreaterThan(0.25);
  expect(fast.fov).toBeGreaterThan(calm.fov + 3);
  expect(fast.lines).toBeGreaterThan(0);
  await pace(0);
  await page.keyboard.down('Space');
  await advanceTime(page, 3000);
  await page.keyboard.up('Space');
  const slow = await view();
  expect(slow.rush).toBeLessThan(0.05);
  expect(slow.fov).toBeLessThan(calm.fov + 1);
  expect(slow.lines).toBe(0);
});

test('in a storm, rain beads on the windshield seen from the driver’s seat, the wipers sweep it, and it’s gone outside', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  type Wet = { windshield: { glass: { drops: unknown[]; wiper: number } }; game: import('../../src/gameplay/simulation').Simulation };
  const glass = () =>
    page.evaluate(() => {
      const { windshield, game } = (window as unknown as { simulator: Wet }).simulator;
      return { drops: windshield.glass.drops.length, wiper: windshield.glass.wiper, first: game.firstPerson, shown: !document.getElementById('windshield')!.hidden };
    });
  // Into the driver's seat view.
  for (let i = 0; i < 4 && !(await glass()).first; i++) {
    await page.keyboard.press('v');
    await advanceTime(page, 50);
  }
  expect((await glass()).first).toBe(true);
  let seen = { drops: 0, wiper: -1, shown: false };
  for (let i = 0; i < 20 && !(seen.drops > 0 && seen.wiper >= 0); i++) {
    await advanceTime(page, 200);
    const g = await glass();
    seen = { drops: Math.max(seen.drops, g.drops), wiper: Math.max(seen.wiper, g.wiper), shown: seen.shown || g.shown };
  }
  expect(seen.drops).toBeGreaterThan(0);
  expect(seen.wiper).toBeGreaterThanOrEqual(0);
  expect(seen.shown).toBe(true);
  // Back to the chase view: no glass in the way.
  for (let i = 0; i < 4 && (await glass()).first; i++) {
    await page.keyboard.press('v');
    await advanceTime(page, 50);
  }
  expect(await glass()).toMatchObject({ drops: 0, shown: false });
});

test('by day the clouds drift with the wind and shade the ground, with no shader errors; at night there are no shadows', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) errors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  type Cloudy = Sim & { clouds: { drift: { x: number; z: number }; shade: number } };
  const clouds = () => page.evaluate(() => {
    const c = (window as unknown as { simulator: Cloudy }).simulator.clouds;
    return { x: c.drift.x, z: c.drift.z, shade: c.shade };
  });
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(12, 'cycle'));
  await advanceTime(page, 300);
  const a = await clouds();
  await advanceTime(page, 3000);
  const b = await clouds();
  expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(0.5);
  const radii = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const ellipses = app.graphicsDevice.scope.resolve('uCloudShadow[0]').getValue() as Float32Array;
    return Array.from(ellipses).filter((_, i) => i % 4 >= 2);
  });
  expect(radii).toHaveLength(32);
  expect(radii.every(k => k > 0 && k < 0.01)).toBe(true);
  expect(b.shade).toBeGreaterThan(0.1);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(1, 'cycle'));
  await advanceTime(page, 300);
  expect((await clouds()).shade).toBe(0);
  expect(errors).toEqual([]);
});

test('a storm closes the sky over and caps the view; clear weather keeps a few clouds and no cap', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) errors.push(m.text());
  });
  // Low, not Ultra: Ultra's far view is too slow to build in software rendering. The cap itself is
  // checked against Ultra's distances in sky-cover.test.ts; here, that the game applies it.
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  type Covered = Sim & {
    clouds: { cover: number; showing: number; deck: number; dark: number; visibility: number };
    scenery: { clouds: unknown[] };
    app: import('playcanvas').AppBase;
    weather: { setting: string };
  };
  const sky = () =>
    page.evaluate(() => {
      const { clouds, scenery, app } = (window as unknown as { simulator: Covered }).simulator;
      const deck = (name: string) => {
        const entity = app.root.findByName(name) as import('playcanvas').Entity;
        return (entity.render!.meshInstances[0].material!.getParameter('uSkyDeck') as { data: number[] }).data;
      };
      return { ...clouds, capped: Number.isFinite(clouds.visibility), all: scenery.clouds.length, fogEnd: app.scene.fog.end, bank: deck('Clouds'), backdrop: deck('Sky') };
    });
  const pin = (w: string) => page.evaluate((w) => ((window as unknown as { simulator: Covered }).simulator.weather.setting = w), w);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(12, 'cycle'));
  await pin('clear');
  await advanceTime(page, 300);
  const clear = await sky();
  expect(clear.cover).toBeLessThan(0.25);
  expect(clear.showing).toBeLessThan(clear.all);
  expect(clear.deck).toBe(0);
  expect(clear.bank[3]).toBe(0);
  expect(clear.capped).toBe(false);
  await pin('stormy');
  await advanceTime(page, 300);
  const storm = await sky();
  expect(storm.cover).toBeGreaterThan(0.85);
  expect(storm.showing).toBe(storm.all);
  expect(storm.deck).toBe(1);
  expect(storm.bank).toEqual(storm.backdrop);
  expect(storm.bank[3]).toBe(1);
  expect(storm.dark).toBe(1);
  expect(storm.visibility).toBeLessThan(3000);
  expect(storm.fogEnd).toBeLessThanOrEqual(storm.visibility);
  expect(errors).toEqual([]);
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
  await openSettings(page);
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

// specs/35-graphics.md#memory: loading builds the town a few chunks at a time, and is done before Play.
test('loading builds the town around the start in steps, all of it before Play can be pressed', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
  await page.goto('/?quality=low&traffic=off');
  await waitForPlay(page);
  await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));
  // The town's chunks with their roads and buildings built.
  const details = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return app.root
        .findByName('Mill Valley')!
        .children.filter((e) => /^Detail /.test(e.name))
        .map((e) => e.name)
        .sort();
    });
  const atReady = await details();
  await advanceTime(page, 1000);
  const later = await details();
  expect(atReady.length).toBeGreaterThan(20);
  expect(later).toEqual(atReady);
  expect(errors).toEqual([]);
});

test('fast travel builds the town where you go in steps, with Resume held until it is built', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 200);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  // What Resume and the line under the loading bar show while it builds, as it happens.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    const play = document.getElementById('play') as HTMLButtonElement;
    const status = document.getElementById('startup-status')!;
    // The loading card, back in the middle of the screen with its bar, while it builds.
    const card = document.getElementById('loading-card')!,
      bar = document.getElementById('loading')!;
    const middle = () => (card.classList.contains('centered') && getComputedStyle(bar).display !== 'none' ? ' · in the middle' : '');
    // The line as shown: hidden along with its card, paused, once it's out of the middle.
    const note = () => seen.push(`${play.disabled ? 'held' : 'free'} ${status.getClientRects().length ? status.textContent : ''}${middle()}`.trim());
    new MutationObserver(note).observe(play, { attributes: true, attributeFilter: ['disabled'] });
    // The place's button: busy, with its bar's fill, each time either changes.
    const fills: string[] = [];
    (window as unknown as { fills: string[] }).fills = fills;
    const place = [...document.querySelectorAll('#places button')].find((b) => b.textContent === 'Bolinas') as HTMLElement;
    new MutationObserver(() => fills.push(`${place.getAttribute('aria-busy') ?? 'idle'} ${place.style.getPropertyValue('--progress')}`.trim())).observe(place, {
      attributes: true,
      attributeFilter: ['aria-busy', 'style'],
    });
  });
  await page.getByRole('tab', { name: 'Locations' }).click();
  await page.getByRole('button', { name: 'Bolinas', exact: true }).click();
  await captureMouse(page, 'Resume');
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen).toEqual(['held Building the town… · in the middle', 'free']);
  // Its button was busy, its bar filling and never going back, and is itself again after.
  const fills = await page.evaluate(() => (window as unknown as { fills: string[] }).fills);
  expect(fills[0]).toMatch(/^true/);
  expect(fills.at(-1)).toBe('idle');
  const filled = fills.filter((f) => /^true \d/.test(f)).map((f) => Number(f.split(' ')[1]));
  expect(filled.length).toBeGreaterThan(2);
  expect(filled).toEqual([...filled].sort((a, b) => a - b));
  expect(filled.at(-1)).toBe(1);
  // Built before the game went on: a second of frames builds no more roads or buildings.
  const details = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return app.root
        .findByName('Mill Valley')!
        .children.filter((e) => /^Detail /.test(e.name))
        .map((e) => e.name)
        .sort();
    });
  const arrived = await details();
  await advanceTime(page, 1000);
  expect(await details()).toEqual(arrived);
  expect(arrived.length).toBeGreaterThan(5);
  // Built around two points 50 m apart in turn, as a trip's (where you land) and each frame's (the
  // camera) can be, the town still settles: a chunk on a line was rebuilt back and forth forever.
  const batches = await page.evaluate(() => {
    const { scenery, game } = (window as unknown as { simulator: { scenery: { primeStep(at: { x: number; y: number; z: number }): number }; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const here = { x: game.walker.x, y: 0, z: game.walker.z };
    const near = { x: here.x + 50, y: 0, z: here.z };
    for (let i = 0; i < 400; i++) if (scenery.primeStep(here) + scenery.primeStep(near) === 0) return i;
    return -1;
  });
  expect(batches).toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

// specs/35-graphics.md#memory: an iPhone 15 Pro gives a page 2 GiB, graphics included. Chrome's
// engine holds garbage differently from Safari's, but what the game keeps alive is the same.
test('after loading at Medium, the game keeps under 400 MB of JavaScript', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'reads the heap through the Chrome DevTools Protocol');
  test.setTimeout(120_000);
  await page.goto('/?quality=medium&traffic=off');
  await waitForPlay(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  // About 280 MB on 6 December 2026; the switched lights' leak had it at 660 MB.
  expect(usedSize / 1048576).toBeLessThan(400);
});

// specs/35-graphics.md#memory: both seasons' lights were built in every season, 156 MB of graphics
// memory at Medium that was never drawn in summer.
test("only the season's own lights are built, and they change with the season", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  /** How many chunks have each kind of seasonal light, how many have houses, and the houses tagged before. */
  const lights = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      const homes = app.root.findByName('Mill Valley')!.children.filter((e) => e.name.startsWith('Homes ')) as (import('playcanvas').Entity & { stood?: boolean })[];
      const having = (kind: string) => homes.filter((h) => h.findByName(`${kind} lights`) && h.findByName(`${kind} glow`)).length;
      const out = { holiday: having('Holiday'), halloween: having('Halloween'), homes: homes.length, stood: homes.filter((h) => h.stood).length };
      for (const h of homes) h.stood = true;
      return out;
    });
  const season = async (name: RegExp) => {
    await page.keyboard.press('Escape');
    await expect(page.locator('#menu')).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Season' }).getByText(name).click();
    await page.getByRole('button', { name: /Resume/ }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await advanceTime(page, 6000);
  };
  await startPlaying(page, browserName, '?quality=medium&traffic=off&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 400);
  const summer = await lights();
  expect(summer.homes).toBeGreaterThan(5);
  expect(summer).toMatchObject({ holiday: 0, halloween: 0 });

  await season(/Winter/i);
  const winter = await lights();
  expect(winter.holiday).toBeGreaterThan(5);
  expect(winter.halloween).toBe(0);
  // The houses themselves weren't built again.
  expect(winter.stood).toBe(summer.homes);

  await season(/Autumn/i);
  const autumn = await lights();
  expect(autumn.holiday).toBe(0);
  expect(autumn.halloween).toBeGreaterThan(0);
  expect(autumn.stood).toBeGreaterThan(summer.homes / 2);

  await season(/Summer/i);
  expect(await lights()).toMatchObject({ holiday: 0, halloween: 0 });

  // Loaded straight into winter, they're up before Play.
  await page.goto('/?quality=medium&traffic=off&season=winter');
  await waitForPlay(page);
  const loaded = await lights();
  expect(loaded.holiday).toBeGreaterThan(5);
  expect(loaded.halloween).toBe(0);
  expect(errors).toEqual([]);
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

// Each frame walked all ~5,950 chunks though only those within a few kilometers ever change
// (docs/performance-findings-2026-12-04.md, finding 7). Fast travel is the hard case: the place
// you left is outside the reach at once, yet must still let go of what it built.
test('the town looks only at the chunks within reach each frame, and the place you left lets go after fast travel', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 1000);
  type Chunk = { center: { x: number; z: number }; detail: unknown; homes: unknown; trees: unknown; terrain: { enabled: boolean } | null; joined: boolean; lod: number };
  type Block = { chunks: Chunk[]; joined: { enabled: boolean } | null };
  const look = () =>
    page.evaluate(() => {
      const { app, scenery } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; scenery: unknown } }).simulator;
      const s = scenery as { chunks: Chunk[]; blocks: Block[]; order: { order: Chunk[] } };
      const eye = app.root.findByName('Camera')!.getPosition();
      const dist = (c: Chunk) => Math.hypot(c.center.x - eye.x, c.center.z - eye.z);
      const holding = s.chunks.filter((c) => c.detail || c.homes || c.trees);
      // Each chunk's ground drawn once: on its own, or in its block's one mesh (specs/35-graphics.md#frame-rate).
      const once = s.blocks.every((b) => b.chunks.every((c) => Number(!!c.terrain) + Number(c.joined && !!b.joined) === 1 && c.joined === !!b.joined));
      return {
        all: s.chunks.length,
        looked: s.order.order.length,
        holding: holding.length,
        farthest: Math.max(...holding.map(dist)),
        once,
        // Chunks drawn in blocks, and meshes drawing the ground.
        joined: s.chunks.filter((c) => c.joined).length,
        meshes: s.chunks.filter((c) => c.terrain).length + s.blocks.filter((b) => b.joined).length,
        // Nearest chunk joined into a block.
        nearestJoined: Math.min(...s.chunks.filter((c) => c.joined).map(dist)),
      };
    });
  const home = await look();
  expect(home.holding).toBeGreaterThan(5);
  expect(home.looked).toBeLessThan(home.all / 5);
  // The ground reaches the edge of the view, every chunk of it drawn once, most in blocks of 16
  // as one mesh each, none of them near enough to want more than its coarsest ground.
  expect(home.once).toBe(true);
  expect(home.joined).toBeGreaterThan(home.all * 0.75);
  expect(home.meshes).toBeLessThan(home.all / 4);
  expect(home.nearestJoined).toBeGreaterThan(home.farthest);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Bolinas Mesa Air Base');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 3000);
  const away = await look();
  expect(away.holding).toBeGreaterThan(5);
  // Low lets detail go 1 km out (700 m + 300 m), measured to a chunk's nearest corner.
  expect(away.farthest).toBeLessThan(1000 + 230 + 40);
  expect(away.looked).toBeLessThan(away.all / 5);
  expect(away.once).toBe(true);
  expect(away.joined).toBeGreaterThan(away.all * 0.75);
  expect(away.nearestJoined).toBeGreaterThan(away.farthest);
  // And back: the blocks around the start split again, and those around the base join up.
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Downtown Mill Valley');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 3000);
  const back = await look();
  expect(back.once).toBe(true);
  expect(back.meshes).toBeLessThan(back.all / 4);
});

test('Miller Avenue streams a dense section over multiple frames and shows its roads together', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  type Chunk = {
    center: { x: number; z: number };
    edges: { edge: { name: string } }[];
    detail: import('playcanvas').Entity | null;
    parked: unknown[];
    parkedEntity: unknown;
    furnitureDue: boolean;
  };
  type Probe = { chunk: Chunk; partial: number; exposed: boolean };
  const went = await page.evaluate(() => {
    type Scenery = { chunks: Chunk[]; buildDetail(c: Chunk, whole: boolean): boolean };
    const { game, scenery } = (window as unknown as { simulator: Sim & { scenery: Scenery } }).simulator;
    const [chunk] = scenery.chunks
      .filter(c => !c.detail && c.parked.length && c.edges.some(e => e.edge.name === 'Miller Avenue'))
      .sort((a, b) => b.edges.length - a.edges.length);
    const probe: Probe = { chunk, partial: 0, exposed: false };
    (window as unknown as { miller: Probe }).miller = probe;
    const build = scenery.buildDetail.bind(scenery);
    scenery.buildDetail = (c, whole) => {
      const done = build(c, whole);
      if (c === chunk && !done) {
        probe.partial++;
        probe.exposed ||= !!c.detail || !!c.parkedEntity;
      }
      return done;
    };
    return game.travel({ ...chunk.center, yaw: 0 });
  });
  expect(went).toBe(true);
  await until(page, () => {
    const { chunk } = (window as unknown as { miller: Probe }).miller;
    return !!chunk.detail && !!chunk.parkedEntity && !chunk.furnitureDue;
  }, 60);
  const seen = await page.evaluate(() => {
    const { partial, exposed, chunk } = (window as unknown as { miller: Probe }).miller;
    return { partial, exposed, roads: chunk.detail?.render?.meshInstances.length, attached: !!chunk.detail?.parent };
  });
  expect(seen.partial).toBeGreaterThan(0);
  expect(seen.exposed).toBe(false);
  expect(seen.attached).toBe(true);
  expect(seen.roads).toBe(1);
});

// A downtown chunk's detailed houses took 60–100 ms in one frame, a hitch every few blocks driving
// through town (specs/35-graphics.md#frame-rate): while playing they're built a few at a time,
// one chunk's after another's, and show only once all of a chunk's are in.
test('while playing, a chunk’s houses are built a few at a time and show only once they’re all in', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 1000);
  type Chunk = { center: { x: number; z: number }; buildings: number[]; homes: { parent: unknown } | null };
  type Job = { c: Chunk; next: number } | null;
  type Scenery = { chunks: Chunk[]; homesJob: Job; buildHomes: (c: Chunk, whole?: boolean) => boolean; quality: { close: number } };
  // Away along the town, without fast travel (which builds what's around you before you go on): to
  // the chunk with the most buildings 600–1,500 m off.
  const went = await page.evaluate(() => {
    const { scenery, game } = (window as unknown as { simulator: { scenery: unknown; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const s = scenery as Scenery;
    const me = game.walker;
    const away = s.chunks.filter((c) => {
      const d = Math.hypot(c.center.x - me.x, c.center.z - me.z);
      return d > 600 && d < 1500;
    });
    const best = away.reduce((a, b) => (b.buildings.length > a.buildings.length ? b : a));
    const calls: { chunk: number; added: number; done: boolean; shown: boolean }[] = [];
    (window as unknown as { homeCalls: typeof calls }).homeCalls = calls;
    const build = s.buildHomes.bind(s);
    s.buildHomes = (c, whole) => {
      const before = s.homesJob?.c === c ? s.homesJob.next : 0;
      const done = build(c, whole);
      const after = done ? c.buildings.length : s.homesJob!.next;
      calls.push({ chunk: s.chunks.indexOf(c), added: after - before, done, shown: !!c.homes });
      return done;
    };
    return game.travel({ x: best.center.x, z: best.center.z, yaw: 0 });
  });
  expect(went).toBe(true);
  // Every chunk near enough has its houses before long (the test's clock runs a frame each 80 ms).
  await until(
    page,
    () => {
      const { scenery, game } = (window as unknown as { simulator: { scenery: unknown; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const s = scenery as { chunks: { center: { x: number; z: number }; buildings: number[]; homes: unknown }[]; quality: { close: number } };
      const eye = game.walker;
      return s.chunks.every((c) => !c.buildings.length || c.homes || Math.max(0, Math.hypot(c.center.x - eye.x, c.center.z - eye.z) - 160) >= s.quality.close - 20);
    },
    120,
  );
  const seen = await page.evaluate(() => {
    const { scenery, game } = (window as unknown as { simulator: { scenery: unknown; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const s = scenery as Scenery;
    const calls = (window as unknown as { homeCalls: { chunk: number; added: number; done: boolean; shown: boolean }[] }).homeCalls;
    const eye = game.walker;
    const half = 160;
    const wanting = s.chunks.filter((c) => c.buildings.length && Math.max(0, Math.hypot(c.center.x - eye.x, c.center.z - eye.z) - half) < s.quality.close - 20);
    // Each chunk's calls run unbroken from its first to the one that finished it.
    const runs = new Map<number, number>();
    let last = -1;
    for (const c of calls)
      if (c.chunk !== last) {
        runs.set(c.chunk, (runs.get(c.chunk) ?? 0) + 1);
        last = c.chunk;
      }
    return {
      calls: calls.length,
      most: Math.max(...calls.map((c) => c.added)),
      sliced: calls.filter((c) => !c.done).length,
      shownUnfinished: calls.filter((c) => !c.done && c.shown).length,
      finishedShown: calls.filter((c) => c.done).every((c) => c.shown),
      broken: [...runs.values()].filter((n) => n > 1).length,
      missing: wanting.filter((c) => !c.homes).length,
      wanting: wanting.length,
    };
  });
  expect(seen.wanting).toBeGreaterThan(0);
  expect(seen.sliced).toBeGreaterThan(0);
  expect(seen.most).toBeLessThanOrEqual(10);
  expect(seen.shownUnfinished).toBe(0);
  expect(seen.finishedShown).toBe(true);
  expect(seen.broken).toBe(0);
  expect(seen.missing).toBe(0);
});

// Every tree, house and prop in town cast the sun's shadows, so the shadow pass checked ~4,000 of
// them against each cascade every frame, though the shadows reach 200 m (specs/35-graphics.md#frame-rate).
test('only scenery near enough to throw a shadow into view casts the sun’s shadows', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 1000);
  const seen = await page.evaluate(() => {
    const { scenery, app } = (window as unknown as { simulator: { scenery: unknown; app: import('playcanvas').AppBase } }).simulator;
    type Chunk = { center: { x: number; z: number }; detail: import('playcanvas').Entity | null; homes: import('playcanvas').Entity | null; trees: import('playcanvas').Entity | null };
    const s = scenery as { chunks: Chunk[]; shadowReach: () => number };
    const sun = (app.root.findByName('Sun') as import('playcanvas').Entity).light!;
    const eye = app.root.findByName('Camera')!.getPosition();
    const half = 160 * Math.SQRT2;
    const casting = (c: Chunk) =>
      [c.detail, c.homes, c.trees].flatMap((e) => (e?.findComponents('render') ?? []) as import('playcanvas').RenderComponent[]).filter((r) => r.castShadows).length;
    const near = s.chunks.filter((c) => Math.max(0, Math.hypot(c.center.x - eye.x, c.center.z - eye.z) - half) < sun.shadowDistance);
    const far = s.chunks.filter((c) => (c.detail || c.trees) && Math.max(0, Math.hypot(c.center.x - eye.x, c.center.z - eye.z) - half) > s.shadowReach() + 50);
    return { reach: s.shadowReach(), distance: sun.shadowDistance, near: near.reduce((n, c) => n + casting(c), 0), far: far.length, farCasting: far.reduce((n, c) => n + casting(c), 0) };
  });
  // 250 m past the shadows' reach: a tall tree's shadow at sunrise.
  expect(seen.reach).toBe(seen.distance + 250);
  expect(seen.near).toBeGreaterThan(10);
  expect(seen.far).toBeGreaterThan(10);
  expect(seen.farCasting).toBe(0);
});

test('Ultra draws the whole map from Mt. Tam through High’s finishing pass, with no shader errors, and High lets the far view go', async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) errors.push(m.text());
  });
  // Start on High: drawing the whole map is slow in the browser's software renderer, so the
  // test draws only a few frames on Ultra.
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  type Far = { progress: Record<'roads' | 'buildings' | 'trees', { done: number; of: number }>; enabled: boolean };
  type Ultra = {
    world: import('../../src/world/map').MillValley;
    game: import('../../src/gameplay/simulation').Simulation;
    app: import('playcanvas').AppBase;
    scenery: { far: Far; quality: { detail: number; trees: number }; updateFar: (eye: { x: number; y: number; z: number }, budget: number, steps: number) => void };
    post: { active: boolean; frame: { bloom: { intensity: number }; rendering: { samples: number }; effects: { id: string; active: boolean }[] } };
  };
  const farParts = () =>
    page.evaluate(() => {
      const { app, scenery, post } = (window as unknown as { simulator: Ultra }).simulator;
      const camera = app.root.findComponents('camera')[0] as import('playcanvas').CameraComponent;
      // Terrain chunks past the town wear the road pictures.
      const painted = app.root.find((e) => e.name.startsWith('Terrain ')).filter((e) => {
        const m = (e as import('playcanvas').Entity).render?.meshInstances[0]?.material as import('playcanvas').StandardMaterial | undefined;
        return !!m?.getParameter('uFarRoads');
      }).length;
      const blocks = app.root.find((e) => /^Far (buildings|trees) /.test(e.name)).length;
      return { far: camera.farClip, enabled: scenery.far.enabled, painted, blocks, progress: scenery.far.progress, post: post.active };
    });
  // Stand on the summit, the highest ground on the map, looking south-east over the town.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Ultra }).simulator;
    const t = world.terrain;
    let best = { x: 0, z: 0, y: -Infinity };
    for (let z = t.minZ; z < t.maxZ; z += 25)
      for (let x = t.minX; x < t.maxX; x += 25) {
        const y = t.heightAt(x, z);
        if (y > best.y) best = { x, z, y };
      }
    Object.assign(game.walker, { x: best.x, z: best.z, y: world.ground(best.x, best.z, 1e4).y, yaw: (-3 * Math.PI) / 4 });
  });
  await advanceTime(page, 1500);
  expect((await farParts()).blocks).toBe(0);
  const highRadii = await page.evaluate(() => ({ ...(window as unknown as { simulator: Ultra }).simulator.scenery.quality }));

  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Ultra');
  // Build the whole far view at once (in play it's built a few milliseconds a frame), then draw it.
  await page.evaluate(() => {
    const { scenery, game } = (window as unknown as { simulator: Ultra }).simulator;
    scenery.updateFar({ x: game.walker.x, y: game.walker.y, z: game.walker.z }, 1e9, 1e6);
  });
  await page.keyboard.press('Escape');
  await advanceTime(page, 50);
  const ultra = await farParts();
  for (const part of ['roads', 'buildings', 'trees'] as const) {
    expect(ultra.progress[part].of, part).toBeGreaterThan(0);
    expect(ultra.progress[part].done, part).toBe(ultra.progress[part].of);
  }
  expect(ultra.far).toBe(40_000);
  // Near you it's High: through the same pass, with its ambient occlusion and grading, plus
  // bloom and smoothed edges, and the town built farther out.
  expect(ultra.post).toBe(true);
  const finish = await page.evaluate(() => {
    const { post, scenery } = (window as unknown as { simulator: Ultra }).simulator;
    return { bloom: post.frame.bloom.intensity, samples: post.frame.rendering.samples, smaa: post.frame.effects.some((e) => e.id === 'smaa' && e.active), detail: scenery.quality.detail, trees: scenery.quality.trees };
  });
  // No bloom by day: invisible, and its blur cost 2–3 ms of the graphics card's frame.
  expect(finish.bloom).toBe(0);
  expect(finish.samples).toBe(4);
  // Its multisampling smooths the edges; SMAA on top would only soften them further.
  expect(finish.smaa).toBe(false);
  expect(finish.detail).toBeGreaterThan(highRadii.detail);
  expect(finish.trees).toBeGreaterThan(highRadii.trees);
  expect(ultra.painted).toBeGreaterThan(100);
  expect(ultra.blocks).toBeGreaterThan(40);
  // The contact depth pass uses a subset. The forward pass must get
  // back the complete summit view, including the distant blocks.
  const depths = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Ultra }).simulator;
    const camera = app.root.findComponents('camera')[0] as import('playcanvas').CameraComponent;
    const layer = app.scene.layers.getLayerByName('World')!;
    const get = layer.getCulledInstances;
    let shortest = Infinity, longest = 0;
    layer.getCulledInstances = function (eye) {
      const list = get.call(this, eye);
      if (eye === camera.camera && list.opaque.length) {
        shortest = Math.min(shortest, list.opaque.length);
        longest = Math.max(longest, list.opaque.length);
      }
      return list;
    };
    try {
      app.render();
      return { shortest, longest, after: get.call(layer, camera.camera).opaque.length };
    } finally {
      layer.getCulledInstances = get;
    }
  });
  expect(depths.shortest).toBeGreaterThan(0);
  expect(depths.shortest).toBeLessThan(depths.longest);
  expect(depths.after).toBe(depths.longest);
  // The sky dome is the backdrop: drawn in the sky layer, after the land, and leaving no depth.
  // Out at 38 km a depth step is about 300 m, and the haze band in front of it lost to it in
  // places, showing the dome through the haze as flickering shards.
  const dome = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Ultra }).simulator;
    const render = (app.root.findByName('Sky') as import('playcanvas').Entity).render!;
    return { layers: render.layers.map((id) => app.scene.layers.getLayerById(id)?.name), depthWrite: render.meshInstances[0].material?.depthWrite };
  });
  expect(dome).toEqual({ layers: ['Skybox'], depthWrite: false });
  await page.screenshot({ path: info.outputPath('ultra-from-mt-tam.png') });
  // At night the bloom comes on: lamps, windows and headlights spill light. Set as a frame at
  // night sets it, without drawing one (the whole map with bloom is slow to draw in software).
  const atNight = await page.evaluate(() => {
    const { post } = (window as unknown as { simulator: { post: Ultra['post'] & { update(night: number): void } } }).simulator;
    post.update(1);
    const bloom = post.frame.bloom.intensity;
    post.update(0);
    return bloom;
  });
  expect(atNight).toBeGreaterThan(0.03);
  expect(errors).toEqual([]);

  // High lets the far view go.
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'High');
  await advanceTime(page, 50);
  const high = await farParts();
  expect({ far: high.far, enabled: high.enabled, blocks: high.blocks, painted: high.painted, post: high.post }).toEqual({ far: 9500, enabled: false, blocks: 0, painted: 0, post: true });
});

// One mesh spanning the map stretched the shadow camera's depth until the player, people and
// posts cast nothing near the ground.
test('nothing that casts the sun’s shadows spreads across the map', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=high');
  await advanceTime(page, 300);
  const wide = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const out: string[] = [];
    for (const render of app.root.findComponents('render') as import('playcanvas').RenderComponent[])
      for (const mi of render.meshInstances) {
        const half = (render.customAabb ?? mi.aabb).halfExtents;
        if (render.castShadows && Math.max(half.x, half.z) > 1100) out.push(`${render.entity.name}: ${Math.round(half.x)} x ${Math.round(half.z)}`);
      }
    return out;
  });
  expect(wide).toEqual([]);
});

// The overlay canvas over the game (hurt flash, binoculars, crosshairs, flight aim) was cleared
// every frame, even with nothing on it, so it was redrawn every frame for nothing.
test('the overlay is cleared only after something was drawn on it, and still shows the crosshair', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    const counts = { overlay: 0 };
    (window as unknown as { overlayClears: typeof counts }).overlayClears = counts;
    CanvasRenderingContext2D.prototype.clearRect = function (...args: Parameters<typeof clear>) {
      if (this.canvas.id === 'overlay') counts.overlay++;
      return clear.apply(this, args);
    };
  });
  await startPlaying(page, browserName);
  await advanceTime(page, 500);
  const clears = () => page.evaluate(() => (window as unknown as { overlayClears: { overlay: number } }).overlayClears.overlay);
  // On foot with nothing in hand, nothing is drawn, so nothing is cleared.
  const before = await clears();
  await advanceTime(page, 1000);
  expect(await clears()).toBe(before);
  // A pistol in hand: the crosshair is drawn, and cleared each frame to be drawn again.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.armory.select('pistol'));
  await advanceTime(page, 1000);
  expect(await clears()).toBeGreaterThan(before + 10);
  // Put away, the last crosshair is cleared off, then no more.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.armory.select(null));
  await advanceTime(page, 300);
  const after = await clears();
  await advanceTime(page, 1000);
  expect(await clears()).toBe(after);
});

// Ambient occlusion works from the depth of each pixel. The see-through water wasn't in that depth,
// so the seabed's bumps shaded the water above them in dark smears (specs/35-graphics.md#by-graphics-level).
test('ambient occlusion sees the water’s surface, not the seabed under it, on High and Ultra', async ({ page, browserName }) => {
  // High and Ultra draw slowly in software (headless macOS, Linux CI).
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) errors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  type Shots = {
    app: import('playcanvas').AppBase;
    world: import('../../src/world/map').MillValley;
    game: import('../../src/gameplay/simulation').Simulation;
    post: { frame: { renderPassCamera: { sceneDepthTexture: import('playcanvas').Texture | null; prePass: { linearDepthTexture: import('playcanvas').Texture } | null } } };
  };
  // Open water 1.5–5 m deep all around, out on Richardson Bay: swim nearby and look down on it,
  // 7 m up and 6 m back, so the middle of the view is 9.2 m away and the seabed 2 m or more farther.
  const spot = await page.evaluate(() => {
    const { app, game, world } = (window as unknown as { simulator: Shots }).simulator;
    const depth = (x: number, z: number) => world.waterLevel - world.terrain.heightAt(x, z);
    let best: { x: number; z: number; seabed: number } | null = null;
    for (let z = 2500; z < 6000 && !best; z += 40)
      for (let x = 3500; x < 8000 && !best; x += 40) {
        let open = true;
        for (let a = 0; a < 16 && open; a++)
          for (const r of [0, 10, 20, 30]) {
            const d = depth(x + Math.sin(a * 0.39) * r, z + Math.cos(a * 0.39) * r);
            if (d < 1.5 || d > 5) open = false;
          }
        if (open) best = { x, z, seabed: Math.hypot(6, 7) * (7 + depth(x, z - 2)) / 7 };
      }
    if (!best) return null;
    const { x, z } = best;
    Object.assign(game.walker, { x: x + 40, z, y: world.waterLevel - 1 });
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    app.on('update', () => {
      camera.setPosition(x, world.waterLevel + 7, z + 4);
      camera.lookAt(x, world.waterLevel, z - 2);
    });
    // The depth the occlusion used at the middle of the view, read once a frame is drawn: High
    // writes it alongside the color (as 1 / depth), Ultra in its separate depth pass.
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    (window as unknown as { aoDepth: () => Promise<number> }).aoDepth = () =>
      new Promise<number>((resolve) => {
        let count = 3;
        const after = () => {
          if (--count > 0) return;
          app.off('postrender', after);
          const pass = (window as unknown as { simulator: Shots }).simulator.post.frame.renderPassCamera;
          const texture = pass.sceneDepthTexture ?? pass.prePass!.linearDepthTexture;
          const buffer = gl.createFramebuffer();
          const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer);
          gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, (texture.impl as unknown as { _glTexture: WebGLTexture })._glTexture, 0);
          const px = new Float32Array(4);
          gl.readPixels(texture.width >> 1, texture.height >> 1, 1, 1, gl.RGBA, gl.FLOAT, px);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
          gl.deleteFramebuffer(buffer);
          resolve(pass.sceneDepthTexture ? 1 / px[0] : px[0]);
        };
        app.on('postrender', after);
      });
    return best;
  });
  expect(spot).not.toBeNull();
  await advanceTime(page, 1500);
  const aoDepth = async () => {
    const reading = page.evaluate(() => (window as unknown as { aoDepth: () => Promise<number> }).aoDepth());
    await advanceTime(page, 300);
    return reading;
  };
  const surface = Math.hypot(6, 7);
  const high = await aoDepth();
  await page.keyboard.press('Escape');
  await pickGraphics(page, 'Ultra');
  await page.getByRole('button', { name: 'Resume' }).click();
  await advanceTime(page, 300);
  const ultra = await aoDepth();
  await page.screenshot({ path: test.info().outputPath('water-ultra.png') });
  console.log(`depth at the middle: High ${high.toFixed(2)} m, Ultra ${ultra.toFixed(2)} m; the water ${surface.toFixed(2)} m, the seabed ${spot!.seabed.toFixed(2)} m`);
  // Within the waves' height of the surface, well short of the seabed.
  expect(Math.abs(high - surface)).toBeLessThan(0.6);
  expect(Math.abs(ultra - surface)).toBeLessThan(0.6);
  expect(errors).toEqual([]);
});

test('your white reverse lamps light while you back up, and go out as you brake or drive on', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const now = () =>
    page.evaluate(() => {
      const { app, game } = (window as unknown as { simulator: { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const me = game.car!.body.position;
      const lamps = app.root.find((e) => e.name === 'Reverse lamps') as import('playcanvas').Entity[];
      const mine = lamps.filter((e) => Math.hypot(e.getPosition().x - me.x, e.getPosition().z - me.z) < 1);
      return { speed: game.car!.speed, lit: mine.some((e) => e.enabled) };
    });
  expect(await now()).toMatchObject({ lit: false });
  await page.keyboard.down('s');
  await advanceTime(page, 900);
  const back = await now();
  expect(back.lit).toBe(true);
  expect(back.speed).toBeLessThan(-0.5);
  await page.keyboard.up('s');
  await page.keyboard.down('w');
  await advanceTime(page, 1500);
  expect(await now()).toMatchObject({ lit: false });
  // Rolling forward, S is the brake.
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 100);
  const slowing = await now();
  expect(slowing.speed).toBeGreaterThan(0.5);
  expect(slowing.lit).toBe(false);
  await page.keyboard.up('s');
});
