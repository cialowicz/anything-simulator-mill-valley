import { expect, it } from 'vitest';
import { BUILDING_BIT, Cover, ROAD_BIT, Terrain } from '../../src/world/map';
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

it('blends low wild gaps into neighboring beach sand, protecting developed land, marsh and dunes', () => {
  const n = 19, mid = 9, center = mid * n + mid;
  const sample = (kind: number, distance: number, height = 1.8) => {
    const cover = new Uint8Array(n * n);
    cover[center] = kind;
    for (let i = 0; i < n; i++) cover[i * n + mid + distance] = Cover.sand;
    const t = new Terrain(0, 0, n, n, 5, new Float32Array(n * n).fill(height), cover);
    return groundColor(t, mid, mid) & 255;
  };
  const open = sample(Cover.wild, 9), adjoining = sample(Cover.wild, 1);
  expect(adjoining).toBeGreaterThan(open + 35);
  expect(adjoining).toBeCloseTo(sample(Cover.sand, 1), -1);
  expect(sample(Cover.wild, 4)).toBeGreaterThan(open);
  expect(sample(Cover.wild, 4)).toBeLessThan(adjoining);
  for (const cover of [Cover.wetland, Cover.wood, Cover.rock, Cover.park, ROAD_BIT, BUILDING_BIT]) {
    expect(sample(cover, 1)).toEqual(sample(cover, 9));
  }
  // At Stinson a broken ribbon of wild grass on the 3 m contour split
  // the beach even where mapped sand was only ten metres away.
  expect(sample(Cover.wild, 2, 3)).toBeGreaterThan(open + 35);
  expect(sample(Cover.wild, 7, 3)).toBeGreaterThan(open);
  expect(sample(Cover.wild, 1, 5)).toBe(sample(Cover.wild, 9, 5));
});

it('carries the damp rim just below the tide and returns to the original shelf at depth', () => {
  const heights = new Float32Array(25);
  const terrain = new Terrain(0, 0, 5, 5, 5, heights, new Uint8Array(25).fill(Cover.sand));
  const red = (height: number) => {
    heights.fill(height);
    return groundColor(terrain, 2, 2) >> 16;
  };
  expect(Math.abs(red(-0.01) - red(0.01))).toBeLessThan(10);
  expect(red(-1.26)).toBeGreaterThan(110);
  expect(red(-3)).toBe(0x4d);
});

it('uses source-grid distances through a beach detail transition with the same geometry and snow', async () => {
  const { terrainChunk } = await import('../../src/world/terrain-mesh');
  const cols = 129, rows = 65;
  const heights = new Float32Array(cols * rows).fill(2);
  const terrain = new Terrain(-8400, 1025, cols, rows, 5, heights, new Uint8Array(cols * rows));
  const dry = terrainChunk(terrain, 0, 0, 1);
  // Water across the chunk boundary changes the color on the left bank.
  for (let r = 0; r < rows; r++) heights[r * cols + 66] = -1.26;
  const bank = terrainChunk(terrain, 0, 0, 1);
  const coarse = terrainChunk(terrain, 1, 0, 4);
  expect(bank.positions).toEqual(dry.positions);
  expect(bank.indices).toEqual(dry.indices);
  expect(bank.normals).toEqual(dry.normals);
  for (let i = 0; i < 17; i++) {
    const a = (i * 4 * 65 + 64) * 4, b = i * 17 * 4;
    expect(bank.colors[a + 2]).toBeGreaterThan(dry.colors[a + 2]);
    expect(bank.colors[a + 3]).toBe(dry.colors[a + 3]);
    expect(bank.colors.slice(a, a + 4)).toEqual(coarse.colors.slice(b, b + 4));
  }
});
