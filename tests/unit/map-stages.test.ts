import { mkdtempSync, rmSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript build script
import { readStage, ringKey, stageKey, writeStage } from '../../scripts/map-stages.mjs';
// @ts-expect-error plain JavaScript build script
import { cellOf, lidarShift, nodeBox } from '../../scripts/lidar.mjs';
// @ts-expect-error plain JavaScript build script
import { project } from '../../scripts/map-area.mjs';

// specs/03-mill-valley-map.md#rebuilding-quickly
describe("the map build's cached stages", () => {
  const root = mkdtempSync(join(tmpdir(), 'map-stages-'));
  const dir = pathToFileURL(`${root}/`);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('reads a stage back exactly as it was written, under the same key only', async () => {
    const heights = Float32Array.from([1.5, -2.25, 1e9, -Infinity]);
    const points = Float64Array.from([1234.567891234, -0.1, 7]);
    const scanned = Uint8Array.from([0, 1, 255]);
    const key = stageKey('tiles', { minX: -100, cols: 4 });
    await writeStage(dir, 'test', key, { rings: { a: [0, 1, 2] } }, { heights, points, scanned });
    const back = await readStage(dir, 'test', key);
    expect(back.meta).toEqual({ rings: { a: [0, 1, 2] } });
    expect(back.arrays.heights).toBeInstanceOf(Float32Array);
    expect([...back.arrays.heights]).toEqual([...heights]);
    expect([...back.arrays.points]).toEqual([...points]);
    expect([...back.arrays.scanned]).toEqual([...scanned]);
    // Anything it depends on changing misses.
    expect(await readStage(dir, 'test', stageKey('tiles', { minX: -100, cols: 5 }))).toBeNull();
    expect(await readStage(dir, 'other', key)).toBeNull();
  });

  it("ignores a stage whose arrays don't match what its JSON says", async () => {
    const key = stageKey('cut short');
    await writeStage(dir, 'short', key, {}, { a: new Float32Array(10) });
    truncateSync(join(root, 'short.a.bin'), 20);
    expect(await readStage(dir, 'short', key)).toBeNull();
  });

  it('keys tell apart strings that run together and numbers written as strings', () => {
    expect(stageKey('ab', 'c')).not.toBe(stageKey('a', 'bc'));
    expect(stageKey('1')).not.toBe(stageKey(1));
    expect(stageKey('x', [1, 2])).toBe(stageKey('x', [1, 2]));
  });

  it("keys a footprint by its exact corners: moved a millimeter, it's another", () => {
    const ring = [
      { x: 10.25, z: -3.5 },
      { x: 20, z: -3.5 },
      { x: 20, z: 8 },
    ];
    expect(ringKey(ring)).toBe(ringKey(ring.map((p) => ({ ...p }))));
    expect(ringKey([{ x: 10.251, z: -3.5 }, ...ring.slice(1)])).not.toBe(ringKey(ring));
    expect(ringKey(ring.slice(0, 2))).not.toBe(ringKey(ring));
  });

  it("gives each LiDAR node the ground it covers, so a rebuild can decode just the nodes it's missing", () => {
    // Mill Valley's Lytton Square: the depth-8 node holding it covers it, by about 420 m.
    const lat = 37.9061,
      lon = -122.5449;
    const cell = cellOf(lat, lon, 8);
    const box = nodeBox(`8-${cell.x}-${cell.y}-0`);
    const p = project(lat, lon);
    const x = p.x + lidarShift.x,
      z = p.z + lidarShift.z;
    expect(x).toBeGreaterThan(box.minX);
    expect(x).toBeLessThan(box.maxX);
    expect(z).toBeGreaterThan(box.minZ);
    expect(z).toBeLessThan(box.maxZ);
    expect(box.maxX - box.minX).toBeGreaterThan(350);
    expect(box.maxX - box.minX).toBeLessThan(500);
    // Its parent covers it, and its four children (in x and y) tile it.
    const parent = nodeBox(`7-${cell.x >> 1}-${cell.y >> 1}-0`);
    expect(parent.minX).toBeLessThanOrEqual(box.minX);
    expect(parent.maxZ).toBeGreaterThanOrEqual(box.maxZ);
    const kids = [0, 1, 2, 3].map((i) => nodeBox(`9-${cell.x * 2 + (i & 1)}-${cell.y * 2 + (i >> 1)}-0`));
    expect(Math.min(...kids.map((k) => k.minX))).toBeCloseTo(box.minX, 3);
    expect(Math.max(...kids.map((k) => k.maxZ))).toBeCloseTo(box.maxZ, 3);
  });
});
