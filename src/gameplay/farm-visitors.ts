// People at the Bolinas farm (specs/52-autumn.md#r6--the-bolinas-farm): from 10:00 to sunset,
// families wander the patch's rows, pick pumpkins and carry them to the dirt lot's six cars, kids
// climb the hay bales, and a farmhand drives the hayride round its 600 m loop with visitors on
// the wagon, stopping 20 s at the stand. Up to 24 people on High and Ultra, 14 on Medium, 8 on Low.
import { V3 } from '../physics/math';
import type { QualityLevel } from '../settings';
import { seasonDays, type Season } from '../net/town-clock';
import { bolinasRules, pumpkinVarieties, type BolinasFarm, type PumpkinVariety } from './bolinas-patch';
import { Ragdoll, type DollWorld } from './ragdoll';
import type { ParkingSpot } from './fleet';

export const farmRules = {
  /** The farm opens at 10:00 and closes at sunset. */
  opens: 10,
  crowd: { low: 8, medium: 14, high: 24, ultra: 24 } as Record<QualityLevel, number>,
  /** The dirt lot: six cars nose-north in a row between the stand and Mesa Road. */
  lot: { x0: -13345, z: -357, cars: 6, dx: 3.2 },
  walk: 1.25,
  kidWalk: 1.6,
  /** Seconds lying down once a knocked-over visitor's doll settles. */
  lie: 3.5,
};

/** Whether the farm is open: autumn, from 10:00 to sunset. */
export function farmOpen(season: Season, hour: number) {
  return season === 'autumn' && hour >= farmRules.opens && hour < seasonDays.autumn.sunset;
}

export function farmCrowdSize(quality: QualityLevel) {
  return farmRules.crowd[quality];
}

/** The lot's cars: where each stands (nose north) and its paint. */
export function lotCars() {
  const paints = [0x3a5f8a, 0xb8b4aa, 0x8a2a24, 0x2f3a36, 0xd8d2c0, 0x5c6b3a];
  const models = ['sedan', 'suv', 'hatchback', 'pickup', 'wagon', 'sedan'] as const;
  return Array.from({ length: farmRules.lot.cars }, (_, i) => ({ x: farmRules.lot.x0 + i * farmRules.lot.dx, z: farmRules.lot.z + (i % 2) * 0.6, yaw: (i % 3) * 0.04 - 0.04, paint: paints[i], model: models[i] }));
}

/** The lot's cars as parking spots: real cars, parked all autumn, that anyone can get in and drive off. */
export function lotSpots(): ParkingSpot[] {
  return lotCars().map((c, i) => ({ id: `farm-lot-${i}`, model: c.model, x: c.x, z: c.z, yaw: c.yaw, paint: c.paint }));
}

export type VisitorState = 'walk' | 'pick' | 'look' | 'load' | 'browse' | 'play' | 'follow' | 'ride' | 'down';

export interface FarmVisitor {
  id: number;
  child: boolean;
  /** Which of the farm's looks they wear. */
  look: number;
  /** Who they follow (a family's lead), or null for a lead. */
  lead: number | null;
  /** Their family's car in the lot. */
  car: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: VisitorState;
  /** Seconds left in this state (or walking: where they're going, and what they do there). */
  timer: number;
  goal: { x: number; z: number; y?: number } | null;
  next: VisitorState;
  carrying: PumpkinVariety | null;
  carrySize: number;
  /** A seat on the hayride's wagon, or -1. */
  seat: number;
  doll: Ragdoll | null;
  down: number;
  /** Up on a hay bale: the bale's top over the ground. */
  perch: number;
}

/** Seeded random numbers, the same run every time. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export interface FarmEnv {
  season: Season;
  hour: number;
  quality: QualityLevel;
}

/** The farm's visitors: families on the rows, kids on the bales, riders on the hayride. */
export class FarmVisitors {
  visitors: FarmVisitor[] = [];
  /** Where each hayride seat is now (set by whoever runs the hayride). */
  seatAt?: (seat: number) => { x: number; y: number; z: number; yaw: number };
  private rand = seeded(1031);
  private built = -1;

  constructor(private readonly farm: BolinasFarm) {}

  /** A spot on a walkway between two of the patch's rows. */
  private rowSpot() {
    const { x0, perRow, dx, dz, rows } = bolinasRules.patch;
    const r = Math.floor(this.rand() * (rows - 1));
    return { x: x0 + this.rand() * (perRow - 1) * dx, z: bolinasRules.patch.z0 + r * dz + dz / 2 };
  }

  private trunk(car: number) {
    const c = lotCars()[car];
    return { x: c.x + 0.4, z: c.z + 2.9 };
  }

  private standFront() {
    const s = bolinasRules.stand;
    return { x: s.x - 2 + this.rand() * 3.2, z: s.z + 2 + this.rand() * 1.2 };
  }

  /** A bale top a kid climbs: its spot and height over the ground. */
  private baleTop(i: number) {
    const bales = this.farm.hayBales.slice(0, 5);
    const b = bales[i % bales.length];
    const level = i % bales.length >= 3 ? 2 : 1;
    return { x: b.x + (this.rand() - 0.5) * 0.8, z: b.z + (this.rand() - 0.5) * 0.4, y: level * 0.9 };
  }

  private build(count: number, groundAt: (x: number, z: number) => number) {
    this.rand = seeded(1031 + count);
    const out: FarmVisitor[] = [];
    const riders = count >= 14 ? 4 : 2;
    const make = (child: boolean, lead: number | null, car: number): FarmVisitor => ({
      id: out.length,
      child,
      look: out.length,
      lead,
      car,
      x: 0,
      y: 0,
      z: 0,
      yaw: this.rand() * Math.PI * 2,
      speed: 0,
      state: 'look',
      timer: 0,
      goal: null,
      next: 'look',
      carrying: null,
      carrySize: 0.3,
      seat: -1,
      doll: null,
      down: 0,
      perch: 0,
    });
    for (let i = 0; i < riders; i++) {
      const v = make(i % 2 === 1, null, i % farmRules.lot.cars);
      v.state = 'ride';
      v.seat = i;
      out.push(v);
    }
    const sizes = [3, 2, 4, 2, 3, 3];
    let family = 0;
    while (out.length < count) {
      const size = Math.min(sizes[family % sizes.length], count - out.length);
      const car = family % farmRules.lot.cars;
      const lead = make(false, null, car);
      out.push(lead);
      // Spread out over the farm already: on the rows, walking up from the lot, or at the stand.
      const where = this.rand();
      const at = where < 0.55 ? this.rowSpot() : where < 0.8 ? this.trunk(car) : this.standFront();
      lead.x = at.x;
      lead.z = at.z;
      lead.state = where < 0.55 ? 'look' : where < 0.8 ? 'load' : 'browse';
      lead.timer = 1 + this.rand() * 6;
      for (let k = 1; k < size; k++) {
        const v = make(k > 1 || this.rand() < 0.5, lead.id, car);
        v.x = lead.x + (this.rand() - 0.5) * 3;
        v.z = lead.z + (this.rand() - 0.5) * 3;
        v.state = 'follow';
        out.push(v);
      }
      family++;
    }
    for (const v of out) v.y = groundAt(v.x, v.z);
    this.visitors = out;
  }

  /** Steps everyone; empties the farm when it's closed. */
  step(dt: number, env: FarmEnv, groundAt: (x: number, z: number) => number, world?: DollWorld) {
    const count = farmOpen(env.season, env.hour) ? farmCrowdSize(env.quality) : 0;
    if (count !== this.built) {
      this.built = count;
      if (count) this.build(count, groundAt);
      else this.visitors = [];
    }
    const dollWorld: DollWorld = world ?? { ground: (x, z) => ({ y: groundAt(x, z) }), solid: () => null };
    for (const v of this.visitors) {
      if (v.doll) {
        this.lie(v, dt, dollWorld, groundAt);
        continue;
      }
      if (v.state === 'ride') {
        const s = this.seatAt?.(v.seat);
        if (s) Object.assign(v, { x: s.x, y: s.y, z: s.z, yaw: s.yaw });
        v.speed = 0;
        continue;
      }
      if (v.lead !== null) this.follow(v, dt, groundAt);
      else this.lead(v, dt, groundAt);
    }
  }

  /** Walks toward the goal; true on arrival. */
  private walk(v: FarmVisitor, dt: number, speed: number, groundAt: (x: number, z: number) => number, near = 0.3) {
    const g = v.goal!;
    const dx = g.x - v.x,
      dz = g.z - v.z;
    const d = Math.hypot(dx, dz);
    v.perch = 0;
    if (d <= near) {
      v.speed = 0;
      v.y = groundAt(v.x, v.z);
      return true;
    }
    const step = Math.min(d, speed * dt);
    v.x += (dx / d) * step;
    v.z += (dz / d) * step;
    v.yaw = Math.atan2(-dx, -dz);
    v.speed = speed;
    v.y = groundAt(v.x, v.z);
    return false;
  }

  private go(v: FarmVisitor, goal: { x: number; z: number }, next: VisitorState) {
    v.goal = goal;
    v.next = next;
    v.state = 'walk';
  }

  /** A family's lead: rows, picking, the car, the stand, round again. */
  private lead(v: FarmVisitor, dt: number, groundAt: (x: number, z: number) => number) {
    if (v.state === 'walk') {
      if (!this.walk(v, dt, farmRules.walk, groundAt)) return;
      v.state = v.next;
      v.timer = v.state === 'pick' ? 3 + this.rand() * 3 : v.state === 'load' ? 2.5 : v.state === 'browse' ? 6 + this.rand() * 6 : 2 + this.rand() * 4;
      if (v.state === 'browse') v.yaw = 0;
      return;
    }
    v.speed = 0;
    v.timer -= dt;
    if (v.timer > 0) return;
    switch (v.state) {
      case 'pick':
        v.carrying = pumpkinVarieties[Math.floor(this.rand() * pumpkinVarieties.length)];
        v.carrySize = 0.22 + this.rand() * 0.16;
        this.go(v, this.trunk(v.car), 'load');
        break;
      case 'load':
        v.carrying = null;
        if (this.rand() < 0.5) this.go(v, this.standFront(), 'browse');
        else this.go(v, this.rowSpot(), this.rand() < 0.6 ? 'pick' : 'look');
        break;
      case 'browse':
      case 'look':
      default:
        this.go(v, this.rowSpot(), this.rand() < 0.65 ? 'pick' : 'look');
        break;
    }
  }

  /** Family: walk beside the lead; kids go climb the bales while the lead browses the stand. */
  private follow(v: FarmVisitor, dt: number, groundAt: (x: number, z: number) => number) {
    const lead = this.visitors[v.lead!];
    const leadAway = !lead || lead.doll || lead.state === 'ride';
    const browsing = lead && (lead.state === 'browse' || (lead.state === 'walk' && lead.next === 'browse' && Math.hypot(lead.x - lead.goal!.x, lead.z - lead.goal!.z) < 6));
    if (v.child && browsing && !leadAway) {
      if (v.state !== 'play') {
        if (v.state !== 'walk' || v.next !== 'play') this.go(v, this.baleTop(v.id), 'play');
        if (this.walk(v, dt, farmRules.kidWalk, groundAt, 0.25)) {
          v.state = 'play';
          v.perch = (v.goal as { y?: number }).y ?? 0.9;
          v.timer = 0;
        }
        return;
      }
      // Up on the bales: turning about, hopping now and then.
      v.speed = 0;
      v.timer += dt;
      v.y = groundAt(v.x, v.z) + v.perch;
      v.yaw += Math.sin(v.timer * 0.7 + v.id) * dt;
      return;
    }
    if (leadAway) {
      v.speed = 0;
      v.state = 'look';
      return;
    }
    // A step behind and to the side of the lead.
    const side = v.id % 2 ? 1 : -1;
    const back = 0.9 + (v.id % 3) * 0.5;
    const fx = -Math.sin(lead.yaw),
      fz = -Math.cos(lead.yaw);
    v.goal = { x: lead.x - fx * back - fz * side * 0.8, z: lead.z - fz * back + fx * side * 0.8 };
    v.state = 'follow';
    const far = Math.hypot(v.goal.x - v.x, v.goal.z - v.z);
    const speed = far > 3 ? (v.child ? farmRules.kidWalk * 1.3 : farmRules.walk * 1.4) : lead.speed > 0 ? lead.speed : farmRules.walk;
    if (this.walk(v, dt, speed, groundAt, lead.speed > 0 ? 0.1 : 0.5)) {
      v.speed = 0;
      if (lead.state === 'pick') v.yaw = lead.yaw;
    }
  }

  /** Knocked over: a rag doll that tumbles, settles, lies a while and gets up. */
  private lie(v: FarmVisitor, dt: number, world: DollWorld, groundAt: (x: number, z: number) => number) {
    const doll = v.doll!;
    doll.step(dt, world);
    const c = doll.center;
    v.x = c.x;
    v.z = c.z;
    v.y = groundAt(c.x, c.z);
    v.speed = 0;
    if (doll.settled) v.down -= dt;
    if (doll.time > 12) doll.settle();
    if (!doll.settled || v.down > 0) return;
    v.doll = null;
    v.perch = 0;
    if (v.state === 'down' && v.seat >= 0) v.seat = -1;
    v.lead = v.lead !== null && this.visitors[v.lead] && !this.visitors[v.lead].doll ? v.lead : null;
    if (v.lead === null) this.go(v, this.trunk(v.car), 'load');
    else v.state = 'follow';
  }

  /** Knocks a visitor over, pushed at `velocity` (a shot, a punch, a car, a blast). */
  knock(v: FarmVisitor, velocity: V3, how: { vehicle?: boolean; away?: V3; at?: V3 } = {}) {
    if (!v.doll) v.doll = Ragdoll.standing(v.child ? 1.3 : 1.72, new V3(v.x, v.y + v.perch, v.z), v.yaw);
    v.doll.launch(velocity, how);
    v.state = 'down';
    v.down = farmRules.lie;
    v.carrying = null;
    v.speed = 0;
  }

  /** Where people stand that the hayride shouldn't run into. */
  blockers(): { x: number; z: number }[] {
    return this.visitors.filter((v) => v.state !== 'ride').map((v) => ({ x: v.x, z: v.z }));
  }
}

export const hayrideRules = {
  speed: 3,
  stop: 20,
  /** The loop: a rounded rectangle round the patch and the maze, corners of this radius. */
  loop: { x0: -13460, x1: -13336, z0: -555, z1: -370.4, corner: 10 },
  /** Where along the loop (m) it stops: beside the stand on the loop's east side. */
  stopAt: 0,
  /** Starts just past the stand. */
  start: 10,
  accel: 0.8,
  /** Someone this far ahead of the tractor's middle, and this near its line, holds it up. */
  clear: { ahead: 8, side: 2 },
};

export interface Loop {
  length: number;
  at(s: number): { x: number; z: number };
}

/** The hayride's loop, starting at the stand's stop and running north up the east side. */
export function hayrideLoop(): Loop {
  const { x0, x1, z0, z1, corner: r } = hayrideRules.loop;
  const stand = bolinasRules.stand;
  const pts: { x: number; z: number }[] = [{ x: x1, z: stand.z }];
  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
    }
  };
  // North up the east side, west along the north, south down the west, east along the south.
  arc(x1 - r, z0 + r, 0, -Math.PI / 2);
  arc(x0 + r, z0 + r, -Math.PI / 2, -Math.PI);
  arc(x0 + r, z1 - r, Math.PI, Math.PI / 2);
  arc(x1 - r, z1 - r, Math.PI / 2, 0);
  pts.push({ x: x1, z: stand.z });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const length = cum[cum.length - 1];
  return {
    length,
    at(s: number) {
      s = ((s % length) + length) % length;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t };
    },
  };
}

/** The hayride: a tractor and wagon driven round the loop at 3 m/s, 20 s at the stand. */
export class Hayride {
  readonly loop = hayrideLoop();
  s = hayrideRules.start;
  speed = 0;
  /** Seconds left stopped at the stand. */
  wait = 0;
  running = false;

  /** Where it is and which way it faces (its middle; yaw 0 faces -z). */
  pose() {
    const p = this.loop.at(this.s);
    const a = this.loop.at(this.s - 2.5),
      b = this.loop.at(this.s + 2.5);
    return { x: p.x, z: p.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
  }

  /** A point in the wagon's frame (+x right, -z ahead) in the world. */
  toWorld(x: number, z: number) {
    const p = this.pose();
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    return { x: p.x + x * c + z * s, z: p.z - x * s + z * c, yaw: p.yaw };
  }

  /** Stopped, or crawling: you can climb aboard. */
  get boardable() {
    return this.speed < 0.8;
  }

  step(dt: number, open: boolean, blockers: readonly { x: number; z: number }[]) {
    this.running = open;
    if (!open) {
      // Closed: parked at the stand.
      this.s = hayrideRules.stopAt;
      this.speed = 0;
      this.wait = 0;
      return;
    }
    if (this.wait > 0) {
      this.wait -= dt;
      this.speed = 0;
      return;
    }
    const p = this.pose();
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw);
    const held = blockers.some((b) => {
      const rx = b.x - p.x,
        rz = b.z - p.z;
      const ahead = rx * fx + rz * fz;
      return ahead > 0 && ahead < hayrideRules.clear.ahead && Math.abs(rx * fz - rz * fx) < hayrideRules.clear.side;
    });
    if (held) {
      this.speed = 0;
      return;
    }
    // Ease to the stop at the stand.
    const L = this.loop.length;
    const ahead = (((hayrideRules.stopAt - this.s) % L) + L) % L;
    // Just pulled away from the stop: the next one is the whole loop off.
    const toStop = ahead < 1e-6 ? L : ahead;
    const brake = Math.sqrt(2 * hayrideRules.accel * toStop);
    const want = Math.min(hayrideRules.speed, Math.max(0.3, brake));
    this.speed = Math.min(want, this.speed + hayrideRules.accel * dt);
    const move = Math.min(this.speed * dt, toStop);
    this.s = (this.s + move) % L;
    if (toStop - move < 1e-6) {
      this.s = hayrideRules.stopAt;
      this.speed = 0;
      this.wait = hayrideRules.stop;
    }
  }
}
