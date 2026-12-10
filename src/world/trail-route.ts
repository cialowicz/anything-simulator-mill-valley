// A footpath routed over the ground (specs/55-muir-woods.md#the-course): the gentlest way from one
// point to another that's never steeper than a grade, round what's in the way, found on a lattice
// (each cell's 8 neighbours and 8 knight's moves, so it can run in 16 directions) and then pulled
// straight wherever a straight stretch keeps to the grade. Switchbacks come of the grade.
import type { Point } from './map';

export interface TrailOptions {
  /** The ground's height. */
  height(x: number, z: number): number;
  /** Whether a trail can't pass (x, z). */
  blocked(x: number, z: number): boolean;
  /** The steepest a step may climb or fall (rise over run). */
  grade: number;
  /** The lattice's spacing, m, and how far round the two ends it may wander, m. */
  cell: number;
  margin: number;
  /** How much a climb costs over its length: each step costs length × (1 + climb × grade). */
  climb: number;
  /** Whether the cells round `from` are let through though blocked (as round `to` always are). */
  openStart?: boolean;
}

const moves = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
];

/** A binary heap of lattice cells by cost. */
class Heap {
  private readonly items: number[] = [];
  private readonly keys: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    const a = this.items,
      k = this.keys;
    a.push(item);
    k.push(key);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [a[p], a[i]] = [a[i], a[p]];
      [k[p], k[i]] = [k[i], k[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.items,
      k = this.keys;
    const top = a[0];
    const lastItem = a.pop()!,
      lastKey = k.pop()!;
    if (a.length) {
      a[0] = lastItem;
      k[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1,
          r = l + 1;
        let m = i;
        if (l < a.length && k[l] < k[m]) m = l;
        if (r < a.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        [k[m], k[i]] = [k[i], k[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The trail from `from` to `to`, as its bends (the ends included), or null if there's no way at
 * the grade. The ends themselves may be blocked (a ladder's foot by its tree); the cells round
 * them within two steps are let through (round `from`, unless `openStart` is false).
 */
export function routeTrail(from: Point, to: Point, o: TrailOptions): Point[] | null {
  const c = o.cell;
  const minX = Math.min(from.x, to.x) - o.margin,
    minZ = Math.min(from.z, to.z) - o.margin;
  const cols = Math.ceil((Math.max(from.x, to.x) + o.margin - minX) / c) + 1,
    rows = Math.ceil((Math.max(from.z, to.z) + o.margin - minZ) / c) + 1;
  const at = (i: number) => ({ x: minX + (i % cols) * c, z: minZ + Math.floor(i / cols) * c });
  const cellOf = (p: Point) => Math.round((p.z - minZ) / c) * cols + Math.round((p.x - minX) / c);
  const start = cellOf(from),
    goal = cellOf(to);
  const near = (i: number, p: Point) => {
    const q = at(i);
    return Math.hypot(q.x - p.x, q.z - p.z) <= c * 2.5;
  };
  const heights = new Float64Array(cols * rows);
  const shut = new Uint8Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    const p = at(i);
    heights[i] = o.height(p.x, p.z);
    shut[i] = o.blocked(p.x, p.z) && !(o.openStart !== false && near(i, from)) && !near(i, to) ? 1 : 0;
  }
  const cost = new Float64Array(cols * rows).fill(Infinity);
  const back = new Int32Array(cols * rows).fill(-1);
  const done = new Uint8Array(cols * rows);
  const heap = new Heap();
  const goalAt = at(goal);
  const guess = (i: number) => {
    const p = at(i);
    return Math.hypot(p.x - goalAt.x, p.z - goalAt.z);
  };
  cost[start] = 0;
  heap.push(start, guess(start));
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === goal) break;
    const ci = i % cols,
      ri = Math.floor(i / cols);
    for (const [dc, dr] of moves) {
      const cj = ci + dc,
        rj = ri + dr;
      if (cj < 0 || rj < 0 || cj >= cols || rj >= rows) continue;
      const j = rj * cols + cj;
      if (shut[j] || done[j]) continue;
      const len = Math.hypot(dc, dr) * c;
      const g = Math.abs(heights[j] - heights[i]) / len;
      if (g > o.grade) continue;
      // A knight's move passes between cells: the ground it crosses must be clear too.
      const a = at(i),
        b = at(j);
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (Math.abs(dc) + Math.abs(dr) === 3 && o.blocked(mid.x, mid.z) && !(o.openStart !== false && near(i, from)) && !near(j, to)) continue;
      const next = cost[i] + len * (1 + o.climb * g);
      if (next < cost[j]) {
        cost[j] = next;
        back[j] = i;
        heap.push(j, next + guess(j));
      }
    }
  }
  if (!done[goal]) return null;
  const cells: Point[] = [];
  for (let i = goal; i >= 0; i = back[i]) cells.push(at(i));
  cells.reverse();
  const path = [from, ...cells.slice(1, -1), to];
  return straighten(path, o);
}

/** Pulls the path straight between bends wherever a straight stretch keeps to the grade and clear. */
function straighten(path: Point[], o: TrailOptions): Point[] {
  const step = o.cell / 2;
  const fits = (a: Point, b: Point, ends: boolean) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    let h = o.height(a.x, a.z);
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n,
        z = a.z + ((b.z - a.z) * k) / n;
      const y = o.height(x, z);
      if (Math.abs(y - h) / (Math.hypot(b.x - a.x, b.z - a.z) / n) > o.grade) return false;
      if (!ends && k < n && o.blocked(x, z)) return false;
      h = y;
    }
    return true;
  };
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = i + 1;
    // The farthest bend reachable in a straight line, looking a little past the first that isn't.
    for (let k = i + 2; k < path.length && k <= i + 40; k++) if (fits(path[i], path[k], (i === 0 && o.openStart !== false) || k === path.length - 1)) j = k;
    out.push(path[j]);
    i = j;
  }
  return out;
}
