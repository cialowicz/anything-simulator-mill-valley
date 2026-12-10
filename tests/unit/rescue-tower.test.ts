// Out of the tower to a rescue (specs/57-rescues.md#nova-and-the-rescue-board): Go has Nova send
// you to the elevator, and until you're off the tower the objective walks you there: the elevator
// to 2 · Launch Platform, then the launcher (or down to the lobby and the garage, to drive).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import { Rescues } from '../../src/gameplay/rescue-runner';
import { rescueSites, type RescueSites } from '../../src/gameplay/rescue-sites';
import { heroHQLaunchSpot, heroHQLiftDoor, heroHQMissionRoom, heroHQRules as r, heroHQStops } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
let sites: RescueSites | null = null;

function game(hero: 'steelsuit' | 'hangreen') {
  const layout: Layout = { start: { x: T.x, z: T.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  const room = heroHQMissionRoom();
  g.placeWalker({ x: T.x + room.nova.x + 1.5, z: T.z + room.nova.z, y: T.plaza + r.observation });
  const rescues = new Rescues(undefined, () => (sites ??= rescueSites(world)));
  return { g, rescues };
}

const door = (stop: number) => {
  const d = heroHQLiftDoor(1.5, heroHQStops[stop].faces);
  return { x: T.x + d.x, z: T.z + d.z };
};
const near = (t: { x: number; z: number }, p: { x: number; z: number }) => Math.hypot(t.x - p.x, t.z - p.z);
const platform = heroHQStops.findIndex((s) => s.name === 'Launch Platform');

describe('out of the tower to a rescue', () => {
  it('Go has Nova send you to the elevator, for 2 · Launch Platform', () => {
    const { g, rescues } = game('steelsuit');
    expect(rescues.start('capsized', g)).toBe(true);
    expect(g.notice).toMatch(/^Nova: /);
    expect(g.notice).toContain('elevator');
    expect(g.notice).toContain(`${platform + 1} · Launch Platform`);
  });

  it('the objective walks you to the elevator from the Mission Room, then to the launcher on the platform', () => {
    const { g, rescues } = game('steelsuit');
    rescues.start('capsized', g);
    const up = rescues.objective(g)!;
    expect(up.text).toContain(`elevator to ${platform + 1} · Launch Platform`);
    expect(near(up.target, door(heroHQStops.findIndex((s) => s.y === r.observation)))).toBeLessThan(1);
    // From the lobby, too.
    g.placeWalker({ ...door(0), y: T.plaza });
    expect(rescues.objective(g)!.text).toContain('elevator to 2');
    // On the platform: the launcher.
    const spot = heroHQLaunchSpot();
    g.placeWalker({ x: T.x + spot.x + 6, z: T.z + spot.z, y: T.plaza + r.launch });
    const go = rescues.objective(g)!;
    expect(go.text).toContain('to the launcher');
    expect(near(go.target, { x: T.x + spot.x, z: T.z + spot.z })).toBeLessThan(1);
    // Off the tower, it's the scene again.
    g.placeWalker({ x: T.x + 400, z: T.z, y: world.terrain.heightAt(T.x + 400, T.z) });
    expect(rescues.objective(g)!.text).toContain('get there');
  });

  it('to drive, Nova and the objective send you down to the lobby and the garage instead', () => {
    const { g, rescues } = game('hangreen');
    expect(rescues.start('trees', g)).toBe(true);
    expect(g.notice).toContain('1 · Grand Lobby');
    expect(g.notice).toContain('garage');
    expect(rescues.objective(g)!.text).toContain('elevator to 1 · Grand Lobby');
    g.placeWalker({ ...door(0), y: T.plaza });
    expect(rescues.objective(g)!.text).not.toContain('elevator');
  });

  it('marks the launch platform on the elevator’s floor panel while a launch rescue is on', () => {
    const { g, rescues } = game('steelsuit');
    expect(rescues.liftMark()).toBeNull();
    rescues.start('capsized', g);
    expect(rescues.liftMark()).toBe(platform);
    rescues.quit(g);
    expect(rescues.liftMark()).toBeNull();
    const h = game('hangreen');
    h.rescues.start('trees', h.g);
    expect(h.rescues.liftMark()).toBe(0);
  });
});
