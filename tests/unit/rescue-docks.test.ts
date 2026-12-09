// The rescues at marinas use the dock the game draws (specs/57-rescues.md#the-rescues): the
// sailors in Capsized in the Bay are carried to it, and the sea lions in Tangled at the Marina lie
// on it. The game lays out its docks before the rescues' sites are worked out, and a dock laid out
// again then (with the first ones solid) comes out somewhere else.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);

describe('the marina rescues’ docks', () => {
  it('are the docks the game draws, once it has laid them out', () => {
    millValleyLayout(world);
    const sites = rescueSites(world);
    const drawn = (d: { a: { x: number; z: number }; b: { x: number; z: number } }) => world.docks.some((q) => Math.hypot(q.a.x - d.a.x, q.a.z - d.a.z) < 0.01 && Math.hypot(q.b.x - d.b.x, q.b.z - d.b.z) < 0.01);
    expect(drawn(sites.capsized.dock)).toBe(true);
    expect(drawn(sites.marina.dock)).toBe(true);
    // The sea lions on it lie along it.
    const d = sites.marina.dock;
    for (const l of sites.marina.seaLions.filter((q) => !q.wet)) {
      const len = Math.hypot(d.b.x - d.a.x, d.b.z - d.a.z);
      const across = Math.abs(((l.x - d.a.x) * -(d.b.z - d.a.z) + (l.z - d.a.z) * (d.b.x - d.a.x)) / len);
      expect(across).toBeLessThan(d.width / 2);
    }
  });
});
