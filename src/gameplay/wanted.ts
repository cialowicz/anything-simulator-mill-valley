// Wanted and jail: cops who see you speeding pull you over; carjacking, hitting people or
// attacking the police in a cop's sight starts a chase. Chasing cruisers are real cars that
// escalate (a second on the clock; past that, only taking down the police brings more
// cruisers, a roadblock, then ramming); the police never shoot, but at five stars the military
// comes in and does (strike-force.ts). Stay hidden long enough
// (longer the more stars) to lose them, or get caught and spend a minute in the cell at the
// station. See specs/32-wanted.md.
import { Kind, type Edge, type Place, type Point } from '../world/map';
import { Car, type CarControls } from '../physics/car';
import { V3, clamp } from '../physics/math';
import { Plane } from '../physics/plane';
import { gravity } from '../physics/rigid-body';
import { specs, type ModelId } from './vehicles';
import { edgeLimit, type RoadNetwork } from './traffic';
import { findRoute, prepareRoutes } from './navigation';
import type { Station } from './police';
import type { Simulation, VehicleEntry } from './simulation';
import { StrikeForce, strikeRules } from './strike-force';

/** Police cruisers and fire engines: nothing you do in one brings the police (specs/32-wanted.md#police-fire-and-military-vehicles). */
const official: ReadonlySet<ModelId> = new Set<ModelId>(['police', 'fireEngine', 'wildland']);
/** Military vehicles are let off speeding, and nothing else. */
const military: ReadonlySet<ModelId> = new Set<ModelId>(['humvee', 'tank', 'apache', 'f16', 'spooky']);

export const wantedRules = {
  /** Pulled over above the limit times this (twice the limit). */
  over: 2,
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
  /** Seconds a cop sees you before ★★ (hidden, the clock stops). The clock goes no further: past that, each police takedown is a star. */
  escalate: 45,
  /** Cruisers chasing you, by the stars (★ first): half as many again at ★★★, twice as many at ★★★★; at ★★★★★, Humvees instead. */
  pursuers: [1, 2, 3, 6, strikeRules.humvees],
  /**
   * Seconds an offense during a chase brings the next rise nearer: ramming or hitting the
   * police, hurting someone, taking another car. At most one every `heatGap` s.
   */
  heat: { police: 15, person: 10, carjacking: 10, wreck: 10 } satisfies Record<Exclude<Offense, 'takedown'>, number>,
  heatGap: 3,
  /**
   * How hard they look, by the stars (★ first): unseen `escape` s and you've lost them. They
   * search at `pace` m/s out to `reach` m, from `lead` s on along the way you were going when
   * last seen (at most `leadMost` m on), and every `tip` s hidden someone tips them off. Held
   * `caught` s beside a cop, you're caught. Cruisers drive at no more than `throttle`, and no
   * faster than `top` of their top speed. `bushes`: a bush hides you (specs/32-wanted.md#hiding-in-the-bushes).
   */
  hunt: [
    // ★: they go easy.
    { escape: 12, pace: 8, reach: 150, lead: 0, tip: 0, caught: 4, throttle: 0.75, top: 0.8, bushes: true },
    { escape: 30, pace: 10, reach: 250, lead: 4, tip: 0, caught: 3, throttle: 1, top: 1, bushes: true },
    { escape: 45, pace: 12, reach: 350, lead: 4, tip: 15, caught: 3, throttle: 1, top: 1, bushes: false },
    { escape: 60, pace: 14, reach: 450, lead: 4, tip: 10, caught: 3, throttle: 1, top: 1, bushes: false },
    // ★★★★★: watched from the air, you can't hide; only holding out ends it.
    { escape: Infinity, pace: 14, reach: 450, lead: 4, tip: 0, caught: 3, throttle: 1, top: 1, bushes: false },
  ],
  /** Hidden in a bush, a cop sees you only from this close, m… */
  bushSight: 8,
  /** …while you keep slower than this, m/s. */
  bushStill: 1,
  /** Ramming a patrol car in traffic harder than this is attacking the police, m/s (11 mph): a nudge isn't. */
  bump: 5,
  leadMost: 120,
  /** A tip-off says where you are this far off, m. */
  tipOff: 50,
  /**
   * Unseen, cruisers search on from where they think you are, each along its own line fanned
   * about the way you faced (radians off it), out from `searchFrom` m.
   */
  searchFan: [0, 0.7, -0.7, 1.4, -1.4, Math.PI],
  searchFrom: 15,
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
  /** Faster than this, m/s, the time stuck wears off again, a second a second. */
  freely: 3,
  /** Seconds between looks down the straight line to you, close in, for a building in the way. */
  probe: 0.5,
  /** Farther than this from where it's headed, m, a cruiser follows the roads there. */
  direct: 60,
  /** Seconds between plans of a cruiser's route. */
  replan: 3,
  /**
   * The way you've driven: a point every `every` m, `most` of them, starting over past a `jump` of
   * that many m. A cruiser within `reach` m of it that's more than `from` m from you follows it.
   */
  trail: { every: 5, most: 120, jump: 40, reach: 15, from: 20 },
  /**
   * Trouble no cop sees adds up to a call (specs/32-wanted.md#someone-calls-the-police):
   * `points` for each kind, at most one of a kind every `gap` s, each counting for `lasts` s. At
   * `call`, someone calls: `first` cruisers come (one more for each further call, at most
   * `most`) from `spawn` m off, at no more than `pace` m/s. Within `there` m of the spot, they
   * look around it, out along their lines to `reach` m at `look` m/s, then round. They give up
   * `give` s after the last call.
   */
  calls: {
    points: { person: 1, carjacking: 1, wreck: 2 } satisfies Record<Exclude<Offense, 'police' | 'takedown'>, number>,
    gap: 2,
    lasts: 60,
    call: 2,
    first: 2,
    most: 4,
    spawn: [250, 400] as const,
    pace: 10,
    there: 40,
    reach: 120,
    look: 6,
    /** Each one's line out from the spot, radians off the way you faced: ahead, behind, to either side. */
    fan: [0, Math.PI, Math.PI / 2, -Math.PI / 2],
    give: 120,
  },
};

/**
 * `takedown`: an officer knocked out or a police car wrecked, which the police always know of.
 * `wreck`: a car of the town's (in traffic, parked, or taken from traffic) wrecked or set alight.
 */
export type Offense = 'carjacking' | 'person' | 'police' | 'takedown' | 'wreck';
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
/** Burnt out, burning, or worn to nothing. */
const wrecked = (e: VehicleEntry) => e.burnt || e.burning !== undefined || e.condition <= 0;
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

/** How the cars the game drives by the roads take a bend and turn round (specs/32-wanted.md#the-chase). */
export const roadDriving = {
  /** The road's turn is judged over this much of it, m: a corner at one point, or a curve of many small bends. */
  bend: 20,
  /** Sideways pull they take a bend with, as a share of the car's cornering rating, and how hard they brake for it, m/s². */
  nerve: 0.65,
  brake: 5,
  /** They're down to a bend's speed this far before it, m. */
  before: 4,
  /** The slowest they take any bend, m/s. */
  slowest: 6,
  /** Headed more than this off the way to go, rad, they turn round, at no more than `turnSpeed` m/s. */
  turn: 1.1,
  turnSpeed: 5.5,
  /** A route that turns more than this over `bend` m doubles back on itself, rad. */
  about: 2.2,
  /** They steer for a point this far ahead, m, plus this many seconds' travel: any farther and they cut a hairpin's corner. */
  aim: 4,
  aimFor: 0.6,
};

/** How tight a route is at each of its points: the radius of its turn there, m (Infinity where it's straight). */
const tightness = new WeakMap<Point[], Float64Array>();
function radii(route: Point[]) {
  const known = tightness.get(route);
  if (known) return known;
  const n = route.length;
  const at = new Float64Array(n),
    turns = new Float64Array(n),
    out = new Float64Array(n).fill(Infinity);
  for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
  // The heading comes from the last leg with any length, so doubled points don't count as bends.
  let heading: number | null = null;
  for (let i = 0; i < n - 1; i++) {
    if (at[i + 1] - at[i] < 0.01) continue;
    const yaw = yawOf(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
    if (heading !== null) turns[i] = wrap(yaw - heading);
    heading = yaw;
  }
  const { bend } = roadDriving;
  for (let i = 1, first = 0; i < n - 1; i++) {
    while (at[i] - at[first] > bend / 2) first++;
    let sum = 0;
    for (let j = first; j < n - 1 && at[j] - at[i] <= bend / 2; j++) sum += turns[j];
    // Two corners close together the other way each still count.
    const turn = Math.max(Math.abs(sum), Math.abs(turns[i]));
    if (turn > 1e-3) out[i] = bend / turn;
  }
  tightness.set(route, out);
  return out;
}

/** How many of a route's points are in a bend that doubles back on itself, tighter than a car can turn in one go. */
export function aboutTurns(route: Point[]) {
  return radii(route).filter((r) => r < roadDriving.bend / roadDriving.about).length;
}

/** The fastest `car` can go now and still slow in time for each bend of the route ahead of `at`, on segment `seg`. */
function bendSpeed(car: Car, route: Point[], seg: number, at: Point) {
  const R = roadDriving,
    radius = radii(route);
  const down = car.wheels.filter((w) => w.contact);
  const ground = down.length ? Math.min(1, down.reduce((a, w) => a + w.surfaceGrip, 0) / down.length) : 1;
  const pull = R.nerve * car.spec.cornering * gravity * ground,
    brake = R.brake * ground;
  const reach = car.speed ** 2 / (2 * brake) + 30;
  let most = car.spec.topSpeed,
    run = Math.hypot(route[seg].x - at.x, route[seg].z - at.z);
  // The bend it's in, then those to come.
  if (Number.isFinite(radius[seg - 1])) most = Math.min(most, Math.max(R.slowest, Math.sqrt(pull * radius[seg - 1])));
  for (let i = seg; i < route.length && run < reach; i++) {
    const through = Math.max(R.slowest, Math.sqrt(pull * radius[i]));
    most = Math.min(most, Math.sqrt(through ** 2 + 2 * brake * Math.max(0, run - R.before)));
    if (i + 1 < route.length) run += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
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
  // Facing the wrong way it turns round slowly enough to stay in the street.
  if (Math.abs(err) > roadDriving.turn) want = Math.min(want, roadDriving.turnSpeed);
  want = Math.min(want, most, car.spec.topSpeed);
  const e = want - speed;
  return e >= 0 ? { throttle: clamp(e * 0.4, 0, 1), brake: 0, steer, handbrake: false } : { throttle: 0, brake: clamp(-e * 0.4, 0, 1), steer, handbrake: false };
}

/**
 * Far from where it's headed, a car the game drives follows the roads: toward a point a little
 * way along its route, slowing for the bends ahead. Null when it should drive straight at the
 * target (within `direct` m, or without a route). `mayPlan` says whether it may plan a route now.
 */
/**
 * A chasing cruiser stuck (barely moving with the throttle down) for a while backs up a moment,
 * then tries again. Its time stuck adds up toward being moved to a road out of sight, and wears
 * off as it drives on freely, so being stuck now and then long ago doesn't count.
 */
export function unstick(d: Driver, car: Car, controls: CarControls, dt: number): CarControls {
  if (d.reverse > 0) {
    d.reverse -= dt;
    return { throttle: -1, brake: 0, steer: -controls.steer, handbrake: false };
  }
  if (controls.throttle > 0.3 && Math.abs(car.speed) < 1) {
    d.stuck += dt;
    d.lost += dt;
    if (d.stuck > wantedRules.stuck) {
      d.stuck = 0;
      d.reverse = 1.5;
    }
  } else {
    d.stuck = 0;
    if (Math.abs(car.speed) > wantedRules.freely) d.lost = Math.max(0, d.lost - dt);
  }
  return controls;
}

export function followRoute(
  car: Car,
  d: Driver,
  target: Point,
  dt: number,
  o: {
    route?: (from: Point, to: Point) => Point[] | null;
    direct: number;
    replan: number;
    mayPlan: () => boolean;
    /** Whether nothing stands in the straight line to the target: close in, it goes straight only then. */
    straight?: () => boolean;
  },
): CarControls | null {
  const pos = car.body.position;
  const far = Math.hypot(target.x - pos.x, target.z - pos.z);
  if (!o.route || (far <= o.direct && (o.straight?.() ?? true))) return null;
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
  return along(car, route, seg, from);
}

/** Drives `car` on along `route` from `from`, on its segment `seg`, slowing in time for the bends, at up to `pace` m/s. */
function along(car: Car, route: Point[], seg: number, from: Point, pace = Infinity): CarControls {
  // Aim a little way on along the route from there, farther at speed.
  let left = roadDriving.aim + Math.abs(car.speed) * roadDriving.aimFor;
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
  const most = Math.min(pace, bendSpeed(car, route, seg, from));
  return pursue(car, aim, most, 0, most);
}

/** The nearest point to `at` between `a` and `b`, and how far off it is. */
function nearestOn(a: Point, b: Point, at: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = clamp(((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  const x = a.x + dx * t,
    z = a.z + dz * t;
  return { x, z, d: Math.hypot(at.x - x, at.z - z) };
}

/**
 * The way you've driven in a chase. A cruiser that sees you follows it, round every bend: by the
 * roads' route it kept to the one-way streets, and went round the block after you.
 */
export class Trail {
  points: Point[] = [];

  add(p: Point) {
    const last = this.points[this.points.length - 1];
    const d = last ? Math.hypot(p.x - last.x, p.z - last.z) : Infinity;
    const R = wantedRules.trail;
    // Put down somewhere else (a tow, fast travel): it starts over.
    if (d > R.jump) this.points = [{ x: p.x, z: p.z }];
    else if (d >= R.every) this.points = [...this.points.slice(1 - R.most), { x: p.x, z: p.z }];
  }

  clear() {
    if (this.points.length) this.points = [];
  }

  /** Controls to follow it from where `car` is to `goal` (you), closing to `gap` m; null when it's not on it. */
  follow(car: Car, goal: Point, goalSpeed: number, gap: number): CarControls | null {
    const p = this.points,
      at = car.body.position;
    // The last time you came by here, so it doesn't follow you round in circles.
    let best: { x: number; z: number; d: number } | null = null,
      seg = 0;
    for (let i = p.length - 1; i > 0; i--) {
      const near = nearestOn(p[i - 1], p[i], at);
      if (best ? near.d >= best.d : near.d > wantedRules.trail.reach) {
        if (best) break;
        continue;
      }
      best = near;
      seg = i;
    }
    if (!best) return null;
    const last = p[p.length - 1];
    let left = Math.hypot(p[seg].x - best.x, p[seg].z - best.z) + Math.hypot(goal.x - last.x, goal.z - last.z);
    for (let i = seg + 1; i < p.length; i++) left += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
    const pace = left > gap ? goalSpeed + Math.sqrt(2 * 5 * (left - gap)) : Math.max(0, goalSpeed - (gap - left) * 2);
    return along(car, p, seg, best, pace);
  }
}

export class Wanted {
  state: WantedState = 'clear';
  /** Cruisers chasing you. */
  pursuers: VehicleEntry[] = [];
  /** Cruisers parked across your road. */
  roadblock: VehicleEntry[] = [];
  /** Cruisers going off duty once you can't see them. */
  private leaving: VehicleEntry[] = [];

  /** At ★★★★★, the military: Humvees among the pursuers, and the aircraft (specs/32-wanted.md#five-stars-the-military). */
  strike: StrikeForce | null = null;
  /** Military aircraft flying off after they pulled out. */
  private outbound: StrikeForce[] = [];

  /** Trouble no cop has seen, toward a call: its points, and seconds before each stops counting (specs/32-wanted.md#someone-calls-the-police). */
  private troubles: { points: number; left: number }[] = [];
  get trouble() {
    return this.troubles.reduce((n, t) => n + t.points, 0);
  }
  /** Seconds before each kind of trouble counts again. */
  private troubleWait: Partial<Record<Offense, number>> = {};
  /**
   * Where the police were called to look around: the spot, the way you faced there, seconds
   * left before they give up, and seconds since one got there (0 until then).
   */
  call: { x: number; z: number; yaw: number; left: number; looking: number } | null = null;
  /** Cruisers called to look around, quietly. */
  responders: VehicleEntry[] = [];

  /** Every police vehicle still about: chasing, in the roadblock, called to look, leaving, or in the air (others see them all until they go). */
  cruisers(): VehicleEntry[] {
    return [...this.pursuers, ...this.roadblock, ...this.responders, ...this.leaving, ...(this.strike?.air ?? []), ...this.outbound.flatMap((s) => s.air)];
  }

  /** The cruisers the game is driving now: chasing, or called to look around. */
  driving(): VehicleEntry[] {
    return [...this.pursuers, ...this.responders];
  }
  private drivers = new Map<VehicleEntry, Driver>();
  private trail = new Trail();
  /** Seconds into the chase that a cop has seen you, and the heat of what you did meanwhile. */
  chaseTime = 0;
  /** Officers knocked out and police cars wrecked in this chase: each a star past ★★. */
  takedowns = 0;
  /** Cruisers of this chase you've hit: wrecked, they count as takedowns. */
  private struckCars = new Set<VehicleEntry>();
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
  /** Unseen: where the search starts from (ahead of where you were seen, or a tip-off), else null. */
  searching: { x: number; z: number; yaw: number } | null = null;
  /** Seconds since the search started from there. */
  private searchTime = 0;
  /** Seconds hidden since the last tip-off (or since you were seen). */
  private tipIn = 0;
  /** Tip-offs in this chase. */
  tips = 0;
  /** Called once you're busted: end activities and the like. */
  onBusted?: () => void;
  /** You attacked or took down the police in this chase: no mayoral pass for the rest of it. */
  private copHit = false;
  /** On this look: honking would let you off (specs/32-wanted.md#official-mayoral-business). */
  private pass = false;
  /** On this look: keeping still in a bush hides you (specs/32-wanted.md#hiding-in-the-bushes). */
  private bushed = false;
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
    if (this.state !== 'chase') return 0;
    if (this.takedowns >= strikeRules.takedowns) return 5;
    if (this.takedowns > 0) return Math.min(4, 2 + this.takedowns);
    return Math.min(2, 1 + Math.floor(this.chaseTime / wantedRules.escalate));
  }

  /** How hard they look at your stars now. */
  get hunt() {
    return wantedRules.hunt[Math.max(0, this.stars - 1)];
  }

  get ramming() {
    return this.stars >= 4;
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
    out.push(...this.responderCops());
    return out;
  }

  /** The cruisers called to look around, as cops who might see you. */
  private responderCops(): Cop[] {
    return this.responders.map((e) => {
      const p = e.physics.body.position;
      return { x: p.x, y: p.y + 0.6, z: p.z, range: wantedRules.sight, cruiser: true };
    });
  }

  /** In an airplane in the air, or on foot borne up by a jet pack, a hero's power or a parachute. */
  private flying(sim: Simulation) {
    const p = sim.current?.physics;
    if (p) return p instanceof Plane && p.airborne;
    const w = sim.walker;
    return sim.mode === 'foot' && Boolean(w.jet || w.flight || w.glide || w.swing || w.fling || w.fall);
  }

  /** At the wheel of a police cruiser or a fire engine: one of theirs, so no chase starts (specs/32-wanted.md#police-fire-and-military-vehicles). */
  private official(sim: Simulation) {
    return !!sim.current && official.has(sim.current.model);
  }

  /** The nearest cop who can see you now, if any: none farther than `reach` m. */
  private witness(sim: Simulation, reach = Infinity, cops = this.cops(sim)): Cop | null {
    if (this.flying(sim)) return null;
    const me = sim.active;
    const eye = { x: me.x, y: me.y + 1, z: me.z };
    let best: Cop | null = null,
      bestD = Infinity;
    for (const c of cops) {
      const d = Math.hypot(c.x - me.x, c.z - me.z);
      if (d > c.range || d > reach || d >= bestD || !sim.canSee(c, eye, 2)) continue;
      best = c;
      bestD = d;
    }
    return best;
  }

  /**
   * An offense where a cop may be watching. Hitting or taking down the police: they always
   * know. During a chase, one they see brings ★★ nearer, and each takedown is a star past it
   * (specs/32-wanted.md#the-chase).
   */
  report(offense: Offense, sim: Simulation) {
    const police = offense === 'police' || offense === 'takedown';
    if (this.state === 'chase') {
      if (police) this.copHit = true;
      if (offense === 'takedown') this.takedowns++;
      if (this.heatWait > 0 || (!police && !this.seen)) return;
      this.chaseTime += wantedRules.heat[offense === 'takedown' ? 'police' : offense];
      this.heatWait = wantedRules.heatGap;
      return;
    }
    if (this.state === 'jail' || this.official(sim) || sim.racing) return;
    // Unseen (in the air, nobody can see you), it adds up toward someone calling the police.
    if (!police && (this.flying(sim) || !this.witness(sim))) return this.complain(offense, sim);
    if (this.flying(sim)) return;
    this.startChase(sim, offense);
  }

  /** Trouble nobody from the police saw: enough of it, and someone calls them (specs/32-wanted.md#someone-calls-the-police). */
  private complain(offense: Offense, sim: Simulation) {
    if (offense === 'police' || offense === 'takedown' || (this.troubleWait[offense] ?? 0) > 0) return;
    const R = wantedRules.calls;
    this.troubleWait[offense] = R.gap;
    this.troubles.push({ points: R.points[offense], left: R.lasts });
    if (this.trouble < R.call) return;
    this.troubles = [];
    this.callPolice(sim);
  }

  /** Someone calls the police to where you are: cruisers come to look around, one more for each further call. */
  private callPolice(sim: Simulation) {
    const R = wantedRules.calls;
    const me = sim.active;
    const want = this.call ? Math.min(R.most, this.responders.length + 1) : R.first;
    // The look starts again from here.
    this.call = { x: me.x, z: me.z, yaw: me.yaw, left: R.give, looking: 0 };
    while (this.responders.length < want) {
      const spot = this.spotNear(sim, this.call, R.spawn, this.responders);
      if (!spot) break;
      this.add(sim, spot, R.pace, undefined, 'respond');
    }
    sim.message('📞 Someone called the police! Get out of sight', 4);
  }

  /** The police called to look around give up, or are called off: they drive off, and go once you can't see them (or at once). */
  private endCall(sim: Simulation, now: boolean) {
    for (const e of this.responders) {
      this.drivers.delete(e);
      this.struckCars.delete(e);
      e.physics.driven = false;
      if (e.physics instanceof Car) e.physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      if (now) sim.dropVehicle(e);
      else this.leaving.push(e);
    }
    this.responders = [];
    this.call = null;
  }

  /** While they're called to look around: they drive there and look, and if one sees you, it's a chase. */
  private stepCall(dt: number, sim: Simulation, looking: boolean) {
    const c = this.call;
    if (!c) return;
    const R = wantedRules.calls;
    c.left -= dt;
    // One burnt out, wrecked or sunk drops out; the rest look on.
    for (const e of [...this.responders])
      if (this.gone(sim, e)) {
        this.responders.splice(this.responders.indexOf(e), 1);
        this.drivers.delete(e);
        e.physics.driven = false;
        if (sim.entry(e.id)) this.leaving.push(e);
      }
    if (c.left <= 0) {
      this.endCall(sim, false);
      sim.message('The police stopped looking', 3);
      return;
    }
    if (c.looking > 0 || this.responders.some((e) => Math.hypot(e.physics.body.position.x - c.x, e.physics.body.position.z - c.z) <= R.there)) c.looking += dt;
    this.planned = false;
    this.responders.forEach((e, i) => this.respond(e, i, dt));
    if (!looking || !this.responders.length || this.official(sim)) return;
    // They see you as any cop does: still in a bush, only from close by.
    const reach = this.inBush(sim) ? wantedRules.bushSight : Infinity;
    if (this.witness(sim, reach, this.responderCops())) this.startChase(sim);
  }

  /** Where cruiser `i` called to look around is headed: the spot, then out along its own line and round. */
  lookSpot(i: number): Point | null {
    const c = this.call;
    if (!c) return null;
    if (c.looking <= 0) return c;
    const R = wantedRules.calls;
    const from = wantedRules.searchFrom;
    const out = Math.min(R.reach, from + c.looking * R.look);
    // Once out at its reach, on round the spot at the same pace.
    const round = (Math.max(0, c.looking - (R.reach - from) / R.look) * R.look) / R.reach;
    const yaw = c.yaw + R.fan[i % R.fan.length] + round;
    return { x: c.x - Math.sin(yaw) * out, z: c.z - Math.cos(yaw) * out };
  }

  /** One cruiser called to look around: by the roads at an easy pace, then looking about. */
  private respond(e: VehicleEntry, i: number, dt: number) {
    const R = wantedRules.calls;
    const car = e.physics as Car;
    const d = this.drivers.get(e)!;
    const target = this.lookSpot(i)!;
    car.driven = true;
    car.body.wake();
    const controls = this.followRoute(car, d, target, dt) ?? pursue(car, target, R.look, 0, R.pace);
    // Never past an easy pace: a call isn't a chase.
    if (car.speed > R.pace) {
      controls.throttle = 0;
      if (car.speed > R.pace + 3) controls.brake = Math.max(controls.brake, 0.5);
    }
    car.controls = unstick(d, car, controls, dt);
    car.controls.directBrake = true;
  }

  /**
   * On a story mission, in a vehicle, having left the police alone in this chase: honking
   * would let you off (specs/32-wanted.md#official-mayoral-business).
   */
  private passable(sim: Simulation) {
    return !!sim.current && !this.copHit && !this.strike && !!sim.mayoral?.();
  }

  /**
   * You honked. On the story's business, being pulled over or in a chase a cop can see, they
   * let you off as with a warning, unless you went for the police in this chase.
   */
  honk(sim: Simulation) {
    if (!this.passable(sim)) return false;
    if (this.state === 'pullover') {
      if (this.caller !== undefined) sim.npcs?.siren?.(this.caller, false);
      this.caller = undefined;
      this.state = 'clear';
      this.grace = wantedRules.grace;
    } else if (this.state === 'chase' && this.seen) this.endChase(sim, false);
    else return false;
    sim.message('📣 "Sorry, official mayoral business!" · "Oh! Carry on, then."', 4);
    return true;
  }

  /** Keeping still in a bush, at stars where a bush hides you (specs/32-wanted.md#hiding-in-the-bushes). */
  private inBush(sim: Simulation) {
    if (!this.hunt.bushes || this.strike || !sim.bushes) return false;
    const me = sim.active;
    return Math.abs(me.speed) < wantedRules.bushStill && sim.bushes.brush(me.x, me.z, 0) > 0;
  }

  /** Whether `e` is after you now (chasing, blocking the road, or looking around): hit and wrecked, it's counted as a takedown here. */
  tracks(e: VehicleEntry) {
    return this.pursuers.includes(e) || this.roadblock.includes(e) || this.responders.includes(e) || !!this.strike?.air.includes(e);
  }

  /** You hit cruiser `e` of this chase (shot, blasted, rammed, driven over): if it's wrecked, that's a takedown. */
  struck(e: VehicleEntry) {
    if (this.tracks(e)) this.struckCars.add(e);
  }

  /** Calls off the police at once (a match starts): no pull-over, chase or cell. */
  callOff(sim: Simulation) {
    if (this.state === 'chase') this.endChase(sim, true);
    this.standDown(sim, true);
    this.jailLeft = 0;
  }

  /** Short of a chase, the police let it go: no pull-over, no call to look around (they drive off, or go at once), and nobody pulls you over for a while. */
  private standDown(sim: Simulation, now: boolean) {
    this.endCall(sim, now);
    this.troubles = [];
    if (this.caller !== undefined) sim.npcs?.siren?.(this.caller, false);
    this.caller = undefined;
    this.state = 'clear';
    this.grace = wantedRules.grace;
  }

  /**
   * The chase is on, for `offense` if it was one: one cruiser to start with, or every cruiser
   * called to look around.
   */
  startChase(sim: Simulation, offense?: Offense) {
    if (this.state === 'chase' || this.state === 'jail') return;
    this.state = 'chase';
    this.chaseTime = 0;
    this.takedowns = offense === 'takedown' ? 1 : 0;
    this.copHit = offense === 'police' || offense === 'takedown';
    this.bushed = false;
    // Cruisers called to look around join in, sirens on (one you just hit stays struck).
    for (const e of this.struckCars) if (!this.responders.includes(e)) this.struckCars.delete(e);
    const joined = this.responders.splice(0);
    for (const e of joined) e.siren = true;
    this.pursuers.push(...joined);
    this.call = null;
    this.troubles = [];
    this.heatWait = 0;
    this.unseen = 0;
    this.held = 0;
    this.blocked = false;
    this.seen = true;
    this.searching = null;
    this.tipIn = 0;
    this.tips = 0;
    const me = sim.active;
    this.lastSeen = { x: me.x, z: me.z, speed: Math.abs(me.speed), yaw: me.yaw };
    // The patrol car that saw you, or else the nearest one in traffic.
    let car = this.caller;
    if (car === undefined && !joined.length) {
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
    else if (!joined.length) this.arrive(sim);
    // What to try: honk on the story's business, else hide while a bush would still do.
    this.pass = this.passable(sim);
    if (this.pass) sim.message("Police! Honk: you're on official mayoral business", 4);
    else if (this.hunt.bushes) sim.message('Police! Quick, hide in the bushes!', 4);
    else sim.message('Police! Lose them, or pull over and give up', 3);
  }

  /** A cruiser joins the chase from a road out of sight near where you were last seen. */
  private arrive(sim: Simulation, model: 'police' | 'humvee' = 'police') {
    const goal = (!this.seen && this.searching) || this.lastSeen || sim.active;
    // Several come at once (three Humvees, or cruisers at a new star): not on top of each other.
    const spot = this.spotNear(sim, goal, wantedRules.spawn, this.pursuers);
    if (!spot) return false;
    this.add(sim, spot, 10, undefined, 'chase', model);
    return true;
  }

  /**
   * A spot on a road `min`–`max` m from `goal` for a cruiser to come from: the nearest out of
   * your sight and facing `goal`, and more than 20 m from any of `apart` if it can be.
   */
  private spotNear(sim: Simulation, goal: Point, [min, max]: readonly [number, number], apart: VehicleEntry[]): Place | null {
    const around = this.roads.around(goal.x, goal.z, min, max);
    if (!around.length) return null;
    const clear = around.filter((p) => apart.every((e) => Math.hypot(e.physics.body.position.x - p.x, e.physics.body.position.z - p.z) > 20));
    const all = clear.length ? clear : around;
    // Tested nearest first, since each look is a long line-of-sight check.
    all.sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z));
    const facing = (p: Place) => Math.cos(wrap(yawOf(goal.x - p.x, goal.z - p.z) - p.yaw)) > 0;
    return all.find((p) => facing(p) && sim.outOfSight(p.x, p.z)) ?? all.find(facing) ?? all[0];
  }

  /**
   * A new cruiser: chasing, with its lights and siren on; parked across the road, lights and
   * siren on; or called to look around, quietly.
   */
  private add(sim: Simulation, place: Place, speed: number, y?: number, as: 'chase' | 'parked' | 'respond' = 'chase', model: 'police' | 'humvee' = 'police') {
    const spec = specs[model];
    if (spec.kind !== 'car') throw new Error(model);
    const physics = new Car(spec);
    physics.place(sim.world, place.x, place.z, place.yaw, y === undefined ? 1e4 : y + 1.5);
    const id = `${model === 'police' ? 'police' : 'military'}-chase-${++this.count}`;
    const entry: VehicleEntry = {
      id,
      model,
      spec,
      spot: { id, model, x: place.x, z: place.z, yaw: place.yaw },
      physics,
      complete: false,
      taken: false,
      condition: 100,
      dents: [],
      siren: model === 'police' && as !== 'respond',
      pursuer: true,
    };
    if (as === 'parked') {
      physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
      this.roadblock.push(entry);
    } else {
      physics.body.wake();
      physics.body.velocity = physics.body.forward.scale(speed);
      physics.driven = true;
      (as === 'respond' ? this.responders : this.pursuers).push(entry);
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
    const mid = spot;
    const at = (side: number, shift: number): Place => ({ x: mid.x + rx * (side * 2.6 + shift), z: mid.z + rz * (side * 2.6 + shift), yaw: wrap(mid.yaw + (side * Math.PI) / 2) });
    // Clear of walls and buildings beside the road: the pair slid across it as far as it takes,
    // or, with no room for both, whichever fits.
    const clear = (p: Place) => this.parkedClear(sim, p);
    const shift = [0, -1, 1, -2, 2, -3, 3].find((d) => clear(at(-1, d)) && clear(at(1, d)));
    const places = shift !== undefined ? [at(-1, shift), at(1, shift)] : [at(-1, 0), at(1, 0)].filter(clear);
    for (const p of places) this.add(sim, p, 0, undefined, 'parked');
    return places.length > 0;
  }

  /** Whether a cruiser parked at `p` would stand clear of anything solid. */
  private parkedClear(sim: Simulation, p: Place) {
    const spec = specs.police;
    if (spec.kind !== 'car') return true;
    const probe = new Car(spec);
    probe.place(sim.world, p.x, p.z, p.yaw, 1e4);
    return probe.footprint().every((c) => !sim.world.solid(c.x, c.z, c.radius, c.y0, c.y1));
  }

  /**
   * A cruiser burnt out, blown up, wrecked or sunk is out of the chase: it no longer sees you
   * or catches you, and another is sent in its place. It goes once you can't see it. One you
   * hit and wrecked is a takedown.
   */
  private retireWrecks(sim: Simulation) {
    for (const list of [this.pursuers, this.roadblock, this.strike?.air ?? []])
      for (const e of [...list]) {
        if (!this.gone(sim, e)) continue;
        if (this.struckCars.delete(e) && sim.entry(e.id) && wrecked(e)) this.takedowns++;
        // An aircraft shot down falls out of the sky.
        if (e.flown) this.strike?.downed(e);
        else list.splice(list.indexOf(e), 1);
        this.drivers.delete(e);
        e.siren = false;
        e.physics.driven = false;
        if (sim.entry(e.id)) this.leaving.push(e);
      }
  }

  /** Out of it: gone from the town, burnt out, blown up, wrecked or sunk. */
  private gone(sim: Simulation, e: VehicleEntry) {
    return !sim.entry(e.id) || wrecked(e) || (e.physics instanceof Car && e.physics.flooded);
  }

  /** Everyone off duty: the cruisers leave once you can't see them (or at once). */
  private endChase(sim: Simulation, now: boolean) {
    this.strike?.end(sim);
    this.strike = null;
    if (now) for (const s of this.outbound.splice(0)) s.end(sim);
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
    this.trail.clear();
    this.struckCars.clear();
    this.takedowns = 0;
    this.searching = null;
    this.pass = false;
    this.bushed = false;
    this.state = 'clear';
    this.chaseTime = 0;
    this.heatWait = 0;
    this.held = 0;
    this.unseen = 0;
    this.grace = wantedRules.grace;
  }

  step(dt: number, sim: Simulation) {
    for (const s of [...this.outbound]) {
      s.step(dt, sim, []);
      if (!s.air.length) this.outbound.splice(this.outbound.indexOf(s), 1);
    }
    for (const e of [...this.leaving]) {
      const p = e.physics.body.position;
      if (!sim.entry(e.id) || sim.outOfSight(p.x, p.z)) {
        sim.dropVehicle(e);
        this.leaving.splice(this.leaving.indexOf(e), 1);
      }
    }
    // Trouble stops counting after a while, and each kind may count again after a moment.
    for (const t of this.troubles) t.left -= dt;
    if (this.troubles.length) this.troubles = this.troubles.filter((t) => t.left > 0);
    for (const k in this.troubleWait) this.troubleWait[k as Offense]! -= dt;
    if (this.state === 'jail') return this.stepJail(dt, sim);
    this.grace = Math.max(0, this.grace - dt);
    // In a race they leave you be, and for a while after (specs/32-wanted.md#racing).
    if (sim.racing && this.state !== 'chase') this.standDown(sim, false);
    // Look immediately, then keep the fractional frame left over at each check.
    // At 60 Hz a rounding remainder otherwise stretches 15 frames into 16.
    if (this.lookIn > 0) this.lookIn -= dt;
    const looking = this.lookIn <= 1e-9;
    if (looking) this.lookIn += wantedRules.look;
    if (this.state !== 'chase') this.stepCall(dt, sim, looking);
    if (this.state === 'chase') this.stepChase(dt, sim, looking);
    else if (this.state === 'clear') {
      if (looking) this.checkSpeed(sim);
    } else this.stepPullOver(dt, sim);
  }

  private checkSpeed(sim: Simulation) {
    if (this.grace > 0) return;
    const c = sim.current;
    if (!c || !(c.physics instanceof Car)) return;
    // Out on a job, with your lights and siren on, or in one of their own or the military's: the police let you hurry.
    if (c.siren || sim.onDuty?.() || this.official(sim) || military.has(c.model)) return;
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
    sim.message(`Pull over! ${Math.ceil(this.pullOverLeft)}${this.passable(sim) ? ' · Honk: official mayoral business' : ''}`, 0.3);
  }

  private stepChase(dt: number, sim: Simulation, looking: boolean) {
    this.heatWait = Math.max(0, this.heatWait - dt);
    const me = sim.active;
    if (sim.current?.physics instanceof Car) this.trail.add(me);
    else this.trail.clear();
    // Five stars: the military comes in, and holding out is the only way out of it.
    if (this.stars === 5 && !this.strike) this.callInMilitary(sim);
    if (this.strike) {
      if (this.strike.left <= 0) return this.pullOut(sim);
      if (sim.knockedOut > 0) return this.bust(sim);
    }
    if (this.strike) {
      // Watched from the air: they always know where you are.
      this.seen = true;
      this.lastSeen = { x: me.x, z: me.z, speed: Math.abs(me.speed), yaw: me.yaw };
    } else if (looking) {
      // Keeping still in a bush, only a cop right beside you sees you.
      this.bushed = this.inBush(sim);
      this.seen = this.witness(sim, this.bushed ? wantedRules.bushSight : Infinity) !== null;
      this.pass = this.passable(sim);
      // Only where a cop actually saw you, not wherever you've got to since.
      if (this.seen) this.lastSeen = { x: me.x, z: me.z, speed: Math.abs(me.speed), yaw: me.yaw };
    }
    if (this.seen) {
      // The stars rise only while they can see you.
      this.chaseTime += dt;
      this.unseen = 0;
      this.searching = null;
      this.tipIn = 0;
    } else {
      this.unseen += dt;
      const hunt = this.hunt;
      if (this.unseen >= hunt.escape) {
        this.endChase(sim, false);
        sim.message('You lost them!', 3);
        return;
      }
      if (!this.searching) this.searching = this.searchStart();
      this.searchTime += dt;
      this.tipIn += dt;
      if (hunt.tip && this.tipIn >= hunt.tip) this.tipOff(sim);
    }
    this.retireWrecks(sim);
    // Escalation: more cruisers, a roadblock, then ramming; at five stars, Humvees.
    if (this.pursuers.length < wantedRules.pursuers[this.stars - 1]) this.arrive(sim, this.strike ? 'humvee' : 'police');
    // Ahead on a road, if there's one ahead of you: tried again on each look until it's up.
    if (this.stars >= 3 && !this.blocked && looking) this.blocked = this.placeRoadblock(sim);
    this.planned = false;
    for (const e of this.pursuers) this.drive(e, dt, sim, looking);
    if (this.strike) {
      this.strike.step(dt, sim, this.pursuers);
      // The military doesn't arrest anyone: only being knocked out ends it.
      return;
    }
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
    if (this.held >= this.hunt.caught) this.bust(sim);
  }

  /**
   * ★★★★★: the cruisers pull back (off once out of sight) and the military comes in: three
   * Humvees, two Apaches and Spooky (specs/32-wanted.md#five-stars-the-military).
   */
  private callInMilitary(sim: Simulation) {
    for (const e of [...this.pursuers, ...this.roadblock]) {
      e.siren = false;
      e.physics.driven = false;
      if (e.physics instanceof Car) e.physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      this.leaving.push(e);
      this.drivers.delete(e);
    }
    this.pursuers = [];
    this.roadblock = [];
    // No roadblock while they're here.
    this.blocked = true;
    this.held = 0;
    this.strike = new StrikeForce(this.count + 1);
    this.strike.start(sim);
    for (let i = 0; i < wantedRules.pursuers[4]; i++) this.arrive(sim, 'humvee');
    sim.message('Military coming in!', 4);
  }

  /** Held out: the military pulls out, back to ★★★★ (specs/32-wanted.md#holding-out). */
  private pullOut(sim: Simulation) {
    for (const e of this.pursuers) {
      e.physics.driven = false;
      if (e.physics instanceof Car) e.physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      this.leaving.push(e);
      this.drivers.delete(e);
    }
    this.pursuers = [];
    const s = this.strike!;
    s.depart();
    this.outbound.push(s);
    this.strike = null;
    this.takedowns = 2;
    sim.message('You held them off! The military pulls out.', 4);
  }

  /**
   * Where the search starts once they lose you: where you were last seen, or from two stars
   * where you'd have got to since, going on the way you were (specs/32-wanted.md#the-chase).
   */
  private searchStart() {
    const seen = this.lastSeen ?? { x: 0, z: 0, speed: 0, yaw: 0 };
    const on = Math.min(wantedRules.leadMost, seen.speed * this.hunt.lead);
    this.searchTime = 0;
    return { x: seen.x - Math.sin(seen.yaw) * on, z: seen.z - Math.cos(seen.yaw) * on, yaw: seen.yaw };
  }

  /** Someone tells them roughly where you are, and the search starts over from there. Nobody can point you out in the air. */
  private tipOff(sim: Simulation) {
    this.tipIn = 0;
    if (this.flying(sim)) return;
    const me = sim.active;
    // Off by a set distance, a different way each time (the golden angle apart).
    const a = ++this.tips * 2.39996;
    this.searching = { x: me.x + Math.cos(a) * wantedRules.tipOff, z: me.z + Math.sin(a) * wantedRules.tipOff, yaw: me.yaw };
    this.searchTime = 0;
    sim.message('Someone tipped off the police!', 2.5);
  }

  /** One chasing cruiser's driving for this step. */
  private drive(e: VehicleEntry, dt: number, sim: Simulation, looking: boolean) {
    const car = e.physics as Car;
    const d = this.drivers.get(e)!;
    const me = sim.active;
    const live = this.seen;
    const pos = car.body.position;
    // Unseen: searching on past where they think you are, each its own way, rather than all
    // parking there.
    const target = (!live && this.searchSpot(this.pursuers.indexOf(e))) || me;
    const far = Math.hypot(target.x - pos.x, target.z - pos.z);
    // Too far from where it's headed, or stuck too long: brought in on a road near there, out
    // of sight. Wait for a fresh look so a previous sighting doesn't send
    // cruisers to a new position that no one has seen yet.
    if (looking && (far > wantedRules.far || d.lost > wantedRules.lost) && sim.outOfSight(pos.x, pos.z)) {
      const spots = this.roads.around(target.x, target.z, 60, wantedRules.spawn[1]);
      spots.sort((a, b) => Math.hypot(a.x - target.x, a.z - target.z) - Math.hypot(b.x - target.x, b.z - target.z));
      const facing = (s: Place) => Math.cos(wrap(yawOf(target.x - s.x, target.z - s.z) - s.yaw)) > 0;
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
    const gap = this.ramming ? 0 : (e.model === 'humvee' ? strikeRules.humveeGap : wantedRules.follow) + wantedRules.headway * Math.abs(car.speed);
    const routed = (live && far > wantedRules.trail.from && this.trail.follow(car, me, Math.abs(me.speed), gap)) || this.followRoute(car, d, target, dt, sim);
    if (routed) controls = routed;
    else if (e.model === 'humvee' && live) controls = pursue(car, me, Math.abs(me.speed), strikeRules.humveeGap + wantedRules.headway * Math.abs(car.speed));
    else if (this.ramming && live) {
      const v = sim.current?.physics.body.velocity ?? new V3();
      controls = pursue(car, { x: me.x + v.x * 0.4, z: me.z + v.z * 0.4 }, car.spec.topSpeed, 0);
    } else if (live) controls = pursue(car, me, Math.abs(me.speed), wantedRules.follow + wantedRules.headway * Math.abs(car.speed));
    // Unseen: on along its search line at a searching pace, looking around.
    else controls = pursue(car, target, this.hunt.pace, 0, this.hunt.pace * 1.5);
    // At ★ the police go easy: part throttle, and short of their top speed.
    const { throttle, top } = this.hunt;
    if (e.model === 'police' && controls.throttle > 0) controls.throttle = car.speed > car.spec.topSpeed * top ? 0 : Math.min(controls.throttle, throttle);
    car.controls = unstick(d, car, controls, dt);
    car.controls.directBrake = true;
  }

  /**
   * Where pursuer `i` searches now you're unseen, or null while you're seen: out from where the
   * search started along its own line, fanned about the way you faced, farther the longer
   * they've been at it, and faster and farther the more stars (specs/32-wanted.md#the-chase).
   */
  searchSpot(i: number): Point | null {
    const from = this.searching;
    if (!from) return null;
    const R = wantedRules;
    const { pace, reach: most } = this.hunt;
    const yaw = from.yaw + R.searchFan[Math.max(0, i) % R.searchFan.length];
    const reach = Math.min(most, R.searchFrom + this.searchTime * pace);
    return { x: from.x - Math.sin(yaw) * reach, z: from.z - Math.cos(yaw) * reach };
  }

  /** A chasing cruiser follows the roads when it's far from where it's headed. */
  private followRoute(car: Car, d: Driver, target: Point, dt: number, sim?: Simulation): CarControls | null {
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
      straight: sim && (() => this.straightTo(car, d, target, dt, sim)),
    });
  }

  /** What each chasing cruiser last saw down the straight line to its target, and when it looks again. */
  private probes = new WeakMap<Driver, { next: number; clear: boolean }>();

  /**
   * Whether no building or hill stands in the straight line from a cruiser to its target, looked
   * at every `probe` seconds (audit AI2: close in, they drove straight into the buildings between).
   * Right up close it goes straight whatever.
   */
  private straightTo(car: Car, d: Driver, target: Point, dt: number, sim: Simulation) {
    const pos = car.body.position;
    if (Math.hypot(target.x - pos.x, target.z - pos.z) < 15) return true;
    let p = this.probes.get(d);
    if (!p) this.probes.set(d, (p = { next: 0, clear: true }));
    p.next -= dt;
    if (p.next <= 0) {
      p.next = wantedRules.probe;
      const to = { x: target.x, y: sim.world.ground(target.x, target.z, 1e4).y + 1, z: target.z };
      p.clear = sim.canSee({ x: pos.x, y: pos.y + 0.5, z: pos.z }, to, 3);
    }
    return p.clear;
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
    sim.placeWalker({ x: cell.x, z: cell.z, yaw: cell.yaw });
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
    sim.placeWalker({ x: cell.door.x, z: cell.door.z, yaw: cell.door.yaw });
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
    if (this.strike) {
      const s = Math.max(0, Math.ceil(this.strike.left));
      return { text: `Wanted ${stars} · Hold out ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, target: null };
    }
    const left = Math.ceil(this.hunt.escape - this.unseen);
    const text = this.seen ? (this.pass ? 'Honk: official business' : 'Lose them') : this.bushed ? `In the bushes: ${left} s` : `Hidden: ${left} s`;
    return { text: `Wanted ${stars} · ${text}`, target: null };
  }
}
