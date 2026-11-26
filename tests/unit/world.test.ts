import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';

// A 5 × 5 grid of 10 m cells from (0, 0) to (40, 40).
function tinyMap(overrides: Partial<MapJson> = {}) {
  const { json, bin } = tinyJson(overrides);
  return parseMap(json, bin);
}

function tinyJson(overrides: Partial<MapJson> = {}) {
  const cols = 5,
    rows = 5;
  const bin = new ArrayBuffer(cols * rows * 3);
  const heights = new Int16Array(bin, 0, cols * rows);
  const cover = new Uint8Array(bin, cols * rows * 2, cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      heights[r * cols + c] = c * 10 + r * 20; // 1 m per column east, 2 m per row south
      cover[r * cols + c] = 3; // grass
    }
  const json: MapJson = {
    version: 1,
    terrain: { minX: 0, minZ: 0, cols, rows, cell: 10 },
    kinds: ['motorway', 'primary', 'secondary', 'tertiary', 'residential', 'service', 'track', 'path', 'footway', 'link', 'runway'],
    buildingTypes: ['house'],
    nodes: [0, 200, 400, 200],
    edges: [{ a: 0, b: 1, k: 4, w: 60, p: [] }],
    buildings: [],
    pools: [],
    streams: [],
    race: [0, 0, 400, 0],
    places: {
      start: { x: 0, z: 0, yaw: 0 },
      maluch: { x: 0, z: 0, yaw: 0 },
      parking: [],
      school: { x: 0, z: 0, yaw: 0 },
      towns: [],
      trailhead: { x: 0, z: 0, yaw: 0 },
      aircraft: [],
      airfield: { x: 0, z: 0, yaw: 0 },
    },
    airfield: { centerline: [0, 0, 400, 400], width: 300, elevation: 25, apron: [], taxiways: [] },
    ...overrides,
  };
  return { json, bin };
}

describe('terrain', () => {
  it("keeps the map file's 16-bit heights as they are, read as base + step × value", () => {
    const cols = 3,
      rows = 3;
    const bin = new ArrayBuffer(cols * rows * 3 + 1);
    const raw = new Uint16Array(bin, 0, cols * rows);
    for (let i = 0; i < raw.length; i++) raw[i] = i * 800; // 10 m a step at 1.25 cm
    const json = { ...tinyJson().json, terrain: { minX: 0, minZ: 0, cols, rows, cell: 10, heightBase: -26, heightStep: 0.0125 } };
    const t = parseMap(json, bin).terrain;
    expect(t.heights).toBeInstanceOf(Uint16Array);
    expect(t.heights.byteLength).toBe(cols * rows * 2);
    expect(t.height(0)).toBeCloseTo(-26);
    expect(t.height(4)).toBeCloseTo(-26 + 40);
    expect(t.heightAt(10, 10)).toBeCloseTo(-26 + 40);
    expect(t.heightAt(5, 0)).toBeCloseTo(-26 + 5);
  });

  it('interpolates the two triangles of each cell exactly and clamps at the edge', () => {
    const world = tinyMap();
    const t = world.terrain;
    expect(t.heightAt(0, 0)).toBeCloseTo(0);
    expect(t.heightAt(10, 0)).toBeCloseTo(1);
    expect(t.heightAt(0, 10)).toBeCloseTo(2);
    expect(t.heightAt(15, 25)).toBeCloseTo(1.5 + 5);
    // On a plane every point is exact, so check a non-planar cell too.
    const bumpy = tinyMap();
    bumpy.terrain.heights[1 * 5 + 1] = 10;
    // North-east triangle of cell (0,0): corners (0,0)=0, (10,0)=1, (10,10)=10.
    expect(bumpy.terrain.heightAt(8, 2)).toBeCloseTo(0 + 1 * 0.8 + (10 - 1) * 0.2);
    // South-west triangle: corners (0,0)=0, (0,10)=2, (10,10)=10.
    expect(bumpy.terrain.heightAt(2, 8)).toBeCloseTo(0 + (10 - 2) * 0.2 + 2 * 0.8);
    expect(t.heightAt(-50, -50)).toBeCloseTo(0);
    expect(t.heightAt(500, 500)).toBeCloseTo(4 + 8);
  });

  it('reports upward normals that lean downhill', () => {
    const n = tinyMap().terrain.normalAt(15, 15);
    expect(n.y).toBeGreaterThan(0.8);
    expect(n.x).toBeLessThan(0);
    expect(n.z).toBeLessThan(0);
  });
});

describe('ground queries', () => {
  it('stands vehicles on a bridge deck from above and on the ground from below', () => {
    const world = tinyMap({
      edges: [{ a: 0, b: 1, k: 4, w: 60, p: [], d: [3000, 3000] }],
    });
    // The deck runs along z = 20 at 30 m.
    expect(world.ground(20, 20, 40).y).toBeCloseTo(30);
    expect(world.ground(20, 20, 40).surface).toBe('pavement');
    const below = world.ground(20, 20, 10);
    expect(below.y).toBeCloseTo(world.terrain.heightAt(20, 20));
    // Off the side of the deck.
    expect(world.ground(20, 30, 40).y).toBeCloseTo(world.terrain.heightAt(20, 30));
  });

  it('reports road, trail, grass and water surfaces', () => {
    const world = tinyMap({
      edges: [
        { a: 0, b: 1, k: 4, w: 60, p: [] },
        { a: 2, b: 3, k: 6, w: 40, p: [] },
      ],
      nodes: [0, 200, 400, 200, 0, 350, 400, 350],
    });
    expect(world.ground(20, 20, 100).surface).toBe('pavement');
    expect(world.ground(20, 35, 100).surface).toBe('dirt');
    expect(world.ground(20, 5, 100).surface).toBe('grass');
    world.terrain.heights.fill(-2);
    expect(world.ground(20, 5, 100).surface).toBe('water');
  });
});

describe('solid buildings', () => {
  // An L-shaped house: concave corner at (20, 20).
  const L = [10, 10, 30, 10, 30, 20, 20, 20, 20, 30, 10, 30].map((v) => v * 10);
  const world = tinyMap({ buildings: [{ t: 0, h: 60, p: L }] });

  it('pushes circles out of footprints, including the concave notch', () => {
    const outside = world.solid(25, 25, 1, 3, 4);
    expect(outside).toBeNull();
    const edge = world.solid(31, 15, 1.5, 3, 4)!;
    expect(edge.nx).toBeCloseTo(1);
    expect(edge.depth).toBeCloseTo(0.5);
    const inside = world.solid(28, 15, 0.5, 3, 4)!;
    expect(inside.nx).toBeCloseTo(1);
    expect(inside.depth).toBeCloseTo(2.5);
    const notch = world.solid(20.5, 20.5, 1, 3, 4)!;
    expect(notch.depth).toBeGreaterThan(0);
  });

  it('lets things pass over a building lower than them', () => {
    const top = world.buildings[0].top;
    expect(world.solid(15, 15, 1, top + 0.5, top + 3)).toBeNull();
    expect(world.solid(15, 15, 1, top - 0.5, top + 3)).not.toBeNull();
  });
});

describe('scanned trees', () => {
  it('reads trees beyond 8 km from the map edge, to the eighth of a meter', () => {
    const cols = 5,
      rows = 5;
    const offset = 80; // terrain is 75 bytes; trees start on an 8-byte boundary
    const bin = new ArrayBuffer(offset + 2 * 8);
    const view = new DataView(bin);
    const put = (i: number, x: number, z: number) => {
      const x8 = Math.round(x * 8),
        z8 = Math.round(z * 8);
      const o = offset + i * 8;
      view.setUint16(o, x8 & 0xffff, true);
      view.setUint16(o + 2, z8 & 0xffff, true);
      view.setUint8(o + 4, 30);
      view.setUint8(o + 5, 25);
      view.setUint8(o + 6, 1);
      view.setUint8(o + 7, (x8 >> 16) | ((z8 >> 16) << 4));
    };
    put(0, 12345.625, 9001.125);
    put(1, 3.5, 7.25);
    const json = {
      version: 1,
      terrain: { minX: -100, minZ: -200, cols, rows, cell: 10 },
      kinds: [],
      buildingTypes: [],
      nodes: [],
      edges: [],
      buildings: [],
      pools: [],
      streams: [],
      race: [0, 0, 10, 0],
      places: { start: { x: 0, z: 0, yaw: 0 }, maluch: { x: 0, z: 0, yaw: 0 }, parking: [], school: { x: 0, z: 0, yaw: 0 }, towns: [], trailhead: { x: 0, z: 0, yaw: 0 }, aircraft: [], airfield: { x: 0, z: 0, yaw: 0 } },
      airfield: { centerline: [0, 0, 10, 0], width: 30, elevation: 0, apron: [], taxiways: [] },
      trees: { offset, count: 2, kinds: ['redwood', 'oak'] },
    } as unknown as MapJson;
    const trees = parseMap(json, bin).trees!;
    expect(trees.x[0]).toBeCloseTo(-100 + 12345.625, 6);
    expect(trees.z[0]).toBeCloseTo(-200 + 9001.125, 6);
    expect(trees.x[1]).toBeCloseTo(-100 + 3.5, 6);
    expect(trees.z[1]).toBeCloseTo(-200 + 7.25, 6);
    expect(trees.h[0]).toBeCloseTo(10, 6);
    expect(trees.kind[0]).toBe(1);
  });
});
