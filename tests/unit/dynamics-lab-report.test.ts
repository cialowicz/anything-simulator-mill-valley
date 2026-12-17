// `npm run lab`: the full dynamics bench over every vehicle, saved to docs/dynamics-lab
// (specs/67-dynamics-lab.md#running-it). Skipped in the ordinary unit run.
import { it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { benchVehicle } from '../../src/lab/bench';
import { labTrails } from './lab-trails';
import { labVehicles } from '../../src/lab/vehicles';
import { renderReport } from '../../src/lab/report';

it.skipIf(!process.env.LAB_REPORT)('runs the dynamics bench and writes the report', () => {
  const only = process.env.LAB_ONLY?.split(',');
  const trails = labTrails();
  const { descents: routes } = trails;
  const results = labVehicles()
    .filter(([key]) => !only || only.includes(key))
    .map(([key, spec]) => {
      const t0 = performance.now();
      const r = benchVehicle(key, spec, trails);
      process.stderr.write(`lab: ${key} ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
      return r;
    });
  const date = new Date();
  const dir = process.env.LAB_OUT ?? 'docs/dynamics-lab';
  mkdirSync(dir, { recursive: true });
  const figures = results.map(({ physical, physicalRaw, ...rest }) => ({ ...rest, physical: physical.figures, physicalRaw: physicalRaw.figures }));
  const descents = routes.map(({ label, edge, grade, turning, points }) => ({ label, edge, grade: Math.round(grade * 1000) / 1000, turning: Math.round(turning), start: points[0].map(Math.round) }));
  writeFileSync(`${dir}/results.json`, JSON.stringify({ generated: date.toLocaleDateString('sv-SE'), descents, vehicles: figures }, null, 1) + '\n');
  writeFileSync(`${dir}/index.html`, renderReport(results, descents, process.env.LAB_DATE ?? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })));
}, 1_800_000);
