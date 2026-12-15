// Dry autumn ground and minimap season switching (specs/52-autumn.md#the-dry-ground).
import { describe, expect, it } from 'vitest';
import { Cover, Terrain } from '../../src/world/map';
import { groundColor, joinGeometry, terrainChunk } from '../../src/world/terrain-mesh';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;
/** Green excess over red: lower means drier / straw-colored. */
const greenness = (c: number) => {
  const [r, g] = rgb(c);
  return g - r;
};

function flatTerrain(cover: number, height = 40) {
  const cols = 12,
    rows = 12;
  const heights = new Float32Array(cols * rows).fill(height);
  const covers = new Uint8Array(cols * rows).fill(cover);
  return new Terrain(0, 0, cols, rows, 5, heights, covers);
}

describe('autumn dry ground (specs/52-autumn.md)', () => {
  it('keeps summer and winter ground colors identical to the default', () => {
    for (const cover of [Cover.wild, Cover.grass, Cover.park, Cover.developed, Cover.scrub, Cover.wood, Cover.wetland, Cover.sand, Cover.rock, Cover.water]) {
      const t = flatTerrain(cover);
      expect(groundColor(t, 5, 5, 'summer')).toBe(groundColor(t, 5, 5));
      expect(groundColor(t, 5, 5, 'winter')).toBe(groundColor(t, 5, 5));
    }
  });

  it('dries wild hills, lawns, parks, developed yards and scrub in autumn', () => {
    for (const cover of [Cover.wild, Cover.grass, Cover.park, Cover.developed, Cover.scrub]) {
      const t = flatTerrain(cover);
      const summer = groundColor(t, 5, 5, 'summer');
      const autumn = groundColor(t, 5, 5, 'autumn');
      expect(autumn, `cover ${cover}`).not.toBe(summer);
      expect(greenness(autumn), `cover ${cover} should be less green in autumn`).toBeLessThan(greenness(summer));
    }
  });

  it('leaves forest floor, marsh, sand, rock and water unchanged in autumn', () => {
    for (const cover of [Cover.wood, Cover.wetland, Cover.sand, Cover.rock, Cover.water]) {
      const t = flatTerrain(cover);
      expect(groundColor(t, 5, 5, 'autumn'), `cover ${cover}`).toBe(groundColor(t, 5, 5, 'summer'));
    }
  });

  it('builds autumn chunk vertex colors matching groundColor without changing geometry', () => {
    const t = flatTerrain(Cover.grass);
    const s = terrainChunk(t, 0, 0, 1, 'summer');
    const a = terrainChunk(t, 0, 0, 1, 'autumn');
    expect(a.positions).toEqual(s.positions);
    expect(a.normals).toEqual(s.normals);
    expect(a.indices).toEqual(s.indices);
    expect(a.colors).not.toEqual(s.colors);
  });
});

// specs/35-graphics.md#frame-rate: far out, blocks of chunks are drawn as one mesh each.
describe('joined terrain', () => {
  it('is every piece with its triangles as they were, one after another', () => {
    const cols = 140,
      rows = 140;
    const heights = new Float32Array(cols * rows).map((_, i) => 30 + 10 * Math.sin(i * 0.37) + (i % cols) * 0.2);
    const t = new Terrain(-100, -100, cols, rows, 5, heights, new Uint8Array(cols * rows).fill(Cover.grass));
    const pieces = [terrainChunk(t, 0, 0, 8), terrainChunk(t, 1, 0, 8), terrainChunk(t, 0, 1, 8), terrainChunk(t, 1, 1, 8)];
    const joined = joinGeometry(pieces);
    const corners = (g: ReturnType<typeof terrainChunk>) =>
      Array.from(g.indices, (v) => [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2], g.normals[v * 3 + 1], g.colors[v * 4], g.colors[v * 4 + 3]]);
    expect(corners(joined)).toEqual(pieces.flatMap(corners));
    expect(joined.positions.length).toBe(pieces.reduce((n, g) => n + g.positions.length, 0));
    expect(joined.colors.length / 4).toBe(joined.positions.length / 3);
  });
});

it('shades woodland under the broadest stands, leaving the open patches lighter', async () => {
  const { groveStyle } = await import('../../src/world/redwood-groves');
  const size = 128;
  const t = new Terrain(-8100, -3800, size, size, 5, new Float32Array(size ** 2).fill(100), new Uint8Array(size ** 2).fill(Cover.wood));
  const open: number[] = [], dense: number[] = [];
  for (let r = 1; r < size - 1; r += 3) for (let c = 1; c < size - 1; c += 3) {
    const { width } = groveStyle(t.minX + c * t.cell, t.minZ + r * t.cell, 40);
    const [, green] = rgb(groundColor(t, c, r));
    if (width < 1.1) open.push(green);
    if (width > 1.65) dense.push(green);
  }
  const mean = (a: number[]) => a.reduce((n, v) => n + v, 0) / a.length;
  expect(mean(open) - mean(dense)).toBeGreaterThan(12);
});

it('varies the damp line along a flat beach in world space, converging again on dry sand', () => {
  const colors = (height: number) => new Set(Array.from({ length: 32 }, (_, i) => {
    const t = new Terrain(-800 + i * 43, 190, 5, 5, 5, new Float32Array(25).fill(height), new Uint8Array(25).fill(Cover.sand));
    return groundColor(t, 2, 2);
  }));
  expect(colors(0.7).size).toBeGreaterThan(10);
  expect(colors(2).size).toBe(1);
  expect(colors(0).size).toBe(1);
});

it('warms patches of forest floor with needle litter in the shade', () => {
  const t = new Terrain(-8100, -3800, 100, 100, 5, new Float32Array(10000).fill(60), new Uint8Array(10000).fill(Cover.wood));
  let litter = 0;
  for (let c = 1; c < 99; c++) for (let r = 1; r < 99; r++) {
    const [red, green, blue] = rgb(groundColor(t, c, r));
    if (red > green && green > blue) litter++;
  }
  expect(litter).toBeGreaterThan(200);
  expect(litter).toBeLessThan(2500);
});
