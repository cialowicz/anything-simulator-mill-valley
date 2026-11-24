import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs build script without types.
import { findTrees, thinTrees, treeKind, vegetationRules } from '../../scripts/vegetation.mjs';

interface Found {
  x: number;
  z: number;
  h: number;
  crown: number;
}

const cell = vegetationRules.cell as number;
const cols = 60,
  rows = 60;

/** A canopy grid (heights above ground) from a function of meters. */
function canopy(f: (x: number, z: number) => number) {
  const chm = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) chm[r * cols + c] = Math.max(0, f(c * cell, r * cell));
  return chm;
}

const crown = (x0: number, z0: number, h: number, sigma: number) => (x: number, z: number) => h * Math.exp(-((x - x0) ** 2 + (z - z0) ** 2) / (2 * sigma * sigma));

describe('finding trees in the LiDAR canopy', () => {
  it('finds two neighboring crowns as two trees, at their height and spread', () => {
    const a = crown(50, 60, 20, 3),
      b = crown(60, 60, 14, 2.5);
    const { trees } = findTrees(canopy((x, z) => Math.max(a(x, z), b(x, z))), cols, rows) as { trees: Found[] };
    expect(trees).toHaveLength(2);
    const tall = trees.find((t) => t.h > 17)!;
    const short = trees.find((t) => t.h < 17)!;
    expect(Math.hypot(tall.x - 50, tall.z - 60)).toBeLessThan(2.5);
    expect(Math.hypot(short.x - 60, short.z - 60)).toBeLessThan(2.5);
    expect(tall.h).toBeGreaterThan(18);
    expect(tall.h).toBeLessThan(22);
    expect(short.h).toBeGreaterThan(12.6);
    expect(short.h).toBeLessThan(15.4);
    // Half-height radius of a Gaussian crown is 1.18 σ.
    expect(tall.crown).toBeGreaterThan(3.5 * 0.7);
    expect(tall.crown).toBeLessThan(3.5 * 1.3);
  });

  it('ignores a wire, a pole and an empty field', () => {
    const wire = canopy((x, z) => (Math.abs(z - 60) < 1 ? 8 : 0) + (Math.abs(x - 20) < 1 && Math.abs(z - 20) < 1 ? 12 : 0));
    expect(findTrees(wire, cols, rows).trees).toHaveLength(0);
    const diagonal = canopy((x, z) => (Math.abs(x - z) < 1.2 ? 9 : 0));
    expect(findTrees(diagonal, cols, rows).trees).toHaveLength(0);
    expect(findTrees(canopy(() => 0), cols, rows).trees).toHaveLength(0);
  });

  it('finds bushes in a shrub field, spaced apart', () => {
    let seed = 3;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const bumps: ((x: number, z: number) => number)[] = [];
    for (let k = 0; k < 60; k++) bumps.push(crown(10 + rand() * 100, 10 + rand() * 100, 1 + rand() * 1.5, 2));
    const { trees, bushes } = findTrees(canopy((x, z) => Math.max(...bumps.map((f) => f(x, z)))), cols, rows) as { trees: Found[]; bushes: Found[] };
    expect(trees).toHaveLength(0);
    expect(bushes.length).toBeGreaterThan(20);
    for (const a of bushes) {
      expect(a.h).toBeGreaterThanOrEqual(0.8);
      expect(a.h).toBeLessThan(3);
      for (const b of bushes) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('thinning a dense stand', () => {
  it('keeps the taller of two close tops and narrows crowns that touch', () => {
    const kept = thinTrees([
      { x: 0, z: 0, h: 40, crown: 10 },
      { x: 6, z: 0, h: 30, crown: 10 },
      { x: 14, z: 0, h: 30, crown: 10 },
      { x: 30, z: 0, h: 5, crown: 4 },
      { x: 33, z: 0, h: 4, crown: 4 },
    ]) as Found[];
    expect(kept.map((t) => t.x).sort((a, b) => a - b)).toEqual([0, 14, 30]);
    // 14 m apart: each crown at most 7.7 m.
    expect(kept.find((t) => t.x === 0)!.crown).toBeCloseTo(7.7, 5);
    expect(kept.find((t) => t.x === 30)!.crown).toBe(4);
  });
});

describe('telling tree kinds apart', () => {
  it('makes a tall narrow tree in a north-facing canyon a redwood', () => {
    expect(treeKind({ h: 38, crown: 4.5, y: 120, north: 0.6, steep: 0.3, canyon: true, roll: 0.5 })).toBe('redwood');
    expect(treeKind({ h: 18, crown: 3, y: 90, north: 0.4, steep: 0.2, canyon: true, roll: 0.5 })).toBe('redwood');
  });

  it('makes a broad, short tree on a sunny slope an oak', () => {
    expect(treeKind({ h: 8, crown: 4.5, y: 200, north: -0.7, steep: 0.3, canyon: false, roll: 0.5 })).toBe('oak');
  });

  it('makes tall narrow trees on the bay flats eucalyptus, and low ones bushes', () => {
    expect(treeKind({ h: 30, crown: 6, y: 8, north: 0, steep: 0, canyon: false, roll: 0.5 })).toBe('eucalyptus');
    expect(treeKind({ h: 2, crown: 1.5, y: 300, north: 0, steep: 0.3, canyon: false, roll: 0.5 })).toBe('bush');
  });

  it('makes shady mid-height trees bay laurels', () => {
    expect(treeKind({ h: 14, crown: 4, y: 150, north: 0.5, steep: 0.25, canyon: false, roll: 0.5 })).toBe('bay');
  });
});
