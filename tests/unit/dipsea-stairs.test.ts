// The Dipsea's stairs (specs/60-dipsea.md#the-course), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { stairFlights, stairRules, stairsMesh } from '../../src/world/stairs';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const flights = stairFlights(world);
const steps = flights.flatMap((f) => f.steps);

describe('the Dipsea’s stairs', () => {
  it('are three flights of about 670 steps in all, each with its own number', () => {
    expect(flights.map((f) => f.name)).toEqual(['SLP 26', 'SLP 27', 'SLP 28']);
    expect(steps.length).toBeGreaterThan(650);
    expect(steps.length).toBeLessThan(730);
    for (const f of flights) expect(f.steps.length).toBeGreaterThan(100);
  });

  it('are steps you could climb: 14 to 18 cm high, and deep enough for a foot', () => {
    for (const s of steps) {
      expect(s.rise).toBeGreaterThan(0.14);
      expect(s.rise).toBeLessThan(0.18);
      expect(s.depth).toBeGreaterThan(0.14);
    }
    // Only where the bank above a street is as steep as a ladder are they shallower than a foot's ball.
    expect(steps.filter((s) => s.depth < 0.18).length).toBeLessThan(steps.length * 0.04);
  });

  it('lie on the ground you walk on, with a landing where it levels off', () => {
    for (const s of steps) expect(Math.abs(s.y - world.ground(s.x, s.z, 1e4).y), `${s.x.toFixed(0)}, ${s.z.toFixed(0)}`).toBeLessThan(0.12);
    expect(steps.filter((s) => s.depth > 1).length).toBeGreaterThan(3);
  });

  it('tip with the hill, so it never shows through a tread', () => {
    let under = 0,
      n = 0;
    for (const f of flights)
      for (const { risers, end } of f.runs)
        risers.forEach((r, k) => {
          const next = risers[k + 1] ?? end;
          for (const across of [-0.9, -0.5, 0, 0.5, 0.9])
            for (const along of [0.15, 0.5, 0.85]) {
              const off = (across * f.width) / 2;
              const x = r.x + (next.x - r.x) * along - r.dz * off,
                z = r.z + (next.z - r.z) * along + r.dx * off;
              const y = r.above + (across < 0 ? -across * r.left : across * r.right);
              n++;
              if (world.terrain.heightAt(x, z) > y) under++;
            }
        });
    expect(under / n).toBeLessThan(0.02);
  });

  it('stop short of the streets', () => {
    const streets = world.edges.filter((e) => e.kind < Kind.Track && e.points.some((p) => p.x < -450 && p.x > -900 && p.z > 100 && p.z < 520));
    for (const s of steps) {
      const on = streets.some((e) =>
        e.points.slice(1).some((b, i) => {
          const a = e.points[i],
            l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1,
            t = Math.max(0, Math.min(1, ((s.x - a.x) * (b.x - a.x) + (s.z - a.z) * (b.z - a.z)) / l2));
          return Math.hypot(a.x + (b.x - a.x) * t - s.x, a.z + (b.z - a.z) * t - s.z) < e.width / 2 - 0.4;
        }),
      );
      expect(on, `${s.x.toFixed(0)}, ${s.z.toFixed(0)}`).toBe(false);
    }
  });

  it('are drawn as treads, risers and a rail, within a small budget', () => {
    const mesh = stairsMesh(world, flights);
    expect(mesh.vertexCount).toBeGreaterThan(steps.length * 8);
    expect(mesh.vertexCount).toBeLessThan(steps.length * 60);
    // Every tread faces up: as much of it as the path covers, seen from above.
    let up = 0;
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 9) up += Math.max(0, ((p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2])) / 2);
    const path = flights.reduce((a, f) => a + f.width * f.steps.reduce((b, s) => b + s.depth, 0), 0);
    expect(up).toBeGreaterThan(path * 0.95);
    expect(up).toBeLessThan(path * 1.2);
    expect(stairRules.color.tread).not.toBe(stairRules.color.riser);
  });
});
