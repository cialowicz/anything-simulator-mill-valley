import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs build script without types.
import { fitRoof } from '../../scripts/roofs.mjs';

interface Fit {
  shape: 'flat' | 'gable' | 'hip';
  eave: number;
  rise: number;
  /** Direction of the ridge, radians from +x toward +z, in [0, π). */
  ridge: number;
}

/** A 12 × 8 m footprint turned by `turn`, centered at (50, 20). */
const footprint = (turn = 0) =>
  [
    [-6, -4],
    [6, -4],
    [6, 4],
    [-6, 4],
  ].map(([u, v]) => ({ x: 50 + u * Math.cos(turn) - v * Math.sin(turn), z: 20 + u * Math.sin(turn) + v * Math.cos(turn) }));

/** Points every ~1 m over the footprint, with heights from `roof(u, v)` and a little noise. */
function scan(turn: number, roof: (u: number, v: number) => number, seed = 1) {
  let s = seed;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const points: { x: number; z: number; h: number }[] = [];
  for (let k = 0; k < 110; k++) {
    const u = (rand() - 0.5) * 11.6,
      v = (rand() - 0.5) * 7.6;
    points.push({
      x: 50 + u * Math.cos(turn) - v * Math.sin(turn),
      z: 20 + u * Math.sin(turn) + v * Math.cos(turn),
      h: roof(u, v) + (rand() - 0.5) * 0.15,
    });
  }
  return points;
}

const angleBetween = (a: number, b: number) => {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
};

describe('fitting roofs to LiDAR points', () => {
  it('finds a flat roof and its height', () => {
    const fit = fitRoof(scan(0.3, () => 7.5), footprint(0.3)) as Fit;
    expect(fit.shape).toBe('flat');
    expect(fit.eave).toBeCloseTo(7.5, 0);
    expect(fit.rise).toBe(0);
  });

  it('finds a gable roof, its eaves, rise and ridge direction, whichever way the ridge runs', () => {
    for (const turn of [0, 0.6]) {
      // Ridge along the long side (u): 4 m eaves, rising 0.6 m per m to 6.4 m.
      const along = fitRoof(scan(turn, (_u, v) => 6.4 - 0.6 * Math.abs(v)), footprint(turn)) as Fit;
      expect(along.shape).toBe('gable');
      expect(along.eave).toBeCloseTo(4, 0);
      expect(along.rise).toBeCloseTo(2.4, 0);
      expect(angleBetween(along.ridge, turn)).toBeLessThan(0.05);
      // Ridge across (along v).
      const across = fitRoof(scan(turn, (u) => 7.6 - 0.6 * Math.abs(u)), footprint(turn)) as Fit;
      expect(across.shape).toBe('gable');
      expect(angleBetween(across.ridge, turn + Math.PI / 2)).toBeLessThan(0.05);
    }
  });

  it('tells a hip roof from a gable', () => {
    const fit = fitRoof(scan(0, (u, v) => 6.4 - 0.6 * Math.max(Math.abs(v), Math.abs(u) - 2)), footprint(0)) as Fit;
    expect(fit.shape).toBe('hip');
    expect(angleBetween(fit.ridge, 0)).toBeLessThan(0.05);
  });

  it('sees through branches hanging over a roof', () => {
    // A quarter of the points are a tree crown 4–9 m above a gable roof.
    const tree = scan(0, () => 0, 7).map((p, i) => (i % 4 === 0 ? { ...p, h: 10 + (i % 5) } : p));
    const roof = scan(0, (_u, v) => 6.4 - 0.6 * Math.abs(v)).map((p, i) => (i % 4 === 0 ? tree[i] : p));
    const fit = fitRoof(roof, footprint(0)) as Fit;
    expect(fit.shape).toBe('gable');
    expect(fit.eave).toBeCloseTo(4, 0);
  });

  it("gives up on a jumble no roof plane explains, like a lot under a tree", () => {
    let s = 3;
    const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    expect(fitRoof(scan(0, () => 3 + rand() * 9), footprint(0))).toBeNull();
  });

  it('gives up with too few points, or where the building is missing from the scan', () => {
    expect(fitRoof(scan(0, () => 6).slice(0, 8), footprint(0))).toBeNull();
    expect(fitRoof(scan(0, () => 0.3), footprint(0))).toBeNull();
  });
});
