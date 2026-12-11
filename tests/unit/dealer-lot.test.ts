// Porsche Marin's lot (specs/28-parked-cars.md#the-dealers-lot).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { garageSpots } from '../../src/gameplay/garage';
import { dealerLotRules } from '../../src/gameplay/dealer-lot';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);
const lot = layout.vehicles.filter((v) => v.id.startsWith('dealer-'));
const dealer = world.pois.find((p) => p.name === dealerLotRules.dealer)!;

describe("Porsche Marin's lot", () => {
  it('has nine sports cars and three RS Trons, each in its own paint', () => {
    expect(dealer).toBeTruthy();
    expect(lot.filter((v) => v.model === 'sport')).toHaveLength(9);
    expect(lot.filter((v) => v.model === 'rstron')).toHaveLength(3);
    expect(lot).toHaveLength(12);
    for (const model of ['sport', 'rstron']) {
      const paints = lot.filter((v) => v.model === model).map((v) => v.paint);
      expect(new Set(paints).size).toBe(paints.length);
    }
  });

  it('parks them in the two rows by the dealer, nosed out', () => {
    for (const v of lot) {
      expect(Math.hypot(v.x - dealer.x, v.z - dealer.z)).toBeLessThan(50);
      const row = dealerLotRules.rows.find((r) => Math.abs(r.x - v.x) < 0.01)!;
      expect(row, v.id).toBeTruthy();
      expect(v.z).toBeGreaterThanOrEqual(row.z0);
      expect(v.z).toBeLessThanOrEqual(row.z1);
      // Forward is (−sin yaw, −cos yaw): along x, the row's way.
      expect(-Math.sin(v.yaw)).toBeCloseTo(row.face, 6);
    }
    // Both rows have cars.
    for (const r of dealerLotRules.rows) expect(lot.some((v) => v.x === r.x)).toBe(true);
  });

  it('keeps every car off roads, buildings, trunks and bushes, on level ground, and clear of the others', () => {
    const pads = garageSpots(world);
    for (const v of lot) {
      const spec = specs[v.model] as CarSpec;
      const y = world.terrain.heightAt(v.x, v.z);
      expect(y).toBeGreaterThan(world.waterLevel + 0.5);
      for (const a of [-1, -0.5, 0, 0.5, 1])
        for (const b of [-1, 0, 1]) {
          const x = v.x + a * (spec.length / 2),
            z = v.z + b * (spec.width / 2);
          expect(world.roadAt(x, z), v.id).toBeFalsy();
          expect(world.buildingNear(x, z, 0.2), v.id).toBeFalsy();
          expect(Math.abs(world.terrain.heightAt(x, z) - y)).toBeLessThan(0.4);
        }
      expect(forest.clutter(v.x, v.z, spec.length / 2), v.id).toBe(false);
      for (const p of pads) expect(Math.hypot(p.x - v.x, p.z - v.z)).toBeGreaterThanOrEqual(dealerLotRules.pad);
      for (const o of layout.vehicles) {
        if (o === v) continue;
        const theirs = specs[o.model] as CarSpec;
        // Side by side in a row, or apart from everything else.
        const apart = o.x === v.x ? Math.abs(o.z - v.z) - (spec.width + theirs.width) / 2 : Math.hypot(o.x - v.x, o.z - v.z) - 4;
        expect(apart, `${v.id} and ${o.id}`).toBeGreaterThan(0.5);
      }
      // A clear run off the lot.
      const face = -Math.sin(v.yaw);
      for (let s = 0.5; s <= dealerLotRules.run; s += 0.5) {
        const x = v.x + face * (spec.length / 2 + s);
        expect(world.buildingNear(x, v.z, 0.2)).toBeFalsy();
        expect(forest.clutter(x, v.z, 0.3)).toBe(false);
      }
    }
  });

  it('is the same every time', () => {
    expect(millValleyLayout(world, forest).vehicles.filter((v) => v.id.startsWith('dealer-'))).toEqual(lot);
  });
});
