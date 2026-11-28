import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { arenaGeometry, arenaRules } from '../../src/gameplay/arena';
import type { ArenaId } from '../../src/net/lobby';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** On dry ground, not inside a building. */
function open(p: { x: number; z: number }) {
  return world.terrain.heightAt(p.x, p.z) > world.waterLevel + 0.5 && !world.buildingNear(p.x, p.z, 0.5);
}

describe('the arenas', () => {
  for (const id of ['downtown', 'airfield', 'school'] as ArenaId[]) {
    it(`${id}: bases face each other across the middle, and every spawn is open ground inside`, () => {
      const a = arenaGeometry(world, id);
      expect(a.radius).toBe(arenaRules.radius);
      const apart = dist(a.bases.red, a.bases.blue);
      expect(apart).toBeGreaterThanOrEqual(100);
      expect(apart).toBeLessThanOrEqual(160);
      for (const base of [a.bases.red, a.bases.blue]) {
        expect(dist(base, a.center)).toBeLessThan(a.radius);
        expect(open(base)).toBe(true);
      }
      expect(a.spawns).toHaveLength(10);
      for (const s of a.spawns) {
        expect(dist(s, a.center)).toBeGreaterThanOrEqual(30);
        expect(dist(s, a.center)).toBeLessThanOrEqual(150);
        expect(open(s)).toBe(true);
      }
      for (const team of ['red', 'blue'] as const) {
        expect(a.teamSpawns[team]).toHaveLength(4);
        for (const s of a.teamSpawns[team]) {
          expect(dist(s, a.bases[team])).toBeLessThanOrEqual(25);
          expect(open(s)).toBe(true);
        }
      }
      // The same every time: the server and every device agree.
      expect(arenaGeometry(world, id)).toEqual(a);
    });
  }
});
