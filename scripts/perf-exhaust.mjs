// Run after the production build. See specs/74-exhaust-heat-shimmer.md.
// PERF_DIST=dist node scripts/perf-exhaust.mjs medium high ultra
import { chromium } from 'playwright';
import { preview } from 'vite';
import { distribution, gpuTimes } from './perf-stats.ts';
import { withinBudget } from '../src/gameplay/exhaust-heat.ts';

const levels = process.argv.slice(2);
const smoke = !!process.env.HEAT_SMOKE;
const server = await preview({ build: { outDir: process.env.PERF_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 4198 } });
const browser = await chromium.launch({ headless: false, args: ['--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
try {
  for (const quality of levels.length ? levels : ['medium', 'high', 'ultra']) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errors = new Set();
    page.on('pageerror', (e) => errors.add(e.message));
    page.on('console', (m) => {
      if (smoke && ['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 250));
      if (/INVALID_OPERATION|WebGL: INVALID|shader error|failed to compile/i.test(m.text())) errors.add(m.text().slice(0, 800));
    });
    await page.addInitScript(() => {
      let captured;
      Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
      Element.prototype.requestPointerLock = async function () {
        captured = this;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
    });
    await page.goto(server.resolvedUrls.local[0] + '?quality=' + quality + '&traffic=off&weather=clear&time=noon&flight=pro');
    await page.locator('#play:enabled').click({ timeout: 180000 });
    await page.locator('#hud').waitFor({ state: 'visible' });
    const env = await page.evaluate(() => {
      const { app, settings } = window.simulator;
      const d = app.graphicsDevice;
      if (d.gpuProfiler) d.gpuProfiler.enabled = true;
      return { gpu: d.unmaskedRenderer, width: d.width, height: d.height, quality: settings.quality };
    });
    console.log(JSON.stringify({ ...env, browser: browser.version() }));
    if (env.quality !== quality || env.width !== 1920 || env.height !== 1080 || !env.gpu || /swiftshader|llvmpipe|software/i.test(env.gpu))
      throw Error('Expected 1080p and hardware rendering');
    let passed = true;
    for (const id of ['plane', 'rb-f16-0', 'cargo']) {
      const data = await page.evaluate(
        async ({ id, smoke }) => {
          const { app, game, exhaustHeat: fx } = window.simulator;
          const d = app.graphicsDevice;
          const frame = () => new Promise((resolve) => app.once('frameend', () => resolve(performance.now())));
          const b = game.entry(id).physics.body.position;
          if (!game.startFlight(id, { x: b.x, z: b.z, y: id === 'plane' ? 1200 : 380, yaw: 0, speed: 110, throttle: 1 }))
            throw Error('Unable to start ' + id);
          app.timeScale = 0;
          game.lookYaw = 0.65;
          game.lookPitch = -0.18;
          if (id === 'rb-f16-0') {
            game.plane.afterburner = true;
            game.plane.burner = 1;
          }
          fx.override = true;
          // Streamed buildings arrive in batches. Comparing two different draw lists would
          // attribute that cost to the exhaust, so wait until the entire view settles.
          let previousDraws = -1,
            stable = 0;
          for (let i = 0; i < (smoke ? 12 : 300); i++) {
            await frame();
            const draws = app.stats.drawCalls.total;
            stable = draws === previousDraws ? stable + 1 : 0;
            previousDraws = draws;
            if (i >= 120 && stable >= 60) break;
          }
          // Hold the draw list still for the comparison. Keep rendering the whole scene
          // and updating the shimmer at real speed, including the source culling.
          const originalUpdate = app.update;
          const { settings, vehicles, remotes } = window.simulator;
          app.update = () => fx.update(settings.quality, performance.now() / 1000, vehicles.values(), remotes);
          const count = fx.count;
          const samples = () => ({ gpu: [], wall: [], draws: [], copies: [] });
          const states = [samples(), samples()];
          // Alternate short blocks. Discard transition frames while asynchronous GPU results arrive.
          for (let block = 0; block < (smoke ? 2 : 48); block++) {
            // Reverse the order each pair to balance slow thermal and workload drift.
            const on = smoke ? block === 1 : block % 4 === 1 || block % 4 === 2;
            fx.override = on;
            const s = states[Number(on)];
            for (let i = 0; i < 6; i++) await frame();
            let previous = await frame();
            for (let i = 0; i < (smoke ? 4 : 20); i++) {
              const before = fx.copies;
              const end = await frame();
              s.wall.push(end - previous);
              previous = end;
              s.draws.push(app.stats.drawCalls.total);
              s.copies.push(fx.copies - before);
              const profiler = d.gpuProfiler;
              if (profiler) s.gpu.push([profiler.renderVersion, profiler.frameTime ?? null]);
            }
          }
          app.update = originalUpdate;
          return { states, count, error: d.gl.getError() };
        },
        { id, smoke },
      );
      const gpu = data.states.map((s) => gpuTimes(s.gpu));
      const timers = gpu.every((s) => s.length >= 120);
      const readings = data.states.map((s, i) => ({
        time: distribution(timers ? gpu[i] : s.wall),
        draws: distribution(s.draws).p50,
        copies: Math.max(...s.copies),
      }));
      const [off, on] = readings;
      const expected = id === 'plane' ? 0 : id === 'cargo' ? 4 : 1;
      const valid =
        data.count === expected &&
        !data.error &&
        !errors.size &&
        off.copies === 0 &&
        on.copies === Math.min(1, expected) &&
        on.draws - off.draws === Math.min(1, expected);
      // An empty view has no additional GPU work. Do not treat unrelated timing
      // drift there as a cost or qualify a preset from a capped wall clock.
      const ok = valid && (!expected || (timers && withinBudget(off.time, on.time)));
      console.log(JSON.stringify({ quality, id, count: data.count, timers, readings, ok, error: data.error, errors: [...errors] }));
      if (!valid) throw Error('Unexpected outputs in ' + id);
      passed &&= ok;
    }
    if (!smoke) console.log(quality, passed ? 'qualified' : 'over budget or insufficient GPU data');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
