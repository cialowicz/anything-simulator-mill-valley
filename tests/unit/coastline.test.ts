import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { carveFjords, shapeCoast } from '../../scripts/coastline.mjs';

type Ground = (x: number, z: number) => number;

/**
 * A 5 m grid 8 km east to west and 3 km north to south, its north edge at z = 0. The real
 * land runs off the north edge: a 120 m plateau in the west half, a low valley 3 m above the
 * sea in the east half, and a deep trench in the far north-east.
 */
const width = 8000,
  depth = 3000,
  cell = 5;
const plateau: Ground = (x) => (x < 3200 ? 120 : x > 4800 ? 3 : 120 - ((x - 3200) / 1600) * 117);
const ground: Ground = (x, z) => (x > 7700 && z < 150 ? -40 : plateau(x, z) + z * 0.002);

function gridOf(g: Ground) {
  const cols = width / cell + 1,
    rows = depth / cell + 1;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) heights[r * cols + c] = g(c * cell, r * cell);
  return { heights, cols, rows, minX: 0, minZ: 0, cell };
}
const options = { edges: { north: { inset: 900, wiggle: 500 } }, seed: 7 };

function shaped() {
  const grid = gridOf(ground);
  const original = grid.heights.slice();
  const result = shapeCoast(grid, options);
  return { grid, original, ...result };
}

/** Row of the first dry point walking south from the north edge, down column `c`. */
function shoreRow(grid: ReturnType<typeof gridOf>, c: number) {
  for (let r = 0; r < grid.rows; r++) if (grid.heights[r * grid.cols + c] > 0) return r;
  return -1;
}

describe('a made-up coast where the land runs off the map', () => {
  const { grid, original, inland, lowered, face } = shaped();
  const at = (c: number, r: number) => grid.heights[r * grid.cols + c];

  it('wanders in coves and points rather than running straight', () => {
    const rows: number[] = [];
    for (let c = 20; c < grid.cols - 20; c += 4) {
      const r = shoreRow(grid, c);
      if (r >= 0) rows.push(r);
    }
    expect(rows.length).toBeGreaterThan(300);
    expect((Math.max(...rows) - Math.min(...rows)) * cell).toBeGreaterThan(150);
    // Near where it's meant to be: 900 m in, give or take the wiggle and the slope behind it.
    for (const r of rows) {
      expect(r * cell).toBeGreaterThan(300);
      expect(r * cell).toBeLessThan(1500);
    }
  });

  it('ends the plateau in a sea cliff and the valley in a beach', () => {
    let cliffs = 0,
      cols = 0;
    for (let c = 20; c < 3000 / cell; c += 5) {
      const r = shoreRow(grid, c);
      cols++;
      if (at(c, r + 8) - at(c, r) > 30) cliffs++;
    }
    expect(cliffs / cols).toBeGreaterThan(0.8);
    let beaches = 0;
    cols = 0;
    for (let c = 5000 / cell; c < 7600 / cell; c += 5) {
      const r = shoreRow(grid, c);
      cols++;
      if (at(c, r + 6) - at(c, r) < 4) beaches++;
    }
    expect(beaches / cols).toBeGreaterThan(0.8);
  });

  it('marks the rock faces of the cliffs, and nothing on the beaches or the hills behind', () => {
    const k = (c: number, r: number) => r * grid.cols + c;
    let onCliffs = 0;
    for (let c = 20; c < 3000 / cell; c += 5) {
      const r = shoreRow(grid, c);
      for (let d = 0; d < 20; d++) onCliffs += face[k(c, r + d)];
      // Well up the slope behind the cliff, it's the hill again.
      expect(face[k(c, r + 60)]).toBe(0);
    }
    expect(onCliffs).toBeGreaterThan(100);
    for (let c = 5000 / cell; c < 7600 / cell; c += 5) for (let r = 0; r < grid.rows; r += 2) expect(face[k(c, r)]).toBe(0);
  });

  it('leaves deep water along the edge and keeps water that was already deeper', () => {
    for (let c = 0; c < grid.cols; c++) expect(at(c, 0)).toBeLessThanOrEqual(-10);
    // The trench in the north-east stays as deep as it was.
    expect(at(7850 / cell, 50 / cell)).toBe(-40);
  });

  it('only ever lowers the ground more toward the sea, never in pockets inland', () => {
    // Walking inland down any column, how far inland of the coast you are only grows.
    for (let c = 0; c < grid.cols; c += 9)
      for (let r = 1; r < 2000 / cell; r++) expect(inland[r * grid.cols + c]).toBeGreaterThanOrEqual(inland[(r - 1) * grid.cols + c] - 0.01);
  });

  it('leaves the land well inland, and the unshaped edges, untouched', () => {
    for (let r = 2200 / cell; r < grid.rows; r += 7)
      for (let c = 0; c < grid.cols; c += 7) expect(grid.heights[r * grid.cols + c]).toBe(original[r * grid.cols + c]);
    // No coast on the south, east or west edges of this map.
    for (let c = 0; c < grid.cols; c += 3) expect(at(c, grid.rows - 1)).toBe(original[(grid.rows - 1) * grid.cols + c]);
  });

  it('says how far inland of the coastline each point is, and which ground it lowered', () => {
    const k = (c: number, r: number) => r * grid.cols + c;
    expect(inland[k(100, 0)]).toBeLessThan(-300);
    expect(inland[k(100, grid.rows - 1)]).toBeGreaterThan(1500);
    // The coastline itself is where the ground meets the sea.
    const c = 6000 / cell,
      r = shoreRow(grid, c);
    expect(Math.abs(inland[k(c, r)])).toBeLessThan(25);
    expect(lowered[k(c, r)]).toBe(1);
    expect(lowered[k(c, grid.rows - 1)]).toBe(0);
  });

  it('gives the same coast for the same seed, and another for another', () => {
    const again = shaped();
    expect(again.grid.heights).toEqual(grid.heights);
    const other = gridOf(ground);
    shapeCoast(other, { ...options, seed: 8 });
    expect(other.heights).not.toEqual(grid.heights);
  });
});

describe('an edge that is already open water', () => {
  // Land rises from the south edge's water 150 m in; the floor at the edge is 2 m deep.
  const g: Ground = (_x, z) => (z > depth - 150 ? -2 : 0.4 + (depth - 150 - z) * 0.05);
  const grid = gridOf(g);
  const original = grid.heights.slice();
  const { lowered } = shapeCoast(grid, { edges: { south: { rim: true } }, seed: 3 });

  it('only deepens the water toward the rim, and never lowers the land', () => {
    for (let c = 0; c < grid.cols; c += 5) {
      expect(grid.heights[(grid.rows - 1) * grid.cols + c]).toBeLessThanOrEqual(-10);
      for (let r = 0; r < grid.rows; r += 3) {
        const k = r * grid.cols + c;
        if (original[k] >= 0) expect(grid.heights[k]).toBe(original[k]);
        else expect(grid.heights[k]).toBeLessThanOrEqual(original[k]);
      }
    }
    // Deepening fades in with depth, so the waterline doesn't step.
    const shore = (depth - 151) / cell;
    expect(lowered[Math.round(shore) * grid.cols + 10]).toBe(0);
  });
});

describe('a coast cut along a line across the land', () => {
  // The same land, cut along a line running east and bending north-east: land keeps to its
  // south (the right of the line's direction). North of it is sea, however far away.
  const line = [
    [-2000, 1500],
    [3000, 1500],
    [6000, 900],
    [10000, 900],
  ];
  const g: Ground = (x, z) => plateau(x, z) + (3000 - z) * 0.002;
  const grid = gridOf(g);
  const original = grid.heights.slice();
  const { inland, face } = shapeCoast(grid, { edges: { cuts: [{ line, wiggle: 250 }] }, seed: 5 });
  const at = (x: number, z: number) => grid.heights[Math.round(z / cell) * grid.cols + Math.round(x / cell)];

  it('makes everything on the far side of the line sea, the far reaches deep', () => {
    for (let x = 0; x <= width; x += 200) {
      expect(at(x, 0), `${x}`).toBeLessThanOrEqual(-20);
      expect(at(x, 300), `${x}`).toBeLessThan(0);
    }
  });

  it('leaves the land well south of the line untouched', () => {
    for (let r = 2600 / cell; r < grid.rows; r += 9)
      for (let c = 0; c < grid.cols; c += 9) expect(grid.heights[r * grid.cols + c]).toBe(original[r * grid.cols + c]);
  });

  it('puts the coastline within the wiggle of the line, following its bend', () => {
    for (const [x, z] of [
      [1500, 1500],
      [7500, 900],
    ]) {
      let shore = -1;
      for (let d = -600; d <= 600; d += cell)
        if (at(x, z + d) > 0) {
          shore = z + d;
          break;
        }
      expect(Math.abs(shore - z), `${x}`).toBeLessThan(250 + 60);
    }
  });

  it('ends the plateau in a sea cliff and the valley in a beach', () => {
    // A cliff face on the plateau's stretch, none on the valley's.
    let west = 0,
      east = 0;
    for (let k = 0; k < face.length; k++) {
      if (!face[k]) continue;
      const x = (k % grid.cols) * cell;
      if (x < 2500) west++;
      if (x > 6000) east++;
    }
    expect(west).toBeGreaterThan(100);
    expect(east).toBe(0);
    // Inland of the line, how far inland only grows walking south.
    for (let c = 0; c < grid.cols; c += 37)
      for (let r = 1500 / cell; r < 2400 / cell; r++) expect(inland[r * grid.cols + c]).toBeGreaterThanOrEqual(inland[(r - 1) * grid.cols + c] - 0.01);
  });
});

describe('lakes drowned into fjords', () => {
  // A lake 200 m up in a high valley, 1 km south of the sea; the hills around it at 300 m.
  const g: Ground = (x, z) => (z < 600 ? -20 : 300 - 100 * Math.exp(-(((x - 4000) / 600) ** 2)));
  const grid = gridOf(g);
  const lake = Array.from({ length: 16 }, (_, i) => ({ x: 4000 + Math.cos((i * Math.PI) / 8) * 250, z: 2000 + Math.sin((i * Math.PI) / 8) * 400 }));
  const before = grid.heights.slice();
  const coast = { inland: new Float32Array(grid.cols * grid.rows).fill(1e4), lowered: new Uint8Array(grid.cols * grid.rows), face: new Uint8Array(grid.cols * grid.rows) };
  carveFjords(grid, coast, { lakes: [lake], channels: [[{ x: 4000, z: 1600 }, { x: 4000, z: 300 }]] });
  const at = (x: number, z: number) => grid.heights[Math.round(z / cell) * grid.cols + Math.round(x / cell)];
  const k = (x: number, z: number) => Math.round(z / cell) * grid.cols + Math.round(x / cell);

  it('drowns the lake below the sea, deepest in the middle', () => {
    expect(at(4000, 2000)).toBeLessThan(-10);
    expect(at(4000, 2000)).toBeLessThan(at(4000 + 200, 2000));
    expect(at(4000 + 200, 2000)).toBeLessThan(0);
    expect(coast.inland[k(4000, 2000)]).toBeLessThan(0);
  });

  it('joins it to the sea by a channel below the water all the way', () => {
    for (let z = 300; z <= 1700; z += 25) expect(at(4000, z), `${z}`).toBeLessThan(0);
  });

  it('rises from the water in steep walls up to the hills, leaving the hills alone', () => {
    // 60 m from the lake's side, the wall is still well below the old ground.
    expect(at(4000 + 250 + 60, 2000)).toBeLessThan(before[k(4000 + 250 + 60, 2000)] - 50);
    expect(at(4000 + 250 + 60, 2000)).toBeGreaterThan(0);
    expect(coast.face[k(4000 + 250 + 60, 2000)]).toBe(1);
    expect(at(4000 + 1500, 2000)).toBe(before[k(4000 + 1500, 2000)]);
  });
});
