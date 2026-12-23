// The cars the game drives by the roads: chasing cruisers (specs/32-wanted.md#the-chase) and the
// sergeant's missions (specs/42-jobs.md#the-sergeants-missions), on the real map's streets.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTrial, trialPlan } from '../../src/gameplay/activity-map';
import { missionRules, SergeantMissions, TailedCar } from '../../src/gameplay/missions';
import { tailRules } from '../../src/gameplay/regulars';
import type { Simulation, VehicleEntry } from '../../src/gameplay/simulation';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { followRoute, pursue, roadsFrom, Trail, unstick, wantedRules, type Driver } from '../../src/gameplay/wanted';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { parseMap, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';
import { RouteBot } from './route-bot';

const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer as ArrayBuffer);
const roads = roadsFrom(world);
const police = specs.police as CarSpec;
const fresh = (): Driver => ({ stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** How far `at` is from the line through `route`. */
const off = (route: Point[], at: Point) =>
  Math.min(...route.slice(1).map((b, i) => {
    const a = route[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(at.x - a.x - dx * t, at.z - a.z - dz * t);
  }));

describe('driving by the road', () => {
  it('slows for a long bend made of many small ones, and keeps to the road', () => {
    // 300 m straight, then half a circle of 45 m radius, 4° at a time, and on.
    const route: Point[] = [{ x: 0, z: 0 }, { x: 0, z: -300 }];
    for (let a = 4; a <= 180; a += 4) route.push({ x: 45 - Math.cos((a * Math.PI) / 180) * 45, z: -300 - Math.sin((a * Math.PI) / 180) * 45 });
    route.push({ x: 90, z: 0 });
    const flat = flatWorld(), car = new Car(police), d = fresh(), end = route.at(-1)!;
    car.place(flat, 0, 0, 0);
    car.driven = true;
    car.body.wake();
    let wide = 0, fastest = 0, t = 0;
    for (; t < 60 && dist(car.body.position, end) > 35; t += 1 / 60) {
      car.controls = followRoute(car, d, end, 1 / 60, { route: () => route, direct: 30, replan: 60, mayPlan: () => true })!;
      for (let i = 0; i < 2; i++) car.step(1 / 120, flat);
      wide = Math.max(wide, off(route, car.body.position));
      fastest = Math.max(fastest, car.speed);
    }
    expect(t).toBeLessThan(40);
    expect(wide).toBeLessThan(3);
    // It isn't slow on the straight.
    expect(fastest).toBeGreaterThan(28);
  });

  it('turns round within a street, houses either side, when it faces the wrong way', () => {
    // A 10 m street between two rows of houses 16 m apart.
    const flat = flatWorld({ boxes: [[-30, -300, -8, 300, 6], [8, -300, 30, 300, 6]] });
    for (const id of ['police', 'sport'] as const) {
      const car = new Car(specs[id] as CarSpec);
      car.place(flat, 1.5, 0, Math.PI);
      car.driven = true;
      car.body.wake();
      const d = fresh();
      let hit = 0, t = 0;
      for (; t < 20 && car.body.position.z > -60; t += 1 / 60) {
        car.controls = unstick(d, car, pursue(car, { x: 0, z: car.body.position.z - 20 }, car.spec.topSpeed, 0), 1 / 60);
        for (let i = 0; i < 2; i++) car.step(1 / 120, flat);
        hit = Math.max(hit, car.impact);
      }
      expect(t, id).toBeLessThan(16);
      expect(hit, id).toBeLessThan(2);
    }
  });

  it('keeps a cruiser on the tail of a sedan driven briskly over the hills', () => {
    const [miller, panoramic, camino] = trialPlan.map((plan) => buildTrial(world, plan)!);
    for (const t of [miller, panoramic, camino]) {
      const you = new RouteBot(world, t.points, specs.sedan as CarSpec, { lateral: 7, most: 45 }, 60);
      const car = new Car(police), d = fresh(), trail = new Trail(), at = you.car.body.position;
      for (const p of t.points.filter((p) => dist(p, t.points[0]) < 55)) trail.add(p);
      const [a, b] = t.points;
      car.place(world, a.x, a.z, Math.atan2(a.x - b.x, a.z - b.z));
      car.driven = true;
      car.body.wake();
      let lost = 0, time = 0;
      for (let done = false; !done; time += 1 / 60) {
        const me = you.car.body.position;
        trail.add(me);
        const gap = wantedRules.follow + wantedRules.headway * car.speed;
        const c = dist(me, car.body.position) > wantedRules.trail.from ? trail.follow(car, me, you.car.speed, gap) : null;
        car.controls = unstick(d, car, c ?? pursue(car, me, you.car.speed, gap), 1 / 60);
        car.controls.directBrake = true;
        for (let i = 0; i < 2; i++) {
          done = you.step();
          car.step(1 / 120, world);
        }
        if (dist(car.body.position, you.car.body.position) > wantedRules.chaseSight) lost += 1 / 60;
      }
      expect(time, t.name).toBeGreaterThan(40);
      expect(lost / time, t.name).toBeLessThan(0.1);
      expect(dist(car.body.position, at)).toBeGreaterThan(500);
    }
  }, 60_000);
});

describe('the getaway on real streets', () => {
  /** Sergeant Ogden's Getaway from `me`; `follow` moves you each step, given the robber. */
  function getaway(me: Point, turn: number, follow: (robber: Point) => Point) {
    const cars: VehicleEntry[] = [];
    const sim = { active: { ...me, yaw: 0, speed: 0 }, world, addVehicle: (e: VehicleEntry) => cars.push(e), dropVehicle: () => {}, message: () => {}, outOfSight: () => false } as unknown as Simulation;
    const missions = new SergeantMissions(roads);
    for (let i = 0; i < turn; i++) (missions as unknown as { count: number }).count++;
    expect(missions.start('getaway', sim)).toBe(true);
    const r = missions.run as Extract<SergeantMissions['run'], { id: 'getaway' }>;
    const car = r.car.physics as Car, start = { ...car.body.position };
    let backed = 0, reversing = false, fastest = 0, t = 0;
    let out: ReturnType<SergeantMissions['step']> = null;
    for (; !out && t < missionRules.getaway.time + 1; t += 1 / 60) {
      Object.assign(sim.active, follow(car.body.position));
      out = missions.step(1 / 60, sim);
      for (let i = 0; i < 2; i++) car.step(1 / 120, world);
      if (r.driver.reverse > 0 && !reversing) backed++;
      reversing = r.driver.reverse > 0;
      fastest = Math.max(fastest, car.speed);
    }
    return { t, backed, fastest, start, there: dist(car.body.position, r.hideout), out };
  }

  const from = [{ x: 0, z: 0 }, { x: 1500, z: 1500 }, { x: -600, z: 900 }, { x: 2500, z: 500 }, { x: 300, z: 700 }, { x: 1000, z: 200 }];

  it.each(from.map((p, i) => [i, p] as const))('from place %i, the robber drives all the way to the hideout if nobody stops it', (i, me) => {
    const run = getaway(me, i, (p) => ({ x: p.x + 60, z: p.z }));
    expect(run.there).toBeLessThan(missionRules.getaway.reach + 5);
    expect(run.backed).toBeLessThanOrEqual(1);
    expect(run.t).toBeGreaterThan(50);
    expect(run.t).toBeLessThan(missionRules.getaway.time);
  }, 60_000);

  it('eases off when it has left you behind, so any car can catch up', () => {
    const near = getaway(from[2], 2, (p) => ({ x: p.x + 60, z: p.z }));
    const far = getaway(from[2], 2, (p) => ({ x: p.x + 500, z: p.z }));
    expect(near.fastest).toBeLessThanOrEqual(missionRules.getaway.top + 2);
    expect(far.fastest).toBeLessThanOrEqual(missionRules.getaway.ease + 2);
    expect(far.t).toBeGreaterThan(near.t);
  }, 60_000);
});

describe("the sergeant's other cars on real streets", () => {
  const from = [{ x: -500, z: -600 }, { x: 77, z: 311 }, { x: 1231, z: 2133 }, { x: 1000, z: 200 }, { x: 300, z: 700 }];
  /** Drives mission `id` from `me`, with you staying where `follow` says; how it ended, and how near its car came to the spot. */
  function drive(id: 'escort' | 'roadblock', me: Point, turn: number, follow: (car: Point, start: Point) => Point) {
    const sim = { active: { ...me, yaw: 0, speed: 0 }, world, current: undefined, lastDriven: () => undefined, addVehicle: () => {}, dropVehicle: () => {}, message: () => {}, outOfSight: () => true } as unknown as Simulation;
    const missions = new SergeantMissions(roads);
    (missions as unknown as { count: number }).count = turn;
    expect(missions.start(id, sim)).toBe(true);
    const run = missions.run!, car = run.car.physics as Car;
    let out: ReturnType<SergeantMissions['step']> = null, nearest = Infinity, t = 0;
    for (; !out && t < 700; t += 1 / 60) {
      Object.assign(sim.active, follow(car.body.position, me));
      out = missions.step(1 / 60, sim);
      for (let i = 0; i < 2; i++) car.step(1 / 120, world);
      if (run.id === 'roadblock') nearest = Math.min(nearest, dist(car.body.position, run.spot));
    }
    return { out, nearest, t };
  }

  // The speeder made for a point off the road past the spot, so it might never come by it, or come at all.
  it.each(from.map((p, i) => [i, p] as const))('roadblock %i: the speeder comes right through the spot, in time to matter', (i, me) => {
    const { out, nearest, t } = drive('roadblock', me, i, (_, start) => start);
    expect(out?.message).toMatch(/got through/);
    expect(nearest).toBeLessThan(missionRules.roadblock.block);
    expect(t).toBeGreaterThan(30);
    expect(t).toBeLessThan(120);
  }, 60_000);

  it.each(from.map((p, i) => [i, p] as const))('escort %i: the van gets to the bank with time to spare, if you keep by it', (i, me) => {
    const { out, t } = drive('escort', me, i, (van) => ({ x: van.x + 20, z: van.z }));
    expect(out?.won).toBe(true);
    expect(t).toBeLessThan(420);
  }, 60_000);
});

describe('the car a fare wants followed, on real streets (specs/42-jobs.md#regulars)', () => {
  const from = [{ x: 0, z: 0 }, { x: 1500, z: 1500 }, { x: -600, z: 900 }, { x: 77, z: 311 }, { x: 1000, z: 200 }, { x: 300, z: 700 }];
  /** Follows it from `me`, `back` m behind along the way it came. */
  function follow(me: Point, turn: number, back: number) {
    const cars: VehicleEntry[] = [], dropped: VehicleEntry[] = [];
    const sim = { active: { ...me, yaw: 0, speed: 0 }, world, addVehicle: (e: VehicleEntry) => cars.push(e), dropVehicle: (e: VehicleEntry) => dropped.push(e), message: () => {}, outOfSight: () => true } as unknown as Simulation;
    const tail = new TailedCar(roads);
    (tail as unknown as { count: number }).count = turn;
    expect(tail.start(sim)).toBe(true);
    const car = cars[0].physics as Car, start = { ...car.body.position }, trail: Point[] = [me];
    let out = tail.step(1 / 60, sim), fastest = 0, t = 0, way = 0;
    for (; !out.parked && !out.lost && t < tailRules.time + 20; t += 1 / 60) {
      const p = car.body.position, last = trail[trail.length - 1];
      if (dist(p, last) > 1) {
        way += trail.length > 1 ? dist(p, last) : 0;
        trail.push({ x: p.x, z: p.z });
      }
      Object.assign(sim.active, trail[Math.max(0, trail.length - 1 - back)]);
      out = tail.step(1 / 60, sim);
      for (let i = 0; i < 2; i++) car.step(1 / 120, world);
      fastest = Math.max(fastest, car.speed);
    }
    return { out, t, fastest, way, start, tail, sim, dropped, car: cars[0] };
  }

  it.each(from.map((p, i) => [i, p] as const))('from place %i it drives to where it parks, at a pace any car can keep', (i, me) => {
    const { out, t, fastest, way, start, tail, sim, dropped, car } = follow(me, i, 40);
    expect(dist(start, me)).toBeLessThan(tailRules.far + 5);
    expect(out).toMatchObject({ parked: true, lost: false });
    expect(out.share).toBeGreaterThan(tailRules.good);
    expect(t).toBeGreaterThan(45);
    expect(t).toBeLessThan(tailRules.time);
    expect(way).toBeGreaterThan(600);
    // It coasts a little over on a steep hill down.
    expect(fastest).toBeLessThan(tailRules.top + 4);
    tail.stop(sim);
    expect(dropped).toEqual([car]);
  }, 60_000);

  it('waits if you drop back, and is lost if you leave', () => {
    const { tail, sim, car } = follow(from[0], 0, 40);
    tail.start(sim);
    Object.assign(sim.active, { x: car.spot.x, z: car.spot.z + 3000 });
    let out = tail.step(1 / 60, sim);
    for (let t = 0; t < tailRules.loseFor + 1; t += 1 / 60) out = tail.step(1 / 60, sim);
    expect(out.lost).toBe(true);
  }, 60_000);
});
