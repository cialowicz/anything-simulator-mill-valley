import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { carveFjords, riaWater, shapeCoast, holdFloor, shoreIsland, spanWater, valleyChannel } from '../../scripts/coastline.mjs';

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

describe('a coast of drowned valleys', () => {
  // A hillside falling north to the sea: valleys every 800 m (at x = 400, 1200, …) between
  // ridges (at x = 0, 800, …), 40 m deep, the sea already north of z = 300. A bowl sits on the
  // ridge at x = 4800, 500 m inland of the guide, and a knob seaward of it at x = 6400.
  const ridges = (x: number) => 40 * Math.cos((2 * Math.PI * x) / 800);
  const bowl = (x: number, z: number) => -70 * Math.exp(-(((x - 4800) / 90) ** 2 + ((z - 2000) / 90) ** 2));
  const knob = (x: number, z: number) => 90 * Math.exp(-(((x - 6400) / 220) ** 2 + ((z - 900) / 220) ** 2));
  const g: Ground = (x, z) => (z < 300 ? -20 : 20 + (z - 300) * 0.1 + ridges(x) + bowl(x, z) + knob(x, z));
  const guide = (strength: number) => [
    [-500, 100, 0],
    [0, 1500, strength],
    [8000, 1500, strength],
    [8500, 100, 0],
  ];
  const road = [
    { x: 2500, z: 1900 },
    { x: 3100, z: 1900 },
  ];
  const run = (strength: number) => {
    const grid = gridOf(g);
    const sea = Uint8Array.from(grid.heights, (h) => (h < 0 ? 1 : 0));
    const natural = grid.heights.slice();
    const result = riaWater(grid, natural, { guide: guide(strength), sea, keepClear: [road], island: { x: 6400, z: 900, above: 180, sink: 170, reach: 600 } });
    return { grid, natural, sea, ...result };
  };
  const { grid, natural, sea, water, island, cliff } = run(1);
  const k = (x: number, z: number) => Math.round(z / cell) * grid.cols + Math.round(x / cell);
  const wet = (x: number, z: number) => water[k(x, z)] === 1;

  it('floods the valleys inland of the guide', () => {
    for (const x of [1200, 2000, 3600, 5200]) {
      expect(wet(x, 1500), `${x}`).toBe(true);
      expect(wet(x, 1800), `${x} 300 m in`).toBe(true);
    }
    // But not on forever: well up the hill the valley is dry.
    expect(wet(1200, 2900)).toBe(false);
  });

  it('leaves the ridges as headlands, out past the guide', () => {
    for (const x of [1600, 2400, 4000, 5600]) {
      expect(wet(x, 1600), `${x}`).toBe(false);
      expect(wet(x, 1400), `${x} 100 m out`).toBe(false);
      expect(wet(x, 900), `${x} 600 m out`).toBe(true);
    }
  });

  it('gives the headlands tall cliffs and the heads of the coves low ones', () => {
    expect(cliff[k(1600, 1500)]).toBeGreaterThan(25);
    expect(cliff[k(1200, 1900)]).toBeLessThan(8);
    for (let i = 0; i < cliff.length; i += 97) {
      expect(cliff[i]).toBeGreaterThanOrEqual(3);
      expect(cliff[i]).toBeLessThanOrEqual(45);
    }
  });

    it('keeps a hollow the sea cannot reach dry, and a protected strip, and the valley behind it', () => {
    expect(wet(4800, 2000)).toBe(false);
    // Within 200 m of the road, and up the valley behind it, which the water could only reach past the road.
    for (let x = 2500; x <= 3100; x += 50) for (let z = 1720; z <= 2080; z += 40) expect(wet(x, z), `${x}, ${z}`).toBe(false);
    expect(wet(2800, 2300)).toBe(false);
  });

  it('keeps the island, sunk with its own shape', () => {
    expect(wet(6400, 900)).toBe(false);
    expect(island[k(6400, 900)]).toBe(1);
    expect(wet(6400, 600)).toBe(true);
    expect(island[k(6400, 600)]).toBe(0);
    expect(grid.heights[k(6400, 900)]).toBeCloseTo(natural[k(6400, 900)] - 170, 3);
    // Everything it kept stood above 180 m, so it's above the sea now.
    for (let i = 0; i < island.length; i++) if (island[i]) expect(grid.heights[i]).toBeGreaterThan(9);
  });

  it('rings the island with water: nothing dry but the island within 60 m of it, even along the ridge it stood on', () => {
    // The knob stands at the end of a headland, so the ridge just under its height joins it inland.
    const knob2 = (x: number, z: number) => 90 * Math.exp(-(((x - 6400) / 220) ** 2 + ((z - 1250) / 220) ** 2));
    const grid = gridOf((x, z) => (z < 300 ? -20 : 20 + (z - 300) * 0.1 + ridges(x) + bowl(x, z) + knob2(x, z)));
    const sea2 = Uint8Array.from(grid.heights, (h) => (h < 0 ? 1 : 0));
    const { island, water } = riaWater(grid, grid.heights.slice(), { guide: guide(1), sea: sea2, island: { x: 6400, z: 1250, above: 210, sink: 200, reach: 600 } });
    let kept = 0;
    const near: string[] = [];
    for (let i = 0; i < island.length; i++) {
      if (!island[i]) continue;
      kept++;
      const c = i % grid.cols,
        r = (i - c) / grid.cols;
      for (let dr = -12; dr <= 12; dr++)
        for (let dc = -12; dc <= 12; dc++) {
          if (Math.hypot(dr, dc) * cell > 60) continue;
          const o = (r + dr) * grid.cols + c + dc;
          if (!island[o] && !water[o]) near.push(`${(c + dc) * cell}, ${(r + dr) * cell}`);
        }
    }
    expect(kept).toBeGreaterThan(200);
    expect(near.slice(0, 5)).toEqual([]);
  });

  it('only adds water the open sea reaches, in clean shapes', () => {
    // Every new water point joins the sea through water.
    const seen = new Uint8Array(water.length);
    const queue: number[] = [];
    for (let i = 0; i < water.length; i++) if (sea[i] && water[i]) (seen[i] = 1), queue.push(i);
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      for (const n of [i - 1, i + 1, i - grid.cols, i + grid.cols]) if (n >= 0 && n < water.length && water[n] && !seen[n]) (seen[n] = 1), queue.push(n);
    }
    for (let i = 0; i < water.length; i++) if (water[i]) expect(seen[i]).toBe(1);
    // It never takes back the sea that was there.
    for (let i = 0; i < water.length; i += 7) if (sea[i]) expect(water[i]).toBe(1);
  });

  it('keeps the island even where the old coast had put it under the sea', () => {
    const grid2 = gridOf(g);
    // The old sea reaches over the knob's top.
    const sea2 = Uint8Array.from(grid2.heights, (h, i) => (h < 0 || Math.floor(i / grid2.cols) * cell < 1000 ? 1 : 0));
    const out = riaWater(grid2, grid2.heights.slice(), { guide: guide(1), sea: sea2, island: { x: 6400, z: 900, above: 180, sink: 170, reach: 600 } });
    let kept = 0;
    for (let i = 0; i < out.island.length; i++)
      if (out.island[i]) {
        kept++;
        expect(out.water[i]).toBe(0);
      }
    expect(kept).toBeGreaterThan(100);
  });

  it('floods nothing inland where the guide has no strength', () => {
    const weak = run(0);
    for (let i = 0; i < weak.water.length; i++) if (weak.water[i]) expect(Math.floor(i / grid.cols) * cell, `${i}`).toBeLessThanOrEqual(1500);
  });
});

describe('fjords carved from a mask of new water, beside the old sea', () => {
  // The old sea north of z = 300 with a cliff 2 in 1 behind it; a strip of new water from it
  // into a 150 m plateau, 100 m wide.
  const g: Ground = (_x, z) => (z < 300 ? -20 : Math.min(150, (z - 300) * 2));
  const grid = gridOf(g);
  const before = grid.heights.slice();
  const n = grid.cols * grid.rows;
  const sea = Uint8Array.from(before, (h) => (h < 0 ? 1 : 0));
  const water = new Uint8Array(n);
  for (let r = 0; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++) if (sea[r * grid.cols + c] || (Math.abs(c * cell - 4000) <= 50 && r * cell < 1500)) water[r * grid.cols + c] = 1;
  const coast = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
  carveFjords(grid, coast, { water, sea });
  const at = (x: number, z: number) => grid.heights[Math.round(z / cell) * grid.cols + Math.round(x / cell)];
  const was = (x: number, z: number) => before[Math.round(z / cell) * grid.cols + Math.round(x / cell)];

  it('drowns the new water, deeper toward its middle, with walls up to the plateau', () => {
    expect(at(4000, 1000)).toBeLessThan(-10);
    expect(at(4000, 1000)).toBeLessThan(at(4040, 1000));
    expect(at(4040, 1000)).toBeLessThan(0);
    expect(at(4120, 1000)).toBeGreaterThan(0);
    expect(at(4120, 1000)).toBeLessThan(was(4120, 1000) - 30);
    expect(at(4600, 1000)).toBe(was(4600, 1000));
  });

  it('with a cliff height, rises in a short cliff and then a green slope, and keeps the trees on the slope', () => {
    const grid2 = gridOf(g);
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    carveFjords(grid2, coast2, { water, sea, cliff: 20, slope: 0.45 });
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    const h2 = (x: number, z: number) => grid2.heights[k2(x, z)];
    // 10 m from the water: on the cliff, rock; 100 m out: on the slope, about 20 m + 0.45 a meter.
    expect(h2(4060, 1000)).toBeLessThan(20);
    expect(coast2.lowered[k2(4060, 1000)]).toBe(1);
    expect(h2(4150, 1000)).toBeCloseTo(0.8 + 20 + (100 - 20 / 1.4) * 0.45, 0);
    expect(coast2.lowered[k2(4150, 1000)]).toBe(0);
    // Out of reach of the slope, the plateau is as it was.
    expect(h2(4400, 1000)).toBe(was2[k2(4400, 1000)]);
  });

  it('runs the slope on until it meets the old ground, however far that is', () => {
    // A plateau 400 m high: at 0.45 in 1 the slope meets it about 870 m from the water.
    const high: Ground = (_x, z) => (z < 300 ? -20 : Math.min(400, (z - 300) * 2));
    const grid2 = gridOf(high);
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    carveFjords(grid2, coast2, { water, sea, cliff: 20, slope: 0.45 });
    const h2 = (x: number, z: number) => grid2.heights[Math.round(z / cell) * grid2.cols + Math.round(x / cell)];
    const top = (d: number) => 0.8 + 20 + (d - 20 / 1.4) * 0.45;
    expect(h2(4050 + 600, 1000)).toBeCloseTo(top(600), 0);
    expect(h2(4050 + 800, 1000)).toBeCloseTo(top(800), 0);
    expect(h2(4050 + 1000, 1000)).toBe(was2[Math.round(1000 / cell) * grid2.cols + Math.round(5050 / cell)]);
    // No step anywhere along the way: never more than the slope's rise between neighbours.
    for (let x = 4055; x < 5200; x += cell) expect(h2(x + cell, 1000) - h2(x, 1000), `${x}`).toBeLessThanOrEqual(cell * 1.4 + 1e-3);
  });

  it('holds a kept road at its height, the ground falling away green from its shoulders', () => {
    const grid2 = gridOf(g);
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    // A road along the plateau 100 m from the water's edge.
    const keep = new Uint8Array(n);
    for (let z = 500; z <= 1400; z += cell) keep[Math.round(z / cell) * grid2.cols + Math.round(4150 / cell)] = 1;
    carveFjords(grid2, coast2, { water, sea, cliff: 20, slope: 1, keep });
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    // Without it the slope would come down to about 107 m there; with it the road and its 8 m
    // shoulders stand as they were, and the ground falls 1 in 1 beyond, green.
    for (const x of [4145, 4150, 4155]) expect(grid2.heights[k2(x, 1000)], `${x}`).toBe(was2[k2(x, 1000)]);
    expect(grid2.heights[k2(4120, 1000)]).toBeCloseTo(was2[k2(4150, 1000)] - (30 - 8), 0);
    expect(coast2.face[k2(4120, 1000)]).toBe(0);
    expect(grid2.heights[k2(4080, 1000)]).toBeLessThan(was2[k2(4080, 1000)]);
    // The water stays water; away from the road the slope is as before.
    expect(grid2.heights[k2(4000, 1000)]).toBeLessThan(-10);
    expect(grid2.heights[k2(3850, 1000)]).toBeLessThan(was2[k2(3850, 1000)] - 20);
  });

  it('under two kept roads at different heights, holds the ground under the higher of their faces: no step where one road gives way to the other', () => {
    const grid2 = gridOf(g);
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    // A ridge 100 m high on the plateau, peaking at x = 4275; one road on the plateau at x = 4150,
    // one up the ridge at x = 4300, 80 m higher; a gentle shore that would cut far into both.
    for (let i = 0; i < grid2.heights.length; i++) {
      const x = (i % grid2.cols) * cell;
      if (grid2.heights[i] >= 150) grid2.heights[i] += Math.max(0, 100 - Math.abs(x - 4275) * 0.8);
    }
    const keep = new Uint8Array(n);
    for (let z = 500; z <= 1400; z += cell) for (const x of [4150, 4300]) keep[k2(x, z)] = 1;
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    carveFjords(grid2, coast2, { water, sea, cliff: 20, slope: 0.2, keep });
    for (const x of [4150, 4300]) expect(grid2.heights[k2(x, 1000)], `${x}`).toBe(was2[k2(x, 1000)]);
    for (let x = 4060; x < 4400; x += cell) {
      const a = grid2.heights[k2(x, 1000)],
        b = grid2.heights[k2(x + cell, 1000)];
      expect(Math.abs(b - a), `${x}`).toBeLessThanOrEqual(cell + 1e-3);
    }
  });

  it("spreads a held road's wall over the water's edge, so no one step drops more than a sixth of it", () => {
    // A road 15 m in from the water's east edge (x = 4050): its ground holds at the plateau's
    // 150 m out to its shoulders, so without the band its slope stands over the water as one
    // 150 m step.
    const grid2 = gridOf(g);
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    const keep = new Uint8Array(n);
    for (let z = 500; z <= 1400; z += cell) keep[k2(4065, z)] = 1;
    carveFjords(grid2, coast2, { water, sea, cliff: 20, slope: 1, keep, band: 25 });
    const h2 = (x: number, z: number) => grid2.heights[k2(x, z)];
    for (let z = 700; z <= 1200; z += 50) {
      // (The wall, and the water's floor up to 10 m down.)
      for (let x = 3990; x < 4100; x += cell) expect(Math.abs(h2(x + cell, z) - h2(x, z)), `${x}, ${z}`).toBeLessThanOrEqual((150 + 10) / 6 + 1);
      // The road holds; the water's middle stays water; the wall is bare rock and never above the
      // ground as it was.
      expect(h2(4065, z)).toBe(was2[k2(4065, z)]);
      expect(h2(4000, z)).toBeLessThan(-10);
      expect(h2(4045, z)).toBeGreaterThan(50);
      expect(coast2.face[k2(4045, z)]).toBe(1);
      expect(coast2.inland[k2(4045, z)]).toBeLessThan(0);
      for (let x = 3950; x <= 4100; x += cell) expect(h2(x, z)).toBeLessThanOrEqual(was2[k2(x, z)]);
    }
    // Without a held road beside it, the shore is as it was: the cliff from just above the water.
    const plain = gridOf(g);
    carveFjords(plain, { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) }, { water, sea, cliff: 20, slope: 1, band: 25 });
    expect(plain.heights[k2(4045, 1000)]).toBeLessThan(0);
    // A lake east of the strip, joined to it by a channel 30 m wide with a held road along its
    // north bank: the band fills the channel under the road's wall, but opens a way through
    // again, so the lake's water still reaches the sea's.
    const narrow = gridOf(g);
    const water3 = water.slice();
    for (let x = 4050; x <= 4450; x += cell) for (let z = 990; z <= 1020; z += cell) water3[k2(x, z)] = 1;
    for (let x = 4300; x <= 4450; x += cell) for (let z = 900; z <= 1100; z += cell) water3[k2(x, z)] = 1;
    const keep3 = new Uint8Array(n);
    for (let x = 4060; x <= 4280; x += cell) keep3[k2(x, 1040)] = 1;
    carveFjords(narrow, { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) }, { water: water3, sea, cliff: 20, slope: 1, keep: keep3, band: 25 });
    const wet3 = (k: number) => narrow.heights[k] < -0.5;
    const reached = new Uint8Array(n);
    const queue = [k2(4400, 1000)];
    reached[queue[0]] = 1;
    for (let i = 0; i < queue.length; i++)
      for (const o of [queue[i] - 1, queue[i] + 1, queue[i] - narrow.cols, queue[i] + narrow.cols]) if (o >= 0 && o < n && !reached[o] && wet3(o)) (reached[o] = 1), queue.push(o);
    expect(wet3(k2(4400, 1000))).toBe(true);
    expect(reached[k2(4000, 400)]).toBe(1);
    // The band's points fall to the way through evenly from the banks: here 150 m in the 15 m
    // between the bank and the way, three steps of about 50 m, not one of 150 m.
    let worst = 0;
    for (let x = 4060; x <= 4290; x += cell)
      for (let z = 960; z <= 1035; z += cell) worst = Math.max(worst, Math.abs(narrow.heights[k2(x + cell, z)] - narrow.heights[k2(x, z)]), Math.abs(narrow.heights[k2(x, z + cell)] - narrow.heights[k2(x, z)]));
    expect(worst).toBeLessThan(60);
    // A slot of water one point wide, under a held road's wall, filled leaves no groove down its
    // middle.
    const slot = gridOf(g);
    const water4 = water.slice();
    for (let z = 600; z <= 1400; z += cell) water4[k2(4200, z)] = 1;
    const keep4 = new Uint8Array(n);
    for (let z = 500; z <= 1400; z += cell) keep4[k2(4215, z)] = 1;
    carveFjords(slot, { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) }, { water: water4, sea, cliff: 20, slope: 1, keep: keep4, band: 25 });
    for (let z = 800; z <= 1200; z += 50) {
      const hs = (x: number) => slot.heights[k2(x, z)];
      expect(hs(4200), `${z}`).toBeGreaterThan(0);
      expect(hs(4200), `${z}`).toBeGreaterThanOrEqual(Math.min(hs(4195), hs(4205)));
    }
    // (And the band did fill some of the channel.)
    let filled = 0;
    for (let x = 4100; x <= 4250; x += cell) for (let z = 990; z <= 1020; z += cell) if (narrow.heights[k2(x, z)] > 0) filled++;
    expect(filled).toBeGreaterThan(0);
  });

  it('sinks a lone point left standing out of the water, and fills pockets of new water the sea never reaches', () => {
    const grid2 = gridOf(g);
    const was2 = grid2.heights.slice();
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    const water2 = water.slice();
    // A bay off the strip's east side with one point left dry in it, under a held road's slope.
    for (let x = 4055; x <= 4065; x += cell) for (let z = 995; z <= 1005; z += cell) if (x !== 4060 || z !== 1000) water2[k2(x, z)] = 1;
    const keep = new Uint8Array(n);
    for (let z = 500; z <= 1400; z += cell) keep[k2(4090, z)] = 1;
    // A pocket of 4 points up on the plateau, and a pond of 144, neither joined to the sea.
    for (const [x, z] of [[4400, 1200], [4405, 1200], [4400, 1205], [4405, 1205]]) water2[k2(x, z)] = 1;
    for (let x = 4600; x < 4660; x += cell) for (let z = 1200; z < 1260; z += cell) water2[k2(x, z)] = 1;
    carveFjords(grid2, coast2, { water: water2, sea, cliff: 20, slope: 1, keep, pocket: 100 });
    expect(grid2.heights[k2(4060, 1000)]).toBeLessThan(0);
    expect(grid2.heights[k2(4400, 1200)]).toBe(was2[k2(4400, 1200)]);
    expect(grid2.heights[k2(4405, 1205)]).toBe(was2[k2(4405, 1205)]);
    expect(grid2.heights[k2(4630, 1230)]).toBeLessThan(-5);
  });

  it('gives each stretch of shore one cliff height, not one per point: no jagged steps along it', () => {
    const grid2 = gridOf(g);
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    // Cliff heights jumping from 3 m to 45 m from one point to the next, as a rough TPI might.
    const noisy = new Float32Array(n);
    for (let i = 0; i < n; i++) noisy[i] = (i * 7919) % 13 < 6 ? 3 : 45;
    carveFjords(grid2, coast2, { water, sea, cliff: noisy, slope: 1, beach: { below: 10, perMeter: 4 } });
    const h2 = (x: number, z: number) => grid2.heights[Math.round(z / cell) * grid2.cols + Math.round(x / cell)];
    // Along the water strip's east shore, 10, 20 and 40 m out, the ground changes smoothly.
    for (const out of [10, 20, 40])
      for (let z = 600; z < 1300; z += cell) expect(Math.abs(h2(4050 + out, z + cell) - h2(4050 + out, z)), `${out} m out at ${z}`).toBeLessThan(2.5);
  });

  it("gives lakes' and channels' water the same shore", () => {
    const grid2 = gridOf(g);
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    // A lake 200 m across in the plateau, joined to the sea by a channel.
    const lake = [
      { x: 2900, z: 900 },
      { x: 3100, z: 900 },
      { x: 3100, z: 1100 },
      { x: 2900, z: 1100 },
    ];
    carveFjords(grid2, coast2, { lakes: [lake], channels: [[{ x: 3000, z: 900 }, { x: 3000, z: 200 }]], sea, cliff: 20, slope: 0.75 });
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    expect(grid2.heights[k2(3000, 1000)]).toBeLessThan(-10);
    // About 100 m from the lake's east shore: cliff, then the slope, which keeps its cover.
    let edge = 3000;
    while (grid2.heights[k2(edge + cell, 1000)] < 0) edge += cell;
    expect(edge).toBeGreaterThan(3080);
    expect(grid2.heights[k2(3200, 1000)]).toBeCloseTo(0.8 + 20 + (3200 - edge - 20 / 1.4) * 0.75, 0);
    expect(coast2.lowered[k2(3200, 1000)]).toBe(0);
    expect(coast2.lowered[k2(3105, 1000)]).toBe(1);
  });

  it('with a low cliff, starts with a sandy beach', () => {
    const grid2 = gridOf(g);
    const coast2 = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
    carveFjords(grid2, coast2, { water, sea, cliff: 3, slope: 0.45, beach: { below: 10, perMeter: 4 } });
    const k2 = (x: number, z: number) => Math.round(z / cell) * grid2.cols + Math.round(x / cell);
    // 28 m of beach from the water's edge at x = 4050, under 3 m and marked for sand.
    for (const x of [4055, 4065, 4075]) {
      expect(grid2.heights[k2(x, 1000)], `${x}`).toBeLessThan(3);
      expect(grid2.heights[k2(x, 1000)], `${x}`).toBeGreaterThan(0);
      expect(coast2.lowered[k2(x, 1000)], `${x}`).toBe(1);
    }
    expect(grid2.heights[k2(4120, 1000)]).toBeGreaterThan(10);
  });

    it('leaves the old sea and its own coast alone away from the new water', () => {
    expect(at(1000, 100)).toBe(was(1000, 100));
    for (let z = 280; z < 600; z += 5) expect(at(1000, z), `${z}`).toBe(was(1000, z));
    // Where the new water meets the old sea, there's no bar across its mouth.
    expect(at(4000, 310)).toBeLessThan(-5);
  });
});

describe('an island standing in deep water', () => {
  // A 10 m island 200 m across in a sea 25 m deep.
  const g: Ground = (x, z) => (Math.hypot(x - 4000, z - 1500) < 100 ? 10 : -25);
  const grid = gridOf(g);
  const n = grid.cols * grid.rows;
  const island = Uint8Array.from(grid.heights, (h) => (h > 0 ? 1 : 0));
  const coast = { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) };
  shoreIsland(grid, coast, island);
  const k = (x: number, z: number) => Math.round(z / cell) * grid.cols + Math.round(x / cell);

  it('rises from a shelf, not a wall, and leaves the deep water beyond', () => {
    expect(grid.heights[k(4100, 1500)]).toBeGreaterThan(-4);
    expect(grid.heights[k(4100, 1500)]).toBeLessThan(0);
    expect(grid.heights[k(4150, 1500)]).toBeGreaterThan(grid.heights[k(4250, 1500)]);
    expect(grid.heights[k(4500, 1500)]).toBe(-25);
    expect(grid.heights[k(4000, 1500)]).toBe(10);
  });

  it('knows how far each point of the island is from the water', () => {
    expect(coast.inland[k(4000, 1500)]).toBeGreaterThan(90);
    expect(coast.inland[k(4000, 1500)]).toBeLessThan(110);
    expect(coast.inland[k(4095, 1500)]).toBeLessThan(15);
  });

  it('given a rim, eases its outer edge down to just above the water instead of standing on a wall', () => {
    const grid2 = gridOf(g);
    const island2 = Uint8Array.from(grid2.heights, (h) => (h > 0 ? 1 : 0));
    shoreIsland(grid2, { inland: new Float32Array(n).fill(1e4), lowered: new Uint8Array(n), face: new Uint8Array(n) }, island2, { rim: 35 });
    const h2 = (x: number, z: number) => grid2.heights[k(x, z)];
    // Its last point is under a meter up, then the ground rises evenly to its own height 35 m in.
    expect(h2(4095, 1500)).toBeGreaterThan(0);
    expect(h2(4095, 1500)).toBeLessThan(1);
    expect(h2(4080, 1500)).toBeGreaterThan(h2(4090, 1500));
    expect(h2(4080, 1500)).toBeLessThan(10);
    expect(h2(4060, 1500)).toBe(10);
    expect(h2(4000, 1500)).toBe(10);
    // From its shore to the first water, a step of under 5 m all the way round.
    for (let a = 0; a < 32; a++) {
      let d = 0;
      while (h2(4000 + Math.cos((a * Math.PI) / 16) * d, 1500 + Math.sin((a * Math.PI) / 16) * d) > 0) d += 1;
      const x = 4000 + Math.cos((a * Math.PI) / 16) * d,
        z = 1500 + Math.sin((a * Math.PI) / 16) * d;
      const c = Math.round(x / cell),
        r = Math.round(z / cell);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = grid2.heights[r * grid2.cols + c],
          q = grid2.heights[(r + dr) * grid2.cols + c + dc];
        if ((p > 0) !== (q > 0)) expect(Math.abs(p - q), `${a}`).toBeLessThan(5);
      }
    }
  });
});

describe('a held road over the new water', () => {
  // Water between x = 1000 and 1090, and from x = 2000 on.
  const wet = (x: number) => (x > 1000 && x < 1090) || x > 2000;
  type Span = { x: number; z: number; wet: boolean; keep: boolean };
  const across = (to: number) =>
    spanWater(
      [
        { x: 0, z: 0 },
        { x: 900, z: 0 },
        { x: to, z: 0 },
      ],
      (x: number) => wet(x),
      { step: 5, maxSpan: 300 },
    ) as Span[];

  it('keeps its own points, with more between so no two are over 5 m apart', () => {
    const pts = across(1500);
    for (const x of [0, 900, 1500]) expect(pts.some((p) => p.x === x)).toBe(true);
    for (let i = 1; i < pts.length; i++) expect(pts[i].x - pts[i - 1].x).toBeLessThanOrEqual(5 + 1e-9);
  });

  it('crosses a stretch of water with land at both ends, keeping it, marked wet', () => {
    const pts = across(1500);
    const over = pts.filter((p) => p.wet);
    expect(over.length).toBeGreaterThan(10);
    for (const p of over) expect(p.x > 1000 && p.x < 1090 && p.keep).toBe(true);
    for (const p of pts.filter((p) => !p.wet)) expect(p.keep).toBe(true);
  });

  it('is cut where it runs on into the water, or over more than the longest span', () => {
    // Into the sea from x = 2000 to its end at 2200: those points go; the crossing still stands.
    const pts = across(2200);
    for (const p of pts) if (p.x > 2000) expect(p.keep, `${p.x}`).toBe(false);
    expect(pts.find((p) => p.x > 1000 && p.x < 1090)!.keep).toBe(true);
    // A 400 m stretch, wider than the longest span, goes too.
    const wide = spanWater(
      [
        { x: 0, z: 0 },
        { x: 3000, z: 0 },
      ],
      (x: number) => x > 1000 && x < 1400,
      { step: 5, maxSpan: 300 },
    ) as Span[];
    for (const p of wide) expect(p.keep, `${p.x}`).toBe(!(p.x > 1000 && p.x < 1400));
  });
});


describe("the made-up coast's slopes below a held road", () => {
  // Flat ground 200 m up, a road along z = 0 from x = 0 to 400; the coast lowered everything
  // north of z = -100 (z less than that) to the sea.
  const cell = 5,
    cols = 121,
    rows = 121,
    minX = -100,
    minZ = -400;
  const natural = new Float32Array(cols * rows).fill(200);
  const lowered = () => {
    const h = natural.slice();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (minZ + r * cell < -100) h[r * cols + c] = -5;
    return h;
  };
  const at = (h: Float32Array, x: number, z: number) => h[Math.round((z - minZ) / cell) * cols + Math.round((x - minX) / cell)];

  it('keeps the road at its height out to its shoulders, then falls away at the hold slope, never above the ground as it was', () => {
    const heights = lowered();
    holdFloor({ heights, cols, rows, minX, minZ, cell }, natural, [[{ x: 0, z: -150 }, { x: 400, z: -150 }]], { shoulder: 8, drop: 0.4 });
    expect(at(heights, 200, -150)).toBeCloseTo(200, 0);
    expect(at(heights, 200, -155)).toBeCloseTo(200, 0);
    // 50 m out: 42 m past the shoulder, 0.4 m down for each.
    expect(at(heights, 200, -200)).toBeCloseTo(200 - 42 * 0.4, 0);
    // Still falling 240 m out, and south of the cut nothing moved.
    expect(at(heights, 200, -390)).toBeCloseTo(200 - 232 * 0.4, 0);
    expect(at(heights, 200, 100)).toBe(200);
    for (let k = 0; k < heights.length; k++) expect(heights[k]).toBeLessThanOrEqual(natural[k]);
    // A steeper fall reaches the sea, and leaves it as it was.
    const steep = lowered();
    holdFloor({ heights: steep, cols, rows, minX, minZ, cell }, natural, [[{ x: 0, z: -150 }, { x: 400, z: -150 }]], { shoulder: 8, drop: 2 });
    expect(at(steep, 200, -300)).toBe(-5);
  });

  it('only within its box', () => {
    const heights = lowered();
    holdFloor({ heights, cols, rows, minX, minZ, cell }, natural, [[{ x: 0, z: -150 }, { x: 400, z: -150 }]], { shoulder: 8, drop: 0.4, box: { x0: 300, x1: 500, z0: -400, z1: 200 } });
    expect(at(heights, 100, -150)).toBe(-5);
    expect(at(heights, 350, -150)).toBeCloseTo(200, 0);
  });

  it('given a feather, fades out past its box instead of stopping at a straight cliff', () => {
    const heights = lowered();
    holdFloor({ heights, cols, rows, minX, minZ, cell }, natural, [[{ x: 0, z: -150 }, { x: 400, z: -150 }]], { shoulder: 8, drop: 0.4, box: { x0: 300, x1: 500, z0: -400, z1: 200 }, feather: 150 });
    expect(at(heights, 350, -150)).toBeCloseTo(200, 0);
    // Halfway through the feather, about halfway between; beyond it, as the coast left it.
    expect(at(heights, 225, -150)).toBeGreaterThan(80);
    expect(at(heights, 225, -150)).toBeLessThan(120);
    expect(at(heights, 100, -150)).toBe(-5);
    expect(at(heights, 140, -150)).toBe(-5);
    // No step along the way of more than the rise spread over the feather.
    for (let x = 100; x < 400; x += cell) expect(Math.abs(at(heights, x + cell, -150) - at(heights, x, -150)), `${x}`).toBeLessThan((205 * cell) / 150 + 0.5);
    for (let k = 0; k < heights.length; k++) expect(heights[k]).toBeLessThanOrEqual(natural[k]);
  });
});

// specs/03-mill-valley-map.md#the-fjords: channels down the creeks' valleys, not straight cuts.
describe('a channel down a valley', () => {
  const cell = 5,
    cols = 3000 / cell + 1,
    rows = 2000 / cell + 1;
  /** A valley winding east, its floor falling from 200 m to 100 m, sides rising 35%; flat-floored (80 m) east of x = 1500. */
  const middle = (x: number) => 1000 + 400 * Math.sin((2 * Math.PI * x) / 1500);
  const floor = (x: number) => 200 - x / 30;
  const flat = (x: number) => (x > 1500 ? 40 : 0);
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = c * cell,
        z = r * cell;
      heights[r * cols + c] = floor(x) + 0.35 * Math.max(0, Math.abs(z - middle(x)) - flat(x));
    }
  const grid = { heights, cols, rows, minX: 0, minZ: 0, cell };
  const rules = { rise: 10, minHalf: 30, maxHalf: 250 };
  const from = { x: 100, z: middle(100) },
    to = { x: 2900, z: middle(2900) };
  const { water, path } = valleyChannel(grid, from, to, rules);
  const wet = (x: number, z: number) => water[Math.round(z / cell) * cols + Math.round(x / cell)] === 1;

  it('follows the valley floor round its bends, not the straight line', () => {
    for (const p of path) expect(Math.abs(p.z - middle(p.x)) - flat(p.x), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeLessThan(25);
    const length = path.slice(1).reduce((s: number, p: { x: number; z: number }, i: number) => s + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0);
    expect(length).toBeGreaterThan(1.3 * Math.hypot(to.x - from.x, to.z - from.z));
    // The ridge inside a bend, which the straight line crosses, stays dry.
    expect(wet(1125, 1000)).toBe(false);
  });

  it('is water all along it, at least its least half-width either side', () => {
    for (const p of path)
      for (let a = 0; a < 8; a++) expect(wet(p.x + Math.cos((a * Math.PI) / 4) * (rules.minHalf - 6), p.z + Math.sin((a * Math.PI) / 4) * (rules.minHalf - 6))).toBe(true);
  });

  it('runs its shores along the ground a set height above its bed: narrow in the gorge, wide where the floor is flat', () => {
    // The narrow west: the sides pass the rise 29 m out, inside the least half-width.
    expect(wet(375, middle(375) + 25)).toBe(true);
    expect(wet(375, middle(375) + 45)).toBe(false);
    // The flat-floored east: water out across the floor and 28 m up the sides, no further.
    for (const s of [1, -1]) {
      expect(wet(2625, middle(2625) + s * 60)).toBe(true);
      expect(wet(2625, middle(2625) + s * 95)).toBe(false);
    }
    // Nowhere beyond the least half-width is water higher than its bed and the rise.
    for (let r = 0; r < rows; r += 3)
      for (let c = 0; c < cols; c += 3) {
        const x = c * cell,
          z = r * cell;
        if (!wet(x, z) || path.some((p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) <= rules.minHalf + 5)) continue;
        expect(heights[r * cols + c], `${x}, ${z}`).toBeLessThanOrEqual(floor(x) + rules.rise + 4);
      }
  });

  it('never floods past a wall (a road that holds) beside it', () => {
    // A straight valley east with a floor 300 m wide, and a wall along it slanting from 40 m to
    // 100 m north of its middle, drawn as a road's line is: a grid point every half cell, so it
    // steps diagonally.
    const h = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) h[r * cols + c] = 200 - (c * cell) / 30 + 0.35 * Math.max(0, Math.abs(r * cell - 1000) - 150);
    const wall = new Uint8Array(cols * rows);
    const wallZ = (x: number) => 1040 + x / 50;
    for (let x = 0; x <= 3000; x += cell / 2) wall[Math.round(wallZ(x) / cell) * cols + Math.round(x / cell)] = 1;
    const flatGrid = { heights: h, cols, rows, minX: 0, minZ: 0, cell };
    const ends = [{ x: 100, z: 1000 }, { x: 2900, z: 1000 }] as const;
    const open = valleyChannel(flatGrid, ends[0], ends[1], rules).water;
    const walled = valleyChannel(flatGrid, ends[0], ends[1], { ...rules, wall }).water;
    const at = (mask: Uint8Array, x: number, z: number) => mask[Math.round(z / cell) * cols + Math.round(x / cell)];
    // Without it the water reaches past where it stands.
    expect(at(open, 1500, wallZ(1500) + 30)).toBe(1);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) if (r * cell > wallZ(c * cell) + cell) expect(walled[r * cols + c], `${c * cell}, ${r * cell}`).toBe(0);
    // The other side floods as before.
    expect(at(walled, 1500, 1000 - 80)).toBe(1);
  });

  it('joins its two ends', () => {
    const seen = new Uint8Array(cols * rows);
    const start = Math.round(from.z / cell) * cols + Math.round(from.x / cell);
    const queue = [start];
    seen[start] = 1;
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i];
      for (const n of [k + 1, k - 1, k + cols, k - cols])
        if (n >= 0 && n < seen.length && water[n] && !seen[n]) {
          seen[n] = 1;
          queue.push(n);
        }
    }
    expect(seen[Math.round(to.z / cell) * cols + Math.round(to.x / cell)]).toBe(1);
  });

  it('crosses a ridge at its lowest pass, even off the straight line', () => {
    // Two basins 50 m up either side of a ridge 150 m high, with a pass 90 m high 500 m south of the line between them.
    const h = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = c * cell,
          z = r * cell;
        const ridge = Math.max(0, 1 - Math.abs(x - 1500) / 600);
        const pass = Math.max(0, 1 - Math.abs(z - 1500) / 300);
        h[r * cols + c] = 50 + ridge * (100 - 60 * pass);
      }
    const { path: over } = valleyChannel({ heights: h, cols, rows, minX: 0, minZ: 0, cell }, { x: 500, z: 1000 }, { x: 2500, z: 1000 }, rules);
    const top = over.reduce((m: { x: number; z: number }, p: { x: number; z: number }) => (Math.abs(p.x - 1500) < Math.abs(m.x - 1500) ? p : m));
    expect(Math.abs(top.z - 1500)).toBeLessThan(100);
  });
});
