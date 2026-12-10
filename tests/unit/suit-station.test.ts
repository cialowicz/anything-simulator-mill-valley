// The Suit Station in Vindicators Viewtower's lobby (specs/56-suit-station.md#acceptance-checks):
// where it stands, its solid console, and E on its pad.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import { heroHQFloor, heroHQLiftDoor, heroHQRules as r, heroHQSolid, heroHQSuitStation } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const station = heroHQSuitStation();

function game(at: { x: number; z: number }) {
  const layout: Layout = {
    start: { x: T.x + at.x, z: T.z + at.z, yaw: 0 },
    vehicles: [],
    yours: '',
    onRunway: () => false,
    bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 },
    places: [],
  };
  const g = new Simulation(world, layout);
  g.resume();
  g.placeWalker({ x: T.x + at.x, z: T.z + at.z, y: T.plaza });
  return g;
}

/** How far point p is from the segment a–b. */
function fromSegment(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
}

describe('the Suit Station', () => {
  it('stands on the lobby floor, clear of the walk to the elevator, the Mt. Tam model and the hero cases', () => {
    expect(station.y).toBe(0);
    for (const [dx, dz] of [
      [0, 0],
      [station.pad, 0],
      [-station.pad, 0],
      [0, station.pad],
      [0, -station.pad],
    ])
      expect(heroHQFloor(station.x + dx, station.z + dz, 1)!.floor.name).toBe('lobby');
    // The front doors' middle, and the spot before the elevator's lobby doors.
    const doors = { x: r.podium.x[0], z: (r.podium.door.z[0] + r.podium.door.z[1]) / 2 };
    const lift = heroHQLiftDoor(1.5, -1).stand;
    expect(fromSegment(station, doors, lift)).toBeGreaterThan(station.pad + 3);
    expect(Math.hypot(station.x + 38, station.z - 5)).toBeGreaterThan(station.pad + 3.6 + 3);
    // The pad is clear to walk on; the hero cases stand behind the console.
    // (A person 0.3 m round stands anywhere on it, up to its rim.)
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) expect(heroHQSolid(station.x + Math.cos(a) * (station.pad - 0.3), station.z + Math.sin(a) * (station.pad - 0.3), 0.3, 0.2, 1.7)).toBeNull();
  });

  it('has a solid console on the pad’s north side', () => {
    const hit = heroHQSolid(station.x, station.console.z - 0.1, 0.3, 0.2, 1.7);
    expect(hit).not.toBeNull();
  });

  it('offers to suit you up on its pad, and not 3 m away', () => {
    const g = game(station);
    expect(g.eAction()).toEqual({ kind: 'suits' });
    let opened = 0;
    g.onSuitStation = () => opened++;
    g.interact();
    expect(opened).toBe(1);
    const away = game({ x: station.x, z: station.z + 3 });
    expect(away.eAction()?.kind).not.toBe('suits');
  });
});
