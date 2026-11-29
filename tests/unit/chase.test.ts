// The T. rex chasing your car on the crossing (specs/45-mesozoic-mountain.md#the-chase).
import { describe, expect, it } from 'vitest';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import { predatorRules } from '../../src/gameplay/predators';
import { ParkStory, parkStorySpots } from '../../src/gameplay/park-story';
import { blackoutState } from '../../src/gameplay/blackout';
import { SharedState } from '../../src/net/shared-state';
import type { Town, TownPlayer, TownVehicle } from '../../src/gameplay/town';
import { flatWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
import { closestOnSegment, type Point } from '../../src/world/map';
import { testPark, testPaddocks } from './park-fixture';
import { otherPlayer } from './helpers';

const r = predatorRules.chase;
const plain = flatWorld({ height: () => 2 });

/** On the island, where the dinosaurs are awake. */
const base = { x: 10000, z: 4900 };

/** A car driving a route: east, then south, at a set speed. */
function car() {
  const vehicle: TownVehicle = { circles: [], position: new V3(), forward: new V3(1, 0, 0), right: new V3(0, 0, 1), velocity: new V3(), speed: 0, sleeping: false, width: 2, body: null, driver: null };
  const { player, log } = otherPlayer('sam', 0, 0, vehicle);
  return { p: player, log, vehicle };
}
const leg = 400;
const corner = { x: base.x + leg, z: base.z };
const onRoute = (d: number): Point => (d <= leg ? { x: base.x + d, z: base.z } : { x: corner.x, z: base.z + d - leg });

function chase(speed: (t: number) => number, seconds: number, each?: (gap: number, t: number) => void) {
  const dinos = new Dinosaurs(testPark, plain, { seed: 45 });
  for (const d of dinos.dinos) if (d.species !== 'rex') Object.assign(d, { state: 'asleep', timer: 1e9 });
  const rex = dinos.dinos.find((d) => d.species === 'rex')!;
  const { p, log } = car();
  let along = 60;
  const trail = Array.from({ length: 31 }, (_, i) => onRoute(i * 2));
  Object.assign(p, onRoute(along));
  dinos.chase(p.id, trail);
  const town: Town = { time: 0, world: plain, players: [p], vehicles: [] };
  const path: Point[] = [];
  let t = 0;
  for (; t < seconds && dinos.chasing(); t += 1 / 30) {
    along += speed(t) / 30;
    Object.assign(p, onRoute(along));
    p.speed = speed(t);
    town.time = t;
    dinos.step(1 / 30, town);
    path.push({ x: rex.x, z: rex.z });
    each?.(Math.hypot(rex.x - p.x, rex.z - p.z), t);
  }
  return { dinos, rex, log, path, ended: t, p };
}

describe('the chase', () => {
  it('starts behind you on your own line, and follows it round the corner', () => {
    const { path } = chase(() => 13, 40);
    expect(path[0].x).toBeLessThan(base.x + 60 - r.behind + 3);
    for (const q of path) {
      const off = Math.min(closestOnSegment(q.x, q.z, base, corner).distance, closestOnSegment(q.x, q.z, corner, { x: corner.x, z: corner.z + 2000 }).distance);
      expect(off).toBeLessThan(3);
    }
  });

  it('hangs on your tail at a steady speed, never faster than its top', () => {
    const gaps: number[] = [];
    const { rex } = chase(
      () => 13,
      30,
      (gap, t) => {
        if (t > 8) gaps.push(gap);
      },
    );
    expect(Math.max(...gaps)).toBeLessThan(r.gap + 12);
    expect(Math.min(...gaps)).toBeGreaterThan(r.reach);
    const fast = chase(() => 30, 10);
    let last: Point | null = null,
      top = 0;
    for (const q of fast.path) {
      if (last) top = Math.max(top, Math.hypot(q.x - last.x, q.z - last.z) * 30);
      last = q;
    }
    expect(top).toBeLessThanOrEqual(r.max + 0.5);
    expect(rex.y).toBeCloseTo(2);
  });

  it('rams a car that stops, and drops back before it rams again', () => {
    const { log } = chase(() => 0, 20);
    const seen = log.filter((l) => l.startsWith('damage')).length;
    expect(seen).toBeGreaterThan(0);
    expect(log).toContain(`damage ${r.ram}`);
    expect(seen).toBeLessThanOrEqual(1 + Math.ceil(20 / r.recover));
    expect(log.some((l) => l.startsWith('grab'))).toBe(false);
  });

  it('gives up when left behind, after its time, and when you get out', () => {
    expect(chase(() => 30, 60).ended).toBeLessThan(20);
    const long = chase(() => 13, 200);
    expect(long.ended).toBeLessThanOrEqual(r.time + 1);
    expect(long.ended).toBeGreaterThan(r.time - 5);
    // It walks off toward its paddock, ignoring you.
    const pen = testPaddocks[3];
    const off = () => Math.hypot(long.rex.x - pen.x, long.rex.z - pen.z);
    const before = off();
    expect(long.rex.lured).toBeTruthy();
    for (let i = 0; i < 300; i++) long.dinos.step(1 / 30, { time: 100 + i / 30, world: plain, players: [long.p], vehicles: [] });
    expect(off()).toBeLessThan(before - 20);
    // Out of the car: the chase is off.
    const out = chase(() => 10, 5);
    out.p.vehicle = null;
    out.p.foot = { x: out.p.x, y: 2, z: out.p.z };
    out.dinos.step(1 / 30, { time: 9, world: plain, players: [out.p], vehicles: [] });
    expect(out.dinos.chasing()).toBeNull();
    // On foot, it's still about.
    expect(out.rex.lured).toBeFalsy();
  });

  it('ends if the T. rex is put to sleep', () => {
    const c = chase(() => 10, 3);
    c.dinos.hit(c.rex, 5000, { x: 0, z: 0 });
    c.dinos.step(1 / 30, { time: 4, world: plain, players: [c.p as TownPlayer], vehicles: [] });
    expect(c.dinos.chasing()).toBeNull();
    expect(c.rex.state).toBe('asleep');
  });
});

describe('the chase in the story', () => {
  function story() {
    const dinos = new Dinosaurs(testPark, plain, { seed: 45 });
    const state = new SharedState(blackoutState());
    const park = new ParkStory(testPark, dinos, state);
    const spots = parkStorySpots(testPark);
    state.set('bo:stage', 'crossing');
    state.set('park:power', false);
    /** Drives from (x, z) east at `speed` for `seconds`; a speed of 0 is on foot. */
    const drive = (x: number, z: number, speed: number, seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 10) {
        x += speed / 10;
        park.step(1 / 10, [{ id: 'me', x, z, sheltered: false, ...(speed ? { driving: speed } : {}) }]);
      }
      return { x, z };
    };
    return { dinos, state, park, spots, drive };
  }
  const far = (spots: ReturnType<typeof parkStorySpots>) => ({ x: spots.generator.x - 900, z: spots.generator.z });

  it('starts once you’ve driven a while, far from the fort', () => {
    const s = story();
    const at = far(s.spots);
    s.drive(at.x, at.z, 12, predatorRules.chase.delay - 1);
    expect(s.dinos.chasing()).toBeNull();
    s.drive(at.x + 84, at.z, 12, 3);
    expect(s.dinos.chasing()).toBe('me');
    expect(s.state.get('bo:chase')).toBe(1);
    expect(s.park.story.objective().text).toMatch(/T\. rex/);
  });

  it('doesn’t start on foot, or close to the fort', () => {
    const s = story();
    const at = far(s.spots);
    s.drive(at.x, at.z, 0, 30);
    expect(s.dinos.chasing()).toBeNull();
    s.drive(s.spots.generator.x - 300, at.z, 6, 15);
    expect(s.dinos.chasing()).toBeNull();
  });

  it('ends near the fort, and doesn’t come again', () => {
    const s = story();
    const at = far(s.spots);
    const there = s.drive(at.x, at.z, 12, 12);
    expect(s.dinos.chasing()).toBe('me');
    s.drive(s.spots.generator.x - 140, there.z, 1, 1);
    expect(s.dinos.chasing()).toBeNull();
    expect(s.dinos.dinos.find((d) => d.species === 'rex')!.lured).toBeTruthy();
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(at.x, at.z, 12, 20);
    expect(s.dinos.chasing()).toBeNull();
  });
});
