import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { propGround } from '../../src/world/models/props';
import { reefSpots } from '../../src/gameplay/sealife';
import { readTerrain } from './map-files';

// Reefs, kelp and the wreck lie on the bay floor (specs/20-water.md), even once the bay has
// frozen over (specs/48-seasons.md#ice): never on top of the ice.
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe('props on the bay floor', () => {
  it('stand reefs and kelp on the floor under the ice, and land props on the ground', () => {
    const t = world.terrain;
    const spots = reefSpots(world, { minX: 3000, minZ: 2000, maxX: 8000, maxZ: 6000 }, 5).slice(0, 40);
    expect(spots.length).toBeGreaterThan(10);
    world.ice = { frozen: () => true, edge: () => 500, outward: () => null, height: 0.3 };
    try {
      for (const s of spots) {
        // From above, the ice is what you'd stand on...
        expect(world.ground(s.x, s.z, 1e4).y).toBeCloseTo(world.waterLevel + 0.3, 3);
        // ...but the reef or kelp lies on the floor below it.
        expect(propGround(world, s.kind, s.x, s.z)).toBeCloseTo(t.heightAt(s.x, s.z), 3);
      }
      expect(propGround(world, 'wreck', spots[0].x, spots[0].z)).toBeLessThan(world.waterLevel - 3);
      // A prop on land stands on the ground as before.
      const land = { x: 13, z: 64 };
      expect(propGround(world, 'bench', land.x, land.z)).toBeCloseTo(world.ground(land.x, land.z, 1e4).y, 3);
    } finally {
      world.ice = null;
    }
  });
});
