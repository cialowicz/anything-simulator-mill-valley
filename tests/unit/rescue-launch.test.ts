// The rescue launch on the real map (specs/57-rescues.md#the-rescue-launch): the launcher aims
// for the rescue's landing spot; the parachute never opens by itself; Mr. Hangreen stomps down;
// Steelsuit and the Billionaire take over; with no rescue it still goes to the meadow.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { heroHQLaunchSpot, heroHQRules as r } from '../../src/world/hero-hq-site';
import { dropPoint, rescueArcRules as A } from '../../src/gameplay/rescue-arc';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { rescueById, type RescueId } from '../../src/gameplay/rescues';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const dt = 1 / 60;
const spot = heroHQLaunchSpot();
const spotAt = { x: T.x + spot.x, z: T.z + spot.z, y: T.plaza + r.launch };
const sites = rescueSites(world);

function game(hero: HeroId | null, aim: { x: number; y: number; z: number; name: string } | null) {
  const layout: Layout = { start: { x: spotAt.x, z: spotAt.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  g.placeWalker(spotAt);
  g.launchAim = () => aim;
  return g;
}

function run(g: Simulation, seconds: number, done: () => boolean = () => false, keys: string[] = []) {
  for (let t = 0; t < seconds && !done(); t += dt) g.step(dt, new Set(keys));
}

// All but those just down the road, which you drive to (specs/57-rescues.md#the-rescue-launch).
const landings = Object.entries(sites)
  .filter(([id]) => !rescueById.get(id as RescueId)?.drive)
  .map(([id, s]) => [id, s] as const);

describe('the rescue launch', () => {
  it.each(landings)('to %s: hands off, it reaches the drop point in 20 s + 2 s a km, clear of the tower and the ground', (_, site) => {
    const aim = { ...site.landing, name: site.name };
    const g = game('webshot', aim);
    expect(g.eAction()).toMatchObject({ kind: 'launch' });
    g.interact();
    expect(g.walker.launch).toBeTruthy();
    const drop = dropPoint(spotAt, aim);
    const km = Math.hypot(drop.x - spotAt.x, drop.z - spotAt.z) / 1000;
    let t = 0,
      nearTower = Infinity;
    while (g.walker.launch && t < 120) {
      g.step(dt, new Set());
      t += dt;
      const w = g.walker;
      // Clear of the tower, its legs and decks: nothing solid within 25 m while still near it,
      // from 45 m off the spot (the platform itself is under you at the start), as the usual launch.
      const off = Math.hypot(w.x - spotAt.x, w.y - spotAt.y, w.z - spotAt.z);
      if (off > 45 && Math.hypot(w.x - T.x, w.z - T.z) < 700) {
        if (world.solid(w.x, w.z, 25, w.y - 25, w.y + 25)) nearTower = 0;
        for (const [dx, dz] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25]]) {
          const top = world.ground(w.x + dx, w.z + dz, w.y + 25).y;
          if (top > T.plaza + 100 && Math.abs(top - w.y) <= 25) nearTower = 0;
        }
      }
      // Well over the ground all the way.
      if (g.walker.launch) expect(w.y - world.ground(w.x, w.z, 1e4).y).toBeGreaterThan(50);
    }
    expect(nearTower).toBe(Infinity);
    expect(Math.abs(t - (A.base + A.perKm * km))).toBeLessThan(3);
    const w = g.walker;
    expect(Math.hypot(w.x - drop.x, w.y - drop.y, w.z - drop.z)).toBeLessThan(60);
    expect(Math.hypot(w.fall!.vx, w.vy, w.fall!.vz)).toBeGreaterThan(A.drop.speed - 5);
    expect(Math.hypot(w.fall!.vx, w.vy, w.fall!.vz)).toBeLessThan(A.drop.speed + 5);
    // The parachute is on but shut, and it doesn't open by itself.
    expect(w.fall!.opened).toBe(false);
    run(g, 3);
    expect(g.walker.fall?.opened).toBe(false);
    expect(g.eAction()).toMatchObject({ kind: 'chute' });
    g.interact();
    expect(g.walker.fall?.opened).toBe(true);
  });

  it('left shut, the parachute lets you land hard: knocked out, then up again', () => {
    const site = sites.quake;
    const g = game('wolfclaw', { ...site.landing, name: site.name });
    g.interact();
    run(g, 200, () => !g.walker.launch && !g.walker.fall);
    expect(g.walker.fall).toBeFalsy();
    expect(g.helpless).toBe(true);
    run(g, 30, () => !g.helpless);
    expect(g.helpless).toBe(false);
  });

  it('opened, the canopy flies itself to the landing spot', () => {
    const site = sites.quake;
    const g = game('eyeblast', { ...site.landing, name: site.name });
    g.interact();
    run(g, 200, () => !g.walker.launch);
    g.interact();
    run(g, 200, () => !g.walker.fall);
    expect(g.helpless).toBe(false);
    expect(Math.hypot(g.walker.x - site.landing.x, g.walker.z - site.landing.z)).toBeLessThan(60);
  });

  it('carries Mr. Hangreen all the way down into his biggest stomp, unhurt, with no parachute', () => {
    const site = sites.quake;
    const g = game('hangreen', { ...site.landing, name: site.name });
    g.interact();
    const health = g.health;
    const pounds = g.poundCount;
    // No parachute to open.
    run(g, 5);
    expect(g.eAction()).toBeNull();
    run(g, 200, () => !g.walker.launch && !g.walker.airborne);
    expect(g.walker.fall).toBeFalsy();
    expect(g.health).toBe(health);
    expect(g.helpless).toBe(false);
    expect(g.poundCount).toBe(pounds + 1);
    expect(g.pounds.at(-1)!.radius).toBe(10);
    expect(Math.hypot(g.walker.x - site.landing.x, g.walker.z - site.landing.z)).toBeLessThan(5);
  });

  it('lets Steelsuit fly off the arc with Space, and hovers him at the drop point if he doesn’t', () => {
    const site = sites.capsized;
    const g = game('steelsuit', { ...site.landing, name: site.name });
    g.interact();
    run(g, 4);
    expect(g.eAction()).toBeNull();
    g.step(dt, new Set(['Space']));
    expect(g.walker.launch).toBeFalsy();
    expect(g.walker.flight).toBeTruthy();
    const h = game('steelsuit', { ...site.landing, name: site.name });
    h.interact();
    run(h, 200, () => !h.walker.launch);
    expect(h.walker.flight).toBeTruthy();
    run(h, 3);
    expect(Math.hypot(h.walker.flight!.velocity.x, h.walker.flight!.velocity.y, h.walker.flight!.velocity.z)).toBeLessThan(2);
  });

  it('opens the Billionaire’s glide at the drop point if he hasn’t already', () => {
    const site = sites.quake;
    const g = game('billionaire', { ...site.landing, name: site.name });
    g.interact();
    run(g, 200, () => !g.walker.launch);
    expect(g.walker.glide).toBeTruthy();
  });

  it('with no rescue under way, still heads for the meadow, its parachute opening by itself', () => {
    const g = game(null, null);
    g.interact();
    expect(g.walker.launch).toBeTruthy();
    run(g, 60, () => !g.walker.launch);
    expect(g.walker.fall?.opened).toBe(true);
  });
});
