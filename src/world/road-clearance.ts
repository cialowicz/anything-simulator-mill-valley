// Buildings give way to the roads you can drive (specs/45-mesozoic-mountain.md#the-island): a
// mapped footprint that juts onto a road moves back just clear of it, and one a road runs right
// through splits in two either side of it. Plain geometry, for the map to apply where it's wanted.
import { closestOnSegment, pointInRing, type Point } from './map';

export const roadClearance = {
  /** How far a building keeps from a road's edge, m. */
  margin: 0.5,
  /** A piece split off this small (m²) or smaller isn't kept. */
  least: 20,
  /** Rounds of moving and splitting, for a building near more than one road. */
  tries: 4,
};

/** A stretch of road: its centerline from `a` to `b`, `half` its width. */
export interface RoadStretch {
  a: Point;
  b: Point;
  half: number;
}

const area = (ring: Point[]) => Math.abs(ring.reduce((t, p, i) => t + p.x * ring[(i + 1) % ring.length].z - ring[(i + 1) % ring.length].x * p.z, 0)) / 2;

/** Whether segments p–q and a–b cross. */
function crossing(p: Point, q: Point, a: Point, b: Point) {
  const side = (o: Point, u: Point, v: Point) => (u.x - o.x) * (v.z - o.z) - (u.z - o.z) * (v.x - o.x);
  const d1 = side(a, b, p),
    d2 = side(a, b, q),
    d3 = side(p, q, a),
    d4 = side(p, q, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Whether the road's centerline runs into the ring. */
function runsThrough(ring: Point[], r: RoadStretch) {
  if (pointInRing(ring, r.a.x, r.a.z) || pointInRing(ring, r.b.x, r.b.z)) return true;
  if (ring.some((p, i) => crossing(p, ring[(i + 1) % ring.length], r.a, r.b))) return true;
  // Along it, for one that only touches corners on its way through.
  const l = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
  const steps = Math.ceil(l);
  for (let k = 1; k < steps; k++) if (pointInRing(ring, r.a.x + ((r.b.x - r.a.x) * k) / steps, r.a.z + ((r.b.z - r.a.z) * k) / steps)) return true;
  return false;
}

/** The nearest the ring comes to the road's centerline, and the way from the road to it. */
function nearest(ring: Point[], r: RoadStretch) {
  let best = { distance: Infinity, nx: 0, nz: 0 };
  const consider = (from: Point, to: Point, distance: number) => {
    if (distance >= best.distance) return;
    const l = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    best = { distance, nx: (to.x - from.x) / l, nz: (to.z - from.z) / l };
  };
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length];
    // A corner of the building to the road, and an end of the road to the wall.
    const c = closestOnSegment(p.x, p.z, r.a, r.b);
    consider(c, p, c.distance);
    for (const e of [r.a, r.b]) {
      const w = closestOnSegment(e.x, e.z, p, q);
      consider(e, w, w.distance);
    }
  }
  return best;
}

/** The road `ring` juts furthest onto, how far it has to move back to clear it, and which way. */
function deepest(ring: Point[], roads: readonly RoadStretch[]) {
  let worst: { need: number; nx: number; nz: number; road: RoadStretch } | null = null;
  for (const road of roads) {
    const n = nearest(ring, road);
    const need = road.half + roadClearance.margin - n.distance;
    if (need > 1e-6 && (!worst || need > worst.need)) worst = { need, nx: n.nx, nz: n.nz, road };
  }
  return worst;
}

/** The part of `ring` on the side of the line a→b where `keep` (+1 left, −1 right) is, `off` m or more from it. */
function clip(ring: Point[], a: Point, b: Point, keep: number, off: number): Point[] {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const signed = (p: Point) => (keep * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x))) / l - off;
  const out: Point[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length];
    const sp = signed(p),
      sq = signed(q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
    }
  }
  return out;
}

/**
 * `ring` clear of every road in `roads`: as it is if it already is; moved straight back from a
 * road it juts onto until it's `roadClearance.margin` m clear; or, for a road that runs through it,
 * split into the parts either side of the road, each kept if it's bigger than `roadClearance.least`.
 */
export function clearOfRoads(ring: Point[], roads: readonly RoadStretch[]): Point[][] {
  const { margin, least, tries } = roadClearance;
  let pieces = [ring];
  for (let pass = 0; pass < tries; pass++) {
    let changed = false;
    const next: Point[][] = [];
    for (const piece of pieces) {
      const through = roads.find((r) => runsThrough(piece, r));
      if (through) {
        changed = true;
        for (const keep of [1, -1]) {
          const part = clip(piece, through.a, through.b, keep, through.half + margin);
          if (part.length >= 3 && area(part) > least) next.push(part);
        }
        continue;
      }
      const worst = deepest(piece, roads);
      if (!worst) {
        next.push(piece);
        continue;
      }
      changed = true;
      const { need, nx, nz, road } = worst;
      const moved = piece.map((p) => ({ x: p.x + nx * need, z: p.z + nz * need }));
      // Moved back, unless that only puts it on another road (two meeting at a corner): then the
      // part on this one is cut off instead.
      if (!deepest(moved, roads) && !roads.some((r) => runsThrough(moved, r))) next.push(moved);
      else {
        const c = piece.reduce((t, p) => ({ x: t.x + p.x / piece.length, z: t.z + p.z / piece.length }), { x: 0, z: 0 });
        const keep = Math.sign((road.b.x - road.a.x) * (c.z - road.a.z) - (road.b.z - road.a.z) * (c.x - road.a.x)) || 1;
        const part = clip(piece, road.a, road.b, keep, road.half + margin);
        if (part.length >= 3 && area(part) > least) next.push(part);
      }
    }
    pieces = next;
    if (!changed) break;
  }
  return pieces;
}
