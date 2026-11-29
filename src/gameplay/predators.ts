// How Mesozoic Mountain's predators behave (specs/45-mesozoic-mountain.md#predators): the
// T. rex and raptors that hunt what moves, the pteranodons that carry people off, the thieving
// compys and the mosasaur in the bay. Each is a step for one of them, given the herd's tools.
import { V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import type { Point } from '../world/map';
import { island } from '../world/mesozoic';
import { dinoRules, type Dino, type DinoState } from './dinosaurs';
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
    /** How near the flankers come round before one goes in, m, and how far they back off from someone down. */
    close: 9,
    back: 5,
    lunge: 12,
    sight: 45,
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
  /** The T. rex after your car on the crossing (specs/45-mesozoic-mountain.md#the-chase). */
  chase: {
    /** Seconds of driving before it comes, how fast, and how far from Fort McDowell it won't, m. */
    delay: 8,
    speed: 5,
    from: 350,
    /** Within this of the fort it's over, m. */
    fort: 150,
    /** It appears this far back on your line, and tries to stay about this far behind, m. */
    behind: 35,
    gap: 18,
    /** m/s */
    min: 7,
    max: 17,
    /** Rams within this (m), for this much of the car, then drops back for so long, stood a moment. */
    reach: 7,
    ram: 6,
    recover: 4,
    pause: 1.5,
    /** It gives up this far behind (m), or after this long, and then lets you be (s). */
    lose: 90,
    time: 75,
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
  readonly dinos: Dino[];
  rand(): number;
  /** Seconds before a pteranodon may come for each player again. */
  readonly quiet: Map<string, number>;
  /** Seconds each player is still left be after being down. */
  readonly mercy: Map<string, number>;
  enter(d: Dino, state: DinoState, timer: number): void;
  /** Walks toward `to`, never through its fence; false if the fence stops it. */
  move(d: Dino, dt: number, to: Point, speed: number): boolean;
  /** Whether its fence lets it at (x, z) (always, for the free ones, and with the power off). */
  canReach(d: Dino, x: number, z: number): boolean;
  /** Somewhere to wander to. */
  roam(d: Dino): Point;
  call(d: Dino, what: 'roar' | 'screech' | 'shriek' | 'chirp' | 'snarl' | 'step'): void;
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
        p.grab('dino', d.id);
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
        herd.call(d, 'roar');
        d.calm = 2;
        return herd.enter(d, 'hunt', r.chase);
      }
      wander(herd, d, dt, 2.4);
    }
  }
}

/** A chase: whose car, the line still to run, and how long it has gone on. */
export interface Chase {
  prey: string;
  trail: Point[];
  time: number;
  /** Seconds it's still dropping back after a ram. */
  rest: number;
}

/** Called off: it stands where it is a moment, and lets you be `calm` seconds. */
export function endChase(herd: Herd, d: Dino, calm: number = predatorRules.chase.after) {
  d.chase = null;
  d.prey = null;
  d.calm = calm;
  d.home = { x: d.x, z: d.z };
  if (d.state !== 'asleep') herd.enter(d, 'roar', 2.5);
}

/** After your car, along the line you drove: on your tail at speed, ramming you if you dawdle. */
export function chaseStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.chase;
  const c = d.chase!;
  c.time += dt;
  const p = town.players.find((p) => p.id === c.prey && !p.hidden);
  // Out of the car, it hunts you as usual.
  if (p && !p.vehicle) return endChase(herd, d, 2);
  if (!p || c.time > r.time) return endChase(herd, d);
  if (dist(c.trail[c.trail.length - 1] ?? d, p) >= r.crumb) c.trail.push({ x: p.x, z: p.z });
  let gap = 0;
  let from: Point = d;
  for (const q of c.trail) {
    gap += dist(from, q);
    from = q;
  }
  gap += dist(from, p);
  if (gap > r.lose) return endChase(herd, d);
  c.rest -= dt;
  let speed = Math.max(r.min, Math.min(r.max, Math.abs(p.speed) + (gap - r.gap) * 0.5));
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
  if (Math.floor((d.distance + ran) / dinoRules.rexStep) > Math.floor(d.distance / dinoRules.rexStep)) herd.call(d, 'step');
  d.distance += ran;
  if (c.rest <= 0 && dist(d, p) < r.reach && inReach(p, d.y, predatorRules.up.rex)) {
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

/** Down, or just up again: not to be gone for. */
const spared = (herd: Herd, p: TownPlayer) => p.helpless || (herd.mercy.get(p.id) ?? 0) > 0;

/**
 * A raptor pack: the first of them comes at you slowly from in front while the others circle
 * round your sides; when they're close, one goes in, and then the pack holds off a while.
 */
export function raptorStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.raptor;
  const pack = herd.dinos.filter((q) => q.species === 'raptor' && q.pack === d.pack && q.state !== 'asleep');
  const leader = pack[0] === d;
  const holdOff = () => {
    for (const q of pack) q.calm = Math.max(q.calm, r.rest);
  };
  if (d.state === 'lunge') {
    const p = town.players.find((p) => p.id === d.prey && !p.hidden);
    // (Its own strike is what put them down.)
    if (!p || d.timer <= 0 || (!d.struck && spared(herd, p))) {
      holdOff();
      return herd.enter(d, 'graze', 2);
    }
    const f = forward(d.yaw);
    if (herd.canReach(d, p.x, p.z) && dist({ x: d.x + f.x, z: d.z + f.z }, p) < (p.vehicle ? 3 : r.reach) && inReach(p, d.y, predatorRules.up.raptor) && !d.struck) {
      d.struck = true;
      if (p.vehicle) {
        p.damageVehicle(r.car);
        p.thump(4);
      } else if (p.foot) {
        p.tumble(new V3(f.x * 5, 2.5, f.z * 5), 'tuck');
        p.bitten?.('raptor', r.bite);
        herd.mercy.set(p.id, predatorRules.mercy);
      }
      holdOff();
      d.foe = { x: p.x, z: p.z };
      return herd.enter(d, 'flee', 1.6);
    }
    if (!herd.move(d, dt, p, r.lunge)) d.speed = 0;
    return;
  }
  if (d.state === 'flee') {
    const from = d.foe ?? d;
    herd.move(d, dt, { x: d.x * 2 - from.x, z: d.z * 2 - from.z }, 8);
    if (d.timer <= 0) herd.enter(d, 'graze', 0.5);
    return;
  }
  // The pack hunts anyone any of them can see: holding still fools a T. rex, not a raptor.
  let prey: TownPlayer | null = null;
  for (const q of pack) {
    prey = town.players.find((p) => !p.hidden && !aloft(p, q.y) && dist(q, p) <= predatorRules.raptor.sight) ?? null;
    if (prey) break;
  }
  if (!prey) return wander(herd, d, dt, 2.2);
  const down = spared(herd, prey);
  if (d.state !== 'stalk') {
    herd.call(d, 'snarl');
    herd.enter(d, 'stalk', 15);
  }
  d.prey = prey.id;
  // Its station: in front for the leader, round each side and behind for the others.
  const facing = forward(prey.yaw);
  const at = prey;
  const stationOf = (k: number) => {
    const angle = k === 0 ? 0 : (k % 2 ? 1 : -1) * (1.7 + 0.5 * Math.floor((k - 1) / 2));
    const c = Math.cos(angle),
      s = Math.sin(angle);
    // Farther off while their prey is down.
    const out = (k === 0 ? r.close - 1 : r.close - 3) + (down ? r.back : 0);
    return { x: at.x + (facing.x * c - facing.z * s) * out, z: at.z + (facing.x * s + facing.z * c) * out };
  };
  const station = stationOf(pack.indexOf(d));
  // In once they've had their warning and the others are round (or it has waited long enough),
  // one at a time.
  const round = pack.every((q, k) => k === 0 || q.state === 'lunge' || dist(q, stationOf(k)) < 3) || d.timer < 7;
  const alone = !pack.some((q) => q.state === 'lunge' || q.state === 'flee');
  if (!down && alone && round && d.since >= r.warn && d.calm <= 0 && dist(d, prey) < r.close + 4 && herd.canReach(d, prey.x, prey.z) && herd.rand() < dt * 2) {
    herd.call(d, 'screech');
    return herd.enter(d, 'lunge', 3);
  }
  if (dist(d, station) > 1.5) {
    if (!herd.move(d, dt, station, leader ? 3.5 : 9)) d.speed = 0;
  } else {
    d.speed = 0;
    d.yaw = yawTo(prey.x - d.x, prey.z - d.z);
  }
  if (d.timer <= 0) herd.enter(d, 'graze', 2);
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
        p.grab('dino', d.id);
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
      swimmer.grab('dino', d.id);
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
