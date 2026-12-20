// Directions: the shortest route over the road graph (A*), driving with one-way streets or
// walking any street, trail or path, and the next turn to call out along it.
import { Kind, closestOnSegment, type Edge, type Point } from '../world/map';

export type Travel = 'drive' | 'walk';

interface Network {
  nodes: Point[];
  edges: Edge[];
}

export interface Leg {
  edge: Edge;
  /** Travelling from edge.a to edge.b. */
  forward: boolean;
}

export interface Route {
  /** The route as a polyline from the start's road point to the target's road point. */
  points: Point[];
  /** Cumulative distance at each point. */
  lengths: number[];
  length: number;
  legs: Leg[];
  /** Polyline indexes where each leg after the first begins, with the bend there. */
  turns: { index: number; angle: number; name: string }[];
  target: Point;
}

export interface Maneuver {
  arrow: string;
  text: string;
  /** Meters to the maneuver. */
  distance: number;
}

const driveKinds = new Set([Kind.Motorway, Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential, Kind.Service, Kind.Track, Kind.Link]);
const walkKinds = new Set([
  Kind.Primary,
  Kind.Secondary,
  Kind.Tertiary,
  Kind.Residential,
  Kind.Service,
  Kind.Track,
  Kind.Path,
  Kind.Footway,
  Kind.Link,
]);
// Airfield taxiways use the same map kind as road links, but have no street connections.
const allowed = (e: Edge, mode: Travel) => (mode === 'drive' ? driveKinds : walkKinds).has(e.kind)
  && !(e.kind === Kind.Link && e.name === 'Taxiway');
const canTravel = (e: Edge, forward: boolean, mode: Travel) => mode === 'walk' || !e.oneway || forward;

/**
 * What routing needs about a network for one way of travel, built once and kept: which legs
 * leave each node, and the usable segments hashed on a grid for finding the nearest road.
 */
interface Graph {
  adjacency: Map<number, Leg[]>;
  cells: Map<string, { edge: Edge; i: number }[]>;
}
const graphCell = 100;
const graphs = new WeakMap<Network, Map<Travel, Graph>>();

function graphOf(network: Network, mode: Travel): Graph {
  let byMode = graphs.get(network);
  if (!byMode) graphs.set(network, (byMode = new Map()));
  const known = byMode.get(mode);
  if (known) return known;
  const adjacency = new Map<number, Leg[]>();
  const cells = new Map<string, { edge: Edge; i: number }[]>();
  for (const e of network.edges) {
    if (!allowed(e, mode)) continue;
    for (const forward of [true, false]) {
      if (!canTravel(e, forward, mode)) continue;
      const n = forward ? e.a : e.b;
      let list = adjacency.get(n);
      if (!list) adjacency.set(n, (list = []));
      list.push({ edge: e, forward });
    }
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      for (let cx = Math.floor(Math.min(a.x, b.x) / graphCell); cx <= Math.floor(Math.max(a.x, b.x) / graphCell); cx++)
        for (let cz = Math.floor(Math.min(a.z, b.z) / graphCell); cz <= Math.floor(Math.max(a.z, b.z) / graphCell); cz++) {
          const k = `${cx},${cz}`;
          let list = cells.get(k);
          if (!list) cells.set(k, (list = []));
          list.push({ edge: e, i });
        }
    }
  }
  const graph = { adjacency, cells };
  byMode.set(mode, graph);
  return graph;
}

/** Builds the routing graph now (while loading) rather than on the first route. */
export function prepareRoutes(network: Network, mode: Travel) {
  graphOf(network, mode);
}

type Snapped = { edge: Edge; along: number; x: number; z: number; distance: number };

/** The nearest point on any usable edge: searched ring by ring outward on the grid. */
function snap(network: Network, p: Point, mode: Travel) {
  const { cells } = graphOf(network, mode);
  let best = null as Snapped | null;
  const cx = Math.floor(p.x / graphCell),
    cz = Math.floor(p.z / graphCell);
  const consider = (k: string) => {
    for (const { edge: e, i } of cells.get(k) ?? []) {
      const c = closestOnSegment(p.x, p.z, e.points[i - 1], e.points[i]);
      if (!best || c.distance < best.distance) best = { edge: e, along: e.lengths[i - 1] + c.t * (e.lengths[i] - e.lengths[i - 1]), x: c.x, z: c.z, distance: c.distance };
    }
  };
  // Every ring out to r holds everything within r cells; stop once nothing nearer can lie beyond.
  for (let r = 0; r <= 200; r++) {
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) consider(`${cx + i},${cz + j}`);
    if (best && best.distance <= r * graphCell) break;
  }
  return best;
}

/** Points of an edge between two distances along it, in the direction from `from` to `to`. */
function slice(e: Edge, from: number, to: number): Point[] {
  const lo = Math.min(from, to),
    hi = Math.max(from, to);
  const at = (d: number) => {
    let i = 1;
    while (i < e.lengths.length - 1 && e.lengths[i] < d) i++;
    const span = e.lengths[i] - e.lengths[i - 1] || 1;
    const t = Math.max(0, Math.min(1, (d - e.lengths[i - 1]) / span));
    return { x: e.points[i - 1].x + (e.points[i].x - e.points[i - 1].x) * t, z: e.points[i - 1].z + (e.points[i].z - e.points[i - 1].z) * t };
  };
  const out = [at(lo)];
  for (let i = 0; i < e.points.length; i++) if (e.lengths[i] > lo && e.lengths[i] < hi) out.push(e.points[i]);
  out.push(at(hi));
  return from <= to ? out : out.reverse();
}

/**
 * Shortest route between the road points nearest `from` and `to`, keeping off the edges in `avoid`
 * (a T. rex standing in one, specs/45-mesozoic-mountain.md#the-fork) unless it starts or ends on one.
 */
export function findRoute(network: Network, from: Point, to: Point, mode: Travel, avoid?: ReadonlySet<Edge>): Route | null {
  const start = snap(network, from, mode),
    goal = snap(network, to, mode);
  if (!start || !goal) return null;
  const { adjacency } = graphOf(network, mode);
  const target = { x: goal.x, z: goal.z };
  const h = (n: number) => Math.hypot(network.nodes[n].x - target.x, network.nodes[n].z - target.z);
  // Same edge, reachable directly.
  let direct: number | null = null;
  if (start.edge === goal.edge) {
    const forward = goal.along >= start.along;
    if (canTravel(start.edge, forward, mode)) direct = Math.abs(goal.along - start.along);
  }
  // A* from the start edge's ends; the virtual goal sits on the goal edge.
  const cost = new Map<number, number>();
  const via = new Map<number, Leg | null>();
  const open = new Heap();
  const push = (node: number, g: number, leg: Leg | null) => {
    if (g >= (cost.get(node) ?? Infinity)) return;
    cost.set(node, g);
    via.set(node, leg);
    open.push(node, g + h(node));
  };
  if (canTravel(start.edge, true, mode)) push(start.edge.b, start.edge.length - start.along, null);
  if (canTravel(start.edge, false, mode)) push(start.edge.a, start.along, null);
  let bestTotal = direct ?? Infinity;
  let bestEnd: { node: number; forward: boolean } | null = null;
  const closed = new Set<number>();
  while (open.size) {
    const { node, f } = open.pop();
    if (closed.has(node)) continue;
    if (f >= bestTotal) break;
    closed.add(node);
    const g = cost.get(node)!;
    // Finish onto the goal edge from either end.
    const e = goal.edge;
    if (node === e.a && canTravel(e, true, mode) && g + goal.along < bestTotal) {
      bestTotal = g + goal.along;
      bestEnd = { node, forward: true };
    }
    if (node === e.b && canTravel(e, false, mode) && g + e.length - goal.along < bestTotal) {
      bestTotal = g + e.length - goal.along;
      bestEnd = { node, forward: false };
    }
    for (const leg of adjacency.get(node) ?? []) {
      if (avoid?.has(leg.edge) && leg.edge !== goal.edge) continue;
      const next = leg.forward ? leg.edge.b : leg.edge.a;
      if (!closed.has(next)) push(next, g + leg.edge.length, leg);
    }
  }
  if (bestTotal === Infinity) return null;
  const legs: Leg[] = [];
  const points: Point[] = [];
  const add = (pts: Point[]) => {
    for (const p of pts) {
      const last = points[points.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.01) points.push(p);
    }
  };
  if (!bestEnd) {
    legs.push({ edge: start.edge, forward: goal.along >= start.along });
    add(slice(start.edge, start.along, goal.along));
  } else {
    const chain: Leg[] = [];
    for (let n = bestEnd.node, leg = via.get(n); leg; leg = via.get(n)) {
      chain.unshift(leg);
      n = leg.forward ? leg.edge.a : leg.edge.b;
    }
    const first = chain.length ? (chain[0].forward ? chain[0].edge.a : chain[0].edge.b) : bestEnd.node;
    const out = first === start.edge.b ? true : false;
    legs.push({ edge: start.edge, forward: out });
    add(slice(start.edge, start.along, out ? start.edge.length : 0));
    for (const leg of chain) {
      legs.push(leg);
      add(slice(leg.edge, leg.forward ? 0 : leg.edge.length, leg.forward ? leg.edge.length : 0));
    }
    legs.push({ edge: goal.edge, forward: bestEnd.forward });
    add(slice(goal.edge, bestEnd.forward ? 0 : goal.edge.length, goal.along));
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const turns = turnsAlong(points, legs);
  return { points, lengths, length: lengths[lengths.length - 1], legs, turns, target };
}

/** Bends where one road becomes another, along a polyline made of `legs` end to end. */
export function turnsAlong(points: Point[], legs: Leg[]): Route['turns'] {
  const turns: Route['turns'] = [];
  let index = 0;
  const legStarts: number[] = [];
  for (const leg of legs) {
    // Find where this leg's first point is in the polyline, after the previous one.
    const p = leg.forward ? leg.edge.points[0] : leg.edge.points[leg.edge.points.length - 1];
    let best = index,
      bestD = Infinity;
    for (let i = index; i < points.length; i++) {
      const d = Math.hypot(points[i].x - p.x, points[i].z - p.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
      if (d < 0.01) break;
    }
    legStarts.push(bestD < 0.5 ? best : -1);
    if (bestD < 0.5) index = best;
  }
  legs.forEach((leg, i) => {
    const at = legStarts[i];
    if (i === 0 || at <= 0 || at >= points.length - 1) return;
    if (leg.edge === legs[i - 1].edge) return;
    const a = points[at - 1],
      b = points[at],
      c = points[at + 1];
    const d1 = { x: b.x - a.x, z: b.z - a.z },
      d2 = { x: c.x - b.x, z: c.z - b.z };
    const angle = Math.atan2(d1.x * d2.z - d1.z * d2.x, d1.x * d2.x + d1.z * d2.z);
    turns.push({ index: at, angle, name: leg.edge.name });
  });
  return turns;
}

/** A route made of whole legs end to end. */
export function routeOfLegs(legs: Leg[]): Route {
  const points: Point[] = [];
  for (const leg of legs) {
    const pts = leg.forward ? leg.edge.points : [...leg.edge.points].reverse();
    for (const p of pts) {
      const last = points[points.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.01) points.push(p);
    }
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const end = points[points.length - 1] ?? { x: 0, z: 0 };
  return { points, lengths, length: lengths[lengths.length - 1] ?? 0, legs, turns: turnsAlong(points, legs), target: { x: end.x, z: end.z } };
}

/** The part of a route from `from` m along it to `to`, measured from its new start, with the turns in it. */
export function routeBetween(route: Route, from: number, to: number): Route {
  const L = route.lengths;
  const lo = Math.max(0, Math.min(from, route.length)),
    hi = Math.max(lo, Math.min(to, route.length));
  const at = (d: number) => {
    let i = 1;
    while (i < L.length - 1 && L[i] < d) i++;
    const span = L[i] - L[i - 1] || 1;
    const t = Math.max(0, Math.min(1, (d - L[i - 1]) / span));
    const a = route.points[i - 1],
      b = route.points[i] ?? a;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  };
  const points: Point[] = [at(lo)];
  const lengths = [0];
  /** The new index of each original point kept. */
  const kept = new Map<number, number>();
  for (let i = 0; i < route.points.length; i++)
    if (L[i] > lo + 0.01 && L[i] < hi - 0.01) {
      kept.set(i, points.length);
      points.push(route.points[i]);
      lengths.push(L[i] - lo);
    }
  points.push(at(hi));
  lengths.push(hi - lo);
  const turns = route.turns.flatMap((t) => (kept.has(t.index) ? [{ ...t, index: kept.get(t.index)! }] : []));
  return { points, lengths, length: hi - lo, legs: route.legs, turns, target: points[points.length - 1] };
}

/** The legs leaving each node for driving, one-way streets kept to. */
export function drivingLegs(network: Network): ReadonlyMap<number, readonly Leg[]> {
  return graphOf(network, 'drive').adjacency;
}

/** Distance along the route to the point nearest `p`, and how far `p` is from it. */
export function progress(route: Route, p: Point) {
  let best = { along: 0, off: Infinity };
  for (let i = 1; i < route.points.length; i++) {
    const c = closestOnSegment(p.x, p.z, route.points[i - 1], route.points[i]);
    if (c.distance < best.off) best = { along: route.lengths[i - 1] + c.t * (route.lengths[i] - route.lengths[i - 1]), off: c.distance };
  }
  return best;
}

/**
 * Arrows hovering over the road along a route (specs/45-mesozoic-mountain.md#directions, and the
 * snowplow's in specs/48-seasons.md#the-snowplow): one every `every` m, half that in, and those
 * from just behind you to `ahead` m on are shown.
 */
export const routeArrowRules = { every: 15, ahead: 160 };

/** An arrow on the road: where it lies, the unit way you drive there, and how far along the route. */
export interface RouteArrow extends Point {
  dx: number;
  dz: number;
  along: number;
}

/** Arrows along `route` every `every` m, starting half that in, each pointing along its stretch. */
export function routeArrows(route: Route, every = routeArrowRules.every): RouteArrow[] {
  const arrows: RouteArrow[] = [];
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1],
      b = route.points[i];
    const from = route.lengths[i - 1],
      to = route.lengths[i];
    const l = to - from;
    if (l <= 0) continue;
    const dx = (b.x - a.x) / l,
      dz = (b.z - a.z) / l;
    for (let d = Math.ceil((from - every / 2) / every - 1e-9) * every + every / 2; d < to - 1e-9; d += every) arrows.push({ x: a.x + dx * (d - from), z: a.z + dz * (d - from), dx, dz, along: d });
  }
  return arrows;
}

/** The arrows to show from `along` m: from just behind to `ahead` m on. */
export function arrowsAhead(arrows: readonly RouteArrow[], along: number, every = routeArrowRules.every, ahead = routeArrowRules.ahead) {
  return arrows.filter((a) => a.along >= along - every / 2 && a.along <= along + ahead);
}

const turnAngle = (30 * Math.PI) / 180;

/** The next thing to do along the route from `p`. */
export function nextManeuver(route: Route, p: Point, place: string): Maneuver {
  const { along } = progress(route, p);
  for (const t of route.turns) {
    const at = route.lengths[t.index];
    if (at <= along + 1 || Math.abs(t.angle) < turnAngle) continue;
    const left = t.angle < 0;
    return { arrow: left ? '↰' : '↱', text: `Turn ${left ? 'left' : 'right'}${t.name ? ' onto ' + t.name : ''}`, distance: at - along };
  }
  return { arrow: '⚑', text: `Arrive at ${place}`, distance: route.length - along };
}

/** Keeps a route to a destination up to date as the player moves. */
export class Navigator {
  destination: Point | null = null;
  place = '';
  route: Route | null = null;
  instruction: Maneuver | null = null;
  arrived = false;
  private mode: Travel = 'drive';
  private routedAt = -Infinity;
  /** Following a route given to it (`follow`) rather than finding its own. */
  private following = false;
  /** Roads to keep off, if any. */
  private avoid: ReadonlySet<Edge> | null = null;

  constructor(private readonly network: Network) {}

  setDestination(p: Point | null, place = '') {
    this.destination = p;
    this.place = place;
    this.route = null;
    this.instruction = null;
    this.arrived = false;
    this.routedAt = -Infinity;
    this.following = false;
  }

  /** Keeps off `edges` from now on (null: none), finding the way again at once if that changes it. */
  setAvoid(edges: ReadonlySet<Edge> | null) {
    if (edges === this.avoid) return;
    this.avoid = edges;
    if (!this.following) {
      this.route = null;
      this.routedAt = -Infinity;
    }
  }

  /** Whether it's following a route given to it. */
  get followed() {
    return this.following;
  }

  /** Follows `route` as given, calling its turns, instead of routing to a destination; `place` names its end. */
  follow(route: Route, place: string) {
    if (this.following && this.route === route) return;
    this.destination = route.target;
    this.place = place;
    this.route = route;
    this.instruction = null;
    this.arrived = false;
    this.following = true;
  }

  update(p: Point, mode: Travel, now: number) {
    const d = this.destination;
    if (!d) return;
    if (this.following) {
      this.instruction = this.route ? nextManeuver(this.route, p, this.place) : null;
      return;
    }
    if (Math.hypot(d.x - p.x, d.z - p.z) <= 20) {
      this.arrived = true;
      this.instruction = { arrow: '⚑', text: "You've arrived", distance: 0 };
      return;
    }
    this.arrived = false;
    const off = this.route ? progress(this.route, p).off : Infinity;
    if ((mode !== this.mode || !this.route || off > 30) && now - this.routedAt >= 1) {
      this.mode = mode;
      this.routedAt = now;
      this.route = findRoute(this.network, p, d, mode, this.avoid ?? undefined);
    }
    this.instruction = this.route ? nextManeuver(this.route, p, this.place) : null;
  }
}

/** A binary min-heap of nodes keyed by estimated total cost. */
export class Heap {
  private items: { node: number; f: number }[] = [];
  get size() {
    return this.items.length;
  }
  push(node: number, f: number) {
    const a = this.items;
    a.push({ node, f });
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent].f <= a[i].f) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}
