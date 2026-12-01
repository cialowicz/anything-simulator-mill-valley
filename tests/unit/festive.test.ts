// Festive towns (specs/48-seasons.md#festive-towns): the trees, the lights and the crowds.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkTrees, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { hasHolidayLights } from '../../src/world/holiday-lights';
import { holidayShare } from '../../src/gameplay/night-lights';
import { festiveLights, festiveRules } from '../../src/gameplay/festive';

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

describe('holiday lights on houses', () => {
  const houses = world.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.type === 'house');

  it('hang on 20–30% of houses, more down in the towns than up the hills', () => {
    const lit = houses.filter(({ b, i }) => hasHolidayLights(b, i)).length / houses.length;
    expect(lit).toBeGreaterThan(0.2);
    expect(lit).toBeLessThan(0.3);
    const share = (list: typeof houses) => list.filter(({ b, i }) => hasHolidayLights(b, i)).length / list.length;
    expect(share(houses.filter(({ b }) => b.base < 40))).toBeGreaterThan(share(houses.filter(({ b }) => b.base > 200)) * 1.5);
  });

  it('come on at sunset and go off between 23:00 and 1:00, in winter only', () => {
    expect(holidayShare(18, 'summer')).toBe(0);
    expect(holidayShare(15, 'winter')).toBe(0);
    expect(holidayShare(17, 'winter')).toBe(1);
    expect(holidayShare(22.5, 'winter')).toBe(1);
    expect(holidayShare(24, 'winter')).toBeCloseTo(0.5, 6);
    expect(holidayShare(0, 'winter')).toBeCloseTo(0.5, 6);
    expect(holidayShare(1.5, 'winter')).toBe(0);
  });
});

describe('the festive trees', () => {
  it('stand by their spots on level ground, clear of roads and buildings, in winter only', () => {
    for (const t of festiveRules.trees) {
      const { x, z } = t.at;
      expect(world.roadAt(x, z), t.name).toBeUndefined();
      expect(world.buildingNear(x, z, 8), t.name).toBe(false);
      const near = world.streetNear(x, z, 4);
      expect(near, t.name).toBeUndefined();
      const h = world.terrain.heightAt(x, z);
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) expect(Math.abs(world.terrain.heightAt(x + dx, z + dz) - h), t.name).toBeLessThan(0.8);
    }
    expect(festiveLights('summer', 18)).toEqual({ trees: false, lit: false });
    expect(festiveLights('winter', 13)).toEqual({ trees: true, lit: false });
    expect(festiveLights('winter', 18)).toEqual({ trees: true, lit: true });
    expect(festiveLights('winter', 2)).toEqual({ trees: true, lit: false });
  });
});
