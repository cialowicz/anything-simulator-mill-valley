import { expect, test } from '@playwright/test';
import { dinoModel } from '../../src/gameplay/dino-motion';
import { animalModel } from '../../src/world/models/animals';
import { shade } from '../../src/world/lowpoly';
import { heroLook } from '../../src/world/models/people';
import { advanceTime, loadTimeout, skipDrawing, startPlaying } from './controls';

test('the game ships no image textures or model files', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('Ready to play', { timeout: loadTimeout });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  // The Home Screen icons aren't textures; Firefox fetches the Apple one as the page loads.
  const icons = /\/(apple-touch-icon|icon-\d+)\.png$/;
  expect(resources.filter((url) => /\.(jpe?g|png|webp|ktx2|glb|gltf|wasm)(\?|$)/.test(url) && !icons.test(url))).toEqual([]);
});

test('buildings near you are drawn in full detail, and simple ones farther away', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', m => {
    if (/Shader chunk '(diffusePS|emissivePS)' is API version|failed to (compile|link)/i.test(m.text())) warnings.push(m.text());
  });
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('status')).toHaveText('Ready to play', { timeout: loadTimeout });
  const counts = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const named = (name: string) => app.root.find((e) => e.name === name) as import('playcanvas').Entity[];
    return {
      // Sills, awnings and trim stay in the existing building batches.
      batches: named('Detailed buildings').filter(e => e.enabled).map(e => e.render!.meshInstances.length),
      detailed: named('Detailed buildings').filter((e) => e.enabled).length,
      far: named('Far buildings').filter((e) => e.enabled).length,
      hidden: named('Far buildings').filter((e) => !e.enabled).length,
    };
  });
  expect(warnings).toEqual([]);
  expect(counts.detailed).toBeGreaterThan(0);
  expect(counts.batches.every(n => n === 1)).toBe(true);
  // Where detailed buildings show, the simple ones are hidden, and the rest stay simple.
  expect(counts.hidden).toBeGreaterThan(0);
  expect(counts.far).toBeGreaterThan(0);
});

test('road surfaces hold still as the camera creeps over a junction', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('status')).toHaveText('Ready to play', { timeout: loadTimeout });
  const flicker = await page.evaluate(async () => {
    type Sim = { app: import('playcanvas').AppBase; world: import('../../src/world/map').MillValley };
    const { app, world } = (window as unknown as { simulator: Sim }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const start = camera.getPosition().clone();
    const g = (x: number, z: number) => world.terrain.heightAt(x, z);
    // Street junctions near the start, nearest first. The fourth is where the video showed it.
    const roads = new Map<number, number>();
    for (const e of world.edges) if (e.kind <= 4) for (const n of [e.a, e.b]) roads.set(n, (roads.get(n) ?? 0) + 1);
    const junctions = [...roads].filter(([, c]) => c >= 3).map(([n]) => world.nodes[n]);
    junctions.sort((p, q) => Math.hypot(p.x - start.x, p.z - start.z) - Math.hypot(q.x - start.x, q.z - start.z));
    const n = junctions[3];
    const a = 3 * 1.7;
    const eye = { x: n.x + Math.sin(a) * 14, z: n.z + Math.cos(a) * 14 };
    let nudge = 0;
    app.timeScale = 0;
    app.on('update', () => {
      camera.setPosition(eye.x + nudge, g(eye.x, eye.z) + 2.6 + nudge * 0.7, eye.z - nudge * 0.4);
      camera.lookAt(n.x, g(n.x, n.z), n.z);
    });
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    const frame = (count: number) =>
      new Promise<Uint8Array>((resolve) => {
        const after = () => {
          if (--count > 0) return;
          app.off('postrender', after);
          // Read what reached the screen, not whatever target the engine left bound.
          const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
          const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
          resolve(px);
        };
        app.on('postrender', after);
      });
    await frame(20);
    // Creep a millimeter at a time. A pixel that flickers changes with almost every step.
    const shots: Uint8Array[] = [];
    for (let k = 0; k < 6; k++) {
      nudge = k * 0.0013;
      shots.push(await frame(3));
    }
    const pixels = shots[0].length / 4;
    // A blank read would pass for no flicker.
    if (!shots[0].some((v, i) => i % 4 !== 3 && v > 0)) return -1;
    let flickering = 0;
    for (let i = 0; i < pixels; i++) {
      let changes = 0;
      for (let k = 1; k < shots.length; k++) {
        const d = Math.max(...[0, 1, 2].map((c) => Math.abs(shots[k][i * 4 + c] - shots[k - 1][i * 4 + c])));
        if (d > 12) changes++;
      }
      if (changes >= 2) flickering++;
    }
    return flickering / pixels;
  });
  // Edges shimmer a little as they move, a fraction of a percent. Fighting road surfaces flickered
  // across about 3% of the view.
  expect(flicker).toBeGreaterThanOrEqual(0);
  expect(flicker).toBeLessThan(0.01);
});

test('the camera keeps a close near plane only in first person', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const near = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return (app.root.findByName('Camera') as import('playcanvas').Entity).camera!.nearClip;
    });
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  expect(await near()).toBeCloseTo(0.3, 5);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect(await near()).toBeCloseTo(0.12, 5);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect(await near()).toBeCloseTo(0.3, 5);
});

test('a car driven at speed keeps its wheels under their arches, rolling steadily forward', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await page.keyboard.down('w');
  await advanceTime(page, 3000);
  // Record the drawn wheels of your car every frame for a second at speed.
  const tireStats = await page.evaluate(() => {
    type Sim = { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation };
    const { app, game } = (window as unknown as { simulator: Sim }).simulator;
    const body = game.current!.physics.body.position;
    const roots = new Set((app.root.find((e) => e.name === 'Wheel') as import('playcanvas').Entity[]).map((w) => w.parent!));
    const root = [...roots].sort((a, b) => a.getPosition().distance(body as never) - b.getPosition().distance(body as never))[0] as import('playcanvas').Entity;
    const wheels = root.children.filter((c) => c.name === 'Wheel') as import('playcanvas').Entity[];
    // The driven car keeps one shared spinning mesh per wheel. The dish
    // and rim must fit the same geometry budget with no separate trim draw.
    const meshes = wheels
      .flatMap((w) => w.findComponents('render') as import('playcanvas').RenderComponent[])
      .flatMap((render) => render.meshInstances.map((mi) => mi.mesh));
    const frames: { speed: number; wheels: { x: number; y: number; z: number; q: number[] }[] }[] = [];
    app.on('postrender', () => {
      frames.push({
        speed: game.current!.physics.speed,
        wheels: wheels.map((w) => {
          const p = w.getLocalPosition(),
            q = w.getLocalRotation();
          return { x: p.x, y: p.y, z: p.z, q: [q.x, q.y, q.z, q.w] };
        }),
      });
    });
    (window as unknown as { wheelFrames: typeof frames }).wheelFrames = frames;
    return { count: meshes.length, distinct: new Set(meshes).size, triangles: (meshes[0]?.primitive[0].count ?? 0) / 3 };
  });
  expect(tireStats.count).toBe(4);
  expect(tireStats.distinct).toBe(1);
  // This close it's the detailed car's wheel (specs/50-vehicle-silhouettes.md#detailed-bodies).
  expect(tireStats.triangles).toBeLessThanOrEqual(1500);
  await advanceTime(page, 1000);
  await page.keyboard.up('w');
  const { frames, mounts } = await page.evaluate(() => {
    type Sim = { game: import('../../src/gameplay/simulation').Simulation };
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.current!.physics as import('../../src/physics/car').Car;
    return {
      frames: (window as unknown as { wheelFrames: { speed: number; wheels: { x: number; y: number; z: number; q: number[] }[] }[] }).wheelFrames,
      mounts: p.wheels.map((w) => ({ x: w.rest.x, y: w.rest.y + p.cgHeight, z: w.rest.z, travel: w.travel })),
    };
  });
  expect(frames.length).toBeGreaterThan(10);
  expect(Math.min(...frames.map((f) => f.speed))).toBeGreaterThan(8);
  const facet = (2 * Math.PI) / 16;
  frames.forEach((frame, n) => {
    frame.wheels.forEach((w, i) => {
      // Each wheel sits right under its mount, never trailing the body, and within its travel.
      expect(Math.abs(w.x - mounts[i].x)).toBeLessThan(0.001);
      expect(Math.abs(w.z - mounts[i].z)).toBeLessThan(0.001);
      expect(Math.abs(w.y - mounts[i].y)).toBeLessThan(mounts[i].travel);
      if (n === 0) return;
      // And turns less than half a tread facet between frames, so it never strobes.
      const a = frames[n - 1].wheels[i].q;
      const dot = Math.abs(a[0] * w.q[0] + a[1] * w.q[1] + a[2] * w.q[2] + a[3] * w.q[3]);
      expect(2 * Math.acos(Math.min(1, dot))).toBeLessThan(facet * 0.5);
    });
  });
});

test('each person is one skinned draw that bends with them, and a bite in two folds half of each away', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  type Sim = { app: import('playcanvas').AppBase; game: { bitten(by: string, damage: number): void } };
  // Every person drawn: one render, skinned on eleven joints, eight half-turns, two shoes and blink and brow bones for exposed eyes.
  const people = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      return (app.root.find((e) => e.name === 'Person') as import('playcanvas').Entity[]).map((p) => {
        const skins = p.find((e) => e.name === 'Skin') as import('playcanvas').Entity[];
        const parts = ['torso', 'leftThigh', 'leftForearm'].map((n) => p.findByName(n) as import('playcanvas').Entity);
        return {
          skins: skins.length,
          triangles: (skins[0]?.render?.meshInstances[0].mesh?.primitive[0].count ?? Infinity) / 3,
          eyes: p.findByName('Eyes')?.getLocalScale().y,
          bones: skins[0]?.render?.meshInstances[0].skinInstance?.bones.length ?? 0,
          partsDrawn: parts.filter((e) => e.render).length,
          folded: parts.map((e) => e.getLocalScale().x === 0),
          shin: (p.findByName('leftShin') as import('playcanvas').Entity).getLocalEulerAngles().x,
        };
      });
    });
  const before = await people();
  expect(before.length).toBeGreaterThan(0);
  for (const p of before) expect(p).toMatchObject({ skins: 1, bones: p.eyes === undefined ? 21 : 24, partsDrawn: 0 });
  // The refined face and curved cap are part of the same skinned body.
  // You're close to the camera, so in the finer skin: up to 1,100 triangles over the usual 1,900.
  expect(before[0].triangles).toBeLessThanOrEqual(3000);
  // The player's fabric and trim reach the same vertex stream as the rest of the skin.
  const dyes = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const skin = app.root.findByName('Person')!.findByName('Skin') as import('playcanvas').Entity;
    const rgba: number[] = [];
    skin.render!.meshInstances[0].mesh!.getColors(rgba);
    const palette = new Set<number>();
    for (let i = 0; i < rgba.length; i += 4) palette.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
    return [...palette];
  });
  expect(dyes).toEqual(expect.arrayContaining([heroLook.shirt, shade(heroLook.shirt, -0.22), shade(heroLook.pants, -0.16)]));
  // Walking bends your knee, and the skin with it.
  const you = async () => (await people())[0];
  // Sample the actual player's transform, without redrawing the whole town
  // or walking the scene graph on every blink sample.
  await skipDrawing(page);
  const eyes = await page.evaluateHandle(() => {
    const { walker } = (window as unknown as { simulator: { walker: { person: { root: import('playcanvas').Entity } } } }).simulator;
    return walker.person.root.findByName('Eyes')!;
  });
  let shut = false, opened = false;
  for (let i = 0; i < 96 && !opened; i++) {
    await page.clock.fastForward(50);
    const scale = await eyes.evaluate(e => e.getLocalScale().y);
    if (scale < 0.5) shut = true;
    if (shut && scale === 1) opened = true;
  }
  await eyes.dispose();
  expect(opened).toBe(true);
  const brows = await page.evaluate(() => {
    const { walker } = (window as unknown as { simulator: { walker: { person: import('../../src/engine/actors').PersonActor } } }).simulator;
    const person = walker.person;
    for (let i = 0; i < 35; i++) person.apply(person.animator.update(1 / 60,
      { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75, gesture: 'handsUp' }));
    return ['Left brow', 'Right brow'].map(name => person.root.findByName(name)!.getLocalPosition().y);
  });
  expect(Math.min(...brows)).toBeGreaterThan(0.001);
  await page.keyboard.down('w');
  const knees = [];
  for (let i = 0; i < 6; i++) {
    await advanceTime(page, 120);
    knees.push((await you()).shin);
  }
  await page.keyboard.up('w');
  expect(Math.max(...knees.map(Math.abs))).toBeGreaterThan(5);
  // A tyrannosaur's killing bite: two halves, one with its legs folded away, the other its top.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.bitten('rex', 1000));
  await advanceTime(page, 200);
  const after = await people();
  const halves = after.filter((p) => p.folded.some(Boolean));
  expect(halves.length).toBe(2);
  expect(halves.map((h) => h.folded)).toEqual(expect.arrayContaining([[false, true, false], [true, false, false]]));
  for (const h of halves) expect(h).toMatchObject({ skins: 1, bones: 24 });
});

test('cars are drawn with their windshields leaning back and their forms shaded soft', async ({ page, browserName }, info) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low');
  await advanceTime(page, 2000);
  // Every car body the renderer draws (a body with wheels), read back from its buffers: how
  // many of its triangles shade softly (corners with different normals), and how far its
  // windshield leans back from the horizontal (the forward-facing glass across its middle).
  const cars = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const out: { triangles: number; soft: number; rake: number | null }[] = [];
    const seen = new Set<import('playcanvas').Mesh>();
    for (const e of app.root.find((e) => e.name === 'Body') as import('playcanvas').Entity[]) {
      if (!e.parent?.children.some((c) => c.name === 'Wheel')) continue;
      for (const mi of e.render?.meshInstances ?? []) {
        const mesh = mi.mesh;
        if (!mesh || seen.has(mesh)) continue;
        seen.add(mesh);
        const p: number[] = [],
          n: number[] = [],
          c: number[] = [];
        mesh.getPositions(p);
        mesh.getNormals(n);
        mesh.getColors(c);
        let soft = 0,
          rakes: number[] = [];
        for (let t = 0; t < p.length / 3; t += 3) {
          const differs = (a: number, b: number) => Math.abs(n[a * 3] - n[b * 3]) + Math.abs(n[a * 3 + 1] - n[b * 3 + 1]) + Math.abs(n[a * 3 + 2] - n[b * 3 + 2]) > 3e-3;
          if (differs(t, t + 1) || differs(t, t + 2)) soft++;
          // Glass: blue-green, bluer than it is red.
          const glass = [t, t + 1, t + 2].every((v) => c[v * 4 + 2] > c[v * 4] + 20 && c[v * 4 + 1] > c[v * 4]);
          const middle = [t, t + 1, t + 2].every((v) => Math.abs(p[v * 3]) < 0.3);
          const ny = (n[t * 3 + 1] + n[t * 3 + 4] + n[t * 3 + 7]) / 3,
            nz = (n[t * 3 + 2] + n[t * 3 + 5] + n[t * 3 + 8]) / 3;
          // Facing forward (toward -z) and up.
          if (glass && middle && ny > 0.2 && nz < -0.2) rakes.push((Math.atan2(-nz, ny) * 180) / Math.PI);
        }
        rakes = rakes.sort((a, b) => a - b);
        out.push({ triangles: p.length / 9, soft: soft / (p.length / 9), rake: rakes.length ? rakes[Math.floor(rakes.length / 2)] : null });
      }
    }
    return out;
  });
  await info.attach('car-bodies', { body: JSON.stringify(cars, null, 1), contentType: 'application/json' });
  // Your Maluch and the town's traffic and parked cars (bikes, buses and the like have builders
  // of their own and stay flat), shading their forms softly: the greenhouse, the shoulder's
  // rounding, the rounded ends.
  const town = cars.filter((c) => c.soft > 0.25);
  expect(town.length, JSON.stringify(cars)).toBeGreaterThan(4);
  // Most lean their windshields back like real ones (the Maluch and the off-roader stand upright).
  const raked = town.filter((c) => c.rake !== null && c.rake > 21 && c.rake < 46);
  expect(raked.length / town.filter((c) => c.rake !== null).length).toBeGreaterThan(0.6);
});

test('the development gallery separates the fleet and shows a single stop sign on request', async ({ page }) => {
  test.setTimeout(90_000);
  // The gallery is deliberately absent from the production preview.
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  try {
    await server.listen();
    const unbound: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('requires uniform')) unbound.push(message.text());
    });
    const gallery = server.resolvedUrls!.local[0] + 'gallery.html';
    await page.goto(gallery + '?angle=0');
    await page.waitForFunction(() => (window as unknown as { galleryFrames: number }).galleryFrames > 2);
    const stats = await page.evaluate(() => (window as unknown as { galleryStats: Record<string, number> }).galleryStats);
    for (const [id, kind] of [['dogs 0', 'golden'], ['horses 0', 'chestnut']] as const) {
      const parts = Object.values(animalModel(kind).parts);
      expect(stats[id]).toBe(parts.reduce((n, p) => n + p.mesh.triangleCount, 0));
      expect(stats[id]).toBeLessThan(900);
    }
    for (const [species, budget] of [['rex', 1600], ['raptor', 1500], ['compy', 850]] as const) {
      expect(stats[species + ' 0']).toBe(dinoModel(species).parts.reduce((n, p) => n + p.mesh.triangleCount, 0));
      expect(stats[species + ' 0']).toBeLessThanOrEqual(budget);
    }
    const labels = await page.locator('#labels span').evaluateAll((tags) =>
      tags.map((tag) => ({ name: tag.textContent, x: parseFloat((tag as HTMLElement).style.left), box: tag.getBoundingClientRect().toJSON() })),
    );
    // These wide aircraft used to occupy the same spot at the origin.
    const x = (name: string) => labels.find((tag) => tag.name === name)!.x;
    expect(Math.abs(x('spooky') - x('tanker'))).toBeGreaterThan(30);
    const shown = labels.filter(({ box }) => box.width > 0);
    expect(shown.length).toBeGreaterThan(10);
    for (const [i, { box: a }] of shown.entries()) {
      expect(shown.slice(i + 1).some(({ box: b }) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).toBe(false);
    }
    await page.goto(gallery + '?only=stopSign&angle=0');
    await expect(page.locator('#labels span')).toHaveText(['stopSign'], { timeout: 30_000 });
    expect(unbound).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { galleryStats: { stopSign: number } }).galleryStats.stopSign)).toBeLessThan(86);

    // Same study fixture used for gallery captures and the dense geometry screen.
    for (const [level, copies] of [['current', 1], ['rich', 12], ['maximum', 12]] as const) {
      await page.goto(gallery + '?only=rex&geometry=' + level + '&count=' + copies);
      type Study = { geometryStudy?: { triangles: number; copies: number; draws(): number } };
      await page.waitForFunction(() => ((window as Study).geometryStudy?.draws() ?? 0) > 0);
      const result = await page.evaluate(() => {
        const s = (window as Study).geometryStudy!;
        return [s.triangles, s.copies, s.draws()];
      });
      expect(result[0]).toBe({ current: 1554, rich: 3798, maximum: 5850 }[level]);
      expect(result[1]).toBe(copies);
      expect(result[2]).toBeGreaterThanOrEqual(10 * copies);
    }
    expect(unbound).toEqual([]);
  } finally {
    await server.close();
  }
});

test('the offline geometry review keeps both sides on the selected view', async ({ page }) => {
  await page.goto(new URL('../../docs/model-review-2026-12-13/geometry.html#brachio/1', import.meta.url).href);
  await expect(page.getByRole('button', { name: 'Profile', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Brachiosaurus, Maximum, Profile' }).click();
  await expect(page.locator('#left')).toHaveValue('1');
  await expect(page.locator('#right')).toHaveValue('2');
  await page.getByRole('button', { name: 'Cessna 172', exact: true }).click();
  await page.getByRole('button', { name: 'Front detail', exact: true }).click();
  await page.locator('#left').selectOption('0');
  await page.locator('#wipe').fill('73');
  await expect(page.locator('#stage')).toHaveCSS('--cut', '73%');
  for (const [id, level] of [['before', 'current'], ['after', 'maximum']]) {
    const img = page.locator('#' + id);
    await expect(img).toHaveAttribute('src', 'geometry/plane-' + level + '-4.webp');
    await expect(img).toHaveJSProperty('naturalWidth', 1152);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#panels figure')).toHaveCount(3);
  await expect(page.locator('#panels')).toBeVisible();
});
