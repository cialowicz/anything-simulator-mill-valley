// A named road as one path (specs/57-rescues.md#the-rescues): its edges chained end to end into
// the longest run they make, as a polyline with distances along it, so a rescue can be laid out
// along a real road ("the steepest stretch of Summit Avenue", "400 m up the grade").
import type { Edge, Point } from '../world/map';

export interface RoadPath {
  name: string;
  points: Point[];
  /** Distance along the path at each point, m. */
  at: number[];
  length: number;
}

/**
 * The longest chain of `name`'s edges, joined where they share a node; from the chain's end
 * nearest `from` when given. Null if the map has no road of that name.
 */
export function roadPath(edges: readonly Edge[], name: string, from?: Point): RoadPath | null {
  const mine = edges.filter((e) => e.name === name && e.points.length > 1);
  if (!mine.length) return null;
  const by = new Map<number, Edge[]>();
  for (const e of mine)
    for (const n of [e.a, e.b]) {
      const list = by.get(n) ?? [];
      list.push(e);
      by.set(n, list);
    }
  /** The farthest node from `start` along the road, and the edges walked to get there. */
  const farthest = (start: number) => {
    const dist = new Map<number, number>([[start, 0]]);
    const via = new Map<number, { edge: Edge; from: number }>();
    const queue = [start];
    // Tree-like roads: a plain search by length is enough (Dijkstra without a heap).
    while (queue.length) {
      queue.sort((p, q) => dist.get(p)! - dist.get(q)!);
      const n = queue.shift()!;
      for (const e of by.get(n) ?? []) {
        const m = e.a === n ? e.b : e.a;
        const d = dist.get(n)! + e.length;
        if (d < (dist.get(m) ?? Infinity)) {
          dist.set(m, d);
          via.set(m, { edge: e, from: n });
          queue.push(m);
        }
      }
    }
    let end = start;
    for (const [n, d] of dist) if (d > dist.get(end)!) end = n;
    return { end, via, length: dist.get(end)! };
  };
  // The road's two far ends: farthest from any node, then farthest from that.
  const one = farthest(farthest(mine[0].a).end).end;
  const { end: two, via } = farthest(one);
  // Walk back from `two` to `one`, laying the points out from `one`.
  const chain: { edge: Edge; from: number }[] = [];
  for (let n = two; n !== one; ) {
    const v = via.get(n)!;
    chain.unshift(v);
    n = v.from;
  }
  const points: Point[] = [];
  for (const { edge, from } of chain) {
    const pts = edge.a === from ? edge.points : [...edge.points].reverse();
    for (const p of points.length ? pts.slice(1) : pts) points.push({ x: p.x, z: p.z });
  }
  if (from) {
    const d0 = Math.hypot(points[0].x - from.x, points[0].z - from.z),
      d1 = Math.hypot(points[points.length - 1].x - from.x, points[points.length - 1].z - from.z);
    if (d1 < d0) points.reverse();
  }
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return { name, points, at, length: at[at.length - 1] };
}

/** The point `d` m along `path` (clamped to its ends), and its heading there as a unit vector. */
export function along(path: RoadPath, d: number): Point & { dx: number; dz: number } {
  const t = Math.max(0, Math.min(path.length, d));
  let i = 1;
  while (i < path.points.length - 1 && path.at[i] < t) i++;
  const a = path.points[i - 1],
    b = path.points[i];
  const seg = path.at[i] - path.at[i - 1] || 1;
  const k = (t - path.at[i - 1]) / seg;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
}

/** How far along `path` its nearest point to `p` is, m. */
export function nearestAlong(path: RoadPath, p: Point): number {
  let best = Infinity,
    bestAt = 0;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1],
      b = path.points[i];
    const vx = b.x - a.x,
      vz = b.z - a.z;
    const l2 = vx * vx + vz * vz || 1;
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / l2));
    const d = Math.hypot(a.x + vx * k - p.x, a.z + vz * k - p.z);
    if (d < best) {
      best = d;
      bestAt = path.at[i - 1] + k * Math.sqrt(l2);
    }
  }
  return bestAt;
}
