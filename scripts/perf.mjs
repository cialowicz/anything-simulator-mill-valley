// Measures the frame rate in a few fixed scenes, on the real GPU, and profiles the main thread.
//
//   npm run perf                         every scene, at High
//   npm run perf -- drive street         just these scenes
//   npm run perf -- --quality medium     another graphics level
//   npm run perf -- --diagnostics        instrument CPU jobs, GPU timers and submitted triangles
//   npm run perf -- rex paddock --skin blend   render-lab only: parts, rigid or blend
//   npm run perf -- street --backend webgpu    check experimental backend, fail on fallback
//   npm run perf -- rex --clip --out run.json  save a 10 s WebM of the game canvas after timing
//   npm run perf -- --capture --out run.json   also save a PNG per scene
//   npm run perf -- --profile            also take a CPU profile of each scene and list the costliest functions
//   npm run perf -- --out results.json   save the numbers (and with --profile, each scene's profile
//                                        as results.json.<scene>.cpuprofile, for Chrome's DevTools)
//   npm run perf -- --census             also count what the mesh instances in the scene belong to
//   npm run perf -- --hitches            also time the big pieces of each frame and break down the slow ones
//   npm run perf -- --setup '<js>'       run this in the page once playing, to compare a setting on and off
//   PERF_DIST=.cache/reference npm run perf -- rex   use an existing local build
//   PERF_URL=http://127.0.0.1:4173/ npm run perf   against a build already served
//
// Builds the game unminified (so a profile names its functions) into a temporary folder, serves
// it with `vite preview`, and opens each scene in a fresh headed Chromium page on Metal with the
// frame-rate limit off, at 1440×900 on a 2× screen. Each scene sets a fixed hour and clear weather, holds
// still or moves the player along a fixed path, waits for the world to load around it, then
// records every frame's time for `--seconds` (10 by default). Numbers swing with whatever else
// the machine is doing: check `uptime` first, and compare runs taken back to back.
// Run `npx playwright install chromium` first if Playwright's browsers aren't installed.
import { frameIntervals, launchFlight, distribution, gpuTimes, hasScene, rexClipPose, submittedTriangles, watershedCamera, watershedReady } from './perf-stats.ts';
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vite = join(root, 'node_modules', '.bin', 'vite');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const quality = option('quality', 'high');
const seconds = Number(option('seconds', '10'));
const out = option('out', null);
const profile = args.includes('--profile');
const diagnostics = args.includes('--diagnostics');
const census = args.includes('--census');
const hitches = args.includes('--hitches');
const skin = option('skin', 'parts');
const backend = option('backend', 'webgl2');
const lab = args.includes('--lab') || args.includes('--skin') || args.includes('--backend');
if (!['parts', 'rigid', 'blend'].includes(skin) || !['webgl2', 'webgpu'].includes(backend)) throw new Error('Unknown skin or backend');
if (args.includes('--test-fallback') && backend !== 'webgpu') throw new Error('--test-fallback requires --backend webgpu');
if (!out && (args.includes('--clip') || args.includes('--capture'))) throw new Error('Captures require --out');
if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('Expected positive --seconds');
const setup = option('setup', null);
const valued = new Set(['--quality', '--seconds', '--out', '--setup', '--skin', '--backend']);
const only = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));

const sim = (page, fn, arg) => page.evaluate(fn, arg);

/** Sets noon in clear weather, so light and shadows are the same each run. */
const noon = (page) =>
  sim(page, () => {
    const { clock, weather } = window.simulator;
    clock.setting = 'noon';
    clock.time = 12.5;
    weather.setting = 'clear';
  });

/**
 * Moves the player's own car (`mine`, on Miller Avenue) along a fixed 3 km route through
 * downtown at `speed` m/s, there and back, every frame: the traffic, streaming and drawing of
 * driving, without the steering varying from run to run.
 */
async function driveRoute(page, speed) {
  await sim(
    page,
    (speed) => {
      const { game, world, app } = window.simulator;
      const car = game.entry('mine').physics;
      const start = car.body.position;
      game.travel({ x: start.x + 4, z: start.z + 4, yaw: 0 });
      Object.assign(game.walker, game.entryPoint('mine', -1));
      game.interact();
      // The route: from the edge nearest the car, at each junction the road that turns least.
      const drivable = (e) => e.kind <= 4 && !e.deck;
      const byNode = new Map();
      for (const e of world.edges) {
        if (!drivable(e)) continue;
        for (const n of [e.a, e.b]) byNode.set(n, [...(byNode.get(n) ?? []), e]);
      }
      let best = null;
      for (const e of world.edges) {
        if (!drivable(e)) continue;
        for (const p of e.points) {
          const d = Math.hypot(p.x - start.x, p.z - start.z);
          if (!best || d < best.d) best = { d, e };
        }
      }
      const path = [];
      const used = new Set();
      let edge = best.e,
        from = edge.a,
        length = 0;
      while (edge && length < 3000) {
        used.add(edge.index);
        const pts = from === edge.a ? edge.points : [...edge.points].reverse();
        for (const p of pts) path.push(p);
        length += edge.length;
        const at = from === edge.a ? edge.b : edge.a;
        const n = pts.length;
        const hx = pts[n - 1].x - pts[n - 2].x,
          hz = pts[n - 1].z - pts[n - 2].z;
        let next = null;
        for (const e of byNode.get(at) ?? []) {
          if (used.has(e.index)) continue;
          const q = at === e.a ? e.points : [...e.points].reverse();
          const turn = Math.abs(Math.atan2(hx * (q[1].z - q[0].z) - hz * (q[1].x - q[0].x), hx * (q[1].x - q[0].x) + hz * (q[1].z - q[0].z)));
          if (!next || turn < next.turn) next = { turn, e };
        }
        edge = next?.e;
        from = at;
      }
      const along = [0];
      for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
      const total = along[along.length - 1];
      let s = 0,
        i = 1,
        dir = 1,
        last = performance.now();
      window.perfRoute = { total, points: path.length };
      app.on('update', () => {
        const now = performance.now();
        s += dir * speed * Math.min(0.1, (now - last) / 1000);
        last = now;
        if (s > total) (s = total), (dir = -1);
        if (s < 0) (s = 0), (dir = 1);
        while (i < path.length - 1 && along[i] < s) i++;
        while (i > 1 && along[i - 1] > s) i--;
        const a = path[i - 1],
          b = path[i],
          t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
        const x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t;
        const yaw = Math.atan2(-(b.x - a.x) * dir, -(b.z - a.z) * dir);
        car.place(world, x, z, yaw);
        car.body.sleeping = false;
        car.body.velocity = car.body.forward.scale(speed);
      });
    },
    speed,
  );
}

/** Each scene: staged on a fresh page with Play pressed. */
const scenes = {
  /** Standing at the start on Miller Avenue, downtown. */
  async street() {},
  // Controlled rendering loads. Keep the camera and terrain fixed while the rex runs
  // in place, so AI, a player death or a camera turn cannot change what is visible.
  async rex(page) {
    await stageRex(page, 1);
  },
  async paddock(page) {
    await stageRex(page, 12);
  },
  async forest(page) {
    await sim(page, () => {
      const { world, game, app, cameraRig } = window.simulator;
      const path = world.muirWoods.boardwalk;
      const camera = app.root.findByName('Camera');
      game.travel({ ...path[0], yaw: 0 });
      const along = [0];
      for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i-1].x, path[i].z - path[i-1].z));
      const point = (s) => {
        const i = along.findIndex(d => d > s);
        if (i < 1) return path.at(-1);
        const t = (s - along[i-1]) / (along[i] - along[i-1]);
        const a = path[i-1], b = path[i];
        return { x: a.x + t * (b.x-a.x), z: a.z + t * (b.z-a.z) };
      };
      let distance = 0;
      cameraRig.update = (dt) => {
        distance = (distance + 4 * dt) % (along.at(-1) - 5);
        const a = point(distance), b = point(distance + 5);
        camera.setPosition(a.x, world.terrain.heightAt(a.x, a.z) + 2, a.z);
        camera.lookAt(b.x, world.terrain.heightAt(b.x, b.z) + 2, b.z);
      };
    });
  },
  // Fly past Bolinas–Fairfax Road at the same sun angle as the watershed review.
  async watershed(page) {
    await page.evaluate(`window.watershedCamera = ${watershedCamera}`);
    await sim(page, () => {
      const { game, app, cameraRig, clock } = window.simulator;
      const camera = app.root.findByName('Camera');
      game.travel({ x: -7836, z: -3760, yaw: 0 });
      clock.time = 17.45;
      // Hold the first view through warmup. Use wall time so a slow device
      // with clamped simulation steps still covers the full route.
      let start;
      window.startFlyover = () => { start = performance.now(); };
      cameraRig.update = () => {
        const seconds = start === undefined ? 0 : (performance.now() - start) / 1000;
        const { position, target } = window.watershedCamera(seconds);
        camera.setPosition(...position);
        camera.lookAt(...target);
      };
    });
  },
  async reef(page) {
    await sim(page, () => {
      const { scenery, app, game, world, cameraRig } = window.simulator;
      const camera = app.root.findByName('Camera');
      const floor = (x, z) => world.ground(x, z, world.waterLevel).y;
      const p = scenery.chunks.flatMap(c => c.props).find(p => p.kind === 'reef' && floor(p.x,p.z) < world.waterLevel - 6 && floor(p.x,p.z+6) < world.waterLevel - 6);
      if (!p) throw new Error('No deep reef');
      game.travel({ x: p.x, z: p.z, yaw: 0 });
      let elapsed = 0;
      cameraRig.update = (dt) => {
        elapsed += dt;
        camera.setPosition(p.x, world.waterLevel - 3 + Math.sin(elapsed), p.z + 6);
        camera.lookAt(p.x, floor(p.x,p.z), p.z);
      };
    });
  },
  async race(page) {
    await sim(page, () => {
      const { dipsea, game, clock } = window.simulator;
      clock.setting = 'morning';
      clock.time = 8;
      game.travel(dipsea.day.beside());
      if (!dipsea.day.start('nora', game)) throw new Error('Dipsea start refused');
    });
  },
  /** Driving through downtown at 13 m/s (about 30 mph). */
  async drive(page) {
    await driveRoute(page, 13);
  },
  /** 120 m over the summit of Mt. Tamalpais, the highest ground, looking down the valley to the town and the bay. */
  async summit(page) {
    await sim(page, () => {
      const { game, world } = window.simulator;
      const t = world.terrain;
      let best = { x: 0, z: 0, y: -Infinity };
      for (let z = t.minZ; z < t.maxZ; z += 25)
        for (let x = t.minX; x < t.maxX; x += 25) {
          const y = t.heightAt(x, z);
          if (y > best.y) best = { x, z, y };
        }
      game.travel({ x: best.x, z: best.z, yaw: -Math.PI / 2 });
      // A fixed camera 120 m over the summit looking down the valley toward town and the bay.
      const { app } = window.simulator;
      const cam = app.root.findByName('Camera');
      const start = world.places.start;
      app.on('prerender', () => {
        cam.setPosition(best.x, best.y + 120, best.z);
        cam.lookAt(start.x, 0, start.z);
      });
    });
  },
  /** Flying the Cessna 172 low over the town at 55 m/s. */
  async flight(page) {
    await page.evaluate(`(${launchFlight})(window.simulator.game)`);
  },
};

async function stageRex(page, count) {
  await sim(page, (count) => {
    const { app, game, world } = window.simulator;
    const herd = game.dinos;
    const original = herd.dinos.find(d => d.species === 'rex' && !d.young);
    if (!original) throw new Error('Missing adult T. rex');
    // Pick the flattest paddock for the whole formation.
    const relief = (p) => {
      const y = world.terrain.heightAt(p.x, p.z);
      let worst = 0;
      for (let i = -12; i <= 12; i += 6)
        for (let j = -26; j <= 8; j += 4)
          worst = Math.max(worst, Math.abs(y - world.terrain.heightAt(p.x + i, p.z + j)));
      return worst;
    };
    const at = [...world.mesozoic.paddocks].sort((a, b) => relief(a) - relief(b))[0];
    const camera = app.root.findByName('Camera');
    const range = count === 1 ? 13 : 29;
    game.travel({ x: at.x, z: at.z + range, yaw: 0 });
    herd.dinos.length = 0;
    for (let i = 0; i < count; i++) {
      const x = at.x + (count === 1 ? 0 : (i % 4 - 1.5) * 7);
      const z = at.z - Math.floor(i / 4) * 13;
      const y = world.terrain.heightAt(x, z);
      herd.dinos.push({ ...original, id: i + 1, x, y, z, yaw: Math.PI - 0.32, state: 'chase', speed: 20, since: 0, distance: i });
    }
    herd.step = (dt) => {
      for (const d of herd.dinos) {
        d.since += dt;
        // 88 steps/min and two steps per 4.025 m of gait distance at full speed.
        d.distance = (d.distance + dt * 4.025 * 88 / 120) % (8 * 4.025);
      }
    };
    const y = world.terrain.heightAt(at.x, at.z);
    app.on('prerender', () => {
      const d = herd.dinos[0];
      if (window.perfPose) {
        const roar = window.perfPose === 'roar';
        if (roar) camera.setPosition(d.x, d.y + 3, d.z + 8);
        else camera.setPosition(d.x + 11, d.y + 2.5, d.z + 3.5);
        camera.lookAt(d.x, d.y + (roar ? 4.65 : 2.5), d.z);
        return;
      }
      camera.setPosition(at.x, y + (count === 1 ? 1.6 : 12), at.z + range);
      camera.lookAt(at.x, y + 2.5, at.z - (count === 1 ? 0 : 9));
    });
  }, count);
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

// PlayCanvas 2.24.2 example compilers. Only an explicit WebGPU experiment needs
// them. Verify both scripts and WASM before serving them on the local origin.
async function stageCompilers(dist) {
  const hashes = {
    'glslang.js': 'c4d874b63615e4ed03a739eb01506282c25e03954d97f13dfd9a2c9e06138120',
    'glslang.wasm': 'd79453e0803ebcdf3753c6b1d8d51543b52fed96f7f0d4aec94acd847e225169',
    'twgsl.js': 'b4f1f66263b801210f955f74aa71f1939be647ce0fd80ea5befd12a78499d5ff',
    'twgsl.wasm': 'a434c2decdbb38caadf5f486d806384a1543554828c983c77922b2d92579914c',
  };
  for (const [file, hash] of Object.entries(hashes)) {
    const base = 'https://raw.githubusercontent.com/playcanvas/engine/v2.24.2/examples/assets/wasm';
    const data = process.env.PERF_COMPILERS
      ? readFileSync(join(process.env.PERF_COMPILERS, file))
      : new Uint8Array(await (await fetch(`${base}/${file.split('.')[0]}/${file}`, { signal: AbortSignal.timeout(30000) })).arrayBuffer());
    if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`Invalid PlayCanvas compiler file ${file}`);
    writeFileSync(join(dist, file), data);
  }
}

async function preview(dist) {
  const port = await freePort();
  const server = spawn(vite, ['preview', '--outDir', dist, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('vite preview stopped');
    try {
      if ((await fetch(url)).ok) return { server, url };
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  throw new Error('vite preview did not start');
}

async function open(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = new Set();
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => {
    if (backend === 'webgpu' && m.type() === 'warning' && errors.size < 3 && /validation|invalid|error/i.test(m.text())) errors.add(m.text().slice(0, 300));
    if (errors.size < 3 && m.type() === 'error' && /shader|WebGPU|transpile/i.test(m.text())) errors.add(m.text().slice(0, 300));
  });
  const check = () => {
    if (errors.size) throw new Error([...errors].slice(0, 3).join('\n'));
  };
  page.on('crash', () => console.log('  the page crashed'));
  // Stand in for pointer lock, so Play works without a real mouse capture.
  await page.addInitScript(() => {
    let captured = null;
    Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
    Element.prototype.requestPointerLock = async function () {
      captured = this;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
    document.exitPointerLock = () => {
      captured = null;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
  });
  const fallback = args.includes('--test-fallback');
  if (fallback) await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const started = performance.now();
  await page.goto(`${url}?${new URLSearchParams({ quality, ...(lab ? { skin, backend } : {}) })}`);
  await page.waitForFunction(() => document.querySelector('#play:enabled, #startup-status + button'), null, { timeout: 180_000 });
  if (await page.locator('#startup-status + button').count()) throw new Error(await page.locator('#startup-status').innerText());
  const readyMs = Math.round(performance.now() - started);
  await page.getByRole('button', { name: 'Play' }).click();
  await page.locator('#hud').waitFor({ state: 'visible' });
  if (lab) {
    const actual = await page.evaluate(() => ({
      enabled: !!window.dinoActors,
      backend: window.simulator.app.graphicsDevice.deviceType,
    }));
    const expected = fallback ? 'webgl2' : backend;
    if (!actual.enabled || actual.backend !== expected) throw new Error(`Expected render-lab ${expected}, got ${JSON.stringify(actual)}`);
  }
  check();
  return { page, check, readyMs };
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** Records every frame's time and the draw calls for `ms`, in the page. */
const record = (page, ms) =>
  sim(
    page,
    ({ ms, diagnostics }) =>
      new Promise((done) => {
        const { app } = window.simulator;
        const device = app.graphicsDevice;
        const environment = {
          backend: device.deviceType,
          gpu: device.unmaskedRenderer || device.gpuAdapter?.info?.description || null,
          width: device.width, height: device.height, pixelRatio: device.maxPixelRatio,
          quality: window.simulator.settings.quality,
        };
        const frameEnds = [], rafTimestamps = [], draws = [], tris = [], gpu = [];
        if (diagnostics) {
          const draw = device.draw;
          let triangles = 0;
          device.draw = function (primitive, buffer, instances, commands, first, last, offset) {
            const before = this._drawCallsPerFrame;
            draw.call(this, primitive, buffer, instances, commands, first, last, offset);
            if (this._drawCallsPerFrame > before) triangles += window.submittedTriangles(primitive, instances, commands);
          };
          if (device.gpuProfiler) device.gpuProfiler.enabled = true;
          app.on('frameend', () => {
            tris.push(triangles);
            triangles = 0;
            const profiler = device.gpuProfiler;
            if (profiler) gpu.push([profiler.renderVersion, profiler.frameTime ?? null]);
          });
        }
        window.startFlyover?.();
        // In uncapped Chromium the animation timestamp can alternate between
        // a double interval and almost zero even when callbacks arrive evenly.
        // Measure actual frame boundaries. Keep the browser stamps for diagnosis.
        const end = performance.now() + ms;
        const frameEnd = () => {
          frameEnds.push(performance.now());
          draws.push(app.stats.drawCalls?.total ?? 0);
        };
        app.on('frameend', frameEnd);
        const frame = (stamp) => {
          rafTimestamps.push(stamp);
          if (performance.now() < end) requestAnimationFrame(frame);
          else {
            app.off('frameend', frameEnd);
            let meshInstances = 0;
            for (const layer of app.scene.layers.layerList) meshInstances += layer.meshInstances?.length ?? 0;
            done({ frameEnds, rafTimestamps, draws, tris, gpu, environment, slow: window.perfSlow, pieces: window.perfPieces, meshInstances, heapMB: performance.memory ? performance.memory.usedJSHeapSize / 2 ** 20 : null });
          }
        };
        requestAnimationFrame(frame);
      }),
    { ms, diagnostics },
  );

/**
 * Wraps the game's biggest per-frame jobs to time them, and keeps the breakdown of every frame
 * over 40 ms in `window.perfSlow`.
 */
const timePieces = (page) =>
  sim(page, () => {
    const s = window.simulator;
    const parts = {};
    const wrap = (name, obj, method) => {
      const f = obj?.[method];
      if (typeof f !== 'function') return;
      obj[method] = function (...a) {
        const t = performance.now();
        try {
          return f.apply(this, a);
        } finally {
          parts[name] = (parts[name] ?? 0) + performance.now() - t;
        }
      };
    };
    wrap('game.step', s.game, 'step');
    wrap('traffic.step', s.traffic, 'step');
    wrap('scenery.update', s.scenery, 'update');
    wrap('scenery.updateFar', s.scenery, 'updateFar');
    for (const m of ['buildHomes', 'buildDetail', 'buildTrees', 'buildParked', 'buildFurniture', 'setTerrain', 'joinBlock', 'splitBlock', 'updateCloseTrees', 'updateParked', 'updateFurniture', 'dropTrees', 'repackSnow', 'refellTrees'])
      wrap(`scenery.${m}`, s.scenery, m);
    wrap('scenery.lights.add', s.scenery.lights, 'add');
    wrap('scenery.lights.part', s.scenery.lights, 'part');
    wrap('npcs', s.npcs, 'update');
    wrap('animals', s.animals, 'update');
    for (const herd of window.dinoActors ?? []) wrap('dinosaurs', herd, 'update');
    wrap('forest', s.forest, 'update');
    wrap('furniture', s.furniture, 'update');
    wrap('render', s.app, 'render');
    wrap('physics.step', s.game.physicsWorld ?? s.game.physics, 'step');
    window.perfSlow = [];
    window.perfPieces = {};
    let last = performance.now();
    s.app.on('frameend', () => {
      const now = performance.now(),
        ms = now - last;
      last = now;
      if (ms > (window.perfSlowMs ?? 40)) window.perfSlow.push({ ms: Math.round(ms), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])) });
      for (const k of Object.keys(parts)) {
        (window.perfPieces[k] ??= []).push(parts[k]);
        parts[k] = 0;
      }
    });
  });

/**
 * The mesh instances in the scene's layers, grouped by the entity they hang under two levels
 * below the root (or one, for those right under it): how many are drawn-enabled, and in all.
 */
const count = (page) =>
  sim(page, async () => {
    const { app } = window.simulator;
    const groups = new Map();
    const seen = new Set();
    // Where each one was two frames ago, to count those that moved since.
    const before = new Map(),
      version = new Map();
    for (const layer of app.scene.layers.layerList)
      for (const mi of layer.meshInstances ?? []) {
        before.set(mi, Array.from(mi.node.getWorldTransform().data));
        version.set(mi, mi.node._aabbVer);
      }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    // What the main camera drew last frame.
    const drawn = new Set();
    const cam = app.root.findByName('Camera').camera.camera;
    for (const layer of app.scene.layers.layerList) {
      const culled = layer.getCulledInstances?.(cam);
      if (culled) for (const mi of [...culled.opaque, ...culled.transparent]) drawn.add(mi);
    }
    for (const layer of app.scene.layers.layerList)
      for (const mi of layer.meshInstances ?? []) {
        if (seen.has(mi)) continue;
        seen.add(mi);
        let n = mi.node;
        const chain = [];
        while (n && n !== app.root) chain.unshift(n), (n = n.parent);
        const name = (chain.length > 2 && chain[0].name !== 'Mill Valley' ? chain.slice(0, 1) : chain.slice(0, 2)).map((e) => (e.name || '?').replace(/[0-9]+/g, '#').replace(/-.*/, '')).join(' / ') || '(no node)';
        const g = groups.get(name) ?? { name, on: 0, all: 0, moved: 0, synced: 0, drawn: 0, shadows: 0 };
        g.all++;
        if (drawn.has(mi)) g.drawn++;
        if (mi.castShadow) g.shadows++;
        // Its transform worked out again (so its bounds too), moved or not.
        if (version.has(mi) && mi.node._aabbVer !== version.get(mi)) g.synced++;
        const was = before.get(mi);
        if (was && mi.node.getWorldTransform().data.some((v, i) => v !== was[i])) g.moved++;
        let on = mi.visible !== false;
        for (let e = mi.node; on && e && e !== app.root; e = e.parent) if (!e.enabled) on = false;
        if (on) g.on++;
        groups.set(name, g);
      }
    return [...groups.values()].sort((a, b) => b.on - a.on);
  });

/** Ranks a CDP CPU profile's functions by their own time and by time including what they call. */
function rank(cpu) {
  const byId = new Map(cpu.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of cpu.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const name = (n) => {
    const f = n.callFrame;
    const file = f.url.split('/').pop().split('?')[0];
    return `${f.functionName || '(anonymous)'} ${file}:${f.lineNumber + 1}`;
  };
  const self = new Map(),
    total = new Map();
  let all = 0,
    idle = 0;
  const dt = cpu.timeDeltas;
  for (let i = 0; i < cpu.samples.length; i++) {
    const ms = (dt[i + 1] ?? dt[i] ?? 0) / 1000;
    let n = byId.get(cpu.samples[i]);
    all += ms;
    if (n.callFrame.functionName === '(idle)') {
      idle += ms;
      continue;
    }
    const key = name(n);
    self.set(key, (self.get(key) ?? 0) + ms);
    const seen = new Set();
    for (let id = n.id; id !== undefined; id = parent.get(id)) {
      const k = name(byId.get(id));
      if (seen.has(k)) continue;
      seen.add(k);
      total.set(k, (total.get(k) ?? 0) + ms);
    }
  }
  const busy = all - idle;
  const top = (m) =>
    [...m]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([k, v]) => ({ fn: k, ms: round(v), pct: round((100 * v) / busy) }));
  return { ms: round(all), idlePct: round((100 * idle) / all), self: top(self), total: top(total) };
}

/** Record the world without the HTML overlay. Never encode during timed frames. */
async function captureClip(page, name) {
  if (name === 'rex') await page.evaluate(`window.rexClipPose = ${rexClipPose}`);
  const encoded = await sim(page, async () => {
    const { app, game } = window.simulator;
    const stream = app.graphicsDevice.canvas.captureStream(60);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 8000000 });
    const chunks = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    const data = new Promise((resolve, reject) => {
      recorder.onerror = reject;
      recorder.onstop = () => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }));
      };
    });
    if (window.rexClipPose) {
      const herd = game.dinos;
      let elapsed = 0;
      herd.step = dt => {
        elapsed += dt;
        Object.assign(herd.dinos[0], window.rexClipPose(elapsed));
      };
    }
    window.startFlyover?.();
    recorder.start();
    await new Promise(resolve => setTimeout(resolve, 10000));
    recorder.stop();
    for (const track of stream.getTracks()) track.stop();
    return data;
  });
  writeFileSync(`${out}.${name}.webm`, Buffer.from(encoded, 'base64'));
}

async function measure(browser, url, name) {
  const { page, check, readyMs } = await open(browser, url);
  await noon(page);
  await scenes[name](page);
  if (setup) await page.evaluate(setup);
  // Let the world around the scene load and settle.
  await page.waitForTimeout(8000);
  if (name === 'watershed') {
    await page.waitForFunction(`(${watershedReady})(window.simulator.scenery)`, null, { polling: 250, timeout: 180000 });
  }
  if (name === 'flight') await sim(page, () => {
    const { game } = window.simulator;
    if (game.mode !== 'plane' || !game.plane?.airborne) {
      throw new Error('Flight ended during warmup: ' + (game.entry('plane').physics.crashReason || game.mode));
    }
  });
  check();
  if (diagnostics) await page.evaluate(`window.submittedTriangles = ${submittedTriangles}`);
  if (hitches || diagnostics) await timePieces(page);
  let cdp = null;
  if (profile) {
    cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  const r = await record(page, seconds * 1000);
  r.dts = frameIntervals(r.frameEnds);
  if (!r.dts.length) throw new Error(`${name}: no complete frames recorded`);
  if (r.environment.quality !== quality) throw new Error(`Requested ${quality} but rendered ${r.environment.quality}`);
  const slow = r.slow;
  const raw = cdp ? (await cdp.send('Profiler.stop')).profile : null;
  const cpu = raw ? rank(raw) : null;
  if (raw && out) writeFileSync(`${out}.${name}.cpuprofile`, JSON.stringify(raw));
  // Record the actual endpoint outside the timed loop, before any clips.
  const flightEnd = name === 'flight' ? await sim(page, () => {
    const { game } = window.simulator;
    const plane = game.entry('plane').physics;
    const { x, y, z } = plane.body.position;
    return { mode: game.mode, airborne: plane.airborne, crash: plane.crashReason, x, y, z };
  }) : undefined;
  if (flightEnd && (flightEnd.mode !== 'plane' || !flightEnd.airborne)) {
    throw new Error('Flight ended during sampling: ' + (flightEnd.crash || flightEnd.mode));
  }
  // Sample the world alone after timing. A screenshot can include the HTML controls.
  const pixels = await sim(page, () => new Promise(resolve => {
    const { app } = window.simulator;
    app.once('frameend', () => {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 18;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(app.graphicsDevice.canvas, 0, 0, 32, 18);
      resolve(Array.from(ctx.getImageData(0, 0, 32, 18).data));
    });
  }));
  const counted = census ? await count(page) : null;
  if (out && args.includes('--clip') && hasScene(pixels)) await captureClip(page, name);
  if (out && args.includes('--capture')) {
    await page.locator('#game').screenshot({ path: `${out}.${name}.png` });
    if (name === 'rex') {
      // Freeze the gait and camera after timing for matched head-on and profile shots.
      for (const view of ['roar', 'side']) {
        await sim(page, view => {
          const { game } = window.simulator;
          const d = game.dinos.dinos[0];
          game.dinos.step = () => {};
          Object.assign(d, { state: view === 'roar' ? 'roar' : 'chase', since: 0.55, speed: view === 'roar' ? 0 : 20, distance: 0.27 });
          window.perfPose = view;
        }, view);
        await page.waitForTimeout(200);
        await page.locator('#game').screenshot({ path: `${out}.${view}.png` });
      }
    }
  }
  if (!hasScene(pixels)) throw new Error(`${name}: blank 3D canvas on ${r.environment.backend}, discarding measurements`);
  check();
  await page.context().close();
  const dts = r.dts.slice().sort((a, b) => a - b);
  const draws = r.draws.slice(1).sort((a, b) => a - b);
  const result = {
    readyMs,
    environment: r.environment,
    flightEnd,
    ...(diagnostics ? { triangles: distribution(r.tris), gpuMs: distribution(gpuTimes(r.gpu)) } : {}),
    ...(slow ? { slow, cpuMs: Object.fromEntries(Object.entries(r.pieces).map(([name, values]) => [name, distribution(values)])) } : {}),
    frames: dts.length,
    fps: round(1000 / quantile(dts, 0.5)),
    p50: round(quantile(dts, 0.5)),
    p95: round(quantile(dts, 0.95)),
    p99: round(quantile(dts, 0.99)),
    max: round(dts[dts.length - 1]),
    draws: quantile(draws, 0.5),
    meshInstances: r.meshInstances,
    heapMB: r.heapMB && round(r.heapMB, 0),
    ...(cpu ? { cpu } : {}),
    ...(counted ? { census: counted } : {}),
  };
  console.log(`${name}: ${result.fps} fps, frame p50 ${result.p50} / p95 ${result.p95} / p99 ${result.p99} / max ${result.max} ms, ${result.draws} draws, ${result.meshInstances} mesh instances`);
  if (out) writeFileSync(`${out}.${name}.frames.json`, JSON.stringify(r));
  if (diagnostics) console.log('  Diagnostics:', r.environment, result.triangles, result.gpuMs);
  if (slow) {
    console.log(`  Frames over 40 ms: ${slow.length}`);
    for (const f of slow.slice(0, 12)) console.log(`    ${f.ms} ms: ` + Object.entries(f.parts).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  }
  if (counted) {
    const sum = (k) => counted.reduce((n, c) => n + c[k], 0);
    console.log(`  Mesh instances by what they belong to (enabled, in all, moved in two frames): ${sum('on')} of ${sum('all')} different ones in ${counted.length} groups, ${sum('moved')} moved`);
    for (const c of counted.slice(0, 25)) console.log(`    ${String(c.on).padStart(6)} ${String(c.all).padStart(6)} ${String(c.moved).padStart(6)}  ${c.name}`);
    const movers = [...counted].sort((a, b) => b.moved - a.moved).filter((c) => c.moved);
    console.log('  Most moved: ' + movers.slice(0, 15).map((c) => `${c.name} ${c.moved}`).join(', '));
    const seen = [...counted].sort((a, b) => b.drawn - a.drawn).filter((c) => c.drawn);
    console.log(`  Drawn by the camera last frame: ${sum('drawn')}. Most: ` + seen.slice(0, 20).map((c) => `${c.name} ${c.drawn}`).join(', '));
    const casters = [...counted].sort((a, b) => b.shadows - a.shadows).filter((c) => c.shadows);
    console.log(`  Casting the sun's shadows: ${sum('shadows')}. Most: ` + casters.slice(0, 20).map((c) => `${c.name} ${c.shadows}`).join(', '));
    const synced = [...counted].sort((a, b) => b.synced - a.synced).filter((c) => c.synced);
    console.log(`  Transforms worked out again in two frames: ${sum('synced')}. Most: ` + synced.slice(0, 20).map((c) => `${c.name} ${c.synced}`).join(', '));
  }
  if (cpu) {
    console.log(`  main thread idle ${cpu.idlePct}%. Own time:`);
    for (const f of cpu.self.slice(0, 15)) console.log(`    ${String(f.pct).padStart(5)}%  ${f.fn}`);
    console.log('  Including what they call:');
    for (const f of cpu.total.slice(0, 25)) console.log(`    ${String(f.pct).padStart(5)}%  ${f.fn}`);
  }
  return result;
}

const load = spawnSync('uptime', { encoding: 'utf8' }).stdout.trim();
console.log(`Load: ${load.replace(/.*load averages?: /, '')}`);
let dist = null,
  server = null,
  browser = null;
try {
  let url = process.env.PERF_URL;
  if (!url && process.env.PERF_DIST) ({ server, url } = await preview(resolve(process.env.PERF_DIST)));
  if (!url) {
    dist = mkdtempSync(join(tmpdir(), 'anything-simulator-perf-'));
    console.log('Building the game, unminified...');
    const build = spawnSync(vite, ['build', ...(lab ? ['--mode', 'render-lab'] : []), '--outDir', dist, '--emptyOutDir', '--minify', 'false', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
    if (build.status !== 0) throw new Error('vite build failed');
    if (backend === 'webgpu' && !args.includes('--test-fallback')) await stageCompilers(dist);
    ({ server, url } = await preview(dist));
  }
  browser = await chromium.launch({ headless: false, args: ['--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--enable-precise-memory-info'] });
  const results = { meta: { frameClock: 'frameend', source: process.env.PERF_DIST ?? process.env.PERF_URL ?? 'working tree', fallback: args.includes('--test-fallback'), time: new Date().toISOString(), quality, seconds, load, lab, skin, backend, browser: browser.version(), diagnostics, profile, hitches }, scenes: {} };
  for (const name of only.length ? only : Object.keys(scenes)) {
    if (!scenes[name]) throw new Error(`No scene "${name}"; scenes: ${Object.keys(scenes).join(', ')}`);
    results.scenes[name] = await measure(browser, url, name);
    if (out) writeFileSync(out, JSON.stringify(results, null, 1));
  }

} finally {
  await browser?.close();
  server?.kill();
  if (dist) rmSync(dist, { recursive: true, force: true });
}
