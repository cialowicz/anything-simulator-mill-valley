// Wanted and jail: cops who see you speeding pull you over; carjacking, hitting people or
// attacking the police in a cop's sight starts a chase. Chasing cruisers are real cars that
// escalate (more cruisers, a roadblock, then ramming); nobody shoots. Lose them for 20 s, or
// get caught and spend a minute in the cell at the station. See specs/32-wanted.md.
import { Kind, type Edge, type Place, type Point } from '../world/map';
import { Car, type CarControls } from '../physics/car';
import { V3, clamp } from '../physics/math';
import { Plane } from '../physics/plane';
import { specs } from './vehicles';
import { edgeLimit, type RoadNetwork } from './traffic';
import { findRoute, prepareRoutes } from './navigation';
import type { Station } from './police';
import type { Simulation, VehicleEntry } from './simulation';

export const wantedRules = {
  /** Pulled over above the limit times this (75% over). */
  over: 1.75,
  /** A cop sees you within this, m, with nothing in the way. */
  sight: 60,
  /** Cruisers in a chase keep track of you out to this, m. */
  chaseSight: 150,
  /** Seconds between looks around for cops. */
  look: 0.25,
  /** Seconds to stop once told to pull over. */
  pullOver: 5,
  /** Stopped below this, m/s (2 mph). */
  stopped: 0.9,
  /** After a warning or a chase, no pull-over for this long, s. */
  grace: 30,
  /** Seconds between rises in the wanted level. */
  escalate: 30,
  /**
   * Seconds an offense during a chase brings the next rise nearer: ramming or hitting the
   * police, hurting someone, taking another car. At most one every `heatGap` s.
   */
  heat: { police: 15, person: 10, carjacking: 10 } satisfies Record<'carjacking' | 'person' | 'police', number>,
  heatGap: 3,
  /** Unseen this long, s, and you've lost them. */
  escape: 20,
  /**
   * Unseen, cruisers search on from where you were last seen, each along its own line fanned
   * about the way you faced (radians off it): out from `searchFrom` m at `searchSpeed` m/s, as
   * far as `searchReach` m.
   */
  searchFan: [0, 0.7, -0.7, 1.4, -1.4, Math.PI],
  searchFrom: 15,
  searchSpeed: 8,
  searchReach: 250,
  /** Held this long beside a cop, s, and you're caught. */
  caught: 3,
  /** In a vehicle, held below this, m/s (3 mph)… */
  catchSpeed: 1.34,
  /** …with a cop within this, m. */
  catchCar: 8,
  /** On foot, with a cop within this, m. */
  catchFoot: 4,
  /** A cop more than this above or below you (you on a bridge or roof over them) can't catch you, m. */
  reachUp: 3,
  /** Seconds in the cell. */
  jail: 60,
  /** A patrol car within this, m, joins the chase. */
  patrolReach: 300,
  /** New cruisers arrive this far away, m, out of sight. */
  spawn: [150, 300] as const,
  /** The roadblock goes this far ahead on your road, m. */
  roadblock: [200, 300] as const,
  /** A cruiser farther than this from where it's headed is moved closer, m. */
  far: 300,
  /** Cruisers keep this far back before ramming, m, plus `headway` seconds of travel. */
  follow: 6,
  headway: 0.8,
  /** Seconds barely moving with the throttle down before backing up. */
  stuck: 2,
  /** Seconds stuck in all before being moved to a road nearby. */
  lost: 10,
  /** Farther than this from where it's headed, m, a cruiser follows the roads there. */
  direct: 60,
  /** Seconds between plans of a cruiser's route. */
  replan: 3,
};

export type Offense = 'carjacking' | 'person' | 'police';
export type WantedState = 'clear' | 'pullover' | 'chase' | 'jail';

/** What the police need to know about the roads. */
export interface Roads {
  /** The speed limit (m/s) of a car road at (x, z), or null off them. */
  limitAt(x: number, z: number): number | null;
  /** Points on car roads between `min` and `max` from (x, z), facing along the road. */
  around(x: number, z: number, min: number, max: number): Place[];
  /** The point `distance` along the road at (x, z), going the way nearest `yaw`, facing on. */
  ahead(x: number, z: number, yaw: number, distance: number): Place | null;
  /** A driving route between two points by the roads, as a polyline. */
  route?(from: Point, to: Point): Point[] | null;
}

/** The cell at the station: a square cage `half` m from its center to each wall. */
export interface Cell {
  x: number;
  z: number;
  /** Its front, with the door, faces this way. */
  yaw: number;
  half: number;
  /** Where you stand when you're let out. */
  door: Place;
}

/** A cop who might see you. `car` is a patrol car's traffic id. */
interface Cop {
  x: number;
  y: number;
  z: number;
  car?: number;
  /** How far they can see you, m. */
  range: number;
  /** In a cruiser (patrolling, chasing or blocking the road), not on foot. */
  cruiser: boolean;
}

const carKinds = new Set([Kind.Motorway, Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential, Kind.Link]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** The car roads of a road network, hashed for quick lookups. */
export function roadsFrom(network: RoadNetwork): Roads {
  const cellSize = 60;
  const edges = network.edges.filter((e) => carKinds.has(e.kind) && !e.deck);
  const segments = new Map<string, { edge: Edge; i: number }[]>();
  const samples = new Map<string, Place[]>();
  const key = (cx: number, cz: number) => `${cx},${cz}`;
  const at = (x: number, z: number) => key(Math.floor(x / cellSize), Math.floor(z / cellSize));
  const byNode = new Map<number, Edge[]>();
  for (const e of edges) {
    for (const n of [e.a, e.b]) byNode.set(n, [...(byNode.get(n) ?? []), e]);
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const x0 = Math.floor(Math.min(a.x, b.x) / cellSize),
        x1 = Math.floor(Math.max(a.x, b.x) / cellSize);
      const z0 = Math.floor(Math.min(a.z, b.z) / cellSize),
        z1 = Math.floor(Math.max(a.z, b.z) / cellSize);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const k = key(cx, cz);
          if (!segments.has(k)) segments.set(k, []);
          segments.get(k)!.push({ edge: e, i });
        }
      // A sample every 15 m, facing along the road (and the other way, on two-way roads).
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = yawOf(b.x - a.x, b.z - a.z);
      for (let s = 0; s < length; s += 15) {
        const x = a.x + ((b.x - a.x) * s) / length,
          z = a.z + ((b.z - a.z) * s) / length;
        const k = at(x, z);
        if (!samples.has(k)) samples.set(k, []);
        samples.get(k)!.push({ x, z, yaw });
        if (!e.oneway) samples.get(k)!.push({ x, z, yaw: wrap(yaw + Math.PI) });
      }
    }
  }
  /** The nearest point on a car road within `reach` of (x, z). */
  const nearest = (x: number, z: number, reach: number) => {
    let best: { edge: Edge; i: number; t: number; x: number; z: number; d: number } | null = null;
    const cx = Math.floor(x / cellSize),
      cz = Math.floor(z / cellSize);
    const r = Math.ceil(reach / cellSize);
    for (let i = cx - r; i <= cx + r; i++)
      for (let j = cz - r; j <= cz + r; j++)
        for (const s of segments.get(key(i, j)) ?? []) {
          const a = s.edge.points[s.i - 1],
            b = s.edge.points[s.i];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          const px = a.x + dx * t,
            pz = a.z + dz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d <= reach && (!best || d < best.d)) best = { edge: s.edge, i: s.i, t, x: px, z: pz, d };
        }
    return best;
  };
  prepareRoutes(network, 'drive');
  return {
    route: (from, to) => findRoute(network, from, to, 'drive')?.points ?? null,
    limitAt(x, z) {
      const near = nearest(x, z, 20);
      return near && near.d <= near.edge.width / 2 + 1.5 ? edgeLimit(near.edge) : null;
    },
    around(x, z, min, max) {
      const out: Place[] = [];
      const cx = Math.floor(x / cellSize),
        cz = Math.floor(z / cellSize);
      const r = Math.ceil(max / cellSize);
      for (let i = cx - r; i <= cx + r; i++)
        for (let j = cz - r; j <= cz + r; j++)
          for (const p of samples.get(key(i, j)) ?? []) {
            const d = Math.hypot(p.x - x, p.z - z);
            if (d >= min && d <= max) out.push(p);
          }
      return out;
    },
    ahead(x, z, yaw, distance) {
      const near = nearest(x, z, 30);
      if (!near) return null;
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      let edge = near.edge;
      const a = edge.points[near.i - 1],
        b = edge.points[near.i];
      // Along the edge's points (+1) or against them (-1), whichever is nearer your heading.
      let dir = (b.x - a.x) * fx + (b.z - a.z) * fz >= 0 ? 1 : -1;
      let i = dir > 0 ? near.i : near.i - 1;
      let from: Point = { x: near.x, z: near.z };
      let left = distance;
      for (let guard = 0; guard < 500; guard++) {
        const to = edge.points[i];
        const step = Math.hypot(to.x - from.x, to.z - from.z);
        if (step >= left) {
          const t = left / (step || 1);
          return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, yaw: yawOf(to.x - from.x, to.z - from.z) };
        }
        left -= step;
        from = to;
        const next = i + dir;
        if (next >= 0 && next < edge.points.length) {
          i = next;
          continue;
        }
        // On past the junction, the straightest way.
        const node = dir > 0 ? edge.b : edge.a;
        const prev = edge.points[i - dir] ?? from;
        const heading = yawOf(from.x - prev.x, from.z - prev.z);
        let best: { e: Edge; dir: number; turn: number } | null = null;
        for (const e of byNode.get(node) ?? []) {
          if (e === edge) continue;
          const d = e.a === node ? 1 : -1;
          const p0 = d > 0 ? e.points[0] : e.points[e.points.length - 1],
            p1 = d > 0 ? e.points[1] : e.points[e.points.length - 2];
          const turn = Math.abs(wrap(yawOf(p1.x - p0.x, p1.z - p0.z) - heading));
          if (!best || turn < best.turn) best = { e, dir: d, turn };
        }
        if (!best) return { x: from.x, z: from.z, yaw: heading };
        edge = best.e;
        dir = best.dir;
        i = dir > 0 ? 1 : edge.points.length - 2;
        from = dir > 0 ? edge.points[0] : edge.points[edge.points.length - 1];
      }
      return null;
    },
  };
}

/** Ground the cell can stand on: what the police station's posts need, as a world. */
export interface CellGround {
  waterLevel: number;
  ground(x: number, z: number, fromY: number): { y: number };
  roadAt(x: number, z: number): unknown;
  solid(x: number, z: number, radius: number, y0: number, y1: number): unknown;
}

/**
 * A 3 m square of clear, dry, level ground beside the station's door for the cell, clear of
 * `avoid` (where the station's cruisers park), with room in front of its door.
 */
export function jailCell(station: Station, world: CellGround, avoid: { x: number; z: number }[] = []): Cell | null {
  const half = 1.5;
  const { door } = station;
  const fx = -Math.sin(door.yaw),
    fz = -Math.cos(door.yaw);
  // Right of the door as you face the street.
  const rx = -fz,
    rz = fx;
  const fits = (x: number, z: number) => {
    const ys: number[] = [];
    for (const [a, b] of [
      [0, 0],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const px = x + (rx * a + fx * b) * (half + 0.3),
        pz = z + (rz * a + fz * b) * (half + 0.3);
      const y = world.ground(px, pz, 1e4).y;
      if (y < world.waterLevel + 0.3 || world.roadAt(px, pz) || world.solid(px, pz, 0.3, y + 0.2, y + 2.4)) return false;
      ys.push(y);
    }
    return Math.max(...ys) - Math.min(...ys) < 0.8;
  };
  for (const side of [5, -5, 8, -8, 11, -11, 14, -14, 18, -18])
    for (const out of [half + 0.5, half + 2, half + 4, half + 6]) {
      const x = door.x + rx * side + fx * out,
        z = door.z + rz * side + fz * out;
      const front = { x: x + fx * (half + 1), z: z + fz * (half + 1) };
      if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < half + 4 || Math.hypot(a.x - front.x, a.z - front.z) < 4)) continue;
      if (!fits(x, z) || !fits(front.x, front.z)) continue;
      return { x, z, yaw: door.yaw, half, door: { x: x + fx * (half + 1), z: z + fz * (half + 1), yaw: door.yaw } };
    }
  return null;
}

/** How a car driven by the game is doing: its route, and backing out after getting stuck (chasing cruisers, and the sergeant's missions' cars). */
export interface Driver {
  stuck: number;
  reverse: number;
  lost: number;
  route: Point[] | null;
  /** Where the route leads, and how far along it the cruiser has got. */
  routeTo: Point | null;
  along: number;
  replan: number;
}

/** The sharpest bend on a route within `reach` m of `at`, on segment `seg` (ending at that point), radians. */
function bendAhead(route: Point[], seg: number, at: Point, reach: number) {
  let most = 0,
    run = Math.hypot(route[seg].x - at.x, route[seg].z - at.z);
  for (let i = seg; i < route.length - 1 && run < reach; i++) {
    const a = route[i - 1],
      b = route[i],
      c = route[i + 1];
    most = Math.max(most, Math.abs(wrap(yawOf(c.x - b.x, c.z - b.z) - yawOf(b.x - a.x, b.z - a.z))));
    run += Math.hypot(c.x - b.x, c.z - b.z);
  }
  return most;
}

/**
 * Controls that drive a cruiser at `goal`: steering toward it, at a speed that closes in but
 * keeps `gap` m back (none when ramming), matching `goalSpeed`. Exported for tests.
 */
export function pursue(car: Car, goal: { x: number; z: number }, goalSpeed: number, gap: number, most = car.spec.topSpeed): CarControls {
  const b = car.body;
  const dx = goal.x - b.position.x,
    dz = goal.z - b.position.z;
  const d = Math.hypot(dx, dz);
  // Positive error is to the left; steering positive turns right.
  const err = wrap(yawOf(dx, dz) - b.yaw);
  const steer = clamp(-err * 2.5, -1, 1);
  const speed = car.speed;
  let want = d > gap ? goalSpeed + Math.sqrt(2 * 5 * (d - gap)) : Math.max(0, goalSpeed - (gap - d) * 2);
  // Slow for sharp turns, and never past the car's top speed.
  if (Math.abs(err) > 0.6) want = Math.min(want, 12);
  want = Math.min(want, most, car.spec.topSpeed);
  const e = want - speed;
  return e >= 0 ? { throttle: clamp(e * 0.4, 0, 1), brake: 0, steer, handbrake: false } : { throttle: 0, brake: clamp(-e * 0.4, 0, 1), steer, handbrake: false };
}

/**
 * Far from where it's headed, a car the game drives follows the roads: toward a point a little
 * way along its route, slowing for the bends ahead. Null when it should drive straight at the
 * target (within `direct` m, or without a route). `mayPlan` says whether it may plan a route now.
 */
export function followRoute(
  car: Car,
  d: Driver,
  target: Point,
  dt: number,
  o: { route?: (from: Point, to: Point) => Point[] | null; direct: number; replan: number; mayPlan: () => boolean },
): CarControls | null {
  const pos = car.body.position;
  if (!o.route || Math.hypot(target.x - pos.x, target.z - pos.z) <= o.direct) return null;
  d.replan -= dt;
  const moved = !d.routeTo || Math.hypot(d.routeTo.x - target.x, d.routeTo.z - target.z) > 40;
  // A route that couldn't be found waits like any other before it's asked for again.
  if ((d.replan <= 0 || moved) && o.mayPlan()) {
    d.route = o.route({ x: pos.x, z: pos.z }, { x: target.x, z: target.z });
    d.routeTo = { x: target.x, z: target.z };
    d.along = 0;
    d.replan = o.replan;
  }
  const route = d.route;
  if (!route || route.length < 2) return null;
  // Where it is along the route: the nearest point on the next few segments.
  let seg = Math.max(1, d.along),
    bestD = Infinity,
    from: Point = route[0];
  for (let i = Math.max(1, d.along); i < Math.min(route.length, d.along + 40); i++) {
    const a = route[i - 1],
      b = route[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const px = a.x + dx * t,
      pz = a.z + dz * t;
    const dd = Math.hypot(pos.x - px, pos.z - pz);
    if (dd < bestD) {
      bestD = dd;
      seg = i;
      from = { x: px, z: pz };
    }
  }
  d.along = seg;
  // Aim a little way on along the route from there, farther at speed.
  let left = 8 + Math.abs(car.speed) * 0.6;
  let aim = from;
  for (let i = seg; i < route.length && left > 0; i++) {
    const a = i === seg ? from : route[i - 1],
      b = route[i];
    const step = Math.hypot(b.x - a.x, b.z - a.z);
    if (step >= left) {
      const t = left / (step || 1);
      aim = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      left = 0;
    } else {
      left -= step;
      aim = b;
    }
  }
  // Slow for the bends coming up.
  const bend = bendAhead(route, seg, from, 25 + Math.abs(car.speed) * 1.5);
  const most = bend > 1.2 ? 9 : bend > 0.6 ? 14 : bend > 0.3 ? 22 : car.spec.topSpeed;
  return pursue(car, aim, most, 0, most);
}

export class Wanted {
  state: WantedState = 'clear';
  /** Cruisers chasing you. */
  pursuers: VehicleEntry[] = [];
  /** Cruisers parked across your road. */
  roadblock: VehicleEntry[] = [];
  /** Cruisers going off duty once you can't see them. */
  private leaving: VehicleEntry[] = [];

  /** Every cruiser of this chase still about: chasing, in the roadblock, or leaving (others see them all until they go). */
  cruisers(): VehicleEntry[] {
    return [...this.pursuers, ...this.roadblock, ...this.leaving];
  }
  private drivers = new Map<VehicleEntry, Driver>();
  /** Seconds into the chase. */
  chaseTime = 0;
  /** Seconds before another offense in this chase raises the heat again. */
  private heatWait = 0;
  /** Seconds no cop has seen you. */
  unseen = 0;
  /** Seconds held beside a cop. */
  held = 0;
  /** Seconds left in the cell. */
  jailLeft = 0;
  /** Seconds left to pull over. */
  pullOverLeft = 0;
  /** Seconds before anyone pulls you over again. */
  grace = 0;
  /** Where a cop last saw you. */
  lastSeen: { x: number; z: number; speed: number; yaw: number } | null = null;
  /** Called once you're busted: end activities and the like. */
  onBusted?: () => void;
  private seen = false;
  private lookIn = 0;
  /** The patrol car that told you to pull over. */
  private caller: number | undefined;
  private blocked = false;
  private count = 0;
  /** A route was planned this step: one per step, so the frame rate holds. */
  private planned = false;

  constructor(
    readonly roads: Roads,
    public cell: Cell | null,
  ) {}

  get stars() {
    return this.state === 'chase' ? Math.min(4, 1 + Math.floor(this.chaseTime / wantedRules.escalate)) : 0;
  }

  get ramming() {
    return this.state === 'chase' && this.chaseTime >= 3 * wantedRules.escalate;
  }

  get jailed() {
    return this.state === 'jail';
  }

  /** Every cop who might see you, with how far each can. */
  private cops(sim: Simulation): Cop[] {
    const out: Cop[] = (sim.npcs?.cops?.() ?? []).map((c) => ({ ...c, y: c.y + (c.car === undefined ? 1.6 : 1.3), range: wantedRules.sight, cruiser: c.car !== undefined }));
    for (const o of sim.police?.officers ?? []) if (o.down <= 0) out.push({ x: o.x, y: o.y + 1.6, z: o.z, range: wantedRules.sight, cruiser: false });
    for (const e of [...this.pursuers, ...this.roadblock]) {
      const p = e.physics.body.position;
      out.push({ x: p.x, y: p.y + 0.6, z: p.z, range: wantedRules.chaseSight, cruiser: true });
    }
    return out;
  }

  /** In an airplane in the air, or on foot borne up by a jet pack, a hero's power or a parachute. */
  private flying(sim: Simulation) {
    const p = sim.current?.physics;
    if (p) return p instanceof Plane && p.airborne;
    const w = sim.walker;
    return sim.mode === 'foot' && Boolean(w.jet || w.flight || w.glide || w.swing || w.fling || w.fall);
  }

  /** The nearest cop who can see you now, if any. */
  private witness(sim: Simulation): Cop | null {
    if (this.flying(sim)) return null;
    const me = sim.active;
    const eye = { x: me.x, y: me.y + 1, z: me.z };
    let best: Cop | null = null,
      bestD = Infinity;
    for (const c of this.cops(sim)) {
      const d = Math.hypot(c.x - me.x, c.z - me.z);
      if (d > c.range || d >= bestD || !sim.canSee(c, eye, 2)) continue;
      best = c;
      bestD = d;
    }
    return best;
  }

  /**
   * An offense where a cop may be watching. Hitting the police: they always saw it. During a
   * chase, one they see brings the next star nearer (specs/32-wanted.md#the-chase).
   */
  report(offense: Offense, sim: Simulation) {
    if (this.state === 'chase') {
      if (this.heatWait > 0 || (offense !== 'police' && !this.seen)) return;
      this.chaseTime += wantedRules.heat[offense];
      this.heatWait = wantedRules.heatGap;
      return;
    }
    if (this.state === 'jail' || this.flying(sim)) return;
    if (offense !== 'police' && !this.witness(sim)) return;
    this.startChase(sim);
  }

  /** Calls off the police at once (a match starts): no pull-over, chase or cell. */
  callOff(sim: Simulation) {
    if (this.state === 'chase') this.endChase(sim, true);
    if (this.caller !== undefined) sim.npcs?.siren?.(this.caller, false);
    this.caller = undefined;
    this.state = 'clear';
    this.jailLeft = 0;
    this.grace = wantedRules.grace;
  }

  /** The chase is on: one cruiser to start with. */
  startChase(sim: Simulation) {
    if (this.state === 'chase' || this.state === 'jail') return;
    this.state = 'chase';
    this.chaseTime = 0;
    this.heatWait = 0;
    this.unseen = 0;
    this.held = 0;
    this.blocked = false;
    this.seen = true;
    const me = sim.active;
    this.lastSeen = { x: me.x, z: me.z, speed: Math.abs(me.speed), yaw: me.yaw };
    // The patrol car that saw you, or else the nearest one in traffic.
    let car = this.caller;
    if (car === undefined) {
      let best = wantedRules.patrolReach;
      for (const c of sim.npcs?.cops?.() ?? []) {
        const d = Math.hypot(c.x - me.x, c.z - me.z);
        if (c.car !== undefined && d < best) {
          best = d;
          car = c.car;
        }
      }
    }
    this.caller = undefined;
    const pose = car !== undefined ? sim.npcs?.removeCar?.(car) : undefined;
    if (pose) this.add(sim, { x: pose.x, z: pose.z, yaw: pose.yaw }, pose.speed, pose.y);
    else this.arrive(sim);
    sim.message('Police! Lose them, or pull over and give up', 3);
  }

  /** A cruiser joins the chase from a road out of sight near where you were last seen. */
  private arrive(sim: Simulation) {
    const goal = this.lastSeen ?? sim.active;
    const [min, max] = wantedRules.spawn;
    const all = this.roads.around(goal.x, goal.z, min, max);
    if (!all.length) return false;
    // The nearest spot out of your sight, facing toward you; tested nearest first, since each
    // look is a long line-of-sight check.
    all.sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z));
    const facing = (p: Place) => Math.cos(wrap(yawOf(goal.x - p.x, goal.z - p.z) - p.yaw)) > 0;
    const spot = all.find((p) => facing(p) && sim.outOfSight(p.x, p.z)) ?? all.find(facing) ?? all[0];
    this.add(sim, spot, 10);
    return true;
  }

  /** A new chasing (or parked) cruiser with its lights and siren on. */
  private add(sim: Simulation, place: Place, speed: number, y?: number, parked = false) {
    const spec = specs.police;
    const physics = new Car(spec);
    physics.place(sim.world, place.x, place.z, place.yaw, y === undefined ? 1e4 : y + 1.5);
    const id = `police-chase-${++this.count}`;
    const entry: VehicleEntry = {
      id,
      model: 'police',
      spec,
      spot: { id, model: 'police', x: place.x, z: place.z, yaw: place.yaw },
      physics,
      complete: false,
      taken: false,
      condition: 100,
      dents: [],
      siren: true,
      pursuer: true,
    };
    if (parked) {
      physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
      this.roadblock.push(entry);
    } else {
      physics.body.wake();
      physics.body.velocity = physics.body.forward.scale(speed);
      physics.driven = true;
      this.pursuers.push(entry);
      this.drivers.set(entry, { stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 });
    }
    sim.addVehicle(entry);
    return entry;
  }

  /** Two cruisers parked across your road, a good way ahead. */
  private placeRoadblock(sim: Simulation) {
    const me = sim.active;
    const v = sim.current?.physics.body.velocity;
    const heading = v && Math.hypot(v.x, v.z) > 2 ? yawOf(v.x, v.z) : me.yaw;
    const [min, max] = wantedRules.roadblock;
    let spot: Place | null = null;
    for (let d = min; d <= max; d += 25) {
      const p = this.roads.ahead(me.x, me.z, heading, d);
      if (!p) break;
      spot ??= p;
      if (sim.outOfSight(p.x, p.z)) {
        spot = p;
        break;
      }
    }
    if (!spot) return false;
    const rx = Math.cos(spot.yaw),
      rz = -Math.sin(spot.yaw);
    for (const side of [-1, 1]) this.add(sim, { x: spot.x + rx * side * 2.6, z: spot.z + rz * side * 2.6, yaw: wrap(spot.yaw + (side * Math.PI) / 2) }, 0, undefined, true);
    return true;
  }

  /**
   * A cruiser burnt out, blown up, wrecked or sunk is out of the chase: it no longer sees you
   * or catches you, and another is sent in its place. It goes once you can't see it.
   */
  private retireWrecks(sim: Simulation) {
    const done = (e: VehicleEntry) => !sim.entry(e.id) || e.burnt || e.burning !== undefined || e.condition <= 0 || (e.physics instanceof Car && e.physics.flooded);
    for (const list of [this.pursuers, this.roadblock])
      for (const e of [...list]) {
        if (!done(e)) continue;
        list.splice(list.indexOf(e), 1);
        this.drivers.delete(e);
        e.siren = false;
        e.physics.driven = false;
        if (sim.entry(e.id)) this.leaving.push(e);
      }
  }

  /** Everyone off duty: the cruisers leave once you can't see them (or at once). */
  private endChase(sim: Simulation, now: boolean) {
    for (const e of [...this.pursuers, ...this.roadblock]) {
      e.siren = false;
      if (e.physics instanceof Car) e.physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      e.physics.driven = false;
      if (now) sim.dropVehicle(e);
      else this.leaving.push(e);
    }
    this.pursuers = [];
    this.roadblock = [];
    this.drivers.clear();
    this.state = 'clear';
    this.chaseTime = 0;
    this.heatWait = 0;
    this.held = 0;
    this.unseen = 0;
    this.grace = wantedRules.grace;
  }

  step(dt: number, sim: Simulation) {
    for (const e of [...this.leaving]) {
      const p = e.physics.body.position;
      if (!sim.entry(e.id) || sim.outOfSight(p.x, p.z)) {
        sim.dropVehicle(e);
        this.leaving.splice(this.leaving.indexOf(e), 1);
      }
    }
    if (this.state === 'jail') return this.stepJail(dt, sim);
    this.grace = Math.max(0, this.grace - dt);
    this.lookIn -= dt;
    const looking = this.lookIn <= 0;
    if (looking) this.lookIn = wantedRules.look;
    if (this.state === 'clear') {
      if (looking) this.checkSpeed(sim);
    } else if (this.state === 'pullover') this.stepPullOver(dt, sim);
    else this.stepChase(dt, sim, looking);
  }

  private checkSpeed(sim: Simulation) {
    if (this.grace > 0) return;
    const c = sim.current;
    if (!c || !(c.physics instanceof Car)) return;
    // Out on a job, or with your lights and siren on: the police let you hurry.
    if (c.siren || sim.onDuty?.()) return;
    const me = sim.active;
    const limit = this.roads.limitAt(me.x, me.z);
    if (limit === null || Math.abs(c.physics.speed) <= limit * wantedRules.over) return;
    const cop = this.witness(sim);
    if (!cop) return;
    this.state = 'pullover';
    this.pullOverLeft = wantedRules.pullOver;
    this.caller = cop.car;
    if (cop.car !== undefined) sim.npcs?.siren?.(cop.car, true);
  }

  private stepPullOver(dt: number, sim: Simulation) {
    this.pullOverLeft -= dt;
    if (Math.abs(sim.active.speed) < wantedRules.stopped) {
      if (this.caller !== undefined) sim.npcs?.siren?.(this.caller, false);
      this.caller = undefined;
      this.state = 'clear';
      this.grace = wantedRules.grace;
      sim.message('Warning: slow down!', 3);
      return;
    }
    if (this.pullOverLeft <= 0) return this.startChase(sim);
    sim.message(`Pull over! ${Math.ceil(this.pullOverLeft)}`, 0.3);
  }

  private stepChase(dt: number, sim: Simulation, looking: boolean) {
    this.chaseTime += dt;
    this.heatWait = Math.max(0, this.heatWait - dt);
    const me = sim.active;
    if (looking) {
      this.seen = this.witness(sim) !== null;
      // Only where a cop actually saw you, not wherever you've got to since.
      if (this.seen) this.lastSeen = { x: me.x, z: me.z, speed: Math.abs(me.speed), yaw: me.yaw };
    }
    if (this.seen) this.unseen = 0;
    else {
      this.unseen += dt;
      if (this.unseen >= wantedRules.escape) {
        this.endChase(sim, false);
        sim.message('You lost them!', 3);
        return;
      }
    }
    this.retireWrecks(sim);
    // Escalation: more cruisers, a roadblock, then ramming.
    const want = this.chaseTime >= 3 * wantedRules.escalate ? 3 : this.chaseTime >= wantedRules.escalate ? 2 : 1;
    if (this.pursuers.length < want) this.arrive(sim);
    // Ahead on a road, if there's one ahead of you: tried again on each look until it's up.
    if (this.chaseTime >= 2 * wantedRules.escalate && !this.blocked && looking) this.blocked = this.placeRoadblock(sim);
    this.planned = false;
    for (const e of this.pursuers) this.drive(e, dt, sim);
    // Caught: stopped beside a cop for long enough. On foot, an officer on foot right beside you
    // catches you even while you move.
    const foot = sim.mode === 'foot';
    const slow = sim.helpless || Math.abs(me.speed) < wantedRules.catchSpeed;
    // Not in the air, nor on a bridge or a roof over them: within reach up and down too.
    const flying = this.flying(sim);
    const caught =
      !flying &&
      this.cops(sim).some((c) => {
        const d = Math.hypot(c.x - me.x, c.z - me.z);
        const level = Math.abs(c.y - (c.cruiser ? 1.3 : 1.6) - me.y) < wantedRules.reachUp;
        return level && ((slow && d <= wantedRules.catchCar) || (foot && !c.cruiser && d <= wantedRules.catchFoot));
      });
    this.held = caught ? this.held + dt : 0;
    if (this.held >= wantedRules.caught) this.bust(sim);
  }

  /** One chasing cruiser's driving for this step. */
  private drive(e: VehicleEntry, dt: number, sim: Simulation) {
    const car = e.physics as Car;
    const d = this.drivers.get(e)!;
    const me = sim.active;
    const live = this.seen;
    const goal = this.lastSeen ?? me;
    const pos = car.body.position;
    const far = Math.hypot(goal.x - pos.x, goal.z - pos.z);
    // Too far from where you were last seen, or stuck too long: brought in on a road near
    // there, out of sight.
    if ((far > wantedRules.far || d.lost > wantedRules.lost) && sim.outOfSight(pos.x, pos.z)) {
      const spots = this.roads.around(goal.x, goal.z, 60, wantedRules.spawn[1]);
      spots.sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z));
      const facing = (s: Place) => Math.cos(wrap(yawOf(goal.x - s.x, goal.z - s.z) - s.yaw)) > 0;
      const p = spots.find((s) => facing(s) && sim.outOfSight(s.x, s.z)) ?? spots.find((s) => sim.outOfSight(s.x, s.z));
      if (p) {
        car.place(sim.world, p.x, p.z, p.yaw);
        car.body.wake();
        Object.assign(d, { stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 });
      }
    }
    car.driven = true;
    car.body.wake();
    let controls: CarControls;
    // Unseen: searching on past where you were, each its own way, rather than all parking there.
    const target = live ? me : this.searchPoint(this.pursuers.indexOf(e), goal);
    const routed = this.followRoute(car, d, target, dt);
    if (routed) controls = routed;
    else if (this.ramming && live) {
      const v = sim.current?.physics.body.velocity ?? new V3();
      controls = pursue(car, { x: me.x + v.x * 0.4, z: me.z + v.z * 0.4 }, car.spec.topSpeed, 0);
    } else if (live) controls = pursue(car, me, Math.abs(me.speed), wantedRules.follow + wantedRules.headway * Math.abs(car.speed));
    // Unseen: on along its search line at a searching pace, looking around.
    else controls = pursue(car, target, wantedRules.searchSpeed, 0, wantedRules.searchSpeed * 1.5);
    if (d.reverse > 0) {
      d.reverse -= dt;
      controls = { throttle: -1, brake: 0, steer: -controls.steer, handbrake: false };
    } else if (controls.throttle > 0.3 && Math.abs(car.speed) < 1) {
      d.stuck += dt;
      d.lost += dt;
      if (d.stuck > wantedRules.stuck) {
        d.stuck = 0;
        d.reverse = 1.5;
      }
    } else d.stuck = 0;
    car.controls = controls;
  }

  /**
   * Where pursuer `i` searches now you're unseen: out from where you were last seen along its
   * own line, fanned about the way you faced, farther the longer you've been gone
   * (specs/32-wanted.md#getting-away-or-getting-caught).
   */
  private searchPoint(i: number, seen: { x: number; z: number; yaw?: number }) {
    const R = wantedRules;
    const yaw = (seen.yaw ?? 0) + R.searchFan[Math.max(0, i) % R.searchFan.length];
    const reach = Math.min(R.searchReach, R.searchFrom + this.unseen * R.searchSpeed);
    return { x: seen.x - Math.sin(yaw) * reach, z: seen.z - Math.cos(yaw) * reach };
  }

  /** A chasing cruiser follows the roads when it's far from where it's headed. */
  private followRoute(car: Car, d: Driver, target: Point, dt: number): CarControls | null {
    return followRoute(car, d, target, dt, {
      route: this.roads.route,
      direct: wantedRules.direct,
      replan: wantedRules.replan,
      // One new route a step between all the cruisers.
      mayPlan: () => {
        if (this.planned) return false;
        this.planned = true;
        return true;
      },
    });
  }

  /** Caught: off to the cell, your vehicle home, the chase over. */
  private bust(sim: Simulation) {
    const e = sim.current;
    this.endChase(sim, true);
    if (e) {
      sim.mode = 'foot';
      sim.goHome(e);
    }
    sim.armory.select(null);
    this.onBusted?.();
    sim.message('Busted!', 4);
    const cell = this.cell;
    if (!cell) return;
    sim.knockedOut = 0;
    Object.assign(sim.walker, { x: cell.x, z: cell.z, yaw: cell.yaw, vy: 0, y: sim.world.ground(cell.x, cell.z, 1e4).y, tumble: null, getUp: 1, lying: null, fall: null });
    sim.center();
    this.state = 'jail';
    this.jailLeft = wantedRules.jail;
  }

  private stepJail(dt: number, sim: Simulation) {
    const cell = this.cell!;
    this.jailLeft -= dt;
    sim.armory.select(null);
    const w = sim.walker;
    // Inside the bars: clamp to the cage in its own frame, a walker's width in from each wall.
    const fx = -Math.sin(cell.yaw),
      fz = -Math.cos(cell.yaw);
    const rx = -fz,
      rz = fx;
    const dx = w.x - cell.x,
      dz = w.z - cell.z;
    const inner = cell.half - 0.25;
    const a = clamp(dx * rx + dz * rz, -inner, inner),
      b = clamp(dx * fx + dz * fz, -inner, inner);
    w.x = cell.x + rx * a + fx * b;
    w.z = cell.z + rz * a + fz * b;
    if (this.jailLeft > 0) return;
    this.state = 'clear';
    this.grace = wantedRules.grace;
    Object.assign(w, { x: cell.door.x, z: cell.door.z, yaw: cell.door.yaw, y: sim.world.ground(cell.door.x, cell.door.z, 1e4).y });
    sim.message('Free to go. Drive safely!', 4);
  }

  /** The goal line while you're wanted or locked up. */
  objective(): { text: string; target: null } | null {
    if (this.state === 'jail') {
      const s = Math.max(0, Math.floor(this.jailLeft));
      return { text: `In jail · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, target: null };
    }
    if (this.state !== 'chase') return null;
    const stars = '★'.repeat(this.stars);
    return { text: this.seen ? `Wanted ${stars} · Lose them` : `Wanted ${stars} · Hidden: ${Math.ceil(wantedRules.escape - this.unseen)} s`, target: null };
  }
}
