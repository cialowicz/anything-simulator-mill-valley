// Grades roads into a height grid: whole roads rather than OpenStreetMap's pieces, bigger
// roads first, each smaller road meeting the bigger ones without disturbing them.
//
// The grid is { heights, cols, rows, minX, minZ, cell } with heights row-major from the
// north-west corner. Each cell is two triangles split from its north-west corner to its
// south-east corner, as in the game.

/** Order roads are graded in, by kind: motorway, primary, secondary, tertiary, link, residential, service, track. */
export const rankOf = { 0: 0, 1: 1, 2: 2, 3: 3, 9: 3.5, 4: 4, 5: 5, 6: 6 };
export const gradedKinds = new Set(Object.keys(rankOf).map(Number));

/** Spacing of profile samples along a road, in meters. */
export const SAMPLE = 2;
/** Profiles are smoothed over this far each way along the road. */
export const SMOOTHING = 32;
/**
 * How far past its edge a road's ground is level. Wider bands would keep more of each grid
 * triangle under the road graded, but they collide with neighbouring streets more often.
 */
export const MARGIN = 2;
/** Passes of `smoothCores` over the graded roads. */
export const SETTLE = 6;
/** Margin past a graded road's level core that no smaller road's blend may change. */
export const SHOULDER = 5;
/** Places on a wide road this much farther along it than each other, m, are on different legs of a hairpin. */
export const LEG = 25;
/** A smaller road eases from a bigger road's surface into its own profile over about this far. */
export const EASE = 40;

export function heightAt(grid, x, z) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const gx = Math.min(Math.max((x - minX) / cell, 0), cols - 1.001);
  const gz = Math.min(Math.max((z - minZ) / cell, 0), rows - 1.001);
  const c = Math.floor(gx),
    r = Math.floor(gz),
    fx = gx - c,
    fz = gz - r;
  const i = r * cols + c;
  const h00 = heights[i],
    h10 = heights[i + 1],
    h01 = heights[i + cols],
    h11 = heights[i + cols + 1];
  return fx >= fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h11 - h01) * fx + (h01 - h00) * fz;
}

const direction = (from, to) => {
  const l = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  return { x: (to.x - from.x) / l, z: (to.z - from.z) / l };
};

/**
 * How far from its middle an edge's ground is level, m. An edge may ask for at least `level`: the
 * ground under a wheel is a triangle whose corners stand up to a grid cell's diagonal (7 m) away,
 * and a corner on a steep hillside past the usual margin tips the road from side to side.
 */
const levelHalf = (e, margin) => Math.max(e.width / 2 + margin, e.level ?? 0);

/**
 * Joins graph edges ({ a, b, points, kind, width, name, level? }) into whole roads through their
 * junctions. At each node the pieces that carry on straightest are paired (same name first),
 * if they turn by under 50° and are the same kind. Returns
 * [{ points, halfWidths (per segment), kind, length, nodes (the graph nodes on it), wide (some of it asks for a `level`) }].
 */
export function chainRoads(edges, { margin = MARGIN, maxTurn = (50 * Math.PI) / 180 } = {}) {
  // The direction each edge leaves each of its ends.
  const ends = new Map();
  edges.forEach((e, i) => {
    const p = e.points;
    for (const [node, at, next] of [
      [e.a, p[0], p[Math.min(1, p.length - 1)]],
      [e.b, p[p.length - 1], p[Math.max(0, p.length - 2)]],
    ]) {
      if (!ends.has(node)) ends.set(node, []);
      ends.get(node).push({ edge: i, start: node === e.a && at === p[0], dir: direction(at, next) });
    }
  });
  // partner[edge*2 + (0 start, 1 end)] = the paired end, or -1.
  const partner = new Int32Array(edges.length * 2).fill(-1);
  const slot = (end) => end.edge * 2 + (end.start ? 0 : 1);
  for (const list of ends.values()) {
    const pairs = [];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const p = list[i],
          q = list[j];
        if (p.edge === q.edge) continue;
        const ep = edges[p.edge],
          eq = edges[q.edge];
        if (ep.kind !== eq.kind) continue;
        // Carrying straight on, the two leave the node in opposite directions.
        const turn = Math.acos(Math.max(-1, Math.min(1, -(p.dir.x * q.dir.x + p.dir.z * q.dir.z))));
        if (turn > maxTurn) continue;
        const named = ep.name && ep.name === eq.name ? 0 : 1;
        pairs.push({ p, q, score: named * 10 + turn });
      }
    pairs.sort((u, v) => u.score - v.score);
    for (const { p, q } of pairs) {
      if (partner[slot(p)] >= 0 || partner[slot(q)] >= 0) continue;
      partner[slot(p)] = slot(q);
      partner[slot(q)] = slot(p);
    }
  }
  const used = new Uint8Array(edges.length);
  const chains = [];
  // Walks from an edge end through its partners, returning [{ edge, forward }].
  const walk = (fromSlot) => {
    const out = [];
    let s = partner[fromSlot];
    while (s >= 0) {
      const edge = s >> 1;
      if (used[edge]) break;
      used[edge] = 1;
      // Entering at its start, it runs forward and leaves by its end.
      const forward = (s & 1) === 0;
      out.push({ edge, forward });
      s = partner[edge * 2 + (forward ? 1 : 0)];
    }
    return out;
  };
  for (let i = 0; i < edges.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const after = walk(i * 2 + 1);
    const before = walk(i * 2);
    // Pieces before run back from this edge's start: reverse them.
    const parts = [...before.reverse().map(({ edge, forward }) => ({ edge, forward: !forward })), { edge: i, forward: true }, ...after];
    const points = [],
      halfWidths = [],
      nodes = new Set();
    let wide = false;
    for (const { edge, forward } of parts) {
      const e = edges[edge];
      if (e.level) wide = true;
      nodes.add(e.a).add(e.b);
      const p = forward ? e.points : [...e.points].reverse();
      for (let k = points.length ? 1 : 0; k < p.length; k++) {
        points.push(p[k]);
        if (points.length > 1) halfWidths.push(levelHalf(e, margin));
      }
    }
    let length = 0;
    for (let k = 1; k < points.length; k++) length += Math.hypot(points[k].x - points[k - 1].x, points[k].z - points[k - 1].z);
    chains.push({ points, halfWidths, kind: edges[i].kind, length, nodes, wide });
  }
  return chains;
}

/** The edges named `road` that lead from the one's node nearest `from` to the one's nearest `to`, the fewest of them. */
export function edgesBetween(edges, nodes, { road, from, to }) {
  const named = edges.filter((e) => e.name === road);
  const near = (p) => {
    let best = -1,
      d = Infinity;
    for (const e of named)
      for (const n of [e.a, e.b]) {
        const l = Math.hypot(nodes[n].x - p.x, nodes[n].z - p.z);
        if (l < d) (d = l), (best = n);
      }
    return best;
  };
  const start = near(from),
    end = near(to);
  const came = new Map([[start, null]]);
  for (const n of came.keys()) {
    if (n === end) break;
    for (const e of named) if (e.a === n || e.b === n) for (const m of [e.a, e.b]) if (!came.has(m)) came.set(m, { e, n });
  }
  if (!named.length || !came.has(end)) throw new Error(`${road} doesn't lead from (${from.x}, ${from.z}) to (${to.x}, ${to.z})`);
  const out = [];
  for (let step = came.get(end); step; step = came.get(step.n)) out.push(step.e);
  return out;
}

/** Points every `step` meters (or a little less) along a polyline, with the segment each came from. */
export function resample(points, step) {
  const out = [{ x: points[0].x, z: points[0].z, seg: 0 }];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, seg: i - 1 });
  }
  return out;
}

/** One pass of a moving average over ±`half` samples, reflected oddly about each end. */
function boxPass(values, half) {
  const n = values.length;
  const at = (j) => (j < 0 ? 2 * values[0] - values[Math.min(-j, n - 1)] : j >= n ? 2 * values[n - 1] - values[Math.max(2 * (n - 1) - j, 0)] : values[j]);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -half; k <= half; k++) s += at(i + k);
    out[i] = s / (2 * half + 1);
  }
  return out;
}

/**
 * Smooths a road's height profile (samples `spacing` apart) over about ±`radius` meters.
 * Samples marked `fixed` keep their heights (a bigger road's surface); the rest ease from them
 * into the smoothed profile over about `ease` meters, without a step or a kink.
 */
export function smoothProfile(raw, fixed, spacing = SAMPLE, radius = SMOOTHING, ease = EASE) {
  const n = raw.length;
  // Two box passes of half the radius make a triangular window over ±radius.
  const half = Math.max(1, Math.round(radius / 2 / spacing));
  let target = boxPass(boxPass(Float64Array.from(raw), half), half);
  if (!fixed || !fixed.some(Boolean)) return target;
  // How far each fixed sample's height is from the smoothed profile there, spread to the free
  // samples by inverse-square distance to the nearest fixed sample each way, fading into the
  // background (the smoothed profile itself) at about `ease`.
  const left = new Int32Array(n).fill(-1),
    right = new Int32Array(n).fill(-1);
  for (let i = 0, last = -1; i < n; i++) left[i] = fixed[i] ? (last = i) : last;
  for (let i = n - 1, last = -1; i >= 0; i--) right[i] = fixed[i] ? (last = i) : last;
  const background = 1 / (ease * ease);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (fixed[i]) {
      out[i] = raw[i];
      continue;
    }
    let w = background,
      s = 0;
    for (const j of [left[i], right[i]]) {
      if (j < 0) continue;
      const d = Math.abs(i - j) * spacing;
      const wj = 1 / (d * d);
      w += wj;
      s += wj * (raw[j] - target[j]);
    }
    out[i] = target[i] + s / w;
  }
  return out;
}

/**
 * Grades whole roads into `grid.heights`, bigger roads first. `edges` are the graph edges to
 * grade (drivable, not bridges).
 *
 * Returns { state, chains }: the masks (see `gradingState`) to grade more roads against, and the
 * whole roads in the order they were graded.
 */
export function gradeRoads(grid, edges, { blend = 7, margin = MARGIN } = {}) {
  const chains = chainRoads(edges, { margin }).sort((p, q) => rankOf[p.kind] - rankOf[q.kind] || q.length - p.length);
  const state = gradingState(grid);
  // Roads that meet at a node.
  const byNode = new Map();
  chains.forEach((chain, id) => {
    chain.id = id;
    for (const n of chain.nodes) {
      if (!byNode.has(n)) byNode.set(n, []);
      byNode.get(n).push(id);
    }
  });
  for (const chain of chains) {
    const linked = new Set();
    for (const n of chain.nodes) for (const id of byNode.get(n)) linked.add(id);
    state.links.set(chain.id, linked);
  }
  for (const chain of chains) gradeChain(grid, chain, state, { blend });
  smoothCores(grid, state, SETTLE);
  return { state, chains };
}

/**
 * Evens out the graded roads' level ground: a few passes averaging each level grid point with
 * its neighbours on the same road or a bigger one it meets (never an unrelated road beside it). It
 * rounds off the step where a steep side street meets a level road, and the ripple of a road
 * crossing the grid at an angle, while a steady grade and a level cross-section stay as they are.
 */
export function smoothCores(grid, state, passes) {
  const { cols, rows, heights } = grid;
  const { core, owner, links, along } = state;
  const cells = [];
  for (let k = 0; k < core.length; k++) if (core[k] && owner[k] >= 0) cells.push(k);
  const next = new Float32Array(cells.length);
  const around = [
    [-1, 0, 2],
    [1, 0, 2],
    [0, -1, 2],
    [0, 1, 2],
    [-1, -1, 1],
    [1, -1, 1],
    [-1, 1, 1],
    [1, 1, 1],
  ];
  for (let pass = 0; pass < passes; pass++) {
    cells.forEach((k, i) => {
      const c = k % cols,
        r = (k - c) / cols;
      const mine = links.get(owner[k]);
      // Least-squares plane through the point and its neighbours, taken at the point: a steady
      // grade or cross-slope fits exactly, however few neighbours a road's edge has.
      let sw = 4,
        sx = 0,
        sz = 0,
        sxx = 0,
        sxz = 0,
        szz = 0,
        sh = heights[k] * 4,
        sxh = 0,
        szh = 0;
      for (const [dc, dr, w] of around) {
        const cc = c + dc,
          rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const j = rr * cols + cc;
        // Roads are numbered in grading order: a road leans only on itself and the bigger roads
        // it meets, so a side street never moves the road it joins.
        if (!core[j] || owner[j] < 0 || !(owner[j] === owner[k] || (owner[j] < owner[k] && mine?.has(owner[j])))) continue;
        // Nor on its own other leg across a hairpin, meters above or below.
        if (owner[j] === owner[k] && Math.abs(along[j] - along[k]) > LEG) continue;
        const h = heights[j];
        sw += w;
        sx += w * dc;
        sz += w * dr;
        sxx += w * dc * dc;
        sxz += w * dc * dr;
        szz += w * dr * dr;
        sh += w * h;
        sxh += w * dc * h;
        szh += w * dr * h;
      }
      // Solve [sw sx sz; sx sxx sxz; sz sxz szz] [a b c] = [sh sxh szh] for a (Cramer's rule).
      const det = sw * (sxx * szz - sxz * sxz) - sx * (sx * szz - sxz * sz) + sz * (sx * sxz - sxx * sz);
      if (Math.abs(det) < 1e-6) {
        next[i] = heights[k];
        return;
      }
      next[i] = (sh * (sxx * szz - sxz * sxz) - sx * (sxh * szz - sxz * szh) + sz * (sxh * sxz - sxx * szh)) / det;
    });
    cells.forEach((k, i) => (heights[k] = next[i]));
  }
}

/**
 * Fresh masks for grading roads one at a time with `gradeChain`: `core` (a graded road's level
 * part), `shoulder` (within SHOULDER of a core) and `road` (within 2 m of a core, for land
 * cover), plus scratch space.
 */
export function gradingState(grid) {
  const n = grid.cols * grid.rows;
  return {
    core: new Uint8Array(n),
    shoulder: new Uint8Array(n),
    road: new Uint8Array(n),
    best: new Float32Array(n).fill(Infinity),
    height: new Float32Array(n),
    weight: new Float32Array(n),
    /** Which road each level grid point belongs to (-1 none), and the roads each road meets. */
    owner: new Int32Array(n).fill(-1),
    links: new Map(),
    /** How far along its road each level grid point is, m: on `wide` roads only, whose hairpins' legs touch; 0 on the rest. */
    along: new Float32Array(n),
  };
}

/**
 * Grades one road ({ points, halfWidths }) into the grid. Its profile comes from the ground
 * as it now is, smoothed, and pinned to the surface of any road already graded where they
 * overlap; `profileOf(p)` replaces it. Each grid point takes the height of the nearest point of
 * the road: level within the half width, blending back to the ground over `blend` meters.
 */
export function gradeChain(grid, chain, state, { blend = 7, profileOf = null } = {}) {
  const { cols, rows, minX, minZ, cell, heights } = grid;
  const { core, shoulder, road, best, height, weight, owner, links, along } = state;
  const at = chain.wide ? new Map() : null;
  const linked = links.get(chain.id);
  const meets = (k) => owner[k] >= 0 && linked?.has(owner[k]);
  const samples = resample(chain.points, SAMPLE);
  const halfWidth = (s) => chain.halfWidths[Math.min(s.seg, chain.halfWidths.length - 1)];
  let profile;
  if (profileOf) profile = samples.map(profileOf);
  else {
    const raw = samples.map((p) => heightAt(grid, p.x, p.z));
    // A sample sits on a road already graded, one it meets, when all four corners of its cell
    // are in that road's level core.
    const fixed = samples.map((p) => {
      const c = Math.min(Math.max(Math.floor((p.x - minX) / cell), 0), cols - 2),
        r = Math.min(Math.max(Math.floor((p.z - minZ) / cell), 0), rows - 2);
      const i = r * cols + c;
      return meets(i) && meets(i + 1) && meets(i + cols) && meets(i + cols + 1) ? 1 : 0;
    });
    profile = smoothProfile(raw, fixed);
  }
  // Nearest point of the road for every grid point in reach.
  const touched = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    const hw = halfWidth(b);
    const reach = hw + blend;
    const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - minX) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(a.x, b.x) + reach - minX) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - reach - minZ) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(a.z, b.z) + reach - minZ) / cell));
    const dx = b.x - a.x,
      dz = b.z - a.z,
      len2 = dx * dx + dz * dz || 1;
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const x = minX + c * cell,
          z = minZ + r * cell;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
        if (d > reach) continue;
        const k = r * cols + c;
        if (best[k] === Infinity) touched.push(k);
        // Nearest wins, by distance past the level core (roads change width).
        const past = d - hw;
        if (past >= best[k]) continue;
        best[k] = past;
        height[k] = profile[i - 1] + (profile[i] - profile[i - 1]) * t;
        weight[k] = past <= 0 ? 1 : 1 - past / blend;
        at?.set(k, (i - 1 + t) * SAMPLE);
      }
  }
  for (const k of touched) {
    const past = best[k];
    const w = weight[k];
    // A bigger road's core is final, and its shoulder takes no smaller road's blend.
    if (!core[k] && !(shoulder[k] && w < 1)) heights[k] = heights[k] * (1 - w) + height[k] * w;
    if (past <= 2) road[k] = 1;
    best[k] = Infinity;
  }
  for (const k of touched) {
    // Marked after the whole road is in, so it doesn't block itself.
    if (weight[k] >= 1 && !core[k]) {
      core[k] = 1;
      owner[k] = chain.id ?? -1;
      if (at) along[k] = at.get(k);
    }
    if (weight[k] >= 1 - SHOULDER / blend) shoulder[k] = 1;
  }
}

/**
 * Heights for a dead-end cluster of streets (`edges`, each { a, b, points }, hanging off the
 * rest of the network at node `root`) that climb no faster than `grade` anywhere: from the
 * ground at `root` outward, each point as near the ground (`ground(x, z)`) as the grade from
 * the points before it allows. A street that comes back to a node already reached (round a
 * loop, say) meets it at that node's height. Returns a Map from each edge to its heights, one
 * per point.
 */
export function deadEndProfiles(edges, root, ground, grade) {
  const at = new Map([[root, ground(...xz(edges, root))]]);
  const out = new Map();
  const left = new Set(edges);
  while (left.size) {
    const e = [...left].find((e) => at.has(e.a) || at.has(e.b));
    if (!e) throw new Error(`Streets not joined to node ${root}`);
    left.delete(e);
    const forward = at.has(e.a);
    const pts = forward ? e.points : [...e.points].reverse();
    const start = at.get(forward ? e.a : e.b),
      endNode = forward ? e.b : e.a;
    const run = pts.map((p, i) => (i ? Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0));
    const y = pts.map((p) => ground(p.x, p.z));
    y[0] = start;
    for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i - 1] - grade * run[i], Math.min(y[i - 1] + grade * run[i], y[i]));
    // Back from a node already reached, so it meets it.
    if (at.has(endNode)) {
      y[y.length - 1] = at.get(endNode);
      for (let i = y.length - 2; i > 0; i--) y[i] = Math.max(y[i + 1] - grade * run[i + 1], Math.min(y[i + 1] + grade * run[i + 1], y[i]));
    } else at.set(endNode, y[y.length - 1]);
    out.set(e, forward ? y : y.reverse());
  }
  return out;
}

/** Where `node` is, from the end of an edge that has it. */
function xz(edges, node) {
  for (const e of edges) {
    if (e.a === node) return [e.points[0].x, e.points[0].z];
    if (e.b === node) return [e.points[e.points.length - 1].x, e.points[e.points.length - 1].z];
  }
  throw new Error(`No street ends at node ${node}`);
}
