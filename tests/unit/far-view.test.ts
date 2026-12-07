import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MeshData } from '../../src/world/lowpoly';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { addBuilding } from '../../src/world/building-mesh';
import { LitWindows } from '../../src/world/lit-windows';
import { roadColor } from '../../src/world/road-mesh';
import { Forest, treeKinds } from '../../src/world/trees';
import { farGreen, treeFarModel, treePyramidModel } from '../../src/world/models/nature';
import { FAR, farBlocks, farBuildingMesh, nearestFirst, paintRoadTile, roadTileGrid } from '../../src/world/far-view';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const t = world.terrain;

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
/** A color as the road pictures hold it: linear light (0–255), times the coverage `alpha` (0–255). */
const premultiplied = (c: number, alpha: number) => rgb(c).map((v) => Math.pow(v / 255, 2.2) * alpha);

describe('far roads', () => {
  const grid = roadTileGrid(t);
  const tiles = new Map<number, Uint8Array>();
  const tile = (i: number, j: number) => {
    let data = tiles.get(j * 64 + i);
    if (!data) tiles.set(j * 64 + i, (data = paintRoadTile(world, grid, i, j)));
    return data!;
  };
  /** The picture at (x, z), blended from the four nearest texels as the GPU does: [r, g, b, a] 0–255. */
  const sample = (x: number, z: number) => {
    const fx = (x - grid.x0) / FAR.texel - 0.5,
      fz = (z - grid.z0) / FAR.texel - 0.5;
    const out = [0, 0, 0, 0];
    for (const [dx, dz] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const tx = Math.floor(fx) + dx,
        tz = Math.floor(fz) + dz;
      const w = (dx ? fx - Math.floor(fx) : 1 - (fx - Math.floor(fx))) * (dz ? fz - Math.floor(fz) : 1 - (fz - Math.floor(fz)));
      const i = Math.floor(tx / FAR.tileTexels),
        j = Math.floor(tz / FAR.tileTexels);
      const data = tile(i, j);
      const o = ((tz - j * FAR.tileTexels) * FAR.tileTexels + (tx - i * FAR.tileTexels)) * 4;
      for (let k = 0; k < 4; k++) out[k] += data[o + k] * w;
    }
    return out;
  };
  const middle = (name: string, pick: (e: (typeof world.edges)[number]) => boolean = () => true) => {
    const e = world.edges.filter((e) => e.name === name && pick(e)).reduce((a, b) => (b.length > a.length ? b : a));
    const half = e.length / 2;
    let i = 1;
    while (e.lengths[i] < half) i++;
    const k = (half - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1]);
    const a = e.points[i - 1],
      b = e.points[i];
    return { edge: e, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };

  it('covers the whole map in tiles of at most 2048 texels, 5 m each', () => {
    expect(FAR.texel).toBe(5);
    expect(FAR.tileTexels).toBeLessThanOrEqual(2048);
    expect(grid.x0).toBeLessThanOrEqual(t.minX);
    expect(grid.z0).toBeLessThanOrEqual(t.minZ);
    expect(grid.x0 + grid.across * FAR.tileTexels * FAR.texel).toBeGreaterThanOrEqual(t.maxX);
    expect(grid.z0 + grid.down * FAR.tileTexels * FAR.texel).toBeGreaterThanOrEqual(t.maxZ);
    expect(tile(0, 0)).toHaveLength(FAR.tileTexels * FAR.tileTexels * 4);
  });

  it('paints the runway and the streets in their own colors, and leaves the rest of the ground clear', () => {
    const runway = middle('Runway 15/33');
    const r = sample(runway.x, runway.z);
    expect(r[3]).toBeGreaterThan(250);
    r.slice(0, 3).forEach((v, k) => expect(Math.abs(v - premultiplied(roadColor(runway.edge), r[3])[k])).toBeLessThan(1.5));

    const street = middle('Throckmorton Avenue', (e) => !e.deck && e.kind === Kind.Residential);
    const s = sample(street.x, street.z);
    expect(s[3] / 255).toBeGreaterThan(0.5);
    // Asphalt, in proportion to how much of the texel the street covers.
    const ax = Math.round((street.x - grid.x0) / FAR.texel - 0.5),
      az = Math.round((street.z - grid.z0) / FAR.texel - 0.5);
    const data = tile(Math.floor(ax / FAR.tileTexels), Math.floor(az / FAR.tileTexels));
    const o = ((az % FAR.tileTexels) * FAR.tileTexels + (ax % FAR.tileTexels)) * 4;
    expect(data[o + 3]).toBeGreaterThan(0);
    premultiplied(roadColor(street.edge), data[o + 3]).forEach((v, k) => expect(Math.abs(data[o + k] - v)).toBeLessThanOrEqual(0.5));

    // A bridge over the water isn't painted on the bay floor under it.
    // (The longest one whose middle is over water: some bridges span dry hollows.)
    const bridge = world.edges
      .filter((e) => e.deck && !e.unpaved)
      .filter((e) => {
        const mid = middle(e.name, (o) => o === e);
        return t.heightAt(mid.x, mid.z) < 0;
      })
      .reduce((a, b) => (b.length > a.length ? b : a));
    const m = middle(bridge.name, (e) => e === bridge);
    expect(t.heightAt(m.x, m.z)).toBeLessThan(0);
    expect(sample(m.x, m.z)[3]).toBe(0);

    // Ground 100 m from any road is clear.
    let clear = 0;
    for (let k = 0; k < 400 && clear < 40; k++) {
      const x = t.minX + ((k * 7919) % 1000) / 1000 * (t.maxX - t.minX),
        z = t.minZ + ((k * 104729) % 997) / 997 * (t.maxZ - t.minZ);
      if (t.heightAt(x, z) < 1) continue;
      let near = Infinity;
      for (const e of world.edges)
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1],
            b = e.points[i];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const q = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          near = Math.min(near, Math.hypot(a.x + dx * q - x, a.z + dz * q - z));
        }
      if (near < 100) continue;
      expect(sample(x, z)[3], `${x}, ${z}`).toBe(0);
      clear++;
    }
    expect(clear).toBeGreaterThan(10);
  }, 120_000);
});

describe('far buildings', () => {
  it('puts every building in exactly one block, and a block is exactly its buildings', () => {
    const blocks = farBlocks(t, FAR.buildingBlock);
    const seen = new Uint8Array(world.buildings.length);
    for (const b of blocks) for (const i of b.buildings(world)) seen[i]++;
    expect(seen.every((n) => n === 1)).toBe(true);
    const block = blocks.map((b) => ({ b, list: b.buildings(world) })).find((x) => x.list.length > 200)!;
    const { mesh } = farBuildingMesh(world, block.list);
    const own = new MeshData();
    for (const i of block.list) addBuilding(own, world.buildings[i], i, new LitWindows(), new LitWindows());
    expect(mesh.triangleCount).toBe(own.triangleCount);
    expect(Array.from(mesh.positions)).toEqual(Array.from(own.positions));
  });
});

describe('far trees', () => {
  it("draws each kind as three upward-facing triangles, as tall and wide as its far crown, in the crown's color", () => {
    for (const kind of treeKinds) {
      if (kind === 'bush') {
        expect(treePyramidModel(kind)).toBeNull();
        continue;
      }
      const m = treePyramidModel(kind)!;
      expect(m.triangleCount, kind).toBe(3);
      for (let i = 1; i < m.normals.length; i += 3) expect(m.normals[i]).toBeGreaterThan(0);
      const { min, max } = treeFarModel(kind, 0).bounds();
      const p = m.bounds();
      expect(p.max[1]).toBeCloseTo(max[1], 3);
      // The base's corners stand on the crown's radius.
      const crown = (max[0] - min[0] + max[2] - min[2]) / 4;
      for (let v = 0; v < m.vertexCount; v++) {
        const [x, y, z] = [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]];
        if (y < max[1] - 1e-6) expect(Math.hypot(x, z)).toBeCloseTo(crown, 3);
        expect([...m.colors.slice(v * 4, v * 4 + 3)]).toEqual(rgb(farGreen(kind)));
      }
    }
  });

  it('sketches every scanned tree in a block, without filling the forest cache', () => {
    const forest = new Forest(world);
    const s = world.trees!;
    // A wooded block: the one with the most scanned trees.
    const blocks = farBlocks(t, FAR.treeBlock);
    const counts = blocks.map((b) => {
      let n = 0;
      for (let i = 0; i < s.count; i++) if (s.x[i] >= b.x0 && s.x[i] < b.x0 + b.size && s.z[i] >= b.z0 && s.z[i] < b.z0 + b.size) n++;
      return n;
    });
    const k = counts.indexOf(Math.max(...counts));
    const b = blocks[k];
    const before = forest.cachedCells;
    let scanned = 0,
      all = 0;
    forest.sketch(b.x0, b.z0, b.x0 + b.size, b.z0 + b.size, (tree) => {
      all++;
      if (tree.scanned) scanned++;
      expect(tree.kind).not.toBe('bush');
      expect(tree.height).toBeGreaterThan(0);
      expect(tree.radius).toBeGreaterThan(0);
    });
    expect(scanned).toBe(counts[k] - countBushes(b));
    expect(all).toBeGreaterThanOrEqual(scanned);
    expect(forest.cachedCells).toBe(before);

    function countBushes(block: { x0: number; z0: number; size: number }) {
      let n = 0;
      for (let i = 0; i < s.count; i++)
        if (s.kinds[s.kind[i]] === 'bush' && s.x[i] >= block.x0 && s.x[i] < block.x0 + block.size && s.z[i] >= block.z0 && s.z[i] < block.z0 + block.size) n++;
      return n;
    }
  }, 120_000);
});

describe('far blocks', () => {
  it('cover the whole map and are built nearest the camera first', () => {
    for (const chunks of [FAR.buildingBlock, FAR.treeBlock]) {
      const blocks = farBlocks(t, chunks);
      const size = blocks[0].size;
      expect(size).toBe(chunks * 64 * t.cell);
      for (const [x, z] of [
        [t.minX, t.minZ],
        [t.maxX, t.maxZ],
        [t.minX, t.maxZ],
        [0, 0],
      ])
        expect(blocks.filter((b) => x >= b.x0 && x <= b.x0 + b.size && z >= b.z0 && z <= b.z0 + b.size).length).toBeGreaterThan(0);
      const camera = { x: -2000, z: 1500 };
      const order = nearestFirst(blocks, camera);
      const d = order.map((b) => Math.hypot(Math.max(b.x0 - camera.x, 0, camera.x - b.x0 - b.size), Math.max(b.z0 - camera.z, 0, camera.z - b.z0 - b.size)));
      for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThanOrEqual(d[i - 1]);
    }
  });
});
