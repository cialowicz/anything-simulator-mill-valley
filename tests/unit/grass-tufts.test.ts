// Where grass tufts grow (specs/35-graphics.md#grass-tufts), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TuftField, tuftModel, tuftRules, tuftStride } from '../../src/world/grass-tufts';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const size = tuftRules.cell * tuftRules.patch;
const none = { pitches: [], playgrounds: [] };

/** The tufts in the patches within `reach` of a spot. */
function around(field: TuftField, x: number, z: number, reach = 25) {
  const out: number[][] = [];
  for (let px = Math.floor((x - reach) / size); px <= Math.floor((x + reach) / size); px++)
    for (let pz = Math.floor((z - reach) / size); pz <= Math.floor((z + reach) / size); pz++) {
      const p = field.patch(px, pz);
      for (let k = 0; k < p.length; k += tuftStride) out.push([...p.slice(k, k + tuftStride)]);
    }
  return out;
}

describe('grass tufts', () => {
  const street = world.edges.find((e) => e.kind === Kind.Residential && !e.deck && e.length > 80 && Math.hypot(e.points[0].x, e.points[0].z) < 1200)!;
  const spot = world.along(street, street.length / 2);

  it('grow along a street in town, on the ground, off the road and out of the houses', () => {
    const tufts = around(new TuftField(world, none), spot.x, spot.z);
    expect(tufts.length).toBeGreaterThan(300);
    for (const [x, y, z, , h, , ny, , r, g, b] of tufts) {
      expect(world.roadAt(x, z)).toBeUndefined();
      expect(world.buildingNear(x, z, 0)).toBe(false);
      expect(Math.abs(y - world.terrain.heightAt(x, z))).toBeLessThan(0.02);
      expect(h).toBeGreaterThanOrEqual(tuftRules.lawn[0] - 1e-6);
      expect(h).toBeLessThanOrEqual(tuftRules.wild[1] + 1e-6);
      expect(ny).toBeGreaterThanOrEqual(tuftRules.steep);
      // The color of grass, green or gold, never gray or blue.
      expect(g, [r, g, b].join()).toBeGreaterThan(b);
      expect(Math.max(r, g, b)).toBeLessThanOrEqual(1);
    }
  });

  it('come out the same each time, and turn with the season', () => {
    const field = new TuftField(world, none);
    const summer = around(field, spot.x, spot.z, 5);
    expect(around(new TuftField(world, none), spot.x, spot.z, 5)).toEqual(summer);
    field.setSeason('autumn');
    expect(around(field, spot.x, spot.z, 5)).not.toEqual(summer);
  });

  it('leave pitches and playgrounds bare', () => {
    const ring = [
      { x: spot.x - 60, z: spot.z - 60 },
      { x: spot.x + 60, z: spot.z - 60 },
      { x: spot.x + 60, z: spot.z + 60 },
      { x: spot.x - 60, z: spot.z + 60 },
    ];
    expect(around(new TuftField(world, { pitches: [{ sport: 'soccer', ring, rect: null as never }], playgrounds: [] }), spot.x, spot.z)).toEqual([]);
  });

  it('are a few blades, lit as the ground', () => {
    const m = tuftModel();
    expect(m.vertexCount / 3).toBeLessThanOrEqual(12);
    for (let v = 0; v < m.vertexCount; v++) {
      expect(m.normals.slice(v * 3, v * 3 + 3)).toEqual([0, 1, 0]);
      expect(m.positions[v * 3 + 1]).toBeLessThanOrEqual(1);
    }
  });
});
