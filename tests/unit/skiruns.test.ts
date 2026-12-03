// Ski runs and Birch's challenges (specs/48-seasons.md#skiing), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closestOnSegment, parseMap, type MapJson } from '../../src/world/map';
import { Forest, gladeRules, modelSize } from '../../src/world/trees';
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

describe('the runs’ glades', () => {
  const cut = new Forest(world);
  cut.setGlades(runs.map((r) => r.points));
  const near = (f: Forest, run: (typeof runs)[number], reach: number) => {
    const seen = new Map<string, { kind: string; d: number; crown: number }>();
    for (const p of run.points)
      for (const t of f.within(p.x - reach, p.z - reach, p.x + reach, p.z + reach)) {
        let d = Infinity;
        for (let i = 1; i < run.points.length; i++) d = Math.min(d, closestOnSegment(t.x, t.z, run.points[i - 1], run.points[i]).distance);
        if (d < reach) seen.set(`${t.x},${t.z}`, { kind: t.kind, d, crown: modelSize(t.kind, t.variant).crown * t.spread });
      }
    return [...seen.values()];
  };

  it('thin the woods down each run in winter: no crown within 5 m, no bush within 16 m, about half the trees out to 16 m', () => {
    for (const run of runs) {
      const before = near(forest, run, gladeRules.thin);
      const after = near(cut, run, gladeRules.thin);
      for (const t of after) {
        expect(t.kind, run.name).not.toBe('bush');
        expect(t.d - t.crown, run.name).toBeGreaterThanOrEqual(gladeRules.clear);
      }
      // Some trees are left standing beside the runs through the woods.
      const trees = before.filter((t) => t.kind !== 'bush' && t.d - t.crown >= gladeRules.clear).length;
      if (trees > 10) expect(after.length / trees, run.name).toBeGreaterThan(0.3);
      // Nothing changes past the glade.
      expect(near(cut, run, gladeRules.thin + 10).filter((t) => t.d >= gladeRules.thin + 0.5).length).toBe(
        near(forest, run, gladeRules.thin + 10).filter((t) => t.d >= gladeRules.thin + 0.5).length,
      );
    }
  });

  it('open the view down the run: from every point, the run 40 m on is in sight past every trunk, bush and crown', () => {
    const blocked = (f: Forest) => {
      let count = 0;
      for (const run of runs) {
        const p = run.points;
        for (let i = 0; i < p.length - 1; i++) {
          let j = i,
            along = 0;
          while (j + 1 < p.length && along < 40) along += Math.hypot(p[j + 1].x - p[j].x, p[j + 1].z - p[j].z), j++;
          const a = p[i],
            b = p[j];
          for (const t of f.within(Math.min(a.x, b.x) - 12, Math.min(a.z, b.z) - 12, Math.max(a.x, b.x) + 12, Math.max(a.z, b.z) + 12))
            if (closestOnSegment(t.x, t.z, a, b).distance < modelSize(t.kind, t.variant).crown * t.spread) {
              count++;
              break;
            }
        }
      }
      return count;
    };
    // Before, Tam's woods hid most of the way ahead.
    expect(blocked(forest)).toBeGreaterThan(50);
    expect(blocked(cut)).toBe(0);
  });

  it('cut the trunks from the physics and the far view too, and grow back in summer', () => {
    const run = runs.find((r) => r.id === 'westRun')!;
    const mid = run.points[Math.floor(run.points.length / 2)];
    const box = [mid.x - 30, mid.z - 30, mid.x + 30, mid.z + 30] as const;
    const far = (f: Forest) => {
      let n = 0;
      f.sketch(...box, () => n++);
      return n;
    };
    expect(cut.trunks(mid.x, mid.z, 10).length).toBeLessThan(forest.trunks(mid.x, mid.z, 10).length);
    expect(far(cut)).toBeLessThan(far(forest));
    // Cutting marks the ground along the runs changed, for the renderer.
    expect(cut.changed.length).toBeGreaterThan(run.points.length);
    const back = new Forest(world);
    back.setGlades(runs.map((r) => r.points));
    back.changed.length = 0;
    back.setGlades(null);
    expect(back.changed.length).toBeGreaterThan(run.points.length);
    expect([...back.within(...box)].length).toBe([...forest.within(...box)].length);
    expect(far(back)).toBe(far(forest));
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
