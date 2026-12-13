// Bridges over roads (specs/03-mill-valley-map.md#bridges-over-roads): where a bridge crosses
// the roads under it, and how its deck rises to let them pass. Used by scripts/build-map.mjs
// once the ground is final.

export const overRoads = {
  /** A deck this close over a road isn't raised properly: the road couldn't be driven, m. */
  low: 3,
  /** How far a raised deck stands over a road's surface (its underside is 0.6 m lower), m. */
  clear: 5.2,
  /** The steepest ramps up to it. */
  grade: { trail: 0.175, road: 0.08 },
};

/** Meters over which a deck rises clear of the ground from each end: longer on a long road bridge, so ground near its end makes no hump. */
export const rampLength = (span, trail) => (trail ? 6 : Math.max(15, Math.min(60, span / 10)));

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

/**
 * Where the bridge piece `deck` ({ points, half }) crosses `road` ({ points, width }): for each
 * crossing, `s` meters along the deck, and the stretch `from`…`to` of it that's over any of the road.
 */
export function crossings(deck, road) {
  const found = [];
  let total = 0;
  for (let i = 1; i < deck.points.length; i++) total += distance(deck.points[i - 1], deck.points[i]);
  let run = 0;
  for (let i = 1; i < deck.points.length; i++) {
    const a = deck.points[i - 1],
      b = deck.points[i];
    const len = distance(a, b);
    for (let j = 1; j < road.points.length; j++) {
      const c = road.points[j - 1],
        d = road.points[j];
      const cross = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
      if (Math.abs(cross) < 1e-9) continue;
      const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / cross,
        u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / cross;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const sin = Math.max(0.2, Math.abs(cross) / (len * distance(c, d)));
      const reach = (road.width / 2 + 0.5 + deck.half * Math.sqrt(1 - Math.min(1, sin) ** 2)) / sin;
      const s = run + len * t;
      found.push({ s, from: Math.max(0, s - reach), to: Math.min(total, s + reach), x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
    run += len;
  }
  return found;
}

/**
 * Raises a bridge over what it crosses. `pieces` are its connected deck pieces ({ a, b, points,
 * deck }, joined where they share a node), `ends` the height of each node where it meets the
 * ground, and `over` the stretches that must stand `height` high ({ piece, from, to, height },
 * meters along that piece). The deck is a string pulled tight over those stretches and over the
 * deck as it was, held at its ends, so each ramp has one steady grade; where reaching a height
 * would take more than `grade`, it gets as high as that allows. With `smooth` it's rounded off
 * where the grade changes, for roads. A piece given a `half` width and a `rank` (a smaller one leads)
 * keeps level with a piece it leaves a node beside until they've parted. Returns each piece's new { points, deck }: its own points, and
 * others only where the deck bends.
 */
export function raiseDecks(pieces, { ends, over, grade, smooth = false }) {
  const STEP = 2;
  // Every piece sampled at its own points, the crossings' edges and every 2 m; pieces share the
  // samples at the nodes where they join.
  const samples = [];
  const atNode = new Map();
  const runs = pieces.map((piece, k) => {
    const along = [0];
    for (let i = 1; i < piece.points.length; i++) along.push(along[i - 1] + distance(piece.points[i - 1], piece.points[i]));
    const total = along[along.length - 1];
    const stops = new Map(along.map((s, i) => [s, i]));
    const mine = over.filter((o) => o.piece === k);
    for (const s of mine.flatMap((o) => [o.from, o.to])) if (!along.some((v) => Math.abs(v - s) < 0.25)) stops.set(s, -1);
    const sorted = [...stops.keys()].sort((p, q) => p - q);
    const all = sorted.flatMap((s, i) => {
      if (!i) return [s];
      const from = sorted[i - 1],
        n = Math.max(1, Math.ceil((s - from) / STEP));
      return Array.from({ length: n }, (_, j) => (j === n - 1 ? s : from + ((s - from) * (j + 1)) / n));
    });
    let i = 1;
    return all.map((s) => {
      while (i < along.length - 1 && along[i] < s) i++;
      const t = along[i] > along[i - 1] ? (s - along[i - 1]) / (along[i] - along[i - 1]) : 0;
      const a = piece.points[i - 1],
        b = piece.points[i];
      const own = stops.get(s) >= 0;
      const sample = {
        s,
        own,
        point: own ? piece.points[stops.get(s)] : { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
        base: piece.deck[i - 1] + (piece.deck[i] - piece.deck[i - 1]) * t,
        need: Math.max(-Infinity, ...mine.filter((o) => s >= o.from - 0.25 && s <= o.to + 0.25).map((o) => o.height)),
        links: [],
        end: undefined,
      };
      const node = s === 0 ? piece.a : s === total ? piece.b : null;
      const shared = node !== null && atNode.get(node);
      if (shared) {
        shared.need = Math.max(shared.need, sample.need);
        return { ...sample, of: shared };
      }
      if (node !== null) atNode.set(node, sample), (sample.end = ends.get(node));
      samples.push(sample);
      return { ...sample, of: sample };
    });
  });
  for (const run of runs)
    for (let i = 1; i < run.length; i++) {
      const d = Math.max(0.01, run[i].s - run[i - 1].s);
      run[i].of.links.push({ to: run[i - 1].of, d });
      run[i - 1].of.links.push({ to: run[i].of, d });
    }

  // A ramp beside the road it leaves shares its height for as long as they overlap: each of its
  // samples there is tied to the two of the road's it's between.
  const leads = (p, q) => pieces[p].rank - pieces[q].rank || pieces[q].half - pieces[p].half || p - q;
  pieces.forEach((piece, k) => {
    if (piece.half === undefined) return;
    pieces.forEach((lead, l) => {
      if (l === k || lead.half === undefined || leads(l, k) > 0) return;
      for (const node of [piece.a, piece.b]) {
        if (lead.a !== node && lead.b !== node) continue;
        const mine = node === piece.a ? runs[k] : [...runs[k]].reverse();
        for (const { of: s, point } of mine.slice(1, -1)) {
          let best = { d: Infinity };
          for (let i = 1; i < runs[l].length; i++) {
            const p = runs[l][i - 1],
              q = runs[l][i];
            const dx = q.point.x - p.point.x,
              dz = q.point.z - p.point.z;
            const t = Math.max(0, Math.min(1, ((point.x - p.point.x) * dx + (point.z - p.point.z) * dz) / (dx * dx + dz * dz || 1)));
            const d = Math.hypot(point.x - p.point.x - dx * t, point.z - p.point.z - dz * t);
            if (d < best.d) best = { d, p: p.of, q: q.of, t, end: (i === 1 && t === 0) || (i === runs[l].length - 1 && t === 1) };
          }
          // Parted, or off the road's end rather than beside it.
          if (best.end || best.d > lead.half + piece.half) break;
          if (!s.tie || best.d < s.tie.d) s.tie = best;
        }
      }
    });
  });
  const tied = samples.filter((s) => s.tie);
  const follow = () => {
    for (const s of tied) s.y = s.tie.p.y + (s.tie.q.y - s.tie.p.y) * s.tie.t;
  };

  // No higher than the steepest ramp from each end gets (the lowest of their reaches).
  for (const s of samples) s.reach = s.end ?? Infinity;
  const open = samples.filter((s) => s.end !== undefined);
  while (open.length) {
    open.sort((p, q) => q.reach - p.reach);
    const s = open.pop();
    for (const { to, d } of s.links)
      if (s.reach + grade * d < to.reach - 1e-9) {
        to.reach = s.reach + grade * d;
        open.push(to);
      }
  }
  // A string over the obstacles, relaxed until it's tight.
  for (const s of samples) {
    s.floor = s.end ?? Math.max(s.base, Math.min(s.need, s.reach));
    s.y = s.floor;
  }
  for (let pass = 0; pass < 50000; pass++) {
    let moved = 0;
    for (const s of samples) {
      if (s.end !== undefined || s.tie) continue;
      let sum = 0,
        weight = 0;
      for (const { to, d } of s.links) (sum += to.y / d), (weight += 1 / d);
      const y = Math.max(s.floor, s.y + 1.9 * (sum / weight - s.y));
      moved = Math.max(moved, Math.abs(y - s.y));
      s.y = y;
    }
    follow();
    if (moved < 1e-5) break;
  }
  if (smooth)
    for (let pass = 0; pass < 12; pass++) {
      const next = samples.map((s) => {
        if (s.end !== undefined || s.tie) return s.y;
        let sum = 0,
          weight = 0;
        for (const { to, d } of s.links) (sum += to.y / d), (weight += 1 / d);
        return s.y + (sum / weight - s.y) * 0.8;
      });
      samples.forEach((s, i) => (s.y = next[i]));
      follow();
    }

  return runs.map((run) => {
    const y = run.map((r) => r.of.y);
    // Keep the piece's own points, and between them only those the deck strays a centimeter from a line without.
    const keep = run.map((r) => r.own);
    const split = (from, to) => {
      let worst = 0.01,
        at = -1;
      for (let i = from + 1; i < to; i++) {
        const t = (run[i].s - run[from].s) / (run[to].s - run[from].s);
        const off = Math.abs(y[i] - (y[from] + (y[to] - y[from]) * t));
        if (off > worst) (worst = off), (at = i);
      }
      if (at < 0) return;
      keep[at] = true;
      split(from, at);
      split(at, to);
    };
    let last = 0;
    for (let i = 1; i < run.length; i++) if (run[i].own) split(last, i), (last = i);
    return { points: run.filter((_, i) => keep[i]).map((r) => r.point), deck: y.filter((_, i) => keep[i]) };
  });
}
