// Phase 1's rescues played in the simulation on the real map (specs/57-rescues.md#the-rescues):
// Capsized in the Bay (Steelsuit) and Earthquake at Tam High (Mr. Hangreen), and what every
// rescue shares: getting there in time, the clock, medals, staying in the suit.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { Rescues } from '../../src/gameplay/rescue-runner';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { rescueRules } from '../../src/gameplay/rescues';
import { heroHQRules } from '../../src/world/hero-hq-site';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const dt = 1 / 60;
const sites = rescueSites(world);

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

function game(hero: HeroId | null, at: { x: number; z: number; y?: number; yaw?: number }) {
  const layout: Layout = { start: { x: at.x, z: at.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  g.placeWalker(at);
  const rescues = new Rescues(memory(), () => sites);
  g.launchAim = () => rescues.launchAim();
  g.extraAction = () => rescues.action(g);
  return { g, rescues };
}

function run(g: Simulation, rescues: Rescues, seconds: number, done: () => boolean = () => false, keys: string[] = []) {
  for (let t = 0; t < seconds && !done(); t += dt) {
    g.step(dt, new Set(keys));
    rescues.step(dt, g);
  }
}

const towerTop = { x: heroHQRules.site.x, z: heroHQRules.site.z, y: heroHQRules.site.plaza + heroHQRules.observation };
const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

describe('every rescue', () => {
  it('starts only for its own hero, and counts down the getting-there allowance from the Mission Room', () => {
    const { g, rescues } = game('webshot', towerTop);
    expect(rescues.start('capsized', g)).toBe(false);
    g.hero = 'steelsuit';
    expect(rescues.start('capsized', g)).toBe(true);
    const r = rescues.running!;
    expect(r.phase).toBe('travel');
    const d = Math.hypot(sites.capsized.center.x - towerTop.x, sites.capsized.center.z - towerTop.z);
    expect(r.travelLeft).toBeCloseTo(d / rescueRules.travel.speed + rescueRules.travel.extra, 0);
    expect(rescues.launchAim()).toMatchObject({ name: 'Capsized in the Bay', x: sites.capsized.landing.x });
  });

  it('ends, with someone else stepping in, when you don’t get there in time', () => {
    const { g, rescues } = game('steelsuit', towerTop);
    rescues.start('capsized', g);
    run(g, rescues, rescues.running!.travelLeft + 1);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.capsized).toBeUndefined();
  });

  it('ends when you change hero', () => {
    const { g, rescues } = game('hangreen', towerTop);
    rescues.start('quake', g);
    g.hero = 'webshot';
    run(g, rescues, 0.1);
    expect(rescues.running).toBeNull();
  });

  it('starts the scene’s clock once you arrive', () => {
    const { g, rescues } = game('hangreen', towerTop);
    rescues.start('quake', g);
    run(g, rescues, 1);
    expect(rescues.running!.phase).toBe('travel');
    g.placeWalker(sites.quake.landing);
    run(g, rescues, 0.1);
    expect(rescues.running!.phase).toBe('scene');
    expect(rescues.running!.left).toBeGreaterThan(rescues.running!.limit - 1);
  });
});

describe('Capsized in the Bay', () => {
  const s = sites.capsized;

  it('has the boat and three sailors 300 m out in deep water, and the dock and ambulance on dry land', () => {
    for (const p of [s.boat, ...s.sailors]) expect(world.waterLevel - world.ground(p.x, p.z, 1e4).y).toBeGreaterThan(3);
    expect(Math.hypot(s.boat.x - s.dock.b.x, s.boat.z - s.dock.b.z)).toBeCloseTo(300, 0);
    expect(world.ground(s.ambulance.x, s.ambulance.z, 1e4).y).toBeGreaterThan(world.waterLevel);
    expect(world.ground(s.landing.x, s.landing.z, 1e4).y).toBeGreaterThan(world.waterLevel);
  });

  it('lets Steelsuit pick a sailor up hovering beside them; carrying, he can’t boost or use his powers', () => {
    const { g, rescues } = game('steelsuit', towerTop);
    rescues.start('capsized', g);
    const p = s.sailors[0];
    // Hovering beside them.
    g.placeWalker({ x: p.x + 1.5, z: p.z, y: world.waterLevel + 1 }, { airborne: true, flight: { velocity: new V3(0, 0, 0), boost: false } });
    run(g, rescues, 0.5);
    expect(g.walker.flight).toBeTruthy();
    expect(rescues.running!.phase).toBe('scene');
    expect(g.eAction()).toMatchObject({ kind: 'extra', label: 'Pick up' });
    g.interact();
    expect(g.carriesSomeone).toBe(true);
    run(g, rescues, 2, () => false, ['KeyW', 'ShiftLeft']);
    expect(g.walker.flight!.boost).toBe(false);
    expect(Math.hypot(g.walker.flight!.velocity.x, g.walker.flight!.velocity.z)).toBeLessThan(15);
    const shots = g.shots.length;
    run(g, rescues, 1, () => false, ['Mouse0']);
    expect(g.shots.length).toBe(shots);
  });

  it('is won flying all three to the dock and setting them down, with a medal kept', () => {
    const { g, rescues } = game('steelsuit', { x: s.landing.x, z: s.landing.z });
    rescues.start('capsized', g);
    run(g, rescues, 0.1);
    for (let i = 0; i < 3; i++) {
      const p = s.sailors[i];
      // Hovering beside them.
      g.placeWalker({ x: p.x + 1.5, z: p.z, y: world.waterLevel + 1, yaw: face(p, s.dock.a) }, { airborne: true, flight: { velocity: new V3(0, 0, 0), boost: false } });
      run(g, rescues, 0.2, () => false, ['Space']);
      g.interact();
      expect(g.carriesSomeone).toBe(true);
      // Fly in toward the dock's shore end, then land on it.
      const to = s.dock.a;
      run(g, rescues, 60, () => Math.hypot(g.walker.x - to.x, g.walker.z - to.z) < 6, ['KeyW']);
      run(g, rescues, 8, () => !g.walker.flight, ['KeyC']);
      run(g, rescues, 0.5);
      expect(g.eAction()).toMatchObject({ kind: 'extra', label: 'Set down' });
      g.interact();
      expect(g.carriesSomeone).toBe(false);
    }
    run(g, rescues, 1);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.capsized?.medal).toBeTruthy();
  });

  it('sends the harbor patrol for a sailor left in the water too long', () => {
    const { g, rescues } = game('steelsuit', { x: s.landing.x, z: s.landing.z });
    rescues.start('capsized', g);
    run(g, rescues, 0.1);
    const scene = rescues.running!;
    run(g, rescues, scene.limit + 1, () => !rescues.running);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.capsized).toBeUndefined();
  });
});

describe('Earthquake at Tam High', () => {
  const s = sites.quake;

  it('has four cars and people on flat, dry ground clear of the school, and the landing spot 40 m from them', () => {
    for (const c of s.cars) {
      for (const p of [c, c.pinned]) {
        const y = world.ground(p.x, p.z, 1e4).y;
        expect(y).toBeGreaterThan(world.waterLevel + 1);
        expect(world.solid(p.x, p.z, 2.5, y + 0.3, y + 2)).toBeNull();
      }
      expect(Math.hypot(c.pinned.x - s.landing.x, c.pinned.z - s.landing.z)).toBeGreaterThan(40);
    }
    const y = world.ground(s.landing.x, s.landing.z, 1e4).y;
    expect(world.solid(s.landing.x, s.landing.z, 8, y + 0.3, y + 3)).toBeNull();
  });

  /** Hangreen facing car `i` from its pinned person's far side, throw picked. */
  function atCar(i: number) {
    const { g, rescues } = game('hangreen', { x: s.landing.x, z: s.landing.z });
    rescues.start('quake', g);
    run(g, rescues, 0.1);
    const c = s.cars[i];
    // Beside the car's north side, facing it.
    const at = { x: c.x, z: c.z - 3.2 };
    g.placeWalker({ ...at, yaw: face(at, c) });
    g.powers.select('throw');
    run(g, rescues, 0.2);
    return { g, rescues };
  }

  it('frees the person pinned under a car when he lifts it, and they walk to the steps', () => {
    const { g, rescues } = atCar(0);
    expect(rescues.running!.scene.saved()).toBe(0);
    run(g, rescues, 0.1, () => false, ['Mouse0']);
    run(g, rescues, 0.6);
    expect((g.held !== null)).toBe(true);
    expect(rescues.running!.scene.saved()).toBe(1);
  });

  it('sets the car down gently when he clicks at the ground close by', () => {
    const { g, rescues } = atCar(1);
    run(g, rescues, 0.1, () => false, ['Mouse0']);
    run(g, rescues, 0.6);
    expect((g.held !== null)).toBe(true);
    // Look down at the ground a few meters ahead.
    g.lookPitch = -0.7;
    run(g, rescues, 0.1, () => false, ['Mouse0']);
    expect((g.held !== null)).toBe(false);
    run(g, rescues, 2);
    const car = rescues.sceneCars()[1];
    expect(car.condition).toBe(100);
    expect(Math.hypot(car.physics.body.velocity.x, car.physics.body.velocity.y, car.physics.body.velocity.z)).toBeLessThan(1);
    expect(Math.hypot(car.physics.body.position.x - g.walker.x, car.physics.body.position.z - g.walker.z)).toBeLessThan(7);
  });

  it('is won lifting all four cars, and a car thrown into someone freed costs a medal', () => {
    const { g, rescues } = game('hangreen', { x: s.landing.x, z: s.landing.z });
    rescues.start('quake', g);
    run(g, rescues, 0.1);
    for (const [i, c] of s.cars.entries()) {
      // Where the car is now: a thrown one may have knocked it about.
      const car = rescues.sceneCars()[i].physics.body.position;
      if (rescues.running?.scene.saved() === s.cars.length) break;
      const at = { x: car.x, z: car.z - 3.2 };
      g.placeWalker({ ...at, yaw: face(at, car) });
      g.powers.select('throw');
      run(g, rescues, 0.2);
      run(g, rescues, 0.1, () => false, ['Mouse0']);
      run(g, rescues, 0.6);
      // Already freed by a car knocked into it: only after the first.
      if (g.held === null) {
        expect(i).toBeGreaterThan(0);
        expect(rescues.running?.scene.saved() ?? 4).toBeGreaterThan(i);
        continue;
      }
      if (i === 0) {
        // Thrown at the person just freed.
        const p = c.pinned;
        g.walker.yaw = face(g.walker, p);
        g.lookPitch = -0.15;
        run(g, rescues, 0.1, () => false, ['Mouse0']);
      } else {
        g.lookPitch = -0.7;
        run(g, rescues, 0.1, () => false, ['Mouse0']);
      }
      run(g, rescues, 1);
    }
    run(g, rescues, 2);
    expect(rescues.running).toBeNull();
    const medal = rescues.progress.best.quake?.medal;
    expect(medal === 'silver' || medal === 'bronze').toBe(true);
  });
});
