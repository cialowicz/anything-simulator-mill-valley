import { describe, expect, it } from 'vitest';
import {
  CANVAS_LIMIT,
  KEPT_TILES,
  TILE,
  TILE_CANVAS,
  TileCache,
  mapSize,
  overviewSize,
  roadTiles,
  tileKey,
  tilesIn,
} from '../../src/engine/map-tiles';

// The minimap and big map's pictures (specs/13-navigation.md#map-pictures).
const grid = { cols: 6105, rows: 3952, cell: 5 };

describe('map tiles', () => {
  it('picks exactly the tiles a view overlaps, none past the edge', () => {
    const size = { width: 2000, height: 1100 };
    expect(tilesIn({ x0: 10, z0: 10, x1: 100, z1: 100 }, size)).toEqual([{ i: 0, j: 0 }]);
    expect(tilesIn({ x0: 500, z0: 500, x1: 600, z1: 520 }, size)).toEqual([
      { i: 0, j: 0 },
      { i: 1, j: 0 },
      { i: 0, j: 1 },
      { i: 1, j: 1 },
    ]);
    // Off the map's corner: only the tiles that exist.
    expect(tilesIn({ x0: -900, z0: -900, x1: 20, z1: 20 }, size)).toEqual([{ i: 0, j: 0 }]);
    expect(tilesIn({ x0: 1990, z0: 1090, x1: 4000, z1: 4000 }, size)).toEqual([{ i: 3, j: 2 }]);
    expect(tilesIn({ x0: 5000, z0: 0, x1: 6000, z1: 100 }, size)).toEqual([]);
  });

  it('keeps at most 16, lets the one unused longest go first, and hands its canvas on', () => {
    const cache = new TileCache<{ n: number }>(KEPT_TILES);
    expect(KEPT_TILES).toBe(16);
    let made = 0;
    for (let k = 0; k < 16; k++) cache.add(k, (reuse) => reuse ?? { n: made++ });
    expect(cache.size).toBe(16);
    // Using tile 0 again makes tile 1 the one unused longest.
    expect(cache.get(0)).toEqual({ n: 0 });
    let handed: { n: number } | undefined;
    cache.add(99, (reuse) => (handed = reuse) ?? { n: made++ });
    expect(handed).toEqual({ n: 1 });
    expect(made).toBe(16);
    expect(cache.size).toBe(16);
    expect(cache.get(1)).toBeUndefined();
    expect(cache.get(0)).toBeDefined();
    expect(cache.get(99)).toBe(handed);
  });

  it('keeps every picture under the canvas limit and all of them under 30 MB', () => {
    const whole = mapSize(grid);
    expect(whole.width * whole.height).toBeGreaterThan(CANVAS_LIMIT);
    expect(TILE_CANVAS).toBe(TILE + 4);
    expect(TILE_CANVAS * TILE_CANVAS).toBeLessThan(CANVAS_LIMIT);
    const overview = overviewSize(grid);
    expect(overview).toEqual({ width: 1908, height: 1235 });
    expect(overview.width * overview.height).toBeLessThan(CANVAS_LIMIT);
    const bytes = (KEPT_TILES * TILE_CANVAS * TILE_CANVAS + overview.width * overview.height) * 4;
    expect(bytes).toBeLessThan(30e6);
  });

  it('draws a road into every tile its line reaches, and no others', () => {
    // An L: east along tile row 0, then south down tile column 2.
    const edges = [
      {
        points: [
          { x: 100, z: 100 },
          { x: 1100, z: 100 },
          { x: 1100, z: 1100 },
        ],
      },
    ];
    const tiles = roadTiles(edges, (x) => x, (z) => z, { width: 2000, height: 2000 });
    const reached = [...tiles.keys()].sort((a, b) => a - b);
    const expected = [
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
      [2, 2],
    ].map(([i, j]) => tileKey(i, j));
    expect(reached).toEqual(expected.sort((a, b) => a - b));
    for (const k of expected) expect(tiles.get(k)).toEqual([0]);
  });
});
