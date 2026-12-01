// Festive towns (specs/48-seasons.md#festive-towns): the trees, the lights and the crowds.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkTrees, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("Lytton Square's redwoods", () => {
  const trees = world.trees!;
  const near = (x: number, z: number, r: number) => {
    const out: number[] = [];
    for (let i = 0; i < trees.count; i++) if (Math.hypot(trees.x[i] - x, trees.z[i] - z) < r) out.push(i);
    return out;
  };

  it('stand three tall in the divider, in both seasons, with no eucalyptus left there', () => {
    const divider = near(-10, 11.5, 9).filter((i) => trees.h[i] > 15);
    expect(divider.length).toBe(3);
    for (const i of divider) {
      expect(trees.kinds[trees.kind[i]]).toBe('redwood');
      expect(trees.h[i]).toBeGreaterThanOrEqual(30);
      expect(trees.h[i]).toBeLessThanOrEqual(38);
      // Their trunks stand off the road.
      expect(world.roadAt(trees.x[i], trees.z[i])).toBeUndefined();
    }
    expect(near(-10, 11.5, 9).filter((i) => trees.kinds[trees.kind[i]] === 'eucalyptus')).toEqual([]);
    expect(landmarkTrees.map((l) => l.h)).toEqual([38, 34, 30]);
  });
});
