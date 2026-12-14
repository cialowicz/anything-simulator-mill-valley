// No home ever burns (specs/42-jobs.md#no-home-ever-burns), checked on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { activityMap } from '../../src/gameplay/activity-map';
import { activityRules } from '../../src/gameplay/activities';
import { Fires, fireRules } from '../../src/gameplay/fires';
import { Wildfire } from '../../src/gameplay/wildfire';
import { homeRules, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type Building, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);

type Point = { x: number; z: number };
/** How far `p` is from a building's walls, by its bounds (never more than the real distance). */
const gap = (b: Building, p: Point) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
const nearest = (p: Point) => world.buildings.reduce((m, b) => Math.min(m, gap(b, p)), Infinity);

describe('no home ever burns (specs/42-jobs.md#no-home-ever-burns)', () => {
  it('keeps 30 m clear', () => {
    expect(homeRules.clear).toBe(30);
  });

  it('nothing within 30 m of any building can catch', () => {
    const near: string[] = [];
    for (const b of world.buildings)
      for (const off of [1, 12, homeRules.clear - 1])
        for (const q of [
          { x: b.minX - off, z: (b.minZ + b.maxZ) / 2 },
          { x: b.maxX + off, z: (b.minZ + b.maxZ) / 2 },
          { x: (b.minX + b.maxX) / 2, z: b.minZ - off },
          { x: (b.minX + b.maxX) / 2, z: b.maxZ + off },
        ])
          if (ground.burnable(q.x, q.z)) near.push(`${q.x.toFixed(0)},${q.z.toFixed(0)}`);
    expect(near.slice(0, 5)).toEqual([]);
  }, 60_000);

  it('a fire blown at homes, with nobody fighting it, stops short of them', () => {
    // Houses with wild ground just outside their clear strip, all over the map.
    const starts: { at: Point; wind: Point }[] = [];
    for (let i = 0; i < world.buildings.length && starts.length < 12; i += 97) {
      const b = world.buildings[i];
      const c = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
      const at = { x: b.maxX + 50, z: c.z };
      if (ground.burnable(at.x, at.z)) starts.push({ at, wind: { x: -12, z: 0 } });
    }
    expect(starts.length).toBeGreaterThan(5);
    for (const [k, { at, wind }] of starts.entries()) {
      const fires = new Fires();
      const fire = new Wildfire(fires, ground, at, k + 1, { start: 9, chance: 0.3 });
      for (let t = 0; t < 300 && !fire.done; t += 0.5) {
        fire.step(0.5, wind);
        fires.step(0.5);
      }
      expect(fire.cells().length).toBeGreaterThan(0);
      for (const c of fire.cells()) expect(nearest(c)).toBeGreaterThanOrEqual(homeRules.clear);
    }
  }, 60_000);

  it('Chief Ruiz’s brush fires keep clear too, and there are enough of them in reach', () => {
    const map = activityMap(world, millValleyLayout(world));
    const F = activityRules.fire;
    const inReach = map.brushFires.filter((q) => {
      const d = Math.hypot(q.x - map.ruiz.x, q.z - map.ruiz.z);
      return d >= F.near && d <= F.far;
    });
    expect(inReach.length).toBeGreaterThanOrEqual(6);
    for (const q of map.brushFires) {
      expect(nearest(q)).toBeGreaterThanOrEqual(homeRules.clear + fireRules.spread);
      expect(Math.hypot(q.x - q.curb.x, q.z - q.curb.z)).toBeLessThanOrEqual(31);
    }
  }, 60_000);
});
