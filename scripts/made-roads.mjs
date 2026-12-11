// Made-up roads: where a road the map needs has no real line (see specs/03-mill-valley-map.md#made-up-roads),
// a route over the ground that keeps to a sketched line, goes round what's too steep, bridges
// water only where it's narrow, and bends as gently as a street; then its heights.

/** Height of `grid` at (x, z), bilinear. */
function sample(grid, x, z) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const fx = Math.max(0, Math.min(cols - 1.001, (x - minX) / cell)),
    fz = Math.max(0, Math.min(rows - 1.001, (z - minZ) / cell));
  const c = Math.floor(fx),
    r = Math.floor(fz);
  const tx = fx - c,
    tz = fz - r;
  const k = r * cols + c;
  const a = heights[k] + (heights[k + 1] - heights[k]) * tx,
    b = heights[k + cols] + (heights[k + cols + 1] - heights[k + cols]) * tx;
  return a + (b - a) * tz;
}

// Moves on the route's lattice: the 8 neighbours and the 8 knight's moves, so a route can run
// in 16 directions and needn't zigzag.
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

/** A binary heap of lattice points by cost. */
class Heap {
  constructor() {
    this.keys = [];
    this.costs = [];
  }
  get size() {
    return this.keys.length;
  }
  push(key, cost) {
    const { keys, costs } = this;
    let i = keys.length;
    keys.push(key);
    costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (costs[up] <= cost) break;
      keys[i] = keys[up];
      costs[i] = costs[up];
      i = up;
    }
    keys[i] = key;
    costs[i] = cost;
  }
  pop() {
    const { keys, costs } = this;
    const top = keys[0];
    const key = keys.pop(),
      cost = costs.pop();
    if (keys.length) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= keys.length) break;
        if (child + 1 < keys.length && costs[child + 1] < costs[child]) child++;
        if (costs[child] >= cost) break;
        keys[i] = keys[child];
        costs[i] = costs[child];
        i = child;
      }
      keys[i] = key;
      costs[i] = cost;
    }
    return top;
  }
}

/** The cheapest lattice route from `a` to `b` (A*), as points. */
function cheapest(grid, a, b, { step, margin, grade, steep, water, bounds }) {
  const x0 = Math.max(bounds.x0, Math.min(a.x, b.x) - margin),
    z0 = Math.max(bounds.z0, Math.min(a.z, b.z) - margin);
  const x1 = Math.min(bounds.x1, Math.max(a.x, b.x) + margin),
    z1 = Math.min(bounds.z1, Math.max(a.z, b.z) + margin);
  const w = Math.floor((x1 - x0) / step) + 1,
    h = Math.floor((z1 - z0) / step) + 1;
  const at = (i) => ({ x: x0 + (i % w) * step, z: z0 + Math.floor(i / w) * step });
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = at(i);
    height[i] = sample(grid, p.x, p.z);
  }
  const wet = (y) => y < 0.5;
  const index = (p) => Math.round((p.z - z0) / step) * w + Math.round((p.x - x0) / step);
  const start = index(a),
    goal = index(b);
  const g = new Float64Array(w * h).fill(Infinity);
  const from = new Int32Array(w * h).fill(-1);
  const done = new Uint8Array(w * h);
  const heap = new Heap();
  const gx = goal % w,
    gz = Math.floor(goal / w);
  const guess = (i) => Math.hypot((i % w) - gx, Math.floor(i / w) - gz) * step;
  g[start] = 0;
  heap.push(start, guess(start));
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === goal) break;
    const x = i % w,
      z = Math.floor(i / w);
    for (const [dx, dz] of moves) {
      const X = x + dx,
        Z = z + dz;
      if (X < 0 || Z < 0 || X >= w || Z >= h) continue;
      const j = Z * w + X;
      if (done[j]) continue;
      const len = Math.hypot(dx, dz) * step;
      // Over water: a bridge, dear by the meter. On land: dearer the steeper, and much dearer
      // past what any grading should take on.
      const mid = sample(grid, x0 + (x + dx / 2) * step, z0 + (z + dz / 2) * step);
      let cost;
      if (wet(height[i]) || wet(height[j]) || wet(mid)) cost = len * water;
      else {
        const slope = Math.max(Math.abs(height[j] - height[i]), Math.abs(mid - height[i]) * 2, Math.abs(height[j] - mid) * 2) / len;
        cost = len * (1 + (slope / grade) ** 2) + (slope > steep ? len * 40 : 0);
      }
      const total = g[i] + cost;
      if (total < g[j]) {
        g[j] = total;
        from[j] = i;
        heap.push(j, total + guess(j));
      }
    }
  }
  if (from[goal] < 0 && goal !== start) throw new Error(`No route from ${a.x}, ${a.z} to ${b.x}, ${b.z}`);
  const path = [];
  for (let i = goal; i >= 0; i = from[i]) path.push(at(i));
  path.reverse();
  path[0] = { x: a.x, z: a.z };
  path[path.length - 1] = { x: b.x, z: b.z };
  return path;
}

/**
 * The way from `a` to `b` (A*) over the lattice and the road's height together: each step keeps
 * within `grade`, and costs its length, more the further the road stands from the ground (in
 * cut or fill, `fit` per meter of it) and far more for a cut deeper than `cutFree` m, and more
 * the more it turns. It never stands more than `over` m above the ground, nor cuts more than
 * `cutMax` m into it, nor crosses water: so
 * where a road the lattice would lay straight down a hillside stands on a long bridge over its
 * ravines, this one winds down the hillside on the ground, crossing ravines where they're
 * shallow. From the ground's height at `a` to the ground's at `b`, in heights `level` m apart.
 */
function climbing(grid, a, b, { step, margin, grade, bounds, over = 9, cutFree = 5, cutMax = 15, fit = 0.5, turn = 2, level = 0.25 }) {
  const x0 = Math.max(bounds.x0, Math.min(a.x, b.x) - margin),
    z0 = Math.max(bounds.z0, Math.min(a.z, b.z) - margin);
  const x1 = Math.min(bounds.x1, Math.max(a.x, b.x) + margin),
    z1 = Math.min(bounds.z1, Math.max(a.z, b.z) + margin);
  const w = Math.floor((x1 - x0) / step) + 1,
    h = Math.floor((z1 - z0) / step) + 1;
  // Heights in steps of `level`; a point's are counted from its ground's, from `cutMax` below
  // it to `over` above, the only heights the road may stand at there.
  const ground = new Float32Array(w * h),
    floor = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    ground[i] = sample(grid, x0 + (i % w) * step, z0 + Math.floor(i / w) * step);
    floor[i] = Math.round((ground[i] - cutMax) / level);
  }
  const K = Math.round((cutMax + over) / level) + 1;
  const cellOf = (p) => Math.round((p.z - z0) / step) * w + Math.round((p.x - x0) / step);
  const goalCell = cellOf(b),
    goalLevel = Math.round(sample(grid, b.x, b.z) / level);
  const gx = goalCell % w,
    gz = Math.floor(goalCell / w);
  // It may arrive within `reach` m of `b`, up to `slack` m off the ground there: the road's
  // profile meets the street (forced onto `b`'s lattice point, it would hook round to it).
  const slack = 6,
    reach = 15;
  const arrived = (cell) => Math.hypot(x0 + (cell % w) * step - b.x, z0 + Math.floor(cell / w) * step - b.z) <= reach;
  // Never less than the way left, nor than the climb left at the grade.
  const guess = (cell, at) => Math.max(Math.max(0, Math.hypot((cell % w) - gx, Math.floor(cell / w) - gz) * step - reach), Math.max(0, Math.abs(at - goalLevel) * level - slack) / grade);
  const steps = moves.map(([dx, dz]) => {
    const len = Math.hypot(dx, dz) * step;
    return { dx, dz, len, rise: Math.floor((grade * len) / level + 1e-9) };
  });
  const n = w * h * K;
  const cost = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new Heap();
  const first = cellOf(a),
    start = first * K + Math.max(0, Math.min(K - 1, Math.round(sample(grid, a.x, a.z) / level) - floor[first]));
  let goal = -1;
  cost[start] = 0;
  heap.push(start, guess(first, floor[first] + (start % K)));
  while (heap.size) {
    const s = heap.pop();
    if (done[s]) continue;
    done[s] = 1;
    const k = s % K,
      cell = (s - k) / K,
      at = floor[cell] + k;
    if (arrived(cell) && Math.abs(at - goalLevel) * level <= slack) {
      goal = s;
      break;
    }
    const x = cell % w,
      z = (cell - x) / w;
    const y = at * level;
    // The way it came, for what turning costs (from the step before, so a guide, not exact).
    let px = 0,
      pz = 0;
    if (from[s] >= 0) {
      const before = (from[s] - (from[s] % K)) / K;
      px = x - (before % w);
      pz = z - Math.floor(before / w);
    }
    for (const m of steps) {
      const X = x + m.dx,
        Z = z + m.dz;
      if (X < 0 || Z < 0 || X >= w || Z >= h) continue;
      const next = Z * w + X;
      const g0 = ground[cell],
        g1 = ground[next],
        gm = sample(grid, x0 + (x + m.dx / 2) * step, z0 + (z + m.dz / 2) * step);
      if (g0 < 0.5 || g1 < 0.5 || gm < 0.5) continue;
      let bend = 0;
      if (px || pz) {
        const c = (px * m.dx + pz * m.dz) / (Math.hypot(px, pz) * Math.hypot(m.dx, m.dz));
        bend = m.len * turn * (Math.acos(Math.max(-1, Math.min(1, c))) / (Math.PI / 4)) ** 2;
      }
      for (let to = Math.max(at - m.rise, floor[next]); to <= Math.min(at + m.rise, floor[next] + K - 1); to++) {
        const y2 = to * level;
        const offs = [y - g0, (y + y2) / 2 - gm, y2 - g1];
        if (offs.some((o) => o > over || o < -cutMax)) continue;
        let off = 0,
          deep = 0;
        for (const o of offs) (off += Math.abs(o)), (deep += Math.max(0, -o - cutFree));
        const s2 = next * K + (to - floor[next]);
        const total = cost[s] + m.len * (1 + (fit * off) / 3 + (40 * deep) / 3) + bend;
        if (total < cost[s2]) {
          cost[s2] = total;
          from[s2] = s;
          heap.push(s2, total + guess(next, to));
        }
      }
    }
  }
  if (goal < 0) throw new Error(`No way at a ${grade * 100}% grade on the ground from ${a.x}, ${a.z} to ${b.x}, ${b.z}`);
  const path = [];
  for (let s = goal; s >= 0; s = from[s]) {
    const cell = (s - (s % K)) / K;
    path.push({ x: x0 + (cell % w) * step, z: z0 + Math.floor(cell / w) * step });
  }
  path.reverse();
  path[0] = { x: a.x, z: a.z };
  path.push({ x: b.x, z: b.z });
  return path;
}

/**
 * `path` with its switchbacks cut short: wherever it comes back within `gap` m of an earlier
 * point, by a way along it more than 1 / `ratio` times as long, it runs straight between the two.
 * Smoothing would otherwise pull a switchback's legs together into a knot.
 */
export function untangle(path, { gap = 40, ratio = 0.5 } = {}) {
  const along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  const out = [];
  for (let i = 0; i < path.length; ) {
    out.push(path[i]);
    // The furthest point it comes back near.
    let to = i + 1;
    for (let j = i + 2; j < path.length && along[j] - along[i] < gap / ratio + gap * 4; j++) {
      const d = Math.hypot(path[j].x - path[i].x, path[j].z - path[i].z);
      if (d < gap && d < (along[j] - along[i]) * ratio) to = j;
    }
    i = to;
  }
  return out;
}

/** Points every `step` m or closer along `pts`, keeping its corners. */
export function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

/** Evenly spaced points `step` m apart along `pts` (the last one at its end). */
function even(pts, step) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = at[at.length - 1];
  const n = Math.max(1, Math.round(total / step));
  const out = [];
  let i = 1;
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n;
    while (i < pts.length - 1 && at[i] < s) i++;
    const a = pts[i - 1],
      b = pts[i];
    const t = at[i] > at[i - 1] ? Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1]))) : 0;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

/**
 * A made-up road's line from `from` to `to` ({x, z}), through each of `via` in turn: the
 * cheapest route on a `step` m lattice, where a meter of road costs more the steeper the ground
 * (`grade` is where it costs double; past `steep` far more) and a meter over water (lower than
 * 0.5 m) costs `water` meters, so it bridges only where the water is narrow. Then smoothed, so it
 * bends no tighter than about 30 m round, as points at most 10 m apart, from exactly `from` to
 * exactly `to`. Given a `line` of its own instead (points from `from` to `to`, drawn to bend no
 * tighter than 20 m round), it follows that, only eased at its corners. Given a `start` (points
 * from `from`), it sets off along that, so it can leave its street as the street runs, and finds
 * its way on from its last point. Given `climb` ({ grade, margin }), its last leg (from its last
 * `via`, or its start, to `to`) is found over its height as well, keeping on the ground at that
 * grade: a road down a hillside of ravines that would otherwise bridge them (see `climbing`).
 */
export function routeRoad(grid, from, to, { via = [], line = null, start = [], climb = null, step = 10, margin = 500, grade = 0.08, steep = 0.3, water = 8 } = {}) {
  const bounds = { x0: grid.minX, z0: grid.minZ, x1: grid.minX + (grid.cols - 1) * grid.cell, z1: grid.minZ + (grid.rows - 1) * grid.cell };
  // A start of its own (leaving its street as the street runs, say), then the lattice's way on.
  const stops = [start.length ? start[start.length - 1] : from, ...via, to];
  let path = start.length ? [from, ...start.slice(0, -1)] : [];
  // A climbing last leg found over its height too: kept as found but for easing, as a line of
  // its own is, since cutting its corners would leave it short of the length it needs to climb.
  let climbed = [];
  if (line) path = [from, ...line, to];
  else
    for (let i = 1; i < stops.length; i++) {
      if (climb && i === stops.length - 1) {
        climbed = climbing(grid, stops[i - 1], stops[i], { step, margin: climb.margin ?? 400, grade: climb.grade, bounds });
        if (i === 1) path.push(climbed[0]);
        break;
      }
      const leg = cheapest(grid, stops[i - 1], stops[i], { step, margin, grade, steep, water, bounds });
      path = path.concat(i > 1 ? leg.slice(1) : leg);
    }
  /** `pts` 5 m apart, smoothed `passes` times, the ends held. */
  const round = (pts, passes) => {
    pts = even(pts, 5);
    for (let pass = 0; pass < passes; pass++) {
      const next = pts.map((p) => ({ ...p }));
      for (let i = 1; i < pts.length - 1; i++) {
        next[i].x = (pts[i - 1].x + 2 * pts[i].x + pts[i + 1].x) / 4;
        next[i].z = (pts[i - 1].z + 2 * pts[i].z + pts[i + 1].z) / 4;
      }
      pts = next;
    }
    return pts;
  };
  // Round off the corners. A line of its own was drawn to bend as it should (a hairpin the
  // lattice would cut short), so it's only eased; so is a climbing leg, after the rest is rounded.
  let pts = path.length > 1 ? round(line ? path : untangle(path), line ? 8 : 80) : path;
  if (climbed.length) pts = round([...pts.slice(0, -1), ...climbed], 8);
  pts = even(pts, 10);
  pts[0] = { x: from.x, z: from.z };
  pts[pts.length - 1] = { x: to.x, z: to.z };
  return pts;
}

/**
 * Heights for a road along `pts`: the ground under it (`heightAt(x, z)`), averaged over `smooth`
 * m either way, but never steeper than `grade` from one point to the next, starting at `start`
 * and ending at `end` (the streets it joins). Over water (`wet(x, z)`), a straight line between
 * the banks.
 */
export function profileRoad(pts, heightAt, { grade = 0.1, start, end, wet = () => false, smooth = 40, cutFree = 5, cutCost = 40 } = {}) {
  const n = pts.length;
  const s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const ground = pts.map((p) => heightAt(p.x, p.z));
  const over = pts.map((p) => Boolean(wet(p.x, p.z)));
  const target = new Array(n);
  for (let i = 0; i < n; i++) {
    if (over[i]) continue;
    let sum = 0,
      count = 0;
    for (let j = i; j >= 0 && s[i] - s[j] <= smooth; j--) if (!over[j]) (sum += ground[j]), count++;
    for (let j = i + 1; j < n && s[j] - s[i] <= smooth; j++) if (!over[j]) (sum += ground[j]), count++;
    target[i] = sum / count;
  }
  // Over water, straight from bank to bank.
  for (let i = 0; i < n; ) {
    if (!over[i]) {
      i++;
      continue;
    }
    let e = i;
    while (e + 1 < n && over[e + 1]) e++;
    const a = i > 0 ? i - 1 : -1,
      b = e < n - 1 ? e + 1 : -1;
    for (let k = i; k <= e; k++) {
      if (a >= 0 && b >= 0) target[k] = target[a] + ((target[b] - target[a]) * (s[k] - s[a])) / (s[b] - s[a]);
      else target[k] = a >= 0 ? target[a] : b >= 0 ? target[b] : 0;
    }
    i = e + 1;
  }
  const first = start ?? target[0],
    last = end ?? target[n - 1];
  // Where the ground falls (or rises) faster than the grade, the road can't follow it. Of all
  // the lines at the grade from end to end, it takes the one that strays least from the ground
  // in all (on heights `level` m apart): so it follows the ground where it can, and where it
  // can't, it cuts as much as it fills, the climb centered on the slope; but it fills (or
  // bridges) rather than cut more than `cutFree` m.
  const level = 0.2;
  const base = Math.min(first, last, ...target) - 5;
  const levels = Math.ceil((Math.max(first, last, ...target) + 5 - base) / level) + 1;
  const at = (h) => Math.max(0, Math.min(levels - 1, Math.round((h - base) / level)));
  let cost = new Float64Array(levels).fill(Infinity);
  cost[at(first)] = 0;
  const from = [];
  for (let i = 1; i < n; i++) {
    const reach = Math.max(1, Math.floor((grade * (s[i] - s[i - 1])) / level + 1e-9));
    const next = new Float64Array(levels).fill(Infinity),
      back = new Int32Array(levels);
    for (let h = 0; h < levels; h++) {
      let best = Infinity,
        arg = h;
      for (let k = Math.max(0, h - reach); k <= Math.min(levels - 1, h + reach); k++)
        if (cost[k] < best || (cost[k] === best && Math.abs(k - h) < Math.abs(arg - h))) (best = cost[k]), (arg = k);
      if (best === Infinity) continue;
      // A cut deeper than `cutFree` m costs `cutCost` times as much again: through a ridge another
      // road crosses on top of, it would leave that road standing over it as a wall.
      const off = base + h * level - target[i];
      next[h] = best + (Math.abs(off) + Math.max(0, -off - cutFree) * cutCost) * (s[i] - s[i - 1]);
      back[h] = arg;
    }
    from.push(back);
    cost = next;
  }
  const y = new Array(n);
  let h = at(last);
  if (cost[h] === Infinity) throw new Error("A made road can't reach its far end at its grade");
  for (let i = n - 1; i > 0; i--) {
    y[i] = base + h * level;
    h = from[i - 1][h];
  }
  y[0] = first;
  y[n - 1] = last;
  // Round off the steps between levels.
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n - 1; i++) y[i] = (y[i - 1] + y[i] + y[i + 1]) / 3;
  return y;
}

/**
 * The made-up roads the drowned coast needs (see specs/03-mill-valley-map.md#made-up-roads), each
 * from a node of one street to a node of another (`{ street, near }`: the end of `street` nearest
 * `near`) or to a pad of `madePads` (`{ pad }`, by its name). `hug`: points it keeps to, `inland`
 * m in from the shore across a line along the coast (`along`), every `every` m. `via`: points it
 * keeps to as well. `climb`: its last leg found over its height too, at that grade (see
 * `routeRoad`). `line`: a line of its own to follow instead of the lattice's route. `start`:
 * points to set off along, from its first end (leaving its street the way the street runs), the
 * lattice's route going on from the last, where it has a node of its own.
 * `seawall`: a low wall along its seaward side ('left' of the way it runs). Where a road would
 * stand on more than `bridgeOver` m of fill, it's a bridge instead.
 */
export const madeRoads = [
  {
    name: 'Duxbury Point Road',
    kind: 3,
    width: 7,
    // On from Shoreline Highway, along the bluff above the shore, to the end of Mesa Road above
    // Duxbury Point. It leaves the highway 160 m short of where the highway stops at the sea,
    // curving round from the highway's line into its own (no tighter than 85 m round), so
    // driving north the one runs on into the other; the corner it cuts is dirt (`madeDirt`, and
    // the track below).
    from: { street: 'Shoreline Highway', near: [-13808.4, -3735.5] },
    to: { street: 'Mesa Road', near: [-16281, -2551] },
    start: [
      [-13810, -3746],
      [-13813, -3757],
      [-13816, -3767],
      [-13821, -3776],
      [-13827, -3784],
      [-13833, -3792],
      [-13840, -3799],
      [-13848, -3805],
      [-13857, -3811],
      [-13866, -3815],
      [-13876, -3818],
      [-13886, -3819],
      [-13897, -3820],
      [-13908, -3819],
    ],
    hug: { along: [[-14300, -3840], [-15300, -3300], [-16100, -2900]], inland: 150, every: 500 },
  },
  {
    name: 'Lighthouse Road',
    kind: 4,
    width: 6,
    from: { street: 'Mesa Road', near: [-16281, -2551] },
    to: { pad: 'Duxbury Point Light' },
  },
  {
    name: 'Phoenix Ridge Road',
    kind: 3,
    width: 7,
    // From Sky Oaks Road's junction on the shelf above Bon Tempe, setting off east-south-east the
    // way Sky Oaks Road heads there (so the one runs on into the other, with no switchback down
    // its spur to Lake Lagunitas and back), east over the ridge and round the head of Phoenix
    // Inlet's western arm, down to Phoenix Road in Ross.
    from: { street: 'Sky Oaks Road', near: [-4219, -5053] },
    to: { street: 'Phoenix Road', near: [-1911, -4359] },
    // The shelf drops 100 m into a ravine just beyond, so it sets off across that on a curve to
    // the far ridge at the shelf's height (no tighter than 160 m round), the lattice going on from
    // there: started in the ravine's bottom, it would run down it to the shore instead.
    start: [
      [-4192, -5034],
      [-4169, -5012],
      [-4150, -4989],
      [-4133, -4964],
      [-4118, -4940],
      [-4103, -4915],
      [-4088, -4891],
      [-4072, -4869],
      [-4053, -4849],
      [-4032, -4831],
      [-4006, -4817],
      [-3975, -4806],
    ],
    // South of Lakeview Fire Road over the ridge, not along it: a made road can't regrade a real
    // one's ground, so running on it would leave it stepping between the two grades.
    via: [[-3235, -4445]],
    // Then down to Phoenix Road, 85 m lower, falling faster than its grade, so it crosses the
    // hillside's ravines on a viaduct about 1 km long and up to 40 m up: kept, it's fun to drive.
    // (`climb: { grade: 0.08 }` would wind it down the hillside on the ground instead.)
  },
  {
    name: 'Phoenix Landing Road',
    kind: 4,
    width: 6,
    // From Lagunitas Road's west end in Ross to Phoenix Landing's car park on the beach below
    // (specs/40-watercraft.md#phoenix-landing): north across the flat through the gap between the
    // houses, then west-north-west down the face of the low cliff, about 18 m down in all. The
    // lattice would go round by the beach, so it's drawn.
    from: { street: 'Lagunitas Road', near: [-1819, -6155] },
    to: { pad: 'Phoenix Landing' },
    line: [
      [-1802, -6180],
      [-1792, -6220],
      [-1788, -6265],
      [-1790, -6305],
      [-1803, -6340],
      [-1830, -6365],
      [-1862, -6382],
    ],
  },
  {
    name: 'Shore Drive',
    kind: 4,
    width: 7,
    // Along Kentfield's shore, from the end of Lagunitas Road to Sir Francis Drake Boulevard's,
    // behind a low seawall; the houses that stood between it and the water are gone.
    from: { street: 'Lagunitas Road', near: [-1016, -6034] },
    to: { street: 'Sir Francis Drake Boulevard', near: [-221, -5720] },
    hug: { along: [[-940, -6150], [-300, -5900]], inland: 22, every: 70 },
    seawall: 'left',
  },
  {
    // The corner Duxbury Point Road now cuts: a track along its old line, from the highway's old
    // end, where a track runs on north-east, to the road.
    name: '',
    kind: 6,
    width: 4,
    from: { street: 'Shoreline Highway', near: [-13779.6, -3894.1] },
    to: { street: 'Duxbury Point Road', near: [-13908, -3819] },
    line: [
      [-13803.8, -3876.4],
      [-13827.7, -3858.3],
      [-13852.4, -3841.3],
      [-13878.9, -3827.3],
    ],
  },
];

/**
 * Streets that end at a made road's start partway along: each splits at its point nearest `at`,
 * so the road has a node to leave from.
 */
export const madeSplits = [{ street: 'Shoreline Highway', at: [-13808.4, -3735.5] }];

/**
 * Stretches of street, between its nodes nearest `from` and `to`, that a made road now bypasses:
 * they become unnamed dirt track. Shoreline Highway's last 160 m, up to where it stopped.
 */
export const madeDirt = [{ street: 'Shoreline Highway', from: [-13779.6, -3894.1], to: [-13808.4, -3735.5] }];

/** The lighthouse's level pad on the bluff above Duxbury Point: center, radius and blend, m. */
export const lighthousePad = { name: 'Duxbury Point Light', x: -16625, z: -2440, radius: 24, blend: 15 };

/**
 * Phoenix Landing's car park (specs/40-watercraft.md#phoenix-landing): a level pad on the beach
 * at the north-west corner of Ross's flat, `y` m up, cut into the cliff's foot behind it.
 * src/gameplay/marinas.ts has its place.
 */
export const landingPad = { name: 'Phoenix Landing', x: -1902, z: -6402, radius: 14, blend: 12, y: 3 };

/** The level pads made roads may end on: at the mean height of the ground under them, or `y`. */
export const madePads = [lighthousePad, landingPad];

/** Made roads' grading: steepest grade, fill past which a road is a bridge, and its side slopes, m. */
export const madeRules = { grade: 0.1, bridgeOver: 9, blend: 20, seawall: 0.9 };

/**
 * Points `inland` m in from the shore, every `every` m along `along`: across the line at each,
 * from `seaward` m out to sea, the first ground at least 0.5 m up, then on inland.
 */
export function hugShore(along, heightAt, { inland, every, seaward = 300 }) {
  const out = [];
  for (let i = 1; i < along.length; i++) {
    const [ax, az] = along[i - 1],
      [bx, bz] = along[i];
    const L = Math.hypot(bx - ax, bz - az);
    // The land is on the right of the line's direction.
    const nx = -(bz - az) / L,
      nz = (bx - ax) / L;
    for (let s = i === 1 ? 0 : every; s <= L + 1e-6; s += every) {
      const x = ax + ((bx - ax) * s) / L,
        z = az + ((bz - az) * s) / L;
      let d = -seaward;
      while (d < seaward && heightAt(x + nx * d, z + nz * d) < 0.5) d += 2;
      out.push({ x: x + nx * (d + inland), z: z + nz * (d + inland) });
    }
  }
  return out;
}

/**
 * Splits a road along `pts` with heights `y` over ground `ground` into runs on the ground and on
 * bridges (over water, or over more than `over` m of fill), each at least `min` m long. A bridge
 * over dry land shorter than `dry` m is graded as fill instead: the grading either side would
 * fill under it anyway.
 */
export function bridgeRuns(pts, y, ground, wet, { over, min = 20, dry = 40 }) {
  const n = pts.length;
  const high = pts.map((p, i) => wet[i] || y[i] - ground[i] > over);
  const runs = [];
  for (let i = 0; i < n - 1; ) {
    const bridge = high[i] || high[i + 1];
    let j = i + 1;
    while (j < n - 1 && (high[j] || high[j + 1]) === bridge) j++;
    runs.push({ from: i, to: j, bridge });
    i = j;
  }
  // A ground run too short to grade between two bridges joins them.
  const length = (r) => {
    let L = 0;
    for (let k = r.from + 1; k <= r.to; k++) L += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
    return L;
  };
  for (let k = 1; k < runs.length - 1; k++)
    if (!runs[k].bridge && runs[k - 1].bridge && runs[k + 1].bridge && length(runs[k]) < min) {
      runs[k - 1].to = runs[k + 1].to;
      runs.splice(k, 2);
      k--;
    }
  // A short bridge over dry land is fill, joined to the ground either side.
  for (const r of runs) if (r.bridge && length(r) < dry && !wet.slice(r.from, r.to + 1).some(Boolean)) r.bridge = false;
  const out = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && !last.bridge && !r.bridge) last.to = r.to;
    else out.push({ ...r });
  }
  return out;
}
