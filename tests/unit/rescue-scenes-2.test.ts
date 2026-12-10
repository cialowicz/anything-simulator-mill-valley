// Phase 2's rescues played in the simulation on the real map (specs/57-rescues.md#the-rescues):
// Runaway Truck (Webshot), Pile-up in the Smoke (Wolfclaw), Rockslide on the Grade (Eyeblast)
// and Fire on the Roof (the Billionaire).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { Rescues } from '../../src/gameplay/rescue-runner';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { along, nearestAlong } from '../../src/gameplay/road-path';
import type { TruckScene } from '../../src/gameplay/rescue-truck';
import type { PileupScene } from '../../src/gameplay/rescue-pileup';
import type { RockScene } from '../../src/gameplay/rescue-rockslide';
import type { RoofScene } from '../../src/gameplay/rescue-roof';
import { truckRules } from '../../src/gameplay/rescue-truck';
import { pileupRules } from '../../src/gameplay/rescue-pileup';
import { rockRules } from '../../src/gameplay/rescue-rockslide';
import { roofRules } from '../../src/gameplay/rescue-roof';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const dt = 1 / 60;
const sites = rescueSites(world);
const lytton = { x: -9, z: 10 };

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

function game(hero: HeroId, at: { x: number; z: number; y?: number; yaw?: number }) {
  const layout: Layout = { start: { x: at.x, z: at.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  g.placeWalker(at);
  const rescues = new Rescues(memory(), () => sites);
  g.launchAim = () => rescues.launchAim();
  g.extraAction = () => rescues.action(g);
  g.sceneTargets = (x, z, r) => rescues.targets(x, z, r);
  g.vehicleHitHook = (e, weapon) => rescues.vehicleHit(e, weapon);
  g.grappleHook = (at) => rescues.grapple(g, at);
  return { g, rescues };
}

function run(g: Simulation, rescues: Rescues, seconds: number, done: () => boolean = () => false, keys: string[] = []) {
  for (let t = 0; t < seconds && !done(); t += dt) {
    g.step(dt, new Set(keys));
    rescues.step(dt, g);
  }
}

const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const ground = (p: { x: number; z: number }) => world.ground(p.x, p.z, 1e4).y;

/** Started and on the scene: you're at its landing spot. */
function onScene(hero: HeroId, id: Parameters<Rescues['start']>[0], at?: { x: number; z: number }) {
  const s = sites[id as keyof typeof sites] as { landing: { x: number; z: number } };
  const { g, rescues } = game(hero, at ?? s.landing);
  expect(rescues.start(id, g)).toBe(true);
  run(g, rescues, 0.1);
  expect(rescues.running?.phase).toBe('scene');
  return { g, rescues };
}

/** Aims along the line from `from` (standing there) to `to`, and clicks once. */
function shootAt(g: Simulation, rescues: Rescues, from: { x: number; z: number }, to: { x: number; y: number; z: number }) {
  const y = ground(from);
  g.placeWalker({ x: from.x, z: from.z, y, yaw: face(from, to) });
  const origin = new V3(from.x, y + 1.5, from.z);
  g.aimRay = { origin, dir: new V3(to.x - origin.x, to.y - origin.y, to.z - origin.z).normalize() };
  run(g, rescues, dt * 2, () => false, ['Mouse0']);
  run(g, rescues, dt * 2);
}

describe('Runaway Truck (Webshot)', () => {
  const s = sites.truck;

  it('starts high on Summit Avenue and rolls down to a junction by downtown; the landing is on the road above it', () => {
    expect(s.path.name).toBe('Summit Avenue');
    expect(s.start).toBeGreaterThan(800);
    expect(dist(s.foot, lytton)).toBeLessThan(500);
    const top = along(s.path, s.start);
    expect(ground(top) - ground(s.foot)).toBeGreaterThan(60);
    expect(nearestAlong(s.path, s.landing)).toBeGreaterThan(s.start);
    expect(dist(s.landing, top)).toBeGreaterThan(40);
  });

  it('rolls down once you arrive, faster on the steeps but never past 25 m/s, and keeps to the road', () => {
    const { g, rescues } = onScene('webshot', 'truck');
    const scene = rescues.running!.scene as TruckScene;
    let fastest = 0;
    for (let t = 0; t < 10; t += 0.5) {
      run(g, rescues, 0.5);
      fastest = Math.max(fastest, scene.truck.v);
      const at = along(s.path, scene.truck.d);
      expect(dist(at, scene.truck)).toBeLessThan(truckRules.weave + 0.5);
    }
    expect(s.start - scene.truck.d).toBeGreaterThan(40);
    expect(fastest).toBeLessThanOrEqual(truckRules.top);
  });

  it('loses a quarter of its speed to each web, at most one a second, and four stop it early for gold', () => {
    const { g, rescues } = onScene('webshot', 'truck');
    const scene = rescues.running!.scene as TruckScene;
    g.powers.select('web');
    run(g, rescues, 4);
    const shoot = () => {
      const t = scene.truck;
      // From the road, 15 m down it ahead of the truck.
      shootAt(g, rescues, along(s.path, t.d - 15), { x: t.x, y: t.y + 1.6, z: t.z });
    };
    const before = scene.truck.v;
    shoot();
    expect(scene.truck.webs).toBe(1);
    expect(scene.truck.v).toBeLessThan(before * 0.8);
    // Again at once: it doesn't count.
    shoot();
    expect(scene.truck.webs).toBe(1);
    for (let i = 2; i <= 4; i++) {
      run(g, rescues, 1.1);
      shoot();
      expect(scene.truck.webs).toBe(i);
    }
    expect(scene.truck.stopped).toBe(true);
    run(g, rescues, 0.5);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.truck?.medal).toBe('gold');
  });

  it('is lost, with no medal, if it reaches the foot of the hill', () => {
    const { g, rescues } = onScene('webshot', 'truck');
    run(g, rescues, 200, () => rescues.running === null);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.truck).toBeUndefined();
    expect(rescues.results.at(-1)).toMatchObject({ id: 'truck', medal: null, saved: 0 });
  });
});

describe('Pile-up in the Smoke (Wolfclaw)', () => {
  const s = sites.pileup;

  it('has three crashed cars on Shoreline Highway west of Tam Junction, fire beside them, and the ambulance upwind', () => {
    const road = s.path;
    expect(road.name).toBe('Shoreline Highway');
    expect(s.cars).toHaveLength(3);
    for (const c of s.cars) expect(dist(along(road, nearestAlong(road, c)), c)).toBeLessThan(4);
    expect(dist(s.center, { x: 2028, z: 2713 })).toBeLessThan(1200);
    expect(s.fires.length).toBeGreaterThanOrEqual(2);
    expect(dist(s.ambulance, s.center)).toBeGreaterThan(40);
    for (const c of s.cars) expect(dist(s.landing, c)).toBeGreaterThan(40);
  });

  it('tears a jammed door off with two slashes, and the driver runs to the ambulance', () => {
    const { g, rescues } = onScene('wolfclaw', 'pileup');
    const scene = rescues.running!.scene as PileupScene;
    g.powers.select('claws');
    const car = rescues.sceneCars()[0].physics.body.position;
    const c = s.cars[0];
    // Beside the driver's door, facing it.
    const side = { x: car.x + Math.cos(c.yaw) * 2.1, z: car.z - Math.sin(c.yaw) * 2.1 };
    g.placeWalker({ ...side, yaw: face(side, car) });
    run(g, rescues, 0.2);
    run(g, rescues, dt * 2, () => false, ['Mouse0']);
    run(g, rescues, 0.5);
    expect(scene.slashes[0]).toBe(1);
    expect(scene.saved()).toBe(0);
    run(g, rescues, dt * 2, () => false, ['Mouse0']);
    run(g, rescues, 0.5);
    expect(scene.slashes[0]).toBe(2);
    // His claws didn't wreck the car.
    expect(rescues.sceneCars()[0].condition).toBe(35);
    run(g, rescues, 40, () => scene.saved() === 1);
    expect(scene.saved()).toBe(1);
  });

  it('burns him in the flames, and spreads every 20 s until a car is lost to it', () => {
    const { g, rescues } = onScene('wolfclaw', 'pileup');
    const scene = rescues.running!.scene as PileupScene;
    const start = scene.burning.length;
    const f = scene.burning[0];
    g.placeWalker({ x: f.x, z: f.z });
    const health = g.health;
    run(g, rescues, 0.5);
    expect(g.health).toBeLessThan(health);
    g.placeWalker(s.landing);
    run(g, rescues, pileupRules.spread + 0.5);
    expect(scene.burning.length).toBe(start + 1);
    run(g, rescues, 200, () => rescues.running === null);
    expect(scene.lost).toBeGreaterThan(0);
  });

  it('is won freeing all three drivers', () => {
    const { g, rescues } = onScene('wolfclaw', 'pileup');
    const scene = rescues.running!.scene as PileupScene;
    g.powers.select('claws');
    rescues.sceneCars().forEach((e, i) => {
      const car = e.physics.body.position;
      const c = s.cars[i];
      const side = { x: car.x + Math.cos(c.yaw) * 2.1, z: car.z - Math.sin(c.yaw) * 2.1 };
      g.placeWalker({ ...side, yaw: face(side, car) });
      run(g, rescues, 0.2);
      for (let k = 0; k < 2; k++) {
        run(g, rescues, dt * 2, () => false, ['Mouse0']);
        run(g, rescues, 0.5);
      }
      expect(scene.slashes[i]).toBe(2);
    });
    run(g, rescues, 60, () => rescues.running === null);
    expect(rescues.progress.best.pileup?.medal).toBeTruthy();
  });
});

describe('Rockslide on the Grade (Eyeblast)', () => {
  const s = sites.rockslide;

  it('has four hikers on the Old Railroad Grade between two fallen boulders, two more teetering above, and the trailhead 200 m down', () => {
    expect(s.path.name).toBe('Old Railroad Grade Fire Road');
    const at = s.hikers.map((h) => nearestAlong(s.path, h));
    const blocks = s.blocks.map((b) => nearestAlong(s.path, b)).sort((p, q) => p - q);
    for (const d of at) {
      expect(d).toBeGreaterThan(blocks[0]);
      expect(d).toBeLessThan(blocks[1]);
    }
    for (const t of s.teeter) expect(ground(t)).toBeGreaterThan(ground(along(s.path, nearestAlong(s.path, t))) + 3);
    expect(Math.min(...at) - nearestAlong(s.path, s.trailhead)).toBeGreaterThan(180);
    expect(Math.min(...at) - nearestAlong(s.path, s.trailhead)).toBeLessThan(230);
    for (const h of s.hikers) expect(dist(s.landing, h)).toBeGreaterThan(40);
  });

  it('bursts a boulder after about 1.5 s of beam; a hiker the beam touches is knocked down, costing a medal', () => {
    const { g, rescues } = onScene('eyeblast', 'rockslide');
    const scene = rescues.running!.scene as RockScene;
    g.powers.select('beam');
    const b = scene.boulders[0];
    const from = along(s.path, nearestAlong(s.path, b) - 12);
    g.placeWalker({ x: from.x, z: from.z, yaw: face(from, b) });
    const origin = new V3(from.x, ground(from) + 1.5, from.z);
    g.aimRay = { origin, dir: new V3(b.x - origin.x, b.y + rockRules.radius * 0.6 - origin.y, b.z - origin.z).normalize() };
    let held = 0;
    for (; held < 3 && b.hp > 0; held += dt) run(g, rescues, dt, () => false, ['Mouse0']);
    expect(b.hp).toBeLessThanOrEqual(0);
    expect(held).toBeGreaterThan(1.2);
    expect(held).toBeLessThan(1.8);
    // A hiker in the beam.
    const h = scene.hikers[0];
    g.aimRay = { origin, dir: new V3(h.x - origin.x, ground(h) + 1.2 - origin.y, h.z - origin.z).normalize() };
    run(g, rescues, 0.4, () => false, ['Mouse0']);
    expect(h.knocked).toBeGreaterThan(0);
    expect(scene.slips).toBe(1);
  });

  it('lets the teetering boulders roll onto the trail at 45 s and 75 s if left standing', () => {
    const { g, rescues } = onScene('eyeblast', 'rockslide');
    const scene = rescues.running!.scene as RockScene;
    const teeter = scene.boulders.filter((b) => b.teeter);
    expect(teeter).toHaveLength(2);
    run(g, rescues, rockRules.rolls[0] + 3);
    expect(teeter.filter((b) => b.onTrail)).toHaveLength(1);
    run(g, rescues, rockRules.rolls[1] - rockRules.rolls[0]);
    expect(teeter.filter((b) => b.onTrail)).toHaveLength(2);
  });

  it('is won clearing the way and leading the hikers down to the trailhead', () => {
    const { g, rescues } = onScene('eyeblast', 'rockslide');
    const scene = rescues.running!.scene as RockScene;
    g.powers.select('beam');
    // Burst the boulders between the hikers and the trailhead.
    const down = scene.boulders.filter((b) => !b.teeter && nearestAlong(s.path, b) < nearestAlong(s.path, scene.hikers[0]));
    expect(down.length).toBeGreaterThan(0);
    for (const b of down) {
      const from = along(s.path, nearestAlong(s.path, b) - 12);
      g.placeWalker({ x: from.x, z: from.z, yaw: face(from, b) });
      const origin = new V3(from.x, ground(from) + 1.5, from.z);
      g.aimRay = { origin, dir: new V3(b.x - origin.x, b.y + rockRules.radius * 0.6 - origin.y, b.z - origin.z).normalize() };
      run(g, rescues, 3, () => b.hp <= 0, ['Mouse0']);
      expect(b.hp).toBeLessThanOrEqual(0);
    }
    g.aimRay = null;
    // Walk down the trail just ahead of them, waiting when they fall behind.
    // From among them, so all four are within reach.
    let d = scene.hikers.reduce((sum, h) => sum + h.d, 0) / scene.hikers.length - 2;
    const head = nearestAlong(s.path, s.trailhead);
    while (d > head - 10 && rescues.running) {
      // Waiting for the last of them.
      const behind = Math.max(...scene.hikers.filter((h) => !h.safe).map((h) => dist(h, g.walker)));
      if (behind < rockRules.follow - 1.5) d -= 1;
      const p = along(s.path, d);
      g.placeWalker({ x: p.x, z: p.z, yaw: face(p, along(s.path, d - 5)) });
      run(g, rescues, 0.25);
    }
    run(g, rescues, 10, () => rescues.running === null);
    expect(scene.saved()).toBe(4);
    expect(rescues.progress.best.rockslide?.medal).toBeTruthy();
  });
});

describe('Fire on the Roof (the Billionaire)', () => {
  const s = sites.roof;

  it('is on a flat roof by Lytton Square, with four people on it and an ambulance on the street, at night', () => {
    expect(dist(s.center, lytton)).toBeLessThan(150);
    expect(s.people).toHaveLength(4);
    for (const p of s.people) expect(world.roof(p.x, p.z, 1e4)).toBeCloseTo(s.roof.y, 0);
    expect(s.roof.y - ground(s.ambulance)).toBeGreaterThan(6);
    for (const p of s.people) expect(dist(s.landing, p)).toBeGreaterThan(40);
    const { rescues } = onScene('billionaire', 'roof');
    expect(rescues.running!.scene.night?.()).toBe(true);
  });

  it('rigs a rescue line from the roof to where a grapple hooks the ground 10–40 m off; the people slide down it 4 s apart', () => {
    const top = s.people[0];
    const { g, rescues } = onScene('billionaire', 'roof');
    const scene = rescues.running!.scene as RoofScene;
    g.powers.select('grapple');
    g.placeWalker({ x: top.x + 1, z: top.z, y: s.roof.y, yaw: face(top, s.ambulance) });
    run(g, rescues, 0.3);
    // Too close to the wall: an ordinary grapple.
    const fire = (to: { x: number; z: number }) => {
      const origin = new V3(g.walker.x, g.walker.y + 1.5, g.walker.z);
      g.aimRay = { origin, dir: new V3(to.x - origin.x, ground(to) - origin.y, to.z - origin.z).normalize() };
      run(g, rescues, dt * 2, () => false, ['Mouse0']);
      g.aimRay = null;
    };
    // At the edge nearest the street, looking over it.
    const ring = s.roof.ring;
    let edge = ring[0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      for (let k = 0; k <= 1; k += 0.05) {
        const p = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
        if (dist(p, s.lineTo) < dist(edge, s.lineTo)) edge = p;
      }
    }
    const inward = { x: s.roof.x - edge.x, z: s.roof.z - edge.z };
    const n = Math.hypot(inward.x, inward.z);
    g.placeWalker({ x: edge.x + (inward.x / n) * 0.7, z: edge.z + (inward.z / n) * 0.7, y: s.roof.y, yaw: face(edge, s.lineTo) });
    run(g, rescues, 0.2);
    fire(s.lineTo);
    expect(scene.line).not.toBeNull();
    expect(g.walker.grapple ?? null).toBeNull();
    expect(dist(scene.line!.bottom, s.roof)).toBeGreaterThan(roofRules.line[0] - 1);
    run(g, rescues, roofRules.apart * 3 + 12);
    expect(scene.saved()).toBe(4);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.roof?.medal).toBe('gold');
  });

  it('catches a new patch of roof every 25 s; anyone left when it’s all burning comes down the ladder', () => {
    const { g, rescues } = onScene('billionaire', 'roof');
    const scene = rescues.running!.scene as RoofScene;
    const start = scene.burning.length;
    run(g, rescues, roofRules.spread + 0.5);
    expect(scene.burning.length).toBe(start + 1);
    run(g, rescues, 200, () => rescues.running === null);
    expect(scene.saved()).toBe(0);
    expect(rescues.results.at(-1)).toMatchObject({ id: 'roof', medal: null });
  });
});
