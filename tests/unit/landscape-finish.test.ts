import { expect, it } from 'vitest';
import { Cover, Terrain } from '../../src/world/map';
import { groundColor } from '../../src/world/terrain-mesh';
import { treeParts } from '../../src/world/models/nature';

it.each([Cover.wild, Cover.scrub, Cover.rock])('varies open ground in broad patches across cover %i', cover => {
  const n = 100;
  const t = new Terrain(-300, 90, n, n, 5, new Float32Array(n * n).fill(80), new Uint8Array(n * n).fill(cover));
  const samples: number[] = [];
  // Average small squares to distinguish broad color shifts from existing vertex speckle.
  for (let r = 4; r < n - 5; r += 6) for (let c = 4; c < n - 5; c += 6) {
    let sum = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) sum += groundColor(t, c + i, r + j) >> 16;
    samples.push(sum / 25);
  }
  const range = Math.max(...samples) - Math.min(...samples);
  expect(range).toBeGreaterThan(15);
  expect(range).toBeLessThan(60);
});

it('opens the upper eucalyptus crown between the forks within its measured bounds', () => {
  for (let v = 0; v < 4; v++) {
    const { crown, trunk } = treeParts('eucalyptus', v, true);
    const { min, max } = crown.bounds();
    // Recover the fork axis from the two upper end rings, independent of the seed.
    const tips: number[][] = [];
    for (let i = 0; i < trunk.positions.length; i += 3) {
      const [x, y, z] = trunk.positions.slice(i, i + 3);
      if (y > 0.68 * max[1]) tips.push([x, z]);
    }
    const mid = (k: number) => tips.reduce((sum, p) => sum + p[k], 0) / tips.length;
    const dx = tips[0][0] - mid(0), dz = tips[0][1] - mid(1);
    const half = Math.hypot(dx, dz);
    const heights: number[] = [];
    for (let i = 0; i < crown.positions.length; i += 3) {
      const [x, y, z] = crown.positions.slice(i, i + 3);
      const across = ((x - (max[0] + min[0]) / 2) * dx + (z - (max[2] + min[2]) / 2) * dz) / half;
      if (Math.abs(across) < half * 0.23) heights.push((y - min[1]) / (max[1] - min[1]));
    }
    expect(crown.triangleCount).toBe(320);
    expect(heights.length).toBeGreaterThan(0);
    expect(Math.max(...heights), 'central notch ' + v).toBeLessThan(0.9);
    expect(treeParts('eucalyptus', v).crown.bounds()).toEqual({ min, max });
  }
});

it('matches open hillside colors on either side of a chunk edge at different detail levels', async () => {
  const { terrainChunk } = await import('../../src/world/terrain-mesh');
  const cols = 129, rows = 65;
  const heights = new Float32Array(cols * rows).map((_, i) => 65 + 14 * Math.sin(i % cols * 0.12));
  const t = new Terrain(-260, -140, cols, rows, 5, heights, new Uint8Array(cols * rows).fill(Cover.scrub));
  const left = terrainChunk(t, 0, 0, 1), right = terrainChunk(t, 1, 0, 4);
  for (let i = 0; i < 17; i++) {
    const a = (i * 4 * 65 + 64) * 4, b = i * 17 * 4;
    expect(left.colors.slice(a, a + 4)).toEqual(right.colors.slice(b, b + 4));
  }
});

it('grades damp sand into dry sand without moving the waterline or changing the seasonal tint', () => {
  const heights = new Float32Array(25);
  const terrain = new Terrain(0, 0, 5, 5, 5, heights, new Uint8Array(25).fill(Cover.sand));
  const red = (height: number) => {
    heights.fill(height);
    const color = groundColor(terrain, 2, 2);
    expect(groundColor(terrain, 2, 2, 'autumn')).toBe(color);
    expect(terrain.heightAt(10, 10)).toBeCloseTo(height);
    return color >> 16;
  };
  const wet = red(0.65), middle = red(1.05), dry = red(1.6);
  expect(wet).toBeLessThan(dry - 30);
  expect(middle).toBeGreaterThan(wet);
  expect(middle).toBeLessThan(dry);
  expect(red(2.5)).toBe(dry);
});
