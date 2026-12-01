import { gunzipSync, gzipSync } from 'node:zlib';
import { readFileSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inflate, packTerrain, terrainLayout, unpackTerrain, type TerrainLayout } from '../../src/world/map-pack';
import { loadMap, mapVersion, parseMap, type MapJson } from '../../src/world/map';

/** A small terrain file as the map build lays it out: heights, cover, then trees. */
function sample(cols: number, rows: number, treeCount: number) {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 0x7fffffff) % n;
  const layout: TerrainLayout = { cols, rows, treeOffset: cols * rows * 3, treeCount };
  const raw = new Uint8Array(layout.treeOffset + treeCount * 8);
  const view = new DataView(raw.buffer);
  // Heights all over the 16-bit range, so the differences between neighbours wrap.
  for (let i = 0; i < cols * rows; i++) view.setUint16(i * 2, random(65536), true);
  for (let i = cols * rows * 2; i < raw.length; i++) raw[i] = random(256);
  return { layout, raw };
}

describe('the packed terrain file', () => {
  it('unpacks to exactly what was packed', () => {
    for (const [cols, rows, trees] of [
      [1, 1, 0],
      [7, 5, 3],
      [64, 33, 500],
    ]) {
      const { layout, raw } = sample(cols!, rows!, trees!);
      const kept = raw.slice();
      const packed = packTerrain(raw, layout);
      expect(raw).toEqual(kept);
      expect(packed.length).toBe(raw.length);
      expect(unpackTerrain(packed, layout)).toEqual(raw);
    }
  });

  it('works on Node buffers, as the map build and the LAN server pass them', () => {
    const { layout, raw } = sample(16, 16, 10);
    const buffer = Buffer.from(raw);
    const packed = packTerrain(buffer, layout);
    expect(new Uint8Array(buffer)).toEqual(raw);
    expect(new Uint8Array(unpackTerrain(Buffer.from(packed), layout))).toEqual(raw);
  });

  it('unpacks in place, so the map is not held twice', () => {
    const { layout, raw } = sample(16, 16, 10);
    const packed = packTerrain(raw, layout);
    expect(unpackTerrain(packed, layout)).toBe(packed);
  });

  it('turns a steady slope into almost all zeros', () => {
    const cols = 50,
      rows = 40;
    const raw = new Uint8Array(cols * rows * 3);
    const view = new DataView(raw.buffer);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) view.setUint16((r * cols + c) * 2, 1000 + 3 * c + 11 * r, true);
    const packed = new DataView(packTerrain(raw, { cols, rows, treeOffset: raw.length, treeCount: 0 }).buffer);
    for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) expect(packed.getUint16((r * cols + c) * 2, true)).toBe(0);
  });

  it('rejects a file that does not fit the map', () => {
    const { layout, raw } = sample(4, 4, 2);
    expect(() => unpackTerrain(raw.slice(0, raw.length - 1), layout)).toThrow(/size/);
  });

  it('unzips into one buffer of the size the map describes, and refuses any other size', async () => {
    const raw = sample(64, 64, 100).raw;
    const zipped = new Uint8Array(gzipSync(raw));
    expect(await inflate(zipped, raw.length)).toEqual(raw);
    await expect(inflate(zipped, raw.length - 1)).rejects.toThrow(/size/);
    await expect(inflate(zipped, raw.length + 1)).rejects.toThrow(/size/);
  });

  it('is the committed map, under 25 MB and the size the map describes', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const layout = terrainLayout(json);
    expect(statSync('public/data/mill-valley.pack.bin').size).toBeLessThan(25e6);
    expect(gunzipSync(readFileSync('public/data/mill-valley.pack.bin')).length).toBe(layout.treeOffset + layout.treeCount * 8);
  });
});

describe('loading the map', () => {
  afterEach(() => void vi.unstubAllGlobals());

  const text = readFileSync('public/data/mill-valley.json');
  const packed = readFileSync('public/data/mill-valley.pack.bin');

  /** Answers as GitHub Pages does: both files compressed on the way, so the length sent is the
   * compressed one, while the body arrives as the file really is. */
  async function load(json: Uint8Array, strict = true) {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response(new Uint8Array(url.includes('.json') ? json : packed), { headers: { 'content-length': '3000000', 'content-encoding': 'gzip' } });
    });
    const totals: [number, number][] = [];
    const world = await loadMap('./', (received, total) => totals.push([received, total]), undefined, strict);
    // Asked for by the map's version, so no cache can hand this code a map from before a deploy.
    expect(asked.sort()).toEqual([`./data/mill-valley.json?v=${mapVersion}`, `./data/mill-valley.pack.bin?v=${mapVersion}`]);
    expect(totals.every(([received, total]) => total === 0 || received <= total)).toBe(true);
    return { world, totals };
  }

  it('reads the packed terrain, counting toward the sizes the build saw, whatever the server says', async () => {
    const { world, totals } = await load(text);
    const all = text.length + packed.length;
    expect(totals.every(([, total]) => total === all)).toBe(true);
    expect(totals.at(-1)).toEqual([all, all]);

    const json = JSON.parse(text.toString('utf8')) as MapJson;
    const raw = unpackTerrain(new Uint8Array(gunzipSync(packed)), terrainLayout(json));
    const expected = parseMap(json, raw.buffer as ArrayBuffer);
    for (const [x, z] of [
      [0, 0],
      [-18000, 9000],
      [4321.5, -2222.5],
    ])
      expect(world.terrain.heightAt(x!, z!)).toBe(expected.terrain.heightAt(x!, z!));
    expect(world.trees!.count).toBe(expected.trees!.count);
    expect(world.trees!.x.slice(-100)).toEqual(expected.trees!.x.slice(-100));
  }, 120_000);

  // Code and map could be mismatched after a deploy: the map's file names carry no hash, and
  // its version was never checked (finding 6.32).
  it("refuses a map that isn't the one the code was built with, saying so", async () => {
    await expect(load(Buffer.concat([text, Buffer.from('  \n')]))).rejects.toThrow(/map version/i);
  }, 120_000);

  it("in development, still loads a file that isn't the size the build saw, no longer claiming a total", async () => {
    const { world, totals } = await load(Buffer.concat([text, Buffer.from('  \n')]), false);
    expect(totals.some(([, total]) => total === 0)).toBe(true);
    expect(world.trees!.count).toBeGreaterThan(1e6);
  }, 120_000);
});
