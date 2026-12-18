import { describe, expect, it } from 'vitest';
import { coarserAfter, fullParked, terrainLevel, treeLevel } from '../../src/engine/chunk-levels';

describe('tree detail on either side of the loading radius', () => {
  it('simplifies retained trees on Low, then restores them on the way back', () => {
    const path = [350, 349, 420, 421, 950, 390, 360, 951];
    let level: ReturnType<typeof treeLevel> = null;
    expect(path.map(d => (level = treeLevel(d, level, 350)))).toEqual([
      null, 'usual', 'usual', 'far', 'far', 'far', 'usual', null,
    ]);
  });

  it('can load a distant forest directly and holds its detail inside the transition band', () => {
    expect(treeLevel(500, null, 1800)).toBe('far');
    expect(treeLevel(400, null, 1800)).toBe('usual');
    expect(treeLevel(400, 'usual', 1800)).toBe('usual');
    expect(treeLevel(400, 'far', 1800)).toBe('far');
    expect(treeLevel(2401, 'far', 1800)).toBeNull();
  });
});

// specs/35-graphics.md#memory: a chunk goes finer at a line but coarser only some way past it,
// so two places building a few meters apart (fast travel's and the camera's) can't fight over it.
const q = { fineTerrain: 975, detail: 5400 };
const far = 8;

describe('terrain level', () => {
  it('is set by distance for a chunk without terrain yet', () => {
    expect(terrainLevel(100, 0, q, far)).toBe(1);
    expect(terrainLevel(2000, 0, q, far)).toBe(2);
    expect(terrainLevel(6000, 0, q, far)).toBe(far);
  });

  it('goes finer as soon as a chunk is inside a line', () => {
    expect(terrainLevel(974, 2, q, far)).toBe(1);
    expect(terrainLevel(5399, far, q, far)).toBe(2);
    expect(terrainLevel(500, far, q, far)).toBe(1);
  });

  it('goes coarser only once a chunk is well past its line', () => {
    expect(terrainLevel(976, 1, q, far)).toBe(1);
    expect(terrainLevel(975 + coarserAfter - 1, 1, q, far)).toBe(1);
    expect(terrainLevel(975 + coarserAfter, 1, q, far)).toBe(2);
    expect(terrainLevel(5400 + coarserAfter - 1, 2, q, far)).toBe(2);
    expect(terrainLevel(5400 + coarserAfter, 2, q, far)).toBe(far);
    expect(terrainLevel(9000, 1, q, far)).toBe(far);
  });

  it('settles a chunk on the line when built from two places a few meters apart', () => {
    // Fast travel builds around where you land (974 m away), each frame around the camera (981 m).
    let level = 2;
    for (let i = 0; i < 4; i++) {
      const before = level;
      level = terrainLevel(974, level, q, far);
      level = terrainLevel(981, level, q, far);
      if (i > 0) expect(level).toBe(before);
    }
    expect(level).toBe(1);
  });
});

describe('parked cars in full', () => {
  it('are full inside the line when first built, and simple outside it', () => {
    expect(fullParked(449, null, 450)).toBe(true);
    expect(fullParked(451, null, 450)).toBe(false);
  });

  it('switch to full at the line and back only well past it', () => {
    expect(fullParked(449, false, 450)).toBe(true);
    expect(fullParked(455, true, 450)).toBe(true);
    expect(fullParked(450 + coarserAfter, true, 450)).toBe(false);
  });
});
