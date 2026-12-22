import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { chainRoads, deadEndProfiles, edgesBetween, gradeChain, gradeRoads, gradedKinds, gradingState, heightAt, smoothCores, smoothProfile } from '../../scripts/road-grading.mjs';

interface P {
  x: number;
  z: number;
}
type Ground = (x: number, z: number) => number;

/** A 5 m grid from (0, 0) to (400, 400) with heights from `ground`. */
function gridOf(ground: Ground) {
  const cols = 81,
    rows = 81,
    cell = 5;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) heights[r * cols + c] = ground(c * cell, r * cell);
  return { heights, cols, rows, minX: 0, minZ: 0, cell };
}

const edge = (a: number, b: number, points: P[], kind = 4, name = '', width = 7) => ({ a, b, points, kind, width, name });

/** Most a road's centerline strays from the line between points 5 m either side, sampled each meter. */
function worstBump(grid: ReturnType<typeof gridOf>, from: P, to: P) {
  const L = Math.hypot(to.x - from.x, to.z - from.z);
  const at = (s: number) => heightAt(grid, from.x + ((to.x - from.x) * s) / L, from.z + ((to.z - from.z) * s) / L);
  let worst = 0;
  for (let s = 5; s <= L - 5; s++) worst = Math.max(worst, Math.abs(at(s) - (at(s - 5) + at(s + 5)) / 2));
  return worst;
}

// Rolling ground with a little pixel noise, like the elevation tiles.
const rolling: Ground = (x, z) => 20 + 0.04 * x + 3 * Math.sin(z / 37) + 0.3 * Math.sin(x * 1.7 + z * 2.3);

describe('joining road pieces into whole roads', () => {
  it('grades a street split by a footpath crossing and a side street as one road', () => {
    // Main Street runs east along z = 200 in three pieces; Side Street leaves north at x = 200.
    const edges = [
      edge(0, 1, [{ x: 20, z: 200 }, { x: 120, z: 200 }], 4, 'Main Street'),
      edge(1, 2, [{ x: 120, z: 200 }, { x: 200, z: 200 }], 4, 'Main Street'),
      edge(2, 3, [{ x: 200, z: 200 }, { x: 380, z: 200 }], 4, 'Main Street'),
      edge(2, 4, [{ x: 200, z: 200 }, { x: 200, z: 20 }], 4, 'Side Street'),
    ];
    const chains = chainRoads(edges);
    expect(chains).toHaveLength(2);
    const main = chains.find((c: { length: number }) => Math.abs(c.length - 360) < 1e-6);
    expect(main).toBeTruthy();
    expect(main.points[0]).toEqual({ x: 20, z: 200 });
    expect(main.points[main.points.length - 1]).toEqual({ x: 380, z: 200 });
  });

  it('carries straight on through an unnamed junction, but not round a sharp corner', () => {
    const straight = chainRoads([edge(0, 1, [{ x: 0, z: 0 }, { x: 100, z: 0 }]), edge(1, 2, [{ x: 100, z: 0 }, { x: 200, z: 20 }])]);
    expect(straight).toHaveLength(1);
    const corner = chainRoads([edge(0, 1, [{ x: 0, z: 0 }, { x: 100, z: 0 }]), edge(1, 2, [{ x: 100, z: 0 }, { x: 100, z: 100 }])]);
    expect(corner).toHaveLength(2);
    // Pieces drawn against each other still join.
    const reversed = chainRoads([edge(0, 1, [{ x: 0, z: 0 }, { x: 100, z: 0 }]), edge(2, 1, [{ x: 200, z: 0 }, { x: 100, z: 0 }])]);
    expect(reversed).toHaveLength(1);
    expect(reversed[0].length).toBeCloseTo(200);
  });

  it('grades slip roads', () => {
    expect(gradedKinds.has(9)).toBe(true);
    for (const kind of [7, 8, 10]) expect(gradedKinds.has(kind)).toBe(false);
  });
});

describe('smoothing a profile', () => {
  it('smooths out noise and keeps a steady grade', () => {
    const raw = Array.from({ length: 200 }, (_, i) => i * 0.1 + (i % 2 ? 0.2 : -0.2));
    const out = smoothProfile(raw, null, 2, 32);
    for (let i = 20; i < 180; i++) expect(Math.abs(out[i] - i * 0.1)).toBeLessThan(0.02);
    // Even the ends keep the grade, rather than flattening out.
    expect(out[1] - out[0]).toBeGreaterThan(0.05);
  });

  it('keeps the samples it must and eases away from them without a step', () => {
    const raw = Array.from({ length: 200 }, () => 10);
    // A bigger road crosses at samples 100–104, 1 m higher.
    const fixed = raw.map((_, i) => (i >= 100 && i <= 104 ? 1 : 0));
    for (let i = 100; i <= 104; i++) raw[i] = 11;
    const out = smoothProfile(raw, fixed, 2, 32, 40);
    for (let i = 100; i <= 104; i++) expect(out[i]).toBe(11);
    // Right next to the crossing, nearly at its height; 2 m on, under 5 cm lower.
    expect(out[99]).toBeGreaterThan(10.95);
    expect(out[105]).toBeGreaterThan(10.95);
    // Far away, back on its own profile.
    expect(Math.abs(out[10] - 10)).toBeLessThan(0.1);
    for (let i = 1; i < 200; i++) expect(Math.abs(out[i] - out[i - 1])).toBeLessThan(0.05);
  });
});

describe('grading roads into the ground', () => {
  it('leaves a main road untouched by a side street joining it, which meets it without a step', () => {
    const steep: Ground = (x, z) => rolling(x, z) + Math.max(0, 200 - z) * 0.15;
    const main = [edge(0, 1, [{ x: 20, z: 200 }, { x: 200, z: 200 }], 3, 'Main Street'), edge(1, 2, [{ x: 200, z: 200 }, { x: 380, z: 200 }], 3, 'Main Street')];
    const side = edge(1, 3, [{ x: 200, z: 200 }, { x: 200, z: 20 }], 4, 'Side Street');
    const alone = gridOf(steep);
    gradeRoads(alone, main);
    const both = gridOf(steep);
    gradeRoads(both, [...main, side]);
    // The main road's surface (its width and a little more) is the same either way.
    for (let x = 40; x <= 360; x += 1)
      for (const z of [196, 200, 204]) expect(heightAt(both, x, z)).toBeCloseTo(heightAt(alone, x, z), 4);
    // Up the 15% side street, no step off the main road (never over 0.25 m in a meter), and smooth
    // once past its mouth, where it breaks from level to the climb.
    for (let z = 200; z > 40; z--) expect(Math.abs(heightAt(both, 200, z - 1) - heightAt(both, 200, z))).toBeLessThan(0.25);
    expect(worstBump(both, { x: 200, z: 185 }, { x: 200, z: 40 })).toBeLessThan(0.1);
  });

  it('keeps a long straight road smooth across noisy ground, its junctions and crossings', () => {
    const grid = gridOf(rolling);
    // A residential street in four pieces, crossed by two streets and joined by a third.
    const edges = [
      edge(0, 1, [{ x: 20, z: 200 }, { x: 100, z: 200 }]),
      edge(1, 2, [{ x: 100, z: 200 }, { x: 180, z: 200 }]),
      edge(2, 3, [{ x: 180, z: 200 }, { x: 290, z: 200 }]),
      edge(3, 4, [{ x: 290, z: 200 }, { x: 380, z: 200 }]),
      edge(1, 5, [{ x: 100, z: 200 }, { x: 100, z: 20 }]),
      edge(1, 6, [{ x: 100, z: 200 }, { x: 100, z: 380 }]),
      edge(2, 7, [{ x: 180, z: 200 }, { x: 180, z: 380 }], 5),
      edge(3, 8, [{ x: 290, z: 200 }, { x: 290, z: 20 }]),
    ];
    gradeRoads(grid, edges);
    expect(worstBump(grid, { x: 20, z: 200 }, { x: 380, z: 200 })).toBeLessThan(0.06);
    // Level across the road.
    for (let x = 40; x <= 360; x += 10) expect(Math.abs(heightAt(grid, x, 197) - heightAt(grid, x, 203))).toBeLessThan(0.05);
  });

  it('evens out a road without bending a steady grade, even where it crosses the grid at an angle', () => {
    const grid = gridOf((x, z) => 0.1 * x + 0.03 * z);
    const state = gradingState(grid);
    // A diagonal band of level ground two or three points wide, with a 20 cm kink in the middle.
    for (let r = 0; r < 81; r++)
      for (let c = 0; c < 81; c++) if (Math.abs(c - r) <= 1) (state.core[r * 81 + c] = 1), (state.owner[r * 81 + c] = 0);
    state.links.set(0, new Set([0]));
    const kink = 40 * 81 + 40;
    grid.heights[kink] += 0.2;
    smoothCores(grid, state, 3);
    for (let r = 0; r < 81; r++)
      for (let c = 0; c < 81; c++) {
        if (Math.abs(c - r) > 1 || Math.hypot(c - 40, r - 40) < 6) continue;
        expect(grid.heights[r * 81 + c]).toBeCloseTo(0.1 * c * 5 + 0.03 * r * 5, 3);
      }
    expect(grid.heights[kink] - (0.1 * 200 + 0.03 * 200)).toBeLessThan(0.1);
  });

  it('grades a road to a given profile', () => {
    const grid = gridOf(() => 0);
    const state = gradingState(grid);
    gradeChain(grid, { points: [{ x: 20, z: 200 }, { x: 380, z: 200 }], halfWidths: [5] }, state, { profileOf: (p: P) => p.x / 100 });
    expect(heightAt(grid, 200, 200)).toBeCloseTo(2, 2);
    expect(heightAt(grid, 300, 203)).toBeCloseTo(3, 2);
    expect(state.road[40 * 81 + 40]).toBe(1);
  });
});

// specs/03-mill-valley-map.md#the-made-up-coast: streets the coast left too steep.
describe('grading a dead-end cluster of streets no steeper than a grade', () => {
  // A street from the junction (node 0, at x = 0) 40 m east to node 1, then a loop back to node 1
  // round a hilltop; the ground jumps 12 m in the street's last 15 m, as where the made-up coast
  // cut a hill away below a cul-de-sac.
  const ground: Ground = (x) => (x < 25 ? 30 : x < 40 ? 30 + ((x - 25) / 15) * 12 : 42 + (x - 40) * 0.02);
  const line = (x0: number, x1: number) => Array.from({ length: 11 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / 10, z: 0 }));
  const loop = [...Array.from({ length: 13 }, (_, i) => ({ x: 40 + 15 * Math.sin((i / 12) * Math.PI * 2), z: -15 + 15 * Math.cos((i / 12) * Math.PI * 2) }))];
  loop[0] = loop[12] = { x: 40, z: 0 };
  const street = { a: 0, b: 1, points: line(0, 40) };
  const round = { a: 1, b: 1, points: loop };

  it('rises from the junction no faster than the grade, keeping to the ground where that allows', () => {
    const profiles = deadEndProfiles([round, street], 0, ground, 0.25) as Map<unknown, number[]>;
    const y = profiles.get(street)!;
    expect(y[0]).toBe(30);
    for (let i = 1; i < y.length; i++) expect(Math.abs(y[i] - y[i - 1]) / 4, `${i}`).toBeLessThanOrEqual(0.25 + 1e-9);
    // On the ground till the climb (its last point there at x = 24), then cut into the rise.
    expect(y[5]).toBeCloseTo(30, 5);
    expect(y[10]).toBeCloseTo(30 + 0.25 * 16, 5);
  });

  it('meets itself round a loop, its two ends at the height the street reached', () => {
    const y = (deadEndProfiles([street, round], 0, ground, 0.25) as Map<unknown, number[]>).get(round)!;
    expect(y[0]).toBeCloseTo(34, 5);
    expect(y[y.length - 1]).toBeCloseTo(34, 5);
    for (let i = 1; i < y.length; i++) {
      const run = Math.hypot(loop[i].x - loop[i - 1].x, loop[i].z - loop[i - 1].z);
      expect(Math.abs(y[i] - y[i - 1]) / run, `${i}`).toBeLessThanOrEqual(0.25 + 1e-9);
    }
  });

  it("leaves a cluster that's gentle enough as the ground has it", () => {
    const gentle: Ground = (x) => 30 + x * 0.1;
    const y = (deadEndProfiles([street, round], 0, gentle, 0.25) as Map<unknown, number[]>).get(street)!;
    street.points.forEach((p, i) => expect(y[i]).toBeCloseTo(gentle(p.x, p.z), 5));
  });
});

describe('a road made to be driven fast', () => {
  /** The most a road along z = 200 tips from side to side under a car, degrees, driven at `off` m from its middle. */
  const tilt = (grid: ReturnType<typeof gridOf>, off: number) => {
    let worst = 0;
    for (let x = 60; x <= 340; x++) {
      const z = 200 + 0.3 * (x - 200) + off;
      worst = Math.max(worst, Math.abs(Math.atan2(heightAt(grid, x, z + 0.8) - heightAt(grid, x, z - 0.8), 1.6)) * (180 / Math.PI));
    }
    return worst;
  };
  // A 35° hillside, with a narrow road along it at an angle to the grid.
  const hillside: Ground = (x, z) => 100 + 0.7 * (z - 0.3 * x);
  const road = (level?: number) => ({ ...edge(0, 1, [{ x: 20, z: 146 }, { x: 380, z: 254 }], 6, 'Fire Road', 3.6), level });

  it('is level far enough out that no grid triangle under the car reaches the hillside', () => {
    const plain = gridOf(hillside), wide = gridOf(hillside);
    gradeRoads(plain, [road()]);
    gradeRoads(wide, [road(8.5)]);
    expect(tilt(plain, 0)).toBeGreaterThan(5);
    for (const off of [-1, 0, 1]) expect(tilt(wide, off)).toBeLessThan(1.5);
    // The hill beyond is left as it was.
    for (const off of [-30, 30]) expect(heightAt(wide, 200, 200 + off)).toBeCloseTo(hillside(200, 200 + off), 1);
  });

  it('keeps a hairpin’s two legs apart, one above the other', () => {
    // Two legs 18 m apart on a 35° hillside, near enough for their level ground to touch, joined by a bend.
    const legs = [{ x: 60, z: 180 }, { x: 260, z: 180 }, { x: 272, z: 185 }, { x: 272, z: 193 }, { x: 260, z: 198 }, { x: 60, z: 198 }];
    const grid = gridOf((_, z) => 100 + 0.7 * z);
    gradeRoads(grid, [{ ...edge(0, 1, legs, 4, 'Hairpin Road', 6.5), level: 8.5 }]);
    for (const z of [180, 198])
      for (let x = 100; x <= 220; x++) {
        const t = Math.atan2(heightAt(grid, x, z + 0.8) - heightAt(grid, x, z - 0.8), 1.6) * (180 / Math.PI);
        expect(Math.abs(t), `${x}, ${z}`).toBeLessThan(2.5);
      }
    expect(heightAt(grid, 100, 198) - heightAt(grid, 100, 180)).toBeGreaterThan(10);
  });

  it('finds the pieces of a road between two places', () => {
    const nodes = [0, 100, 200, 300].map((x) => ({ x, z: 0 }));
    const piece = (a: number, b: number, name = 'Ridge Road') => edge(a, b, [nodes[a], nodes[b]], 4, name);
    const all = [piece(0, 1), piece(2, 1), piece(2, 3), piece(0, 3, 'Short Cut')];
    expect(edgesBetween(all, nodes, { road: 'Ridge Road', from: { x: 90, z: 5 }, to: { x: 310, z: 0 } })).toEqual([all[2], all[1]]);
    expect(() => edgesBetween(all, nodes, { road: 'No Road', from: nodes[0], to: nodes[1] })).toThrow();
  });

  it('never narrows a wide road', () => {
    const [chain] = chainRoads([{ ...edge(0, 1, [{ x: 0, z: 0 }, { x: 100, z: 0 }], 1, '', 20), level: 8.5 }]);
    expect(chain.halfWidths[0]).toBe(12);
  });
});
