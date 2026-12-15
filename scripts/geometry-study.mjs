// node scripts/geometry-study.mjs --capture  (refresh the matched WebP views)
// node scripts/geometry-study.mjs            (quick WebGL screen, JSON to stdout)
// Development gallery only. See specs/62-models-and-motion.md for the separate release gates.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { distribution, frameIntervals, gpuTimes } from './perf-stats.ts';

const capture = process.argv.includes('--capture');
const subjects = ['rex', 'brachio', 'chestnut', 'plane'];
const levels = ['current', 'rich', 'maximum'];
const dir = 'docs/model-review-2026-12-13/geometry';
const views = [[49, 10, false], [88, 4, false], [144, 21, false], [56, 6, true], [-32, 12, true]];
const warm = 1200, sample = 4000;
const viewport = capture ? { width: 1152, height: 864 } : { width: 1280, height: 720 };

async function photograph(page, subject, level) {
  for (const [index, view] of views.entries()) {
    const data = await page.evaluate(async v => {
      window.geometryStudy.frame(...v);
      for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve));
      return document.querySelector('canvas').toDataURL('image/webp', 0.94);
    }, view);
    if (!data.startsWith('data:image/webp;') || data.length < 8000) throw new Error('Invalid gallery capture');
    writeFileSync(`${dir}/${subject}-${level}-${index}.webp`, Buffer.from(data.split(',')[1], 'base64'));
  }
}

async function measure(page) {
  const result = await page.evaluate(async ({ warm, sample }) => {
    const { app, triangles, copies, draws } = window.geometryStudy;
    const device = app.graphicsDevice;
    const profiler = device.gpuProfiler;
    if (profiler) profiler.enabled = true;
    const ends = [], counts = [], gpu = [];
    const start = performance.now() + warm;
    await new Promise(resolve => {
      const record = () => {
        const t = performance.now();
        if (t < start) return;
        ends.push(t);
        counts.push(draws());
        if (profiler) gpu.push([profiler.renderVersion, profiler.frameTime ?? null]);
        if (t - start >= sample) {
          app.off('frameend', record);
          resolve();
        }
      };
      app.on('frameend', record);
    });
    return { renderer: device.unmaskedRenderer, triangles, copies, ends, counts, gpu };
  }, { warm, sample });
  const { renderer, triangles, copies, ends, counts, gpu } = result;
  const frames = frameIntervals(ends).sort((a, b) => a - b);
  if (frames.length < 30) throw new Error('Insufficient gallery frames');
  return { renderer, triangles, copies, draws: distribution(counts), gpu: distribution(gpuTimes(gpu)),
    frame: { ...distribution(frames), p99: frames[Math.floor(frames.length * 0.99)] } };
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
let browser;
try {
  await server.listen();
  if (capture) mkdirSync(dir, { recursive: true });
  browser = await chromium.launch(capture ? {} : { headless: false,
    args: ['--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
  const page = await browser.newPage({ viewport });
  const results = [];
  // Rotate all three through first, middle and last position.
  for (const subject of subjects) for (const count of capture ? [1] : [1, 12]) {
    for (let run = 0; run < (capture ? 1 : 3); run++) for (let i = 0; i < levels.length; i++) {
      const level = levels[(run + i) % levels.length];
      const url = new URL('gallery.html', server.resolvedUrls.local[0]);
      url.search = new URLSearchParams({ only: subject, count, geometry: level, fov: 39 });
      await page.goto(url.href);
      await page.waitForFunction(() => window.geometryStudy?.draws() > 0);
      if (capture) await photograph(page, subject, level);
      else {
        const row = { subject, level, run, ...await measure(page) };
        console.error(subject, count, run, level, row.renderer, row.frame, row.draws.p50, row.gpu.p50);
        results.push(row);
      }
    }
  }
  if (!capture) console.log(JSON.stringify({ browser: browser.version(), viewport, warm, sample, results }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
