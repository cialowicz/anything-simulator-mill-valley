// Life under Richardson Bay: fish schools that scatter from divers, cruising leopard sharks,
// gliding bat rays, harbor seals that come up for air, and crabs on the floor. Nothing here
// hurts you, and a shot knocks one out for a while. Plus where reefs, kelp and a sunken
// sailboat sit on the floor.
import type { PhysicsWorld } from '../physics/world';
import type { Target } from './simulation';
import { hash } from '../world/trees';
import { kelpTallest } from '../world/models/props';
import { farFromAll, nearestPlayer, playerForTurn, type Town } from './town';

export type SeaKind = 'fish' | 'shark' | 'ray' | 'seal' | 'crab';

export interface Creature {
  id: number;
  kind: SeaKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Where it's swimming to. */
  target: { x: number; z: number; y: number } | null;
  timer: number;
  school: School | null;
  /** For school fish: place within the school. */
  offset: { x: number; y: number; z: number };
  /** Seals: seconds until the next breath. */
  breath: number;
  /** Knocked out: seconds until it comes to (specs/20-water.md). */
  down: number;
}

export interface School {
  x: number;
  y: number;
  z: number;
  target: { x: number; z: number };
  members: Creature[];
}

export const seaRules = {
  minDepth: 2,
  scare: 4,
  range: 150,
  /** Nothing turns up closer than this to a swimmer, m: the water is clear enough to see it. */
  near: 60,
  despawn: 260,
  counts: { schools: 4, shark: 2, ray: 2, seal: 2, crab: 6 },
  /** Seconds a hit knocks one out for, and how fast a limp one drifts up, m/s, to this far under the surface. */
  out: 15,
  drift: 1,
  under: 0.25,
  /**
   * Under the bay's ice in winter, nothing's middle comes higher than this far below the water,
   * m: the renderer lifts each 0.2 m, and a shark's fin stands 0.43 m over its middle, so none
   * pokes up through the ice.
   */
  underIce: 0.7,
  /** Kelp grows only where the floor is at least this deep, m: its tallest frond and half a meter more, so none sticks out of the water or the ice. */
  kelpDepth: kelpTallest + 0.5,
};

/** Each kind's body as something to hit: its radius and half its height, m. */
const bodies: Record<SeaKind, { radius: number; half: number }> = {
  fish: { radius: 0.25, half: 0.2 },
  shark: { radius: 0.55, half: 0.35 },
  ray: { radius: 0.75, half: 0.2 },
  seal: { radius: 0.5, half: 0.35 },
  crab: { radius: 0.25, half: 0.15 },
};

const pace: Record<SeaKind, number> = { fish: 1.2, shark: 1.5, ray: 1.1, seal: 2.2, crab: 0.3 };

export class SeaLife {
  readonly creatures: Creature[] = [];
  readonly schools: School[] = [];
  private rand: () => number;
  private nextId = 0;

  constructor(
    private readonly world: PhysicsWorld,
    /** Water depth at (x, z), positive under water. */
    private readonly depthAt: (x: number, z: number) => number,
    options: { seed: number },
  ) {
    let s = options.seed >>> 0 || 1;
    this.rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /** The bay's floor at (x, z): asked from under the surface, so the ice in winter or a dock's deck isn't taken for it. */
  private floor(x: number, z: number) {
    return this.world.ground(x, z, this.world.waterLevel - 0.5).y;
  }

  /** The highest a creature's middle goes at (x, z): the surface, or under ice (which the world stands things on) far enough below it to stay hidden. */
  private ceiling(x: number, z: number) {
    const top = this.world.waterLevel;
    return this.world.ground(x, z, top).surface === 'ice' ? top - seaRules.underIce : top;
  }

  /** A random spot in deep enough water from `min` to `radius` m from (x, z), or null. */
  private spot(x: number, z: number, radius: number, min = 0) {
    for (let tries = 0; tries < 30; tries++) {
      const a = this.rand() * Math.PI * 2,
        r = min + this.rand() * (radius - min);
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (this.depthAt(px, pz) >= seaRules.minDepth + 0.5) return { x: px, z: pz };
    }
    return null;
  }

  private make(kind: SeaKind, x: number, z: number, school: School | null): Creature {
    const floor = this.floor(x, z);
    const top = this.ceiling(x, z);
    const y = kind === 'crab' ? floor : kind === 'ray' ? floor + 0.6 : kind === 'seal' ? top - 1.5 : floor + (top - floor) * (0.3 + this.rand() * 0.4);
    const c: Creature = {
      id: this.nextId++,
      kind,
      x,
      y,
      z,
      yaw: this.rand() * Math.PI * 2,
      speed: 0,
      target: null,
      timer: 0,
      school,
      offset: { x: (this.rand() - 0.5) * 3, y: (this.rand() - 0.5) * 1.2, z: (this.rand() - 0.5) * 3 },
      breath: 8 + this.rand() * 12,
      down: 0,
    };
    this.creatures.push(c);
    return c;
  }

  /** Fills the bay around a point with life, if there's water nearby. */
  spawnAll(center: { x: number; z: number }) {
    const want = seaRules.counts;
    while (this.schools.length < want.schools) {
      const p = this.spot(center.x, center.z, seaRules.range, seaRules.near);
      if (!p) break;
      const floor = this.floor(p.x, p.z);
      const school: School = { x: p.x, y: floor + (this.ceiling(p.x, p.z) - floor) * 0.5, z: p.z, target: p, members: [] };
      const n = 10 + Math.floor(this.rand() * 11);
      for (let i = 0; i < n; i++) school.members.push(this.make('fish', p.x, p.z, school));
      for (const f of school.members) f.y = school.y + f.offset.y;
      this.schools.push(school);
    }
    for (const kind of ['shark', 'ray', 'seal', 'crab'] as const) {
      while (this.creatures.filter((c) => c.kind === kind).length < want[kind]) {
        const p = this.spot(center.x, center.z, seaRules.range, seaRules.near);
        if (!p) break;
        this.make(kind, p.x, p.z, null);
      }
    }
  }

  /** What shots, swings and blasts can hit near (x, z): every creature within `range`. */
  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const c of this.creatures) {
      if (Math.hypot(c.x - x, c.z - z) > range + 1) continue;
      const b = bodies[c.kind];
      const middle = c.y + (c.kind === 'crab' ? 0.1 : 0.2);
      out.push({ kind: 'animal', x: c.x, z: c.z, y0: middle - b.half, y1: middle + b.half, radius: b.radius, ref: { on: 'sea', id: c.id }, hit: (_d, _p, _a, _m, weapon) => weapon !== 'web' && this.knock(c) });
    }
    return out;
  }

  /** Knocks `c` out (again): limp for a while. */
  knock(c: Creature) {
    c.down = seaRules.out;
    c.speed = 0;
    c.target = null;
    return true;
  }

  step(dt: number, town: Town) {
    if (!town.players.length) return;
    // Leave when far from every player; fill back in near the water, around each player in turn.
    for (const s of [...this.schools])
      if (farFromAll(town, s.x, s.z, seaRules.despawn)) {
        this.schools.splice(this.schools.indexOf(s), 1);
        for (const f of s.members) this.creatures.splice(this.creatures.indexOf(f), 1);
      }
    for (const c of [...this.creatures])
      if (!c.school && farFromAll(town, c.x, c.z, seaRules.despawn)) this.creatures.splice(this.creatures.indexOf(c), 1);
    if (Math.floor(town.time) !== Math.floor(town.time - dt)) this.spawnAll(playerForTurn(town, Math.floor(town.time))!);

    for (const s of this.schools) {
      // The school drifts between spots; each fish keeps its place in it.
      if (Math.hypot(s.target.x - s.x, s.target.z - s.z) < 2) s.target = this.spot(s.x, s.z, 40) ?? s.target;
      this.glide(s, s.target, pace.fish, dt);
      const floor = this.floor(s.x, s.z);
      s.y = floor + (this.ceiling(s.x, s.z) - floor) * 0.5;
    }
    for (const c of this.creatures) {
      if (c.down > 0) {
        // Out cold: a swimmer drifts up belly-up to just under the surface (or the ice); a crab lies on its back.
        c.down -= dt;
        if (c.kind !== 'crab') c.y = Math.min(this.ceiling(c.x, c.z) - seaRules.under, c.y + seaRules.drift * dt);
        continue;
      }
      if (c.kind === 'fish') {
        // Fish scatter from the nearest diver.
        const near = nearestPlayer(town, c.x, c.z)!.player;
        this.swimInSchool(c, dt, near.foot ?? near);
      }
      else this.wander(c, dt);
    }
  }

  private swimInSchool(f: Creature, dt: number, diver: { x: number; y: number; z: number }) {
    const s = f.school!;
    let tx = s.x + f.offset.x,
      tz = s.z + f.offset.z,
      ty = s.y + f.offset.y;
    // Scatter away from a diver close by.
    const dx = f.x - diver.x,
      dz = f.z - diver.z,
      dy = f.y - (diver.y + 1);
    const d = Math.hypot(dx, dy, dz);
    let speed = pace.fish * 1.6;
    if (d < seaRules.scare && d > 1e-6) {
      tx = f.x + (dx / d) * 4;
      tz = f.z + (dz / d) * 4;
      ty = f.y;
      speed = 4.5;
    }
    this.moveTo(f, { x: tx, z: tz, y: ty }, speed, dt);
  }

  private wander(c: Creature, dt: number) {
    c.timer -= dt;
    if (!c.target || c.timer <= 0 || Math.hypot(c.target.x - c.x, c.target.z - c.z) < 1) {
      const p = this.spot(c.x, c.z, c.kind === 'crab' ? 6 : 40) ?? { x: c.x, z: c.z };
      const floor = this.floor(p.x, p.z);
      const top = this.ceiling(p.x, p.z);
      const y = c.kind === 'crab' ? floor : c.kind === 'ray' ? floor + 0.6 : floor + (top - floor) * (0.25 + this.rand() * 0.5);
      c.target = { x: p.x, z: p.z, y };
      c.timer = 6 + this.rand() * 10;
    }
    let goal = c.target;
    if (c.kind === 'seal') {
      // Up for a breath every so often (under the ice, only as far as it).
      c.breath -= dt;
      if (c.breath < 0) goal = { x: c.x, z: c.z, y: this.ceiling(c.x, c.z) - 0.35 };
      if (c.breath < -4) c.breath = 15 + this.rand() * 15;
    }
    this.moveTo(c, goal, pace[c.kind], dt);
  }

  private glide(s: School, target: { x: number; z: number }, speed: number, dt: number) {
    const dx = target.x - s.x,
      dz = target.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    const step = Math.min(d, speed * dt);
    const nx = s.x + (dx / d) * step,
      nz = s.z + (dz / d) * step;
    if (this.depthAt(nx, nz) >= seaRules.minDepth + 0.5) {
      s.x = nx;
      s.z = nz;
    } else s.target = this.spot(s.x, s.z, 30) ?? s.target;
  }

  /** Swims toward a point, staying in water at least 2 m deep, below the surface (or the ice) and above the floor. */
  private moveTo(c: Creature, to: { x: number; y: number; z: number }, speed: number, dt: number) {
    const dx = to.x - c.x,
      dz = to.z - c.z,
      dy = to.y - c.y;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.05) {
      c.speed = 0;
      return;
    }
    const step = Math.min(d, speed * dt);
    const nx = c.x + (dx / d) * step,
      nz = c.z + (dz / d) * step;
    if (this.depthAt(nx, nz) >= seaRules.minDepth) {
      c.x = nx;
      c.z = nz;
    }
    const floor = this.floor(c.x, c.z);
    c.y = Math.max(floor, Math.min(this.ceiling(c.x, c.z), c.y + (dy / d) * step));
    c.speed = step / dt;
    if (Math.hypot(dx, dz) > 0.01) c.yaw = Math.atan2(-dx, -dz);
  }
}

/** Reefs on floor at least 3 m deep, and kelp on floor deeper than its tallest frond: one chance per 20 m cell. */
export function reefSpots(world: PhysicsWorld, bounds: { minX: number; minZ: number; maxX: number; maxZ: number }, seed: number) {
  const out: { kind: 'reef' | 'kelp'; x: number; z: number; yaw: number; size: number }[] = [];
  const cell = 20;
  for (let i = Math.ceil(bounds.minX / cell); i * cell < bounds.maxX; i++)
    for (let j = Math.ceil(bounds.minZ / cell); j * cell < bounds.maxZ; j++) {
      const r = hash(i, j, seed);
      if (r > 0.16) continue;
      const x = (i + hash(i, j, seed + 1)) * cell,
        z = (j + hash(i, j, seed + 2)) * cell;
      const depth = world.waterLevel - world.ground(x, z, world.waterLevel).y;
      if (depth < 3 || (r >= 0.07 && depth < seaRules.kelpDepth)) continue;
      out.push({ kind: r < 0.07 ? 'reef' : 'kelp', x, z, yaw: hash(i, j, seed + 3) * Math.PI * 2, size: 0.7 + hash(i, j, seed + 4) * 0.8 });
    }
  return out;
}

/** Where the sunken sailboat lies: the deepest floor, searched on a 25 m grid. */
export function wreckSpot(world: PhysicsWorld, bounds: { minX: number; minZ: number; maxX: number; maxZ: number }) {
  let best = { x: 0, z: 0, depth: -Infinity };
  for (let x = bounds.minX; x <= bounds.maxX; x += 25)
    for (let z = bounds.minZ; z <= bounds.maxZ; z += 25) {
      const depth = world.waterLevel - world.ground(x, z, world.waterLevel).y;
      if (depth > best.depth) best = { x, z, depth };
    }
  return { x: best.x, z: best.z };
}
