// Hal's snowplow challenges (specs/48-seasons.md#the-snowplow): a route of streets to clear,
// driven as one drive from the plow, scored to 100 by the share of it cleared and the time against
// par, with medals, and always in a snowstorm of this player's own. The plowed cells it reads are
// the ones everyone sees (`PlowedRoads`).
import type { Edge, Point } from '../world/map';
import { Kind } from '../world/map';
import { drivingLegs, Heap, type Leg, type Route, routeBetween, routeOfLegs } from './navigation';
import { saveKeys } from './saves';

export const plowRunRules = {
  /** Points along the route every this many m; each counts once a plowed cell covers it. */
  sample: 5,
  /** Par: the drive at this speed (m/s), plus a start. */
  parSpeed: 6,
  parStart: 30,
  /** Points: share cleared, and time. */
  parts: { cleared: 75, time: 25 },
  /** A route is done at this share cleared; it gives up at twice par plus a minute. */
  done: 0.95,
  /** Where the drive starts, a street end behind the plow counts as this much farther (m) than one ahead. */
  behind: 150,
  /** Arrows along the drive every this many m (half that in), pointing the way you drive. */
  arrowEvery: 15,
  /** How much of the drive ahead the arrows show (m), how high they hover over the road (m), and how opaque they are. */
  arrowsAhead: 160,
  arrowHover: 0.35,
  arrowOpacity: 0.7,
  /** The guide follows you to a point of the drive within `near` m, facing along it, in the next `follow` m. */
  near: 10,
  follow: 60,
  /** The way ahead the directions call, and how near the cursor you must be for it (m). */
  wayAhead: 500,
  onRoute: 40,
  storageKey: saveKeys.plow.key,
};

/** The snowstorm a plow run is always in: this player's own (specs/48-seasons.md#the-snowplow). */
export const plowStormRules = {
  /** Seconds to come in, and to ease out after the run. */
  in: 8,
  out: 20,
  /** At its height: how hard it snows (0–1), the wind (m/s) and the haze. */
  snow: 1,
  wind: 8,
  haze: 0.75,
  /** Fresh snow on every road it hasn't plowed, and on the ground everywhere at least (cm). */
  deep: 12,
};

export interface PlowRouteDef {
  id: 'morningRun' | 'schoolHill' | 'panoramic';
  name: string;
  /** The route's middle, and how far round it the streets count (m). */
  around: Point;
  reach: number;
  /** The most road it takes (m). */
  most: number;
}

export const plowRouteDefs: PlowRouteDef[] = [
  // Downtown's streets round Lytton Square.
  { id: 'morningRun', name: 'Morning Run', around: { x: 0, z: 0 }, reach: 260, most: 1600 },
  // Up the residential hill above downtown, toward the high school.
  { id: 'schoolHill', name: 'School Hill', around: { x: -420, z: 380 }, reach: 220, most: 1400 },
  // Up the Panoramic Highway toward Pantoll.
  { id: 'panoramic', name: 'Panoramic', around: { x: -3800, z: -200 }, reach: 700, most: 2200 },
];

/** An arrow on the road: where it lies, the unit way you drive there, and how far along the drive. */
export interface PlowArrow extends Point {
  dx: number;
  dz: number;
  along: number;
}

/** A point of the drive every `sample` m: the way along it, how far, and whether it's a street to clear (or a crossing between them). */
export interface PlowSample extends PlowArrow {
  clear: boolean;
}

export interface PlowRoute extends PlowRouteDef {
  /** Points to clear, every `sample` m along its streets. */
  points: Point[];
  /** The whole drive from the plow, crossings between streets included. */
  path: Route;
  /** Points of the drive every `sample` m. */
  samples: PlowSample[];
  /** Arrows along the drive. */
  arrows: PlowArrow[];
  /** The streets to clear (m). */
  length: number;
  par: number;
}

/** A route's streets: paved streets (not service lanes or paths) nearest its middle, up to its length. */
export function plowStreets(def: PlowRouteDef, edges: readonly Edge[]): Edge[] {
  const near = edges
    .filter((e) => e.kind <= Kind.Residential && e.kind !== Kind.Motorway && !e.unpaved && !e.deck)
    .map((e) => ({ e, d: Math.min(...e.points.map((p) => Math.hypot(p.x - def.around.x, p.z - def.around.z))) }))
    .filter((x) => x.d <= def.reach)
    .sort((a, b) => a.d - b.d);
  const out: Edge[] = [];
  let length = 0;
  for (const { e } of near) {
    if (length >= def.most) break;
    out.push(e);
    length += e.length;
  }
  return out;
}

/** A leg of the drive, and whether it clears a route street (or crosses to the next). */
export interface PlowLeg extends Leg {
  clear: boolean;
}

const legEnd = (l: Leg) => (l.forward ? l.edge.b : l.edge.a);
/** The unit way a leg leaves its end, or starts from its start. */
function legWay(l: Leg, atEnd: boolean): Point {
  const pts = l.forward ? l.edge.points : [...l.edge.points].reverse();
  const [a, b] = atEnd ? [pts[pts.length - 2], pts[pts.length - 1]] : [pts[0], pts[1]];
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
}

/**
 * One drive over `streets` from the node nearest `start` (specs/48-seasons.md#the-snowplow): each
 * street once, straight on where it can, and by the shortest road to the nearest street left when
 * one runs out. Streets it can't reach are left off.
 */
export function plowDrive(streets: readonly Edge[], network: { nodes: Point[]; edges: Edge[] }, start: Point, facing: Point | null = null): PlowLeg[] {
  const legs = drivingLegs(network);
  const todo = new Set(streets);
  const open = (n: number) => (legs.get(n) ?? []).filter((l) => todo.has(l.edge));
  const out: PlowLeg[] = [];
  // From the end of a route street nearest the plow that can be driven away from, ahead of it
  // if it's facing a way: one behind counts as `behind` m farther.
  let at = -1,
    best = Infinity;
  for (const e of streets)
    for (const n of [e.a, e.b]) {
      const dx = network.nodes[n].x - start.x,
        dz = network.nodes[n].z - start.z;
      const d = Math.hypot(dx, dz) + (facing && dx * facing.x + dz * facing.z < 0 ? plowRunRules.behind : 0);
      if (d < best && open(n).length) (best = d), (at = n);
    }
  let heading: Point | null = null;
  while (at >= 0 && todo.size) {
    const next = open(at);
    if (next.length) {
      // Straight on where it can: the least turn from the way you're heading.
      const h = heading;
      const pick = h ? next.reduce((a, b) => (dot(legWay(b, false), h) > dot(legWay(a, false), h) ? b : a)) : next[0];
      out.push({ ...pick, clear: true });
      todo.delete(pick.edge);
      at = legEnd(pick);
      heading = legWay(pick, true);
      continue;
    }
    // Across to the nearest node with a street left, by the shortest road.
    const cross = shortestTo(legs, network.nodes, at, (n) => open(n).length > 0);
    if (!cross) break;
    for (const l of cross) out.push({ ...l, clear: false });
    if (cross.length) {
      at = legEnd(cross[cross.length - 1]);
      heading = legWay(cross[cross.length - 1], true);
    }
  }
  return out;
}

const dot = (a: Point, b: Point) => a.x * b.x + a.z * b.z;

/** The legs of the shortest drive from node `from` to the nearest node where `goal` holds, or null. */
function shortestTo(legs: ReadonlyMap<number, readonly Leg[]>, nodes: Point[], from: number, goal: (n: number) => boolean): Leg[] | null {
  const cost = new Map<number, number>([[from, 0]]);
  const via = new Map<number, Leg>();
  const heap = new Heap();
  heap.push(from, 0);
  const done = new Set<number>();
  while (heap.size) {
    const { node } = heap.pop();
    if (done.has(node)) continue;
    done.add(node);
    if (node !== from && goal(node)) {
      const chain: Leg[] = [];
      for (let n = node; n !== from; ) {
        const l = via.get(n)!;
        chain.unshift(l);
        n = l.forward ? l.edge.a : l.edge.b;
      }
      return chain;
    }
    const g = cost.get(node)!;
    for (const l of legs.get(node) ?? []) {
      const n = legEnd(l);
      if (done.has(n) || nodes[n] === undefined) continue;
      if (g + l.edge.length < (cost.get(n) ?? Infinity)) {
        cost.set(n, g + l.edge.length);
        via.set(n, l);
        heap.push(n, g + l.edge.length);
      }
    }
  }
  return null;
}

/** A route's streets, driven as one drive from `start` (where the plow is), ahead of it if it's `facing` a way. */
export function plowRoute(def: PlowRouteDef, network: { nodes: Point[]; edges: Edge[] }, start: Point, facing: Point | null = null): PlowRoute {
  const r = plowRunRules;
  const legs = plowDrive(plowStreets(def, network.edges), network, start, facing);
  const path = routeOfLegs(legs);
  // Which leg each polyline segment is on: legs run end to end, so walk them along.
  const legAt: boolean[] = [];
  {
    let along = 0,
      i = 0;
    for (const l of legs) {
      along += l.edge.length;
      while (i < path.points.length - 1 && path.lengths[i] < along - 0.01) legAt[i++] = l.clear;
    }
  }
  const samples: PlowSample[] = [];
  const arrows: PlowArrow[] = [];
  let length = 0;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1],
      b = path.points[i];
    const from = path.lengths[i - 1],
      to = path.lengths[i];
    const l = to - from;
    if (l <= 0) continue;
    const dx = (b.x - a.x) / l,
      dz = (b.z - a.z) / l;
    const clear = legAt[i - 1] ?? false;
    if (clear) length += l;
    const pointAt = (d: number) => ({ x: a.x + dx * (d - from), z: a.z + dz * (d - from), dx, dz, along: d });
    for (let d = Math.ceil(from / r.sample - 1e-9) * r.sample || 0; d < to - 1e-9; d += r.sample) samples.push({ ...pointAt(d), clear });
    for (let d = Math.ceil((from - r.arrowEvery / 2) / r.arrowEvery - 1e-9) * r.arrowEvery + r.arrowEvery / 2; d < to - 1e-9; d += r.arrowEvery) arrows.push(pointAt(d));
  }
  return {
    ...def,
    points: samples.filter((p) => p.clear).map((p) => ({ x: p.x, z: p.z })),
    path,
    samples,
    arrows,
    length,
    par: Math.round(path.length / r.parSpeed + r.parStart),
  };
}

/** A timed run at a route: the share of it cleared, and the time. */
export class PlowTry {
  time = 0;
  done = false;
  cleared = 0;

  constructor(readonly route: PlowRoute) {}

  /** Steps `dt` s; `plowed(x, z)` says whether a point's road is clear. */
  step(dt: number, plowed: (x: number, z: number) => boolean) {
    if (this.done) return;
    this.time += dt;
    const pts = this.route.points;
    this.cleared = pts.length ? pts.filter((p) => plowed(p.x, p.z)).length / pts.length : 1;
    if (this.cleared >= plowRunRules.done || this.time > this.route.par * 2 + 60) this.done = true;
  }

  /** The sample of the drive the guide has you at: it follows you along it, past what's plowed. */
  cursor = 0;
  /** The guide has come to the end of the drive. */
  through = false;
  private wayCache: { cursor: number; way: Route } | null = null;

  /** How far along the drive the guide has you (m). */
  get along() {
    return this.route.samples[this.cursor]?.along ?? 0;
  }

  /**
   * Moves the guide along with you, at `at` heading `heading` (a unit vector, or null): up to the
   * nearest point of the drive within `near` m that faces your way, in the next `follow` m of it
   * (or anywhere in a crossing to the next street, and `follow` m past), then on past what's plowed.
   */
  guide(at: Point, heading: Point | null, plowed: (x: number, z: number) => boolean) {
    const r = plowRunRules;
    const s = this.route.samples;
    if (!s.length) {
      this.through = true;
      return;
    }
    let i = this.cursor;
    let end = s[i].along + r.follow,
      nearest = r.near;
    for (let j = i; j < s.length && s[j].along <= end; j++) {
      if (!s[j].clear) end = Math.max(end, s[j].along + r.follow);
      const d = Math.hypot(s[j].x - at.x, s[j].z - at.z);
      if (d <= nearest && (!heading || s[j].dx * heading.x + s[j].dz * heading.z > 0.3)) {
        nearest = d;
        i = j;
      }
    }
    while (i < s.length - 1 && plowed(s[i].x, s[i].z)) i++;
    this.cursor = i;
    this.through = i === s.length - 1 && plowed(s[i].x, s[i].z);
  }

  /** The next spot to plow: along the drive from the guide, or once it's through, the nearest left to `at`. */
  target(at: Point, plowed: (x: number, z: number) => boolean): Point | null {
    const s = this.route.samples;
    if (!this.through) for (let j = this.cursor; j < s.length; j++) if (s[j].clear && !plowed(s[j].x, s[j].z)) return { x: s[j].x, z: s[j].z };
    let best: Point | null = null,
      bd = Infinity;
    for (const p of this.route.points) {
      if (plowed(p.x, p.z)) continue;
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /** The drive ahead of the guide, `wayAhead` m of it, for the directions. */
  way(): Route {
    if (this.wayCache?.cursor !== this.cursor) this.wayCache = { cursor: this.cursor, way: routeBetween(this.route.path, this.along, this.along + plowRunRules.wayAhead) };
    return this.wayCache.way;
  }

  /** The rest of the drive from the guide, for the maps. */
  rest(): Point[] {
    if (this.restCache?.cursor !== this.cursor) this.restCache = { cursor: this.cursor, points: routeBetween(this.route.path, this.along, this.route.path.length).points };
    return this.restCache.points;
  }
  private restCache: { cursor: number; points: Point[] } | null = null;

  score() {
    const r = plowRunRules;
    const time = this.cleared >= r.done ? Math.min(1, this.route.par / Math.max(1, this.time)) : 0;
    return Math.round(r.parts.cleared * Math.min(1, this.cleared / r.done) + r.parts.time * time);
  }
}

/** Saved bests, by route: checked, bad data dropped. */
export function loadPlowBests(storage: { getItem(k: string): string | null } | undefined): Record<string, number> {
  try {
    const raw = JSON.parse(storage?.getItem(plowRunRules.storageKey) ?? '{}');
    const out: Record<string, number> = {};
    for (const d of plowRouteDefs) if (typeof raw?.[d.id] === 'number' && raw[d.id] >= 0 && raw[d.id] <= 100) out[d.id] = Math.round(raw[d.id]);
    return out;
  } catch {
    return {};
  }
}
