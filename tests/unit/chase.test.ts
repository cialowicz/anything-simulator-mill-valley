// The T. rex chasing your car from Fort McDowell to the landing (specs/45-mesozoic-mountain.md#the-chase).
import { describe, expect, it } from 'vitest';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import { predatorRules } from '../../src/gameplay/predators';
import { ParkStory, parkStoryRules, parkStorySpots } from '../../src/gameplay/park-story';
import { blackoutRules, blackoutState, chasing as chasingState } from '../../src/gameplay/blackout';
import { callRepeat } from '../../src/gameplay/dino-voice';
import { SharedState } from '../../src/net/shared-state';
import type { Town, TownPlayer, TownVehicle } from '../../src/gameplay/town';
import { flatWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
import { closestOnSegment, type Point } from '../../src/world/map';
import { storySpots } from '../../src/world/mesozoic';
import { testPark, testPaddocks } from './park-fixture';
import { otherPlayer } from './helpers';

const r = predatorRules.chase;
const plain = flatWorld({ height: () => 2 });

/** On the island, where the dinosaurs are awake. */
const base = { x: 10000, z: 4900 };

/** A car driving a route: east, then south, at a set speed; or, `foot`, someone running it. */
function car(foot = false) {
  const vehicle: TownVehicle = { circles: [], position: new V3(), forward: new V3(1, 0, 0), right: new V3(0, 0, 1), velocity: new V3(), speed: 0, sleeping: false, width: 2, body: null, driver: null };
  const { player, log } = otherPlayer('sam', 0, 0, foot ? null : vehicle);
  player.bitten = (by, n) => log.push(`bitten ${by} ${n}`);
  return { p: player, log, vehicle };
}
const leg = 400;
const corner = { x: base.x + leg, z: base.z };
const onRoute = (d: number): Point => (d <= leg ? { x: base.x + d, z: base.z } : { x: corner.x, z: base.z + d - leg });

/** Along the trail from the T. rex to the car: how far behind it is. */
const trailGap = (rex: { x: number; z: number; chase?: { trail: Point[] } | null }, p: Point) => {
  let gap = 0;
  let from: Point = rex;
  for (const q of rex.chase?.trail ?? []) {
    gap += Math.hypot(q.x - from.x, q.z - from.z);
    from = q;
  }
  return gap + Math.hypot(p.x - from.x, p.z - from.z);
};

type Run = { dinos: Dinosaurs; rex: Dinosaurs['dinos'][number]; p: TownPlayer };

function chase(speed: (t: number) => number, seconds: number, each?: (gap: number, t: number, run: Run) => void, how: { foot?: boolean; heavy?: boolean; world?: typeof plain } = {}) {
  const world = how.world ?? plain;
  const dinos = new Dinosaurs(testPark, world, { seed: 45 });
  for (const d of dinos.dinos) if (d.species !== 'rex') Object.assign(d, { state: 'asleep', timer: 1e9 });
  const rex = dinos.dinos.find((d) => d.species === 'rex')!;
  const { p, log } = car(how.foot);
  if (how.heavy) p.heavy = true;
  let along = 60;
  const trail = Array.from({ length: 31 }, (_, i) => onRoute(i * 2));
  Object.assign(p, onRoute(along));
  dinos.chase(p.id, trail);
  const town: Town = { time: 0, world, players: [p], vehicles: [] };
  const path: Point[] = [];
  let t = 0;
  for (; t < seconds && dinos.chasing(); t += 1 / 30) {
    along += speed(t) / 30;
    Object.assign(p, onRoute(along));
    if (p.foot) p.foot = { x: p.x, y: p.y, z: p.z };
    p.speed = speed(t);
    town.time = t;
    dinos.step(1 / 30, town);
    path.push({ x: rex.x, z: rex.z });
    each?.(Math.hypot(rex.x - p.x, rex.z - p.z), t, { dinos, rex, p });
  }
  return { dinos, rex, log, path, ended: t, p };
}
const rams = (log: string[]) => log.filter((l) => l.startsWith('damage')).length;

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
      // (Not counting the jump when it makes up ground unseen.)
      if (last && Math.hypot(q.x - last.x, q.z - last.z) * 30 < r.max * 2) top = Math.max(top, Math.hypot(q.x - last.x, q.z - last.z) * 30);
      last = q;
    }
    expect(top).toBeLessThanOrEqual(r.max + 0.5);
    expect(r.max).toBeGreaterThanOrEqual(20);
    expect(rex.y).toBeCloseTo(2);
  });

  it('closes right up on a slow car without ramming it', () => {
    const gaps: number[] = [];
    const { log } = chase(
      () => 3,
      25,
      (gap, t) => {
        if (t > 10) gaps.push(gap);
      },
    );
    expect(Math.min(...gaps)).toBeLessThan(r.reach + 1);
    expect(rams(log)).toBe(0);
  });

  it('rams a car that stops, and drops back before it rams again', () => {
    const { log } = chase(() => 0, 20);
    expect(rams(log)).toBeGreaterThan(0);
    expect(log).toContain(`damage ${r.ram}`);
    expect(rams(log)).toBeLessThanOrEqual(1 + Math.ceil(20 / r.recover));
    expect(log.some((l) => l.startsWith('grab'))).toBe(false);
  });

  it('never gives up: left far behind, it makes up the ground unseen', () => {
    let worst = 0;
    const fast = chase(
      () => 30,
      60,
      (_, t, run) => {
        if (t > 1) worst = Math.max(worst, trailGap(run.rex, run.p));
      },
    );
    expect(fast.ended).toBeGreaterThan(59);
    expect(fast.dinos.chasing()).toBe('sam');
    expect(trailGap(fast.rex, fast.p)).toBeLessThanOrEqual(r.unseen + 1);
    expect(trailGap(fast.rex, fast.p)).toBeGreaterThan(r.catchUp - 25);
    expect(worst).toBeLessThanOrEqual(r.unseen + 2);
    // Steady, it hangs on for minutes.
    expect(chase(() => 13, 200).ended).toBeGreaterThan(199);
  });

  it('hangs far back in the lull, without ramming even a stopped car', () => {
    const late: number[] = [];
    let lulled = false;
    const run = chase(
      (t) => (t < 40 ? 13 : 0),
      60,
      (_, t, c) => {
        if (!lulled && t > 5) lulled = c.dinos.hangBack();
        if (t > 30) late.push(trailGap(c.rex, c.p));
      },
    );
    expect(lulled).toBe(true);
    expect(run.dinos.chasing()).toBe('sam');
    expect(Math.min(...late)).toBeGreaterThan(r.lull - 20);
    expect(Math.max(...late)).toBeLessThan(r.lull + 20);
    expect(rams(run.log)).toBe(0);
  });

  it('roars and stops short as it falls back for the lull', () => {
    const c = chase(() => 13, 6);
    c.dinos.calls.length = 0;
    expect(c.dinos.hangBack()).toBe(true);
    const was = { x: c.rex.x, z: c.rex.z };
    expect(c.dinos.calls.some((k) => k.what === 'roar')).toBe(true);
    const town: Town = { time: 6, world: plain, players: [c.p], vehicles: [] };
    for (let i = 0; i < 30; i++) {
      Object.assign(c.p, { x: c.p.x + 13 / 30 });
      c.dinos.step(1 / 30, town);
    }
    expect(Math.hypot(c.rex.x - was.x, c.rex.z - was.z)).toBeLessThan(1);
    expect(c.dinos.hangBack()).toBe(true);
    expect(new Dinosaurs(testPark, plain, { seed: 45 }).hangBack()).toBe(false);
  });

  it('turns back at the landing, roaring, and walks off to its paddock', () => {
    const c = chase(() => 13, 6);
    c.dinos.calls.length = 0;
    c.dinos.turnBack();
    expect(c.dinos.chasing()).toBeNull();
    expect(c.dinos.calls.some((k) => k.what === 'roar')).toBe(true);
    const pen = testPaddocks[3];
    const off = () => Math.hypot(c.rex.x - pen.x, c.rex.z - pen.z);
    const before = off();
    expect(c.rex.lured).toBeTruthy();
    for (let i = 0; i < 300; i++) c.dinos.step(1 / 30, { time: 100 + i / 30, world: plain, players: [c.p], vehicles: [] });
    expect(off()).toBeLessThan(before - 20);
  });

  it('bursts out to one side of your line, from the higher ground, when told to', () => {
    const hill = flatWorld({ height: (_x: number, z: number) => (z < base.z ? 2 + (base.z - z) * 0.3 : 2) });
    const dinos = new Dinosaurs(testPark, hill, { seed: 45 });
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    const trail = Array.from({ length: 31 }, (_, i) => onRoute(i * 2));
    expect(dinos.chase('sam', trail, r.side)).toBe(true);
    // North of the road (−z) is uphill; it comes out from there, a way back.
    expect(rex.z).toBeCloseTo(base.z - r.side, 0);
    expect(rex.x).toBeLessThan(base.x + 60 - r.behind + 3);
  });

  it('keeps after you when you get out of the car', () => {
    const out = chase(() => 10, 5);
    out.p.vehicle = null;
    out.p.foot = { x: out.p.x, y: 2, z: out.p.z };
    out.p.speed = 6;
    out.dinos.step(1 / 30, { time: 9, world: plain, players: [out.p], vehicles: [] });
    expect(out.dinos.chasing()).toBe('sam');
  });

  it('closes in on someone running, faster than they run, and catches them in its jaws', () => {
    const gaps: number[] = [];
    const run = chase(() => 6, 60, (gap) => gaps.push(gap), { foot: true });
    // About 20 seconds from 35 m back: time to reach a car or a hut.
    expect(run.ended).toBeGreaterThan(12);
    expect(run.ended).toBeLessThan(30);
    expect(gaps.at(-1)!).toBeLessThan(r.reach);
    expect(run.log.filter((l) => l.startsWith('grab'))).toHaveLength(1);
    expect(rams(run.log)).toBe(0);
    expect(run.dinos.chasing()).toBeNull();
    expect(run.rex.state).toBe('hold');
    // Shaken, then bitten, as when it hunts.
    for (let t = 0; t < predatorRules.rex.hold + 0.5; t += 1 / 30) run.dinos.step(1 / 30, { time: 60, world: plain, players: [run.p], vehicles: [] });
    expect(run.log).toContain(`bitten rex ${predatorRules.rex.bite}`);
  });

  it('catches someone walking or standing much sooner, and never outruns its top speed doing it', () => {
    const walk = chase(() => 1.5, 30, undefined, { foot: true });
    expect(walk.ended).toBeLessThan(10);
    expect(walk.log.some((l) => l.startsWith('grab'))).toBe(true);
    const stand = chase(() => 0, 30, undefined, { foot: true });
    expect(stand.ended).toBeLessThan(walk.ended + 1);
  });

  it('can’t catch a hero faster than it, but doesn’t give up either', () => {
    const fast = chase(() => 25, 30, undefined, { foot: true });
    expect(fast.log.some((l) => l.startsWith('grab'))).toBe(false);
    expect(fast.dinos.chasing()).toBe('sam');
  });

  it('bites Mr. Hangreen where he stands, too heavy to pick up', () => {
    const run = chase(() => 3, 30, undefined, { foot: true, heavy: true });
    expect(run.log.some((l) => l.startsWith('grab'))).toBe(false);
    expect(run.log).toContain(`bitten rex ${predatorRules.rex.bite}`);
  });

  it('gives up the burst at the water', () => {
    // Dry land, then the bay 200 m along the route.
    const shore = flatWorld({ height: (x) => (x > base.x + 200 ? -4 : 2), waterLevel: 0 });
    const boat = chase(() => 12, 60, undefined, { world: shore });
    expect(boat.dinos.chasing()).toBeNull();
    expect(boat.ended).toBeLessThan((200 - 60) / 12 + 2);
    expect(boat.rex.x).toBeLessThan(base.x + 200);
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
  const { generator, ranger } = parkStorySpots(testPark);
  const tree = storySpots.tree;
  /** The escape's way: from the fort to the tree, past it, then on to the landing. */
  const way = [generator, { x: tree.x + 60, z: tree.z + 40 }, tree, { x: tree.x - 300, z: tree.z }, { x: tree.x - 300, z: tree.z + 400 }, { x: ranger.x, z: ranger.z + 400 }, ranger];
  const lengths = way.slice(1).map((q, i) => Math.hypot(q.x - way[i].x, q.z - way[i].z));
  const along = (d: number): Point => {
    for (let i = 0; i < lengths.length; i++) {
      if (d <= lengths[i]) return { x: way[i].x + ((way[i + 1].x - way[i].x) * d) / lengths[i], z: way[i].z + ((way[i + 1].z - way[i].z) * d) / lengths[i] };
      d -= lengths[i];
    }
    return ranger;
  };
  const treeAt = lengths[0] + lengths[1];

  function story(stage: 'crossing' | 'escape' = 'escape') {
    const dinos = new Dinosaurs(testPark, plain, { seed: 45 });
    const state = new SharedState(blackoutState());
    const park = new ParkStory(testPark, dinos, state);
    state.set('bo:stage', stage);
    state.set('park:power', stage === 'escape');
    state.set('park:storm', true);
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    // Only the T. rex about, chasing the car as it would.
    for (const q of dinos.dinos) if (q !== rex) Object.assign(q, { state: 'asleep', timer: 1e9 });
    const { p: me, vehicle, log } = car();
    me.id = 'me';
    const town: Town = { time: 0, world: plain, players: [me], vehicles: [] };
    let d = 0;
    /** Drives on along the way at `speed` for `seconds`; a speed of 0, or `foot`, is on foot; `hidden`, in a hut. */
    const drive = (speed: number, seconds: number, until?: () => boolean, how: { foot?: boolean; hidden?: boolean } = {}) => {
      const afoot = how.foot || !speed;
      for (let t = 0; t < seconds && !until?.(); t += 1 / 10) {
        d += speed / 10;
        const p = along(d);
        Object.assign(me, { x: p.x, z: p.z, speed, vehicle: afoot ? null : vehicle, foot: afoot ? { x: p.x, y: 2, z: p.z } : null, hidden: !!how.hidden });
        town.time += 1 / 10;
        dinos.step(1 / 10, town);
        park.step(1 / 10, [{ id: 'me', x: p.x, z: p.z, sheltered: !!how.hidden, ...(afoot ? { going: speed } : { driving: speed }) }]);
      }
      return along(d);
    };
    const travelled = () => d;
    return { dinos, state, park, rex, drive, travelled, me, log };
  }

  it('never comes on the crossing', () => {
    const s = story('crossing');
    s.drive(12, 60);
    expect(s.dinos.chasing()).toBeNull();
    expect(s.state.get('bo:chase')).toBe(0);
    expect(s.park.story.objective().text).not.toMatch(/T\. rex/);
  });

  it('comes once a car drives away from the fort, from behind it, in a flash', () => {
    const s = story();
    const at = s.drive(12, (r.from - 20) / 12);
    expect(Math.hypot(at.x - generator.x, at.z - generator.z)).toBeLessThan(r.from);
    expect(s.dinos.chasing()).toBeNull();
    s.drive(12, 5, () => s.dinos.chasing() !== null);
    expect(s.dinos.chasing()).toBe('me');
    expect(s.state.get('bo:chase')).toBe(1);
    expect(s.park.story.objective().text).toMatch(/T\. rex/);
    // Behind the car, on the line it drove.
    const now = along(s.travelled());
    const ahead = along(s.travelled() + 1);
    const behind = (s.rex.x - now.x) * (ahead.x - now.x) + (s.rex.z - now.z) * (ahead.z - now.z);
    expect(behind).toBeLessThan(0);
    expect(Math.hypot(s.rex.x - now.x, s.rex.z - now.z)).toBeGreaterThan(r.behind - 5);
    expect(Math.hypot(s.rex.x - now.x, s.rex.z - now.z)).toBeLessThan(r.behind + 5);
  });

  it('comes for someone running away on foot too, but not for someone standing about', () => {
    const s = story();
    s.drive(0, 20);
    s.drive(1, 20, undefined, { foot: true });
    expect(s.dinos.chasing()).toBeNull();
    s.drive(6, 60, () => s.dinos.chasing() !== null, { foot: true });
    expect(s.dinos.chasing()).toBe('me');
    expect(s.state.get('bo:chase')).toBe(1);
    expect(s.park.story.objective().text).toBe("The T. rex is behind you! Don't stop!");
  });

  it('catches you on foot if you can’t get away, and the next burst waits until you’ve gone 500 m more', () => {
    const s = story();
    s.drive(12, 30, () => s.dinos.chasing() !== null);
    expect(s.state.get('bo:chase')).toBe(1);
    // Out of the car and off on foot, slowly.
    s.drive(3, 30, () => s.log.some((l) => l.startsWith('grab')), { foot: true });
    expect(s.log.some((l) => l.startsWith('grab'))).toBe(true);
    s.drive(0, 1);
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(12, (r.again - 30) / 12);
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(12, 6, () => s.state.get('bo:chase') !== 2);
    expect(s.state.get('bo:chase')).toBe(3);
  });

  it('stops at the tree and hangs back, then bursts out again 500 m on', () => {
    const s = story();
    s.drive(12, 400, () => s.travelled() > treeAt - r.tree - 2);
    expect(s.state.get('bo:chase')).toBe(1);
    s.drive(5, 10, () => s.state.get('bo:chase') !== 1);
    expect(s.state.get('bo:chase')).toBe(2);
    expect(Math.hypot(along(s.travelled()).x - tree.x, along(s.travelled()).z - tree.z)).toBeLessThanOrEqual(r.tree + 1);
    expect(s.rex.chase?.lull).toBe(true);
    expect(s.park.story.objective().text).toMatch(/landing/i);
    const lulled = s.travelled();
    s.drive(12, (r.again - 30) / 12);
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(12, 6, () => s.state.get('bo:chase') !== 2);
    expect(s.state.get('bo:chase')).toBe(3);
    expect(s.travelled() - lulled).toBeGreaterThanOrEqual(r.again);
    expect(s.rex.chase?.lull).toBe(false);
    const now = along(s.travelled());
    expect(Math.hypot(s.rex.x - now.x, s.rex.z - now.z)).toBeLessThan(r.behind + r.side + 5);
  });

  it('keeps after you out of the car; a hut makes it wait until you’ve gone on 500 m', () => {
    const s = story();
    s.drive(12, 30, () => s.dinos.chasing() !== null);
    expect(s.state.get('bo:chase')).toBe(1);
    // Out of the car and running: still after you.
    s.drive(6, 2, undefined, { foot: true });
    expect(s.dinos.chasing()).toBe('me');
    expect(s.state.get('bo:chase')).toBe(1);
    // Into a hut: the burst is off.
    s.drive(0, 2, undefined, { hidden: true });
    expect(s.dinos.chasing()).toBeNull();
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(12, (r.again - 30) / 12);
    expect(s.state.get('bo:chase')).toBe(2);
    s.drive(12, 6, () => s.state.get('bo:chase') !== 2);
    expect(s.state.get('bo:chase')).toBe(3);
  });

  it('stops short at the gate, stands side on and roars, then runs off, and the round-up follows once it’s away', () => {
    const s = story();
    const gate = testPark.gate;
    s.drive(14, 600, () => s.state.get('bo:chase') === 5 || s.state.get('bo:chase') === 4);
    expect(s.state.get('bo:chase')).toBe(5);
    // Outside the gate, on the far side from the landing.
    const outside = () => Math.hypot(s.rex.x - gate.x, s.rex.z - gate.z);
    const side = (p: { x: number; z: number }) => Math.hypot(p.x - ranger.x, p.z - ranger.z) - Math.hypot(gate.x - ranger.x, gate.z - ranger.z);
    let roared = false,
      stood = false;
    s.dinos.calls.length = 0;
    for (let t = 0; t < 8 && s.state.get('bo:chase') === 5; t += 0.1) {
      s.drive(0.001, 0.1);
      if (s.rex.state === 'roar') {
        roared = true;
        expect(outside()).toBeLessThan(predatorRules.stand.back + 2);
        expect(side(s.rex)).toBeGreaterThan(0);
        expect(s.rex.speed).toBe(0);
        // Side on to the car: its heading well across the line to it.
        const to = { x: s.me.x - s.rex.x, z: s.me.z - s.rex.z };
        const along = (-Math.sin(s.rex.yaw) * to.x - Math.cos(s.rex.yaw) * to.z) / Math.hypot(to.x, to.z);
        expect(Math.abs(along)).toBeLessThan(0.6);
        stood = true;
      }
    }
    expect(roared && stood).toBe(true);
    expect(s.state.get('bo:chase')).toBe(4);
    expect(s.dinos.chasing()).toBeNull();
    // Off at a run, back toward its paddock.
    s.drive(0.001, 1);
    expect(s.rex.speed).toBeGreaterThan(9);
    expect(s.rex.lured).toBeTruthy();
    // Still close by: the escape isn't over yet.
    Object.assign(s.rex, { x: ranger.x + 40, z: ranger.z });
    s.drive(0, 2);
    expect(s.state.get('bo:stage')).toBe('escape');
    // Off out of sight, it is.
    Object.assign(s.rex, { x: ranger.x + 400, z: ranger.z });
    s.drive(0, 0.5);
    expect(s.state.get('bo:stage')).toBe('roundup');
  });

  // The kill (specs/45-mesozoic-mountain.md#the-chase).
  it('leaves the car for a parasaurolophus by Parasaur Hollow, kills it with three bites, feeds, then comes to the gate once you’ve talked it over at the landing', () => {
    const s = story();
    const k = parkStoryRules.kill;
    const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
    const victim = s.dinos.dinos.find((d) => d.species === 'parasaur')!;
    Object.assign(victim, { state: 'graze', timer: 1e6 });
    s.drive(14, 600, () => s.state.get('bo:chase') === 6 || (s.state.get('bo:chase') as number) >= 4);
    expect(s.state.get('bo:chase')).toBe(6);
    const car = along(s.travelled());
    expect(dist(car, storySpots.kill)).toBeLessThan(k.reach + 1);
    // It bolts out behind the car, between it and the T. rex, which leaves the car for it.
    expect(dist(victim, car)).toBeGreaterThan(k.behind - 4);
    expect(dist(victim, car)).toBeLessThan(dist(s.rex, car));
    expect(s.dinos.chasing()).toBeNull();
    expect(s.park.story.objective().text).toMatch(/landing/i);
    // Three bites, 0.8 s apart; then it's down and the T. rex feeds.
    const bites: number[] = [];
    let t = 0;
    s.dinos.calls.length = 0;
    for (; t < 12 && victim.state !== 'asleep'; t += 0.1) {
      s.drive(14, 0.1);
      if (s.dinos.calls.some((c) => c.what === 'bite')) bites.push(t);
      s.dinos.calls.length = 0;
    }
    expect(bites).toHaveLength(k.bites);
    for (let i = 1; i < bites.length; i++) expect(bites[i] - bites[i - 1]).toBeCloseTo(k.every, 0);
    expect(victim.state).toBe('asleep');
    s.drive(14, 2);
    expect(s.rex.state).toBe('eat');
    expect(dist(s.rex, victim)).toBeLessThan(10);
    // On to the landing: it stays at its kill, and the escape waits, however long you talk.
    s.drive(14, 600, () => dist(along(s.travelled()), ranger) < blackoutRules.home - 1);
    expect(s.state.get('bo:chase')).toBe(6);
    s.drive(0, k.talk - 1);
    expect(s.state.get('bo:chase')).toBe(6);
    expect(s.rex.state).toBe('eat');
    expect(victim.state).toBe('asleep');
    s.drive(0, 2);
    expect(s.state.get('bo:chase')).toBe(5);
    // Up the road to just outside the gate, where it stops short, roars and runs off.
    const gate = testPark.gate;
    let roared = false;
    for (let w = 0; w < 15 && s.state.get('bo:chase') === 5; w += 0.1) {
      s.drive(0, 0.1);
      expect(s.state.get('bo:stage')).toBe('escape');
      if (s.rex.state === 'roar') {
        roared = true;
        expect(dist(s.rex, gate)).toBeLessThan(predatorRules.stand.back + 2);
      }
    }
    expect(roared).toBe(true);
    expect(s.state.get('bo:chase')).toBe(4);
    // The kill lies where it fell.
    expect(victim.state).toBe('asleep');
    Object.assign(s.rex, { x: ranger.x + 400, z: ranger.z });
    s.drive(0, 0.5);
    expect(s.state.get('bo:stage')).toBe('roundup');
  });

  it('comes to the gate from its kill even if you got to the landing without driving the road', () => {
    const s = story();
    const victim = s.dinos.dinos.find((d) => d.species === 'parasaur')!;
    Object.assign(victim, { state: 'graze', timer: 1e6 });
    s.drive(14, 600, () => s.state.get('bo:chase') === 6 || (s.state.get('bo:chase') as number) >= 4);
    expect(s.state.get('bo:chase')).toBe(6);
    s.drive(14, 4);
    // Straight to the landing.
    for (let t = 0; t < parkStoryRules.kill.talk + 1; t += 0.1) {
      s.dinos.step(0.1, { time: 0, world: plain, players: [Object.assign(s.me, { x: ranger.x, z: ranger.z, speed: 0 })], vehicles: [] });
      s.park.step(0.1, [{ id: 'me', x: ranger.x, z: ranger.z, sheltered: false }]);
    }
    expect(s.state.get('bo:chase')).toBe(5);
    expect(Math.hypot(s.rex.x - testPark.gate.x, s.rex.z - testPark.gate.z)).toBeLessThan(predatorRules.stand.from);
  });

  it('roars again and again on your tail, and not in the lull', () => {
    const s = story();
    s.drive(14, 30, () => chasingState(s.state.get('bo:chase')));
    expect(s.rex.state).toBe('chase');
    expect(callRepeat(s.rex)).toBe(7);
    s.dinos.hangBack();
    expect(callRepeat(s.rex)).toBeNull();
  });

  it('ends the escape anyway a while after you reach the landing', () => {
    const s = story();
    s.drive(14, 600, () => Math.hypot(along(s.travelled()).x - ranger.x, along(s.travelled()).z - ranger.z) < blackoutRules.home - 1);
    Object.assign(s.rex, { x: ranger.x + 20, z: ranger.z, state: 'asleep', timer: 1e6 });
    s.drive(0, blackoutRules.turnBack - 2);
    expect(s.state.get('bo:stage')).toBe('escape');
    s.drive(0, 3);
    expect(s.state.get('bo:stage')).toBe('roundup');
  });
});
