// node scripts/perf-compare.mjs base1.json next1.json base2.json next2.json base3.json next3.json
// Pass each baseline before its candidate regardless of the order in which they ran.
// Timing only. Visual, memory, fast-travel and scene-content checks remain separate.
import { readFileSync } from 'node:fs';
import { frameLimit, matchingFlights, pairedChange } from './perf-stats.ts';

const files = process.argv.slice(2);
if (files.length !== 6) throw new Error('Expected three baseline/candidate file pairs');
const runs = files.map(file => JSON.parse(readFileSync(file, 'utf8')));
const scenes = Object.keys(runs[0].scenes).sort();
if (!scenes.length) throw new Error('No scenes');
for (const { meta, scenes: results } of runs) {
  if (meta.frameClock !== runs[0].meta.frameClock) throw new Error('Mismatched frame clocks. Measure both builds with the same harness.');
  if (meta.diagnostics || meta.profile || meta.hitches || meta.seconds < 30) throw new Error('Use uninstrumented runs of at least 30 seconds');
  if (meta.browser !== runs[0].meta.browser || meta.seconds !== runs[0].meta.seconds || meta.quality !== runs[0].meta.quality ||
      JSON.stringify(Object.keys(results).sort()) !== JSON.stringify(scenes)) throw new Error('Mismatched browser, duration, preset or scenes');
}

const report = {};
for (const scene of scenes) {
  const rows = runs.map(r => r.scenes[scene]);
  for (const { environment: env } of rows) {
    if (!env?.gpu || ['gpu', 'quality', 'width', 'height', 'pixelRatio'].some(key => env[key] !== rows[0].environment[key])) {
      throw new Error(`${scene}: missing GPU or mismatched environments`);
    }
  }
  const budget = frameLimit(runs[0].meta.quality, rows[0].environment.quality);
  if (scene === 'flight') {
    const ends = rows.map(r => r.flightEnd);
    if (!ends.some(Boolean)) console.warn('Legacy flights lack endpoint data. Check scene content separately.');
    else if (!matchingFlights(ends)) throw new Error('Flight ended out of the plane, grounded, missing a position or over 55 m apart. Check flightEnd in each run.');
  }
  const metrics = {};
  for (const [key, limit] of Object.entries({ p50: budget, p95: budget, p99: budget, readyMs: 10 })) {
    const values = rows.map(row => row[key]);
    const result = pairedChange([values[0], values[2], values[4]], [values[1], values[3], values[5]], limit);
    metrics[key] = result;
    if (result.status !== 'within') process.exitCode = 1;
  }
  report[scene] = { environment: rows[0].environment, draws: rows.map(r => r.draws), metrics };
}
console.log(JSON.stringify(report, null, 2));
