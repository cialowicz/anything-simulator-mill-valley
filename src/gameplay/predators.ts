// How Mesozoic Mountain's predators behave (specs/45-mesozoic-mountain.md#predators): the
// T. rex and raptors that hunt what moves, the pteranodons that carry people off, the thieving
// compys and the mosasaur in the bay. Each is a step for one of them, given the herd's tools.
import { V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import type { Point } from '../world/map';
import { island } from '../world/mesozoic';
import type { Dino, DinoState } from './dinosaurs';
import { spared, type Pack } from './raptor-pack';
import { aloft, inReach, type Town, type TownPlayer } from './town';

export const predatorRules = {
  /** How far off a moving or a still player is noticed: on foot (sneaking), and in a vehicle, m. */
  senses: { walking: 45, sneaking: 9, still: 9, driving: 90, parked: 14 },
  /** How far above or below itself each reaches (specs/45-mesozoic-mountain.md#reach), m. */
  up: { rex: 6, raptor: 3, compy: 1.5, mosa: 5 },
  rex: {
    /** Its jaws reach this far ahead of its middle, m. */
    reach: 5.5,
    /** Seconds it shakes someone before biting, and what the bite takes. */
    hold: 2.4,
    bite: 100,
    car: 40,
    /** Seconds of chasing before it gives up a player it can't reach. */
    chase: 20,
  },
  raptor: {
    reach: 2.2,
    bite: 14,
    car: 6,
    lunge: 12,
    sight: 45,
    /** It keeps after its prey out to this, m. */
    lose: 70,
    /** Its half ring: how far off (round a car), how wide (radians), and the closest it creeps, m. */
    ring: 12,
    carRing: 7,
    arc: 3.6,
    strike: 3.5,
    /** How far it backs off from someone down, m. */
    back: 5,
    /** Faster than this (m/s) is running; slower than `still` is standing. */
    running: 5,
    still: 0.8,
    /** m/s: creeping in on someone still, to its place, round to it, and running them down. */
    creep: 0.8,
    slow: 2.2,
    hurry: 6.5,
    run: 8.4,
    /** Running them down: flankers aim this far ahead (s) and to the side (m); one this near goes in. */
    lead: 1.1,
    flank: 5,
    catch: 3.5,
    /** Seconds between their calls. */
    call: [1.2, 2.8] as [number, number],
    /** Seconds they stalk before the first lunge, and that the pack holds off after any. */
    warn: 4,
    rest: 7,
  },
  /** Seconds after someone is down that raptors and compys leave them be (specs/45-mesozoic-mountain.md#raptors). */
  mercy: 5,
  ptero: {
    height: 42,
    speed: 16,
    dive: 26,
    carry: 4,
    lift: 9,
    damage: 15,
    range: 260,
    /** Its warning: seconds it circles you before diving, this far out and this high, m. */
    circle: 7,
    around: 20,
    above: 13,
    /**
     * Seconds before one first comes for you, and between one coming and the next; how long a hit
     * keeps them off, and hiding; and how long it makes off for.
     */
    first: [30, 60] as [number, number],
    rest: [90, 180] as [number, number],
    scared: 180,
    hidden: 30,
    flee: 6,
  },
  /** The T. rex after your car on the escape from Fort McDowell (specs/45-mesozoic-mountain.md#the-chase). */
  /**
   * At the gate (specs/45-mesozoic-mountain.md#the-chase): it runs on to `back` m outside it and
   * stops, turns side on (`side` radians off facing the car, at `turn` rad/s), roars `roar` s
   * after stopping and holds it `hold` s, then runs off. Only from within `from` m of that spot.
   */
  stand: { back: 8, side: 1.2, turn: 1.6, roar: 1, hold: 3, from: 80 },
  /** Standing at the fork (#the-fork): it turns to watch anyone within `watch` m, roars at a car within `bluff`, hunts someone on foot within `foot`. */
  guard: { watch: 150, bluff: 20, foot: 15, again: 6 },
  chase: {
    /**
     * It comes for a car driven at least `speed` fast, or anyone out of a vehicle going at least
     * `foot` (m/s), at least `from` m from the generator.
     */
    speed: 5,
    foot: 1.5,
    from: 150,
    /** It appears this far back on your line, and tries to stay about this far behind, m. */
    behind: 35,
    gap: 18,
    /** m/s */
    min: 7,
    max: 20,
    /** Rams within this (m), only a car going slower than this (m/s), for this much of it; then drops back for so long, stood a moment. */
    reach: 7,
    stopped: 2,
    ram: 6,
    recover: 4,
    pause: 1.5,
    /** Out of a vehicle it closes in this much faster than you go, m/s, and catches you within `reach`. */
    gain: 1.5,
    /** Left this far behind on your line it makes up the ground unseen, to this far, m. */
    unseen: 110,
    catchUp: 100,
    /** In the lull it hangs this far back on your line, m. */
    lull: 130,
    /** It stops for the lull at the fallen tree, as a car comes within this of it, and bursts out again after this much more driving, m. */
    tree: 8,
    again: 500,
    /** Bursting out again, it comes from this far to one side of your line, m. */
    side: 12,
    /** Once it's over it lets you be for this long, s. */
    after: 25,
    /** Your line is kept every so far, m. */
    crumb: 2,
  },
  compy: { nip: 4, sense: 14 },
  mosa: { sense: 90, speed: 9, bite: 70, reach: 5, boat: 12 },
};

/** What a predator's step needs of the herd. */
export interface Herd {
  readonly world: PhysicsWorld;
  /** What its dinosaurs hold people by (./dinosaurs.ts HerdPlan). */
  readonly name: string;
  readonly dinos: Dino[];
  rand(): number;
  /** Seconds before a pteranodon may come for each player again. */
  readonly quiet: Map<string, number>;
  /** Seconds each player is still left be after being down. */
  readonly mercy: Map<string, number>;
  /** What each raptor pack knows of its hunt. */
  readonly packs: Map<number, Pack>;
  enter(d: Dino, state: DinoState, timer: number): void;
  /** Sends it off toward its own paddock. */
  retire(d: Dino): void;
  /** Walks toward `to`, never through its fence; false if the fence stops it. */
  move(d: Dino, dt: number, to: Point, speed: number): boolean;
  /** Whether its fence lets it at (x, z) (always, for the free ones, and with the power off). */
  canReach(d: Dino, x: number, z: number): boolean;
  /** Somewhere to wander to. */
  roam(d: Dino): Point;
  call(d: Dino, what: 'roar' | 'screech' | 'shriek' | 'chirp' | 'snarl'): void;
}

const forward = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether a predator at `d` notices `p`: moving and loud carries farthest; hidden, never. */
export function notices(d: Point & { y: number }, p: TownPlayer) {
  if (p.hidden || aloft(p, d.y)) return false;
  const s = predatorRules.senses;
  const moving = Math.abs(p.speed) > 0.6;
  const range = p.vehicle ? (moving ? s.driving : s.parked) : moving ? (p.quiet ? s.sneaking : s.walking) : s.still;
  return dist(d, p) <= range;
}

const nearestNoticed = (d: Dino, town: Town, also: (p: TownPlayer) => boolean = () => true) => {
  let best: TownPlayer | null = null,
    distance = Infinity;
  for (const p of town.players) {
    const k = dist(d, p);
    if (k < distance && notices(d, p) && also(p)) {
      best = p;
      distance = k;
    }
  }
  return best;
};

/** Whoever it holds, while they're still there. */
const held = (d: Dino, town: Town) => town.players.find((p) => p.id === d.holding) ?? null;

/** Lets go of whoever it holds, flinging them. */
export function letGo(d: Dino, town: Town, fling = new V3(0, 0, 0)) {
  held(d, town)?.drop(fling);
  d.holding = null;
}

/** The T. rex: hunts what it notices, picks up someone on foot and bites; rams a car. */
export function rexStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.rex;
  const f = forward(d.yaw);
  const jaws = { x: d.x + f.x * r.reach * 0.8, z: d.z + f.z * r.reach * 0.8 };
  switch (d.state) {
    case 'hold': {
      const p = held(d, town);
      if (!p) return herd.enter(d, 'graze', 4);
      // Shaken, then bitten.
      if (!d.struck && d.since >= r.hold) {
        d.struck = true;
        p.bitten?.('rex', r.bite);
        letGo(d, town, new V3(f.x * 3, 1, f.z * 3));
        herd.call(d, 'roar');
        d.calm = 8;
        herd.enter(d, 'roar', 2.5);
      }
      return;
    }
    case 'roar':
      if (d.timer <= 0) herd.enter(d, 'graze', 4);
      return;
    case 'hunt': {
      const p = town.players.find((p) => p.id === d.prey && !p.hidden) ?? null;
      if (!p || d.timer <= 0) return herd.enter(d, 'graze', 3);
      // Lost: stops where it last knew, if they've gone still and quiet.
      if (notices(d, p) || !d.foe) d.foe = { x: p.x, z: p.z };
      if (herd.canReach(d, p.x, p.z) && dist(jaws, p) < (p.vehicle ? 4.5 : 2.6) && inReach(p, d.y, predatorRules.up.rex) && notices(d, p)) {
        if (p.vehicle) {
          p.damageVehicle(r.car);
          p.shoveVehicle(new V3(f.x * 9, 6, f.z * 9));
          p.thump(12);
          d.calm = 5;
          return herd.enter(d, 'roar', 2);
        }
        if (p.heavy) {
          // Too heavy to pick up (Mr. Hangreen): a bite where he stands.
          p.bitten?.('rex', r.bite);
          d.calm = 5;
          return herd.enter(d, 'roar', 2);
        }
        d.holding = p.id;
        p.grab(herd.name, d.id);
        return herd.enter(d, 'hold', r.hold + 1);
      }
      if (dist(d, d.foe) < 3 || !herd.move(d, dt, d.foe, 11)) {
        // At the fence, or where they were: roaring at them.
        d.yaw = yawTo(d.foe.x - d.x, d.foe.z - d.z);
        if (d.calm <= 0) {
          herd.call(d, 'roar');
          d.calm = 6;
        }
        d.speed = 0;
      }
      return;
    }
    default: {
      const p = nearestNoticed(d, town);
      if (p && d.calm <= 0) {
        d.prey = p.id;
        d.foe = { x: p.x, z: p.z };
        // Noticed: it snarls and comes for you (its snarl comes with the hunt).
        herd.call(d, 'snarl');
        d.calm = 2;
        return herd.enter(d, 'hunt', r.chase);
      }
      wander(herd, d, dt, 2.4);
    }
  }
}

/** A chase: whose, the line still to run, and how long it has gone on. */
export interface Chase {
  prey: string;
  trail: Point[];
  time: number;
  /** Seconds it's still dropping back after a ram. */
  rest: number;
  /** Hanging far back, out of sight, in the lull between bursts. */
  lull: boolean;
  /** Stopping short at the gate: where it stands, what it faces, whether it's there and how long since. */
  stand?: { at: Point; face: Point; arrived: boolean; time: number } | null;
}

/**
 * Called off: it turns away for its paddock and lets you be. If you got out of the car, it
 * stays where it is and hunts as usual after a moment.
 */
export function endChase(herd: Herd, d: Dino, onFoot = false) {
  d.chase = null;
  d.prey = null;
  d.calm = onFoot ? 2 : predatorRules.chase.after;
  d.home = { x: d.x, z: d.z };
  if (d.state === 'asleep') return;
  if (onFoot) return herd.enter(d, 'roar', 2.5);
  herd.retire(d);
}

/** How far the chasing `d` is behind `p`, along the line still to run. */
function trailGap(d: Dino, p: Point) {
  let gap = 0;
  let from: Point = d;
  for (const q of d.chase!.trail) {
    gap += dist(from, q);
    from = q;
  }
  return gap + dist(from, p);
}

/**
 * After you, along the line you took, whatever you're in or on. In a car: on your tail at speed,
 * closing right up if you dawdle and ramming you if you stop. Out of one: closing in faster than
 * you go, and catching you in its jaws. Left far behind, it makes up the ground out of sight; in
 * the lull it hangs back, out in the mist, and leaves you be. Hidden, or on or over the water,
 * you've got away from this burst.
 */
export function chaseStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.chase;
  const c = d.chase!;
  c.time += dt;
  if (c.stand) return standStep(herd, d, dt);
  const p = town.players.find((p) => p.id === c.prey && !p.hidden);
  if (!p || p.swimming || herd.world.ground(p.x, p.z, 1e4).y < herd.world.waterLevel) return endChase(herd, d);
  const afoot = !p.vehicle;
  if (dist(c.trail[c.trail.length - 1] ?? d, p) >= r.crumb) c.trail.push({ x: p.x, z: p.z });
  let gap = trailGap(d, p);
  if (!c.lull && gap > r.unseen) {
    // Out of sight: along your line to `catchUp` behind.
    let skip = gap - r.catchUp;
    while (skip > 0 && c.trail.length) {
      const to = c.trail[0];
      const k = dist(d, to);
      if (k <= skip) {
        d.x = to.x;
        d.z = to.z;
        skip -= k;
        c.trail.shift();
      } else {
        d.x += ((to.x - d.x) / k) * skip;
        d.z += ((to.z - d.z) / k) * skip;
        skip = 0;
      }
    }
    gap = trailGap(d, p);
  }
  c.rest -= dt;
  const keep = c.lull ? r.lull : r.gap;
  let speed = Math.max(c.lull ? 0 : r.min, Math.min(r.max, Math.abs(p.speed) + (afoot && !c.lull ? Math.min(r.gain, gap * 0.5) : (gap - keep) * 0.5)));
  if (c.rest > r.recover - r.pause) speed = 0;
  let left = speed * dt;
  let ran = 0;
  while (left > 0 && dist(d, p) > r.reach - 1) {
    const to = c.trail[0] ?? p;
    const k = dist(d, to);
    if (k > 1e-3) d.yaw = yawTo(to.x - d.x, to.z - d.z);
    if (k <= left) {
      d.x = to.x;
      d.z = to.z;
      left -= k;
      ran += k;
      if (!c.trail.length) break;
      c.trail.shift();
    } else {
      d.x += ((to.x - d.x) / k) * left;
      d.z += ((to.z - d.z) / k) * left;
      ran += left;
      left = 0;
    }
  }
  d.y = herd.world.ground(d.x, d.z, d.y + 3).y;
  d.speed = ran / Math.max(dt, 1e-6);
  d.distance += ran;
  if (afoot) {
    if (!c.lull && c.rest <= 0 && !p.helpless && dist(d, p) < r.reach && inReach(p, d.y, predatorRules.up.rex)) catchUp(herd, d, p);
    return;
  }
  if (!c.lull && c.rest <= 0 && Math.abs(p.speed) < r.stopped && dist(d, p) < r.reach && inReach(p, d.y, predatorRules.up.rex)) {
    const dx = p.x - d.x,
      dz = p.z - d.z;
    const l = Math.hypot(dx, dz) || 1;
    d.yaw = yawTo(dx, dz);
    p.damageVehicle(r.ram);
    p.shoveVehicle(new V3((dx / l) * 6, 2, (dz / l) * 6));
    p.thump(9);
    herd.call(d, 'roar');
    c.rest = r.recover;
  }
}

/**
 * Caught out of a vehicle (specs/45-mesozoic-mountain.md#the-chase): picked up, shaken and bitten
 * as when it hunts (`rexStep`'s hold), which ends this burst. Too heavy to pick up (Mr. Hangreen),
 * bitten where they stand, and it drops back a moment before it bites again.
 */
function catchUp(herd: Herd, d: Dino, p: TownPlayer) {
  d.yaw = yawTo(p.x - d.x, p.z - d.z);
  d.speed = 0;
  herd.call(d, 'roar');
  if (p.heavy) {
    p.bitten?.('rex', predatorRules.rex.bite);
    d.chase!.rest = predatorRules.chase.recover;
    return;
  }
  d.chase = null;
  d.prey = p.id;
  d.holding = p.id;
  p.grab(herd.name, d.id);
  herd.enter(d, 'hold', predatorRules.rex.hold + 1);
}

/**
 * Stopping short at the gate (specs/45-mesozoic-mountain.md#the-chase): on to its spot outside,
 * slowing; there, side on to the car, a roar, and off at a run.
 */
function standStep(herd: Herd, d: Dino, dt: number) {
  const r = predatorRules.stand;
  const s = d.chase!.stand!;
  s.time += dt;
  if (!s.arrived) {
    const k = dist(d, s.at);
    const step = Math.min(k, Math.min(predatorRules.chase.max, Math.max(2, k * 1.5)) * dt);
    if (k > 1e-3) d.yaw = yawTo(s.at.x - d.x, s.at.z - d.z);
    if (k > 1e-3) {
      d.x += ((s.at.x - d.x) / k) * step;
      d.z += ((s.at.z - d.z) / k) * step;
    }
    d.y = herd.world.ground(d.x, d.z, d.y + 3).y;
    d.speed = step / Math.max(dt, 1e-6);
    d.distance += step;
    if (k - step <= 0.3) {
      s.arrived = true;
      s.time = 0;
      d.speed = 0;
    }
    return;
  }
  d.speed = 0;
  // Side on to the car, its head toward it.
  const want = yawTo(s.face.x - d.x, s.face.z - d.z) + r.side;
  const turn = Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw));
  d.yaw += Math.max(-r.turn * dt, Math.min(r.turn * dt, turn));
  if (s.time >= r.roar && d.state !== 'roar') herd.enter(d, 'roar', 1e6);
  if (s.time >= r.roar + r.hold) {
    endChase(herd, d);
    d.hurry = true;
  }
}

/**
 * Standing in the road at the fork (specs/45-mesozoic-mountain.md#the-fork): it watches whoever
 * is near, roars at a car that comes close, and hunts only someone who walks right up to it.
 */
export function guardStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.guard;
  const g = d.guard!;
  const near = town.players.filter((p) => !p.hidden && dist(p, d) < r.watch).sort((a, b) => dist(a, d) - dist(b, d))[0];
  if (near && !near.vehicle && dist(near, d) < r.foot) {
    // Too close on foot, standing still or not: it comes for you.
    d.guard = null;
    d.prey = near.id;
    d.foe = { x: near.x, z: near.z };
    herd.call(d, 'snarl');
    d.calm = 2;
    return herd.enter(d, 'hunt', predatorRules.rex.chase);
  }
  // It holds its ground.
  d.speed = 0;
  if (dist(d, g.at) > 0.5) Object.assign(d, { x: g.at.x, z: g.at.z, y: herd.world.ground(g.at.x, g.at.z, d.y + 3).y });
  const face = near ?? g.face;
  const want = yawTo(face.x - d.x, face.z - d.z);
  const turn = Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw));
  d.yaw += Math.max(-dt, Math.min(dt, turn));
  if (near?.vehicle && dist(near, d) < r.bluff && d.calm <= 0) {
    d.calm = r.again;
    return herd.enter(d, 'roar', 2.5);
  }
  if (d.state === 'roar' && d.timer > 0) return;
  if (d.state !== 'watch') herd.enter(d, 'watch', 1e6);
}

/** Wandering: now and then off to somewhere new. */
export function wander(herd: Herd, d: Dino, dt: number, speed: number) {
  if (d.state === 'walk') {
    if (!d.target || dist(d, d.target) < 2 || d.timer <= 0 || !herd.move(d, dt, d.target, speed)) herd.enter(d, 'graze', 3 + herd.rand() * 8);
    return;
  }
  if (d.state !== 'graze') {
    if (d.timer <= 0) herd.enter(d, 'graze', 3);
    return;
  }
  if (d.timer <= 0) {
    d.target = herd.roam(d);
    herd.enter(d, 'walk', 30);
  }
}

/**
 * Pteranodons patrol the heights. Now and then one comes for someone: it circles them,
 * shrieking, then dives, picks them up and drops them.
 */
export function pteroStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.ptero;
  const home = d.home!;
  const ground = herd.world.ground(d.x, d.z, 1e4).y;
  const open = (p: TownPlayer) => !p.hidden && !!p.foot && !p.swimming && !p.helpless && dist(p, island) < island.radius;
  const prey = () => town.players.find((p) => p.id === d.prey && open(p));
  /** Flies toward a point in the air. */
  const fly = (to: V3, speed: number) => {
    const dx = to.x - d.x,
      dy = to.y - d.y,
      dz = to.z - d.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    const step = Math.min(l, speed * dt);
    d.x += (dx / l) * step;
    d.y += (dy / l) * step;
    d.z += (dz / l) * step;
    d.speed = step / Math.max(dt, 1e-6);
    if (Math.hypot(dx, dz) > 1) d.yaw = yawTo(dx, dz);
    d.distance += step;
  };
  /** Its prey got away under cover: back to patrolling, and they're left a while. */
  const giveUp = () => {
    if (d.prey) herd.quiet.set(d.prey, Math.min(r.hidden, herd.quiet.get(d.prey) ?? r.hidden));
    d.calm = r.hidden;
    herd.enter(d, 'fly', 10);
  };
  switch (d.state) {
    case 'circle': {
      const p = prey();
      if (!p) return giveUp();
      // Round them, a little ahead of where it is now, so it never cuts across overhead.
      const a = Math.atan2(d.z - p.z, d.x - p.x) + 0.6;
      fly(new V3(p.x + Math.cos(a) * r.around, p.y + r.above, p.z + Math.sin(a) * r.around), r.speed * 1.25);
      // The warning's time starts once it's there.
      if (!d.struck && dist(d, p) < r.around * 1.4) {
        d.struck = true;
        d.timer = r.circle;
      }
      if (d.timer > 0) return;
      if (!d.struck) return herd.enter(d, 'fly', 10);
      herd.call(d, 'shriek');
      return herd.enter(d, 'dive', 12);
    }
    case 'dive': {
      const p = prey();
      if (!p) return giveUp();
      fly(new V3(p.x, p.y + 1.2, p.z), r.dive);
      if (Math.hypot(d.x - p.x, d.y - p.y - 1.2, d.z - p.z) < 2.5) {
        if (p.heavy) {
          p.bitten?.('ptero', r.damage);
          d.calm = r.rest[0];
          return herd.enter(d, 'fly', 10);
        }
        d.holding = p.id;
        p.grab(herd.name, d.id);
        const f = forward(d.yaw);
        d.target = { x: d.x + f.x * 50, z: d.z + f.z * 50 };
        return herd.enter(d, 'carry', r.carry);
      }
      if (d.timer <= 0) herd.enter(d, 'fly', 10);
      return;
    }
    case 'carry': {
      const to = d.target ?? home;
      fly(new V3(to.x, herd.world.ground(to.x, to.z, 1e4).y + r.lift + 2, to.z), 9);
      if (d.timer <= 0 || !held(d, town)) {
        held(d, town)?.hurt(r.damage);
        const f = forward(d.yaw);
        letGo(d, town, new V3(f.x * 5, 0, f.z * 5));
        d.calm = r.rest[0];
        herd.enter(d, 'fly', 10);
      }
      return;
    }
    case 'flee': {
      const from = d.foe ?? home;
      const dx = d.x - from.x,
        dz = d.z - from.z;
      const l = Math.hypot(dx, dz) || 1;
      fly(new V3(d.x + (dx / l) * 40, Math.max(ground + 20, d.y + 10), d.z + (dz / l) * 40), r.dive);
      if (d.timer <= 0) herd.enter(d, 'fly', 10);
      return;
    }
    default: {
      if (d.state !== 'fly') herd.enter(d, 'fly', 10);
      // Round its home in a wide circle, high up.
      const a = d.since * (r.speed / 90) + d.id * 2.1;
      const to = { x: home.x + Math.cos(a) * 90, z: home.z + Math.sin(a) * 90 };
      fly(new V3(to.x, Math.max(ground + 20, herd.world.ground(home.x, home.z, 1e4).y + r.height), to.z), r.speed);
      if (d.calm > 0) return;
      // One at a time to each, and not again for a good while.
      const after = (p: TownPlayer) =>
        herd.dinos.some((q) => q !== d && q.species === 'ptero' && q.prey === p.id && (q.state === 'circle' || q.state === 'dive' || q.state === 'carry'));
      const p = town.players.find((p) => open(p) && dist(p, d) < r.range && (herd.quiet.get(p.id) ?? 1) <= 0 && !after(p));
      if (p && herd.rand() < dt * 0.5) {
        d.prey = p.id;
        herd.quiet.set(p.id, r.rest[0] + herd.rand() * (r.rest[1] - r.rest[0]));
        herd.call(d, 'shriek');
        herd.enter(d, 'circle', 30);
      }
    }
  }
}

/** Compys: sneak up on someone standing still and nip; run off if run at. */
export function compyStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const near = town.players.find((p) => !p.hidden && p.foot && dist(p, d) < predatorRules.compy.sense && inReach(p, d.y, predatorRules.up.compy));
  if (d.state === 'flee') {
    const from = d.foe ?? d;
    herd.move(d, dt, { x: d.x * 2 - from.x, z: d.z * 2 - from.z }, 6);
    if (d.timer <= 0) herd.enter(d, 'graze', 2);
    return;
  }
  if (near && Math.abs(near.speed) > 3 && dist(near, d) < 8) {
    d.foe = { x: near.x, z: near.z };
    herd.call(d, 'chirp');
    return herd.enter(d, 'flee', 3);
  }
  if (near && d.calm <= 0 && Math.abs(near.speed) < 0.6 && !spared(herd, near)) {
    if (dist(near, d) < 1) {
      near.bitten?.('compy', predatorRules.compy.nip);
      d.calm = 6;
      d.foe = { x: near.x, z: near.z };
      return herd.enter(d, 'flee', 2);
    }
    if (d.state !== 'stalk') herd.enter(d, 'stalk', 8);
    herd.move(d, dt, near, 2);
    if (d.timer <= 0) herd.enter(d, 'graze', 2);
    return;
  }
  wander(herd, d, dt, 1.6);
}

/** The mosasaur: swims the bay round the island, and takes swimmers; it bumps boats. */
export function mosaStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.mosa;
  const water = herd.world.waterLevel;
  /** Swims toward (x, z) where there's water enough, just under the surface. */
  const swim = (to: Point, speed: number) => {
    const dx = to.x - d.x,
      dz = to.z - d.z;
    const want = yawTo(dx, dz);
    const turn = Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw));
    d.yaw += Math.max(-dt * 1.2, Math.min(dt * 1.2, turn));
    const f = forward(d.yaw);
    const x = d.x + f.x * speed * dt,
      z = d.z + f.z * speed * dt;
    if (herd.world.ground(x, z, water).y > water - 3) return false;
    d.x = x;
    d.z = z;
    d.speed = speed;
    d.distance += speed * dt;
    return true;
  };
  d.y = water - 2.2;
  if (d.state === 'hold') {
    const p = held(d, town);
    if (!p || d.since > 2) {
      p?.bitten?.('mosa', r.bite);
      letGo(d, town);
      d.calm = 12;
      herd.enter(d, 'fly', 4);
    }
    return;
  }
  const swimmer = d.calm <= 0 ? town.players.find((p) => !p.hidden && p.swimming && dist(p, d) < r.sense && inReach(p, water, predatorRules.up.mosa)) : undefined;
  if (swimmer) {
    const f = forward(d.yaw);
    if (dist({ x: d.x + f.x * 4, z: d.z + f.z * 4 }, swimmer) < r.reach) {
      if (swimmer.heavy) {
        swimmer.bitten?.('mosa', r.bite);
        d.calm = 12;
        return;
      }
      d.holding = swimmer.id;
      swimmer.grab(herd.name, d.id);
      herd.call(d, 'roar');
      return herd.enter(d, 'hold', 3);
    }
    if (d.state !== 'hunt') herd.enter(d, 'hunt', 30);
    swim(swimmer, r.speed);
    return;
  }
  const boat = town.players.find((p) => p.vehicle && d.calm <= 0 && dist(p, d) < r.boat && inReach(p, water, predatorRules.up.mosa));
  if (boat) {
    boat.damageVehicle(10);
    const f = forward(d.yaw);
    boat.shoveVehicle(new V3(f.x * 3, 2, f.z * 3));
    boat.thump(6);
    d.calm = 15;
  }
  // Round the island, offshore.
  if (!d.target || dist(d, d.target) < 25 || d.timer <= 0) {
    d.target = herd.roam(d);
    herd.enter(d, 'fly', 40);
  }
  if (!swim(d.target, 4)) d.target = null;
}
