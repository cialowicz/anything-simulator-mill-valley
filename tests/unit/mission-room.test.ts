// The Mission Room in Vindicators Viewtower's lounge (specs/57-rescues.md#the-mission-room), on
// the real map: heroes walk in, Humans are kept out, anyone walks out; Nova at her table.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { heroHQCeiling, heroHQMissionRoom, heroHQRules as r, heroHQSolid } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const O = r.observation;
const dt = 1 / 60;
const room = heroHQMissionRoom();

function game(at: { x: number; z: number }, yaw: number, hero: HeroId | null) {
  const layout: Layout = { start: { x: T.x + at.x, z: T.z + at.z, yaw }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  g.placeWalker({ x: T.x + at.x, z: T.z + at.z, y: T.plaza + O, yaw });
  return g;
}

/** Walks forward for `seconds`. */
function walk(g: Simulation, seconds: number) {
  for (let t = 0; t < seconds; t += dt) g.step(dt, new Set(['KeyW']));
}

/** Facing from `from` toward `to` (site frame). */
const facing = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const inside = (g: Simulation) => room.inside(g.walker.x - T.x, g.walker.z - T.z);

describe('the Mission Room', () => {
  it('stands round the tower’s axis in the lounge, its door toward the elevator’s doorway', () => {
    expect(room.radius).toBeGreaterThanOrEqual(7);
    expect(room.radius).toBeLessThan(r.crown.glass - 15);
    // The door faces the elevator's core, across the lounge.
    const core = { x: (r.core.x[0] + r.core.x[1]) / 2, z: (r.core.door[0] + r.core.door[1]) / 2 };
    expect(Math.hypot(room.door.x, room.door.z)).toBeCloseTo(room.radius, 0);
    expect(room.door.toCore).toBeLessThan(18);
    expect(core.x).toBeLessThan(0);
    expect(room.inside(0, 0)).toBe(true);
    expect(room.inside(room.door.out.x, room.door.out.z)).toBe(false);
    expect(room.inside(room.door.in.x, room.door.in.z)).toBe(true);
  });

  it('has a floor, its own ceiling, and a table that’s solid', () => {
    for (const p of [room.door.in, room.nova, { x: 0, z: room.table.radius + 1 }]) {
      expect(heroHQCeiling(p.x, p.z, O + 1)).toBeCloseTo(O + room.height, 3);
      expect(heroHQSolid(p.x, p.z, 0.35, O + 0.3, O + 1.7)).toBeNull();
    }
    expect(heroHQSolid(0, 0, 0.35, O + 0.3, O + 1.7)).not.toBeNull();
  });

  it('opens for a hero walking up to it', () => {
    const g = game(room.door.out, facing(room.door.out, { x: 0, z: 0 }), 'webshot');
    walk(g, 2.5);
    expect(inside(g)).toBe(true);
    expect(world.hq!.missionDoorShut).toBe(false);
  });

  it('stays shut and solid for a Human, saying it’s for heroes', () => {
    const g = game(room.door.out, facing(room.door.out, { x: 0, z: 0 }), null);
    walk(g, 3);
    expect(inside(g)).toBe(false);
    expect(world.hq!.missionDoorShut).toBe(true);
    expect(Math.hypot(g.walker.x - T.x - room.door.x, g.walker.z - T.z - room.door.z)).toBeLessThan(1.2);
    expect(g.missionDoorNear()).toBe(true);
  });

  it('opens from inside for anyone, so nobody’s shut in', () => {
    const g = game(room.door.in, facing(room.door.in, room.door.out), null);
    walk(g, 3);
    expect(inside(g)).toBe(false);
    // Out, it shuts behind a Human.
    expect(world.hq!.missionDoorShut).toBe(true);
  });

  it('has Nova beside the table, in reach from the room’s floor', () => {
    expect(room.inside(room.nova.x, room.nova.z)).toBe(true);
    expect(Math.hypot(room.nova.x, room.nova.z)).toBeGreaterThan(room.table.radius + 0.4);
    expect(heroHQSolid(room.nova.x, room.nova.z, 0.35, O + 0.3, O + 1.7)).toBeNull();
  });
});
