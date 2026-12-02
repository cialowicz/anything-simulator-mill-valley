// Ski runs and Birch's challenges (specs/48-seasons.md#skiing), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { SkiTry, loadSkiBests, skiRun, skiRunDefs, skiRunRules, traceRun } from '../../src/gameplay/skiing';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const clutter = (x: number, z: number, r: number) => forest.clutter(x, z, r);
const runs = skiRunDefs.map((d) => skiRun(d, traceRun(world, world.launches[d.launch], clutter)));

describe('the ski runs', () => {
  it("run from each launch, at least 100 m, with gates along them", () => {
    expect(world.launches).toHaveLength(3);
    for (const run of runs) {
      expect(run.points.length, run.name).toBeGreaterThan(10);
      const l = world.launches[run.launch];
      expect(Math.hypot(run.points[0].x - l.x, run.points[0].z - l.z)).toBeLessThan(1);
      expect(run.length, run.name).toBeGreaterThanOrEqual(skiRunRules.least);
      expect(run.gates.length, run.name).toBeGreaterThanOrEqual(2);
    }
  });

  it('keep to slopes of 8–35° past the start, clear of trees and buildings, always downhill', () => {
    for (const run of runs)
      for (let i = 4; i < run.points.length; i++) {
        const a = run.points[i - 1],
          b = run.points[i];
        const drop = world.terrain.heightAt(a.x, a.z) - world.terrain.heightAt(b.x, b.z);
        const slope = (Math.atan2(drop, Math.hypot(b.x - a.x, b.z - a.z)) * 180) / Math.PI;
        expect(slope, `${run.name} ${i}`).toBeGreaterThanOrEqual(7.9);
        expect(slope, `${run.name} ${i}`).toBeLessThanOrEqual(35.1);
        expect(world.buildingNear(b.x, b.z, skiRunRules.clear)).toBe(false);
        expect(forest.clutter(b.x, b.z, skiRunRules.clear)).toBe(false);
      }
  });
});

describe("Birch's challenges", () => {
  it('count the gates you ski through in order, and score a clean run at par to 100', () => {
    const run = runs[0];
    const t = new SkiTry(run);
    // Straight down the line at par speed.
    const total = run.points.length - 1;
    const dt = run.par / total;
    for (const p of run.points) t.step(dt, p);
    expect(t.finished).toBe(true);
    expect(t.passed).toBe(run.gates.length);
    expect(t.score()).toBeGreaterThanOrEqual(95);
  });

  it('take points off for a missed gate, without ending the run', () => {
    const run = runs[0];
    const t = new SkiTry(run);
    const g = run.gates[0];
    for (const p of run.points) {
      // Swing wide past the first gate.
      const wide = Math.hypot(p.x - g.x, p.z - g.z) < 12 ? { x: p.x - g.dz * 20, z: p.z + g.dx * 20 } : p;
      t.step(0.5, wide);
    }
    expect(t.finished).toBe(true);
    expect(t.passed).toBe(run.gates.length - 1);
    expect(t.score()).toBeLessThan(100);
  });

  it('keep only good saved bests', () => {
    const storage = { getItem: () => JSON.stringify({ eastFace: 88, westRun: 'x', mayorsDrop: 140 }) };
    expect(loadSkiBests(storage)).toEqual({ eastFace: 88 });
  });
});

describe('the runs’ grooves', () => {
  it('press each run’s line into the snow: a strip 1.6 m wide just over the ground, along the whole run, darkening only', async () => {
    const { grooveMesh, grooveRules } = await import('../../src/world/models/winter');
    for (const run of runs) {
      const m = grooveMesh(run.points, world.terrain);
      expect(m.vertexCount, run.name).toBeGreaterThan(run.points.length * 4);
      const p = m.positions;
      let farthest = 0;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          y = p[i + 1],
          z = p[i + 2];
        // Draped on the ground, a few cm over it.
        expect(Math.abs(y - world.terrain.heightAt(x, z) - grooveRules.raise), run.name).toBeLessThan(0.02);
        // Within half its width of the line.
        let near = Infinity;
        for (let k = 1; k < run.points.length; k++) {
          const a = run.points[k - 1],
            b = run.points[k];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          near = Math.min(near, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
        }
        farthest = Math.max(farthest, near);
      }
      expect(farthest, run.name).toBeLessThan(grooveRules.width / 2 + 0.15);
    }
  });
});
