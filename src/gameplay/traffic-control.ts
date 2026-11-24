// Traffic signals and stop signs at junctions: which approaches they control, how nearby
// signal junctions share a cycle, which lamp is lit, and where each stop line is. The
// map provides the real ones from OpenStreetMap; minor streets meeting a bigger road at an
// unmarked junction get a stop sign.
import { Kind, type Edge, type Point } from '../world/map';

export interface ControlData {
  /** Junction nodes with traffic signals. */
  signals: number[];
  /** Flat [node, edge] pairs: a stop sign for traffic arriving at node along edge. */
  stops: number[];
}

export type Light = 'green' | 'yellow' | 'red';

export interface Approach {
  /** The junction node. */
  node: number;
  /** The edge a car arrives along. */
  edge: Edge;
  /** True when arriving along the edge's own direction (at `edge.b`). */
  forward: boolean;
  kind: 'signal' | 'stop';
  /** Signal axis, 0 or 1. */
  axis: number;
  /** Signal cluster index (-1 for stops). */
  cluster: number;
  /** Unit direction of travel arriving at the junction. */
  dx: number;
  dz: number;
}

export interface Cluster {
  nodes: number[];
  center: Point;
  /** Seconds added to the clock, so lights around town aren't in sync. */
  offset: number;
  approaches: Approach[];
}

export const cycle = { green: 14, yellow: 3, allRed: 1.5, total: 37 };
const carKinds = new Set([Kind.Motorway, Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential, Kind.Link]);
const major = (k: Kind) => k <= Kind.Tertiary;

interface Network {
  nodes: Point[];
  edges: Edge[];
}

/** Distance from the junction back to the stop line: the turn's start plus 1 m. */
export const stopSetback = (edge: Edge) => Math.min(7, edge.length * 0.45) + 1;

export class TrafficControl {
  readonly approaches: Approach[] = [];
  readonly clusters: Cluster[] = [];
  private byEdge = new Map<string, Approach>();

  constructor(
    private readonly network: Network,
    data: ControlData = { signals: [], stops: [] },
  ) {
    const arrivals = new Map<number, { edge: Edge; forward: boolean }[]>();
    for (const edge of network.edges) {
      if (!carKinds.has(edge.kind)) continue;
      for (const forward of [true, false]) {
        if (edge.oneway && !forward) continue;
        const node = forward ? edge.b : edge.a;
        let list = arrivals.get(node);
        if (!list) arrivals.set(node, (list = []));
        list.push({ edge, forward });
      }
    }
    const degree = new Map<number, number>();
    for (const e of network.edges)
      if (carKinds.has(e.kind)) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    const junction = (n: number) => (degree.get(n) ?? 0) >= 3;

    // Signals, grouped into intersections of junctions within 40 m.
    const signals = [...new Set(data.signals)].filter(junction);
    const groups: number[][] = [];
    for (const n of signals) {
      const p = network.nodes[n];
      const near = groups.filter((g) => g.some((m) => Math.hypot(network.nodes[m].x - p.x, network.nodes[m].z - p.z) < 40));
      const merged = [n, ...near.flat()];
      for (const g of near) groups.splice(groups.indexOf(g), 1);
      groups.push(merged);
    }
    const signalled = new Set(signals);
    for (const nodes of groups) {
      const cluster: Cluster = {
        nodes,
        center: {
          x: nodes.reduce((s, n) => s + network.nodes[n].x, 0) / nodes.length,
          z: nodes.reduce((s, n) => s + network.nodes[n].z, 0) / nodes.length,
        },
        offset: 0,
        approaches: [],
      };
      cluster.offset = ((Math.abs(Math.round(cluster.center.x * 7 + cluster.center.z * 13)) % 997) / 997) * cycle.total;
      const index = this.clusters.length;
      for (const node of nodes)
        for (const a of arrivals.get(node) ?? []) {
          // Skip the short links between the cluster's own junctions.
          const other = a.forward ? a.edge.a : a.edge.b;
          if (nodes.includes(other)) continue;
          cluster.approaches.push(this.add(node, a.edge, a.forward, 'signal', index));
        }
      // Axes: within 45° of the first approach's line, or across it.
      const first = cluster.approaches[0];
      for (const a of cluster.approaches) a.axis = first && Math.abs(a.dx * first.dx + a.dz * first.dz) >= Math.SQRT1_2 ? 0 : 1;
      this.clusters.push(cluster);
    }

    // Stop signs from the map, then gap filling at unmarked junctions.
    for (let i = 0; i + 1 < data.stops.length; i += 2) {
      const node = data.stops[i],
        edge = network.edges[data.stops[i + 1]];
      if (!edge || signalled.has(node) || !junction(node) || !carKinds.has(edge.kind)) continue;
      const forward = edge.b === node;
      if (!forward && edge.a !== node) continue;
      if (edge.oneway && !forward) continue;
      if (!this.byEdge.has(key(edge, forward))) this.add(node, edge, forward, 'stop', -1);
    }
    const marked = new Set(this.approaches.map((a) => a.node));
    for (const [node, list] of arrivals) {
      if (marked.has(node) || !junction(node)) continue;
      if (!list.some((a) => major(a.edge.kind))) continue;
      for (const a of list) if (!major(a.edge.kind)) this.add(node, a.edge, a.forward, 'stop', -1);
    }
  }

  private add(node: number, edge: Edge, forward: boolean, kind: Approach['kind'], cluster: number) {
    const pts = edge.points;
    const [from, to] = forward ? [pts[pts.length - 2], pts[pts.length - 1]] : [pts[1], pts[0]];
    const l = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const approach: Approach = { node, edge, forward, kind, axis: 0, cluster, dx: (to.x - from.x) / l, dz: (to.z - from.z) / l };
    this.approaches.push(approach);
    this.byEdge.set(key(edge, forward), approach);
    return approach;
  }

  /** The control facing a car travelling along `edge` in direction `forward`. */
  approach(edge: Edge, forward: boolean) {
    return this.byEdge.get(key(edge, forward));
  }

  /** Seconds into the cycle for a signal approach at simulation time `time`. */
  private phase(a: Approach, time: number) {
    const offset = this.clusters[a.cluster]?.offset ?? 0;
    const t = (((time + offset) % cycle.total) + cycle.total) % cycle.total;
    // Axis 1 runs half a cycle behind axis 0.
    const half = cycle.green + cycle.yellow + cycle.allRed;
    return a.axis === 0 ? t : (t - half + cycle.total) % cycle.total;
  }

  light(a: Approach, time: number): Light {
    const p = this.phase(a, time);
    return p < cycle.green ? 'green' : p < cycle.green + cycle.yellow ? 'yellow' : 'red';
  }

  /** Seconds since this approach's light turned red (0 if it isn't red). */
  redFor(a: Approach, time: number) {
    const p = this.phase(a, time);
    return Math.max(0, p - cycle.green - cycle.yellow);
  }

  /** The stop line's distance along the edge in the direction of travel. */
  stopLine(a: Approach) {
    return a.edge.length - stopSetback(a.edge);
  }

  /** Where a sign or signal pole stands: on the right of the approach at the stop line. */
  post(a: Approach) {
    const along = stopSetback(a.edge) + 0.5;
    const node = this.network.nodes[a.node];
    const right = a.edge.width / 2 + 0.9;
    // Right of travel (dx, dz) is (-dz, dx).
    return { x: node.x - a.dx * along - a.dz * right, z: node.z - a.dz * along + a.dx * right, dx: a.dx, dz: a.dz };
  }
}

const key = (edge: Edge, forward: boolean) => `${edge.index}:${forward ? 1 : 0}`;
