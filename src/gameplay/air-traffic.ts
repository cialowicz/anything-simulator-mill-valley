// NPC airplanes: touch-and-go circuits at Richardson Bay Airfield and a sightseeing loop
// over downtown and Mt. Tamalpais. They follow smooth closed paths and bank into turns, and
// can be shot down (specs/06-living-town.md#aircraft-and-boats).
import type { PhysicsWorld } from '../physics/world';
import { closestOnSegment, type Point } from '../world/map';
import { toughnessOf } from './explosions';
import type { Target } from './simulation';
import type { Town } from './town';

/**
 * Shooting one down: the damage it takes (a Cessna 172's toughness), the seconds until a new
 * one flies its loop, and how it goes down: gravity's share as it noses over, its turn, and
 * its fastest fall, m/s.
 */
export const airRules = { toughness: toughnessOf.cessna, respawn: 60, sink: 0.55, spiral: 0.35, fastest: 70 };

export interface LoopPoint {
  x: number;
  y: number;
  z: number;
}

export interface Loop {
  points: LoopPoint[];
  /** Cumulative distance at each point; the last point joins the first. */
  distances: number[];
  length: number;
}

/** Closed Catmull-Rom spline through waypoints, resampled every `step` meters. */
function spline(waypoints: LoopPoint[], step = 4): Loop {
  const n = waypoints.length;
  const dense: LoopPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = waypoints[(i - 1 + n) % n],
      p1 = waypoints[i],
      p2 = waypoints[(i + 1) % n],
      p3 = waypoints[(i + 2) % n];
    const span = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
    const count = Math.max(2, Math.ceil(span / step));
    for (let k = 0; k < count; k++) {
      const t = k / count,
        t2 = t * t,
        t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  return measure(dense);
}

function measure(points: LoopPoint[]): Loop {
  const distances = [0];
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1],
      b = points[i % points.length];
    distances.push(distances[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  return { points, distances, length: distances[distances.length - 1] };
}

/** Position and attitude at a distance along a loop (wraps around). */
export function sampleLoop(loop: Loop, distance: number) {
  const d = ((distance % loop.length) + loop.length) % loop.length;
  let lo = 0,
    hi = loop.points.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (loop.distances[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = loop.points[lo],
    b = loop.points[(lo + 1) % loop.points.length];
  const span = loop.distances[lo + 1] - loop.distances[lo] || 1;
  const t = (d - loop.distances[lo]) / span;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return {
    x: a.x + dx * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + dz * t,
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(b.y - a.y, span),
  };
}

/**
 * A left-hand traffic pattern: take off from the first end of the runway toward the second,
 * climb out, turn crosswind and downwind at 300 m, then base and final back to a
 * touch-and-go. With `lowPass` the approach stays at 60 m or higher.
 */
export function airfieldCircuit(
  runway: { centerline: [Point, Point]; elevation: number },
  world: PhysicsWorld,
  lowPass: boolean,
): Loop {
  const [A, B] = runway.centerline;
  const length = Math.hypot(B.x - A.x, B.z - A.z);
  const u = { x: (B.x - A.x) / length, z: (B.z - A.z) / length };
  // Left of the take-off direction.
  const n = { x: u.z, z: -u.x };
  const e = runway.elevation;
  const at = (along: number, left: number, y: number): LoopPoint => ({
    x: A.x + u.x * along + n.x * left,
    y,
    z: A.z + u.z * along + n.z * left,
  });
  const waypoints = [
    at(100, 0, e),
    at(420, 0, e + 4),
    at(length + 350, 0, 140),
    at(length + 800, 350, 270),
    at(length + 500, 850, 300),
    at(-500, 850, 300),
    at(-1000, 550, 220),
    at(-1100, 0, 140),
    at(-600, 0, 70),
    at(-150, 0, e + 12),
    at(20, 0, e + 1),
  ];
  const loop = spline(waypoints);
  for (const p of loop.points) {
    const hit = closestOnSegment(p.x, p.z, A, B);
    const alongRunway = (p.x - A.x) * u.x + (p.z - A.z) * u.z;
    const onCenterline = Math.abs((p.x - A.x) * n.x + (p.z - A.z) * n.z) < 40;
    const approachOrRunway = onCenterline && alongRunway > -1200 && alongRunway < length + 400;
    const floor = Math.max(world.ground(p.x, p.z, 1e4).y, world.waterLevel) + (approachOrRunway ? 0 : 30);
    p.y = Math.max(p.y, hit.distance < 20 ? e : floor);
    if (lowPass) p.y = Math.max(p.y, 60);
  }
  return loop;
}

/** A sightseeing loop over downtown Mill Valley, Mt. Tamalpais, and the bay. */
export function scenicLoop(world: PhysicsWorld): Loop {
  const waypoints: LoopPoint[] = [
    { x: 0, y: 480, z: 0 },
    { x: -1600, y: 650, z: -1200 },
    { x: -2700, y: 950, z: -2300 },
    { x: -2600, y: 800, z: 300 },
    { x: -1200, y: 600, z: 2200 },
    { x: 1500, y: 450, z: 2600 },
    { x: 3600, y: 420, z: 1200 },
    { x: 3000, y: 520, z: -1800 },
    { x: 1200, y: 500, z: -1500 },
  ];
  const loop = spline(waypoints, 6);
  for (const p of loop.points) p.y = Math.max(p.y, world.ground(p.x, p.z, 1e4).y + 160);
  return loop;
}

export interface NpcPlane {
  loop: 'circuit' | 'scenic';
  distance: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  bank: number;
  propeller: number;
  paint: number;
  trim: number;
  /** Flying its loop, going down on fire, or blown up and waiting to come back. */
  state: 'flying' | 'down' | 'gone';
  /** Damage it can still take before it goes down. */
  health: number;
  /** Going down: its velocity, m/s. Gone: seconds until it comes back. */
  fall: { x: number; y: number; z: number };
  timer: number;
}

/** Where on an airplane flying level a shot can hit it: its fuselage, and each wing. */
const airframe = [
  { along: 2.4, side: 0, radius: 0.9, y0: -0.9, y1: 1.4 },
  { along: 0, side: 0, radius: 1, y0: -0.9, y1: 1.6 },
  { along: -2.6, side: 0, radius: 0.8, y0: -0.4, y1: 1.6 },
  { along: 0.3, side: 3.3, radius: 2, y0: 0.3, y1: 1.6 },
  { along: 0.3, side: -3.3, radius: 2, y0: 0.3, y1: 1.6 },
];

export class AirTraffic {
  readonly planes: NpcPlane[];
  private circuit: Loop;
  private lowPass: Loop;
  private scenic: Loop;
  private busy = false;
  /** Airplanes that came down and blew up since the town last looked: where. */
  readonly explosions: { x: number; y: number; z: number }[] = [];

  constructor(
    readonly runway: { centerline: [Point, Point]; elevation: number },
    readonly world: PhysicsWorld,
  ) {
    this.circuit = airfieldCircuit(runway, world, false);
    this.lowPass = airfieldCircuit(runway, world, true);
    this.scenic = scenicLoop(world);
    const plane = (loop: NpcPlane['loop'], distance: number, speed: number, paint: number, trim: number): NpcPlane => ({
      loop,
      distance,
      speed,
      paint,
      trim,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      bank: 0,
      propeller: 0,
      state: 'flying',
      health: airRules.toughness,
      fall: { x: 0, y: 0, z: 0 },
      timer: 0,
    });
    this.planes = [
      plane('circuit', 0, 34, 0xf2efe6, 0xc0392b),
      plane('circuit', this.circuit.length / 2, 34, 0xf6f0d8, 0x2e7d4f),
      plane('scenic', 0, 45, 0xe9eef2, 0x6a4c93),
    ];
    for (const p of this.planes) this.move(p, 0);
  }

  step(dt: number, town: Town) {
    // Hold the touch-and-goes while a player is on the runway.
    this.busy = town.players.some((a) => !!town.onRunway?.(a.x, a.z) && a.y < this.runway.elevation + 5);
    for (const p of this.planes) this.move(p, dt);
  }

  /** What shots and blasts can hit near (x, z): each airplane in the air within `range`, its parts as upright cylinders. */
  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    this.planes.forEach((p, i) => {
      if (p.state === 'gone' || Math.hypot(p.x - x, p.z - z) > range + 6) return;
      const fx = -Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      for (const a of airframe)
        out.push({
          kind: 'vehicle',
          x: p.x + fx * a.along - fz * a.side,
          z: p.z + fz * a.along + fx * a.side,
          y0: p.y + a.y0,
          y1: p.y + a.y1,
          radius: a.radius,
          ref: { on: 'plane', id: i },
          hit: (damage, _push, _point, _melee, weapon) => {
            if (weapon !== 'web') this.hit(p, damage);
          },
        });
    });
    return out;
  }

  /** `damage` to airplane `p`: shot up, it goes down on fire. */
  hit(p: NpcPlane, damage: number) {
    if (p.state !== 'flying') return;
    p.health = Math.max(0, p.health - damage);
    if (p.health > 0) return;
    p.state = 'down';
    // Off its loop at the speed it was flying.
    const c = Math.cos(p.pitch);
    p.fall = { x: -Math.sin(p.yaw) * c * p.speed, y: Math.sin(p.pitch) * p.speed, z: -Math.cos(p.yaw) * c * p.speed };
  }

  /** Going down: it noses over and turns, falling faster, until it meets the ground or the water and blows up. */
  private dive(p: NpcPlane, dt: number) {
    const v = p.fall;
    v.y = Math.max(-airRules.fastest, v.y - 9.81 * airRules.sink * dt);
    // A slow turn one way, its wings rolling into it.
    const turn = airRules.spiral * dt;
    const c = Math.cos(turn),
      s = Math.sin(turn);
    [v.x, v.z] = [v.x * c + v.z * s, -v.x * s + v.z * c];
    Object.assign(p, { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt });
    const flat = Math.hypot(v.x, v.z);
    p.yaw = Math.atan2(-v.x, -v.z);
    p.pitch = Math.atan2(v.y, flat);
    p.bank += (0.9 - p.bank) * Math.min(1, dt);
    p.propeller = (p.propeller + dt * 30) % (Math.PI * 2);
    const floor = Math.max(this.world.ground(p.x, p.z, p.y + 2).y, this.world.waterLevel);
    if (p.y > floor + 0.5) return;
    p.y = floor;
    this.explosions.push({ x: p.x, y: floor + 1, z: p.z });
    p.state = 'gone';
    p.timer = airRules.respawn;
  }

  private move(p: NpcPlane, dt: number) {
    if (p.state === 'down') return this.dive(p, dt);
    const loop = p.loop === 'scenic' ? this.scenic : this.busy ? this.lowPass : this.circuit;
    p.distance = (p.distance + p.speed * dt) % loop.length;
    // Gone: a new one comes along its loop after a while.
    if (p.state === 'gone') {
      p.timer -= dt;
      if (p.timer > 0) return;
      Object.assign(p, { state: 'flying', health: airRules.toughness, bank: 0 });
    }
    const now = sampleLoop(loop, p.distance);
    const ahead = sampleLoop(loop, p.distance + 30);
    let turn = ahead.yaw - now.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    // Coordinated bank for the turn rate over the next 30 m.
    const rate = (turn * p.speed) / 30;
    const onGround = now.y < this.runway.elevation + 0.5;
    const bank = onGround ? 0 : Math.max(-0.75, Math.min(0.75, Math.atan((p.speed * rate) / 9.81)));
    p.bank += (bank - p.bank) * Math.min(1, dt * 2);
    Object.assign(p, { x: now.x, y: now.y, z: now.z, yaw: now.yaw, pitch: now.pitch });
    p.propeller = (p.propeller + dt * 60) % (Math.PI * 2);
  }
}
