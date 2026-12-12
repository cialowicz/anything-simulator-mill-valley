// Bridge decks (specs/03-mill-valley-map.md#bridge-decks): how wide each deck is (sidewalks on
// street bridges, shoulders on long high viaducts) and the solid railings along its edges.
// Physics, the drawn deck and the people walking across all read this, so they agree.
import type { Contact } from '../physics/world';
import { Kind, type Edge, type Point } from './map';

export const bridgeRules = {
  /** Sidewalk each side of a street bridge's road, and the curb it stands on. */
  sidewalk: 2,
  curb: 0.15,
  /** Paved shoulder each side of a viaduct's lanes. */
  shoulder: 2,
  /** A street bridge at least this long (all its joined pieces) and this high somewhere is a viaduct. */
  viaduct: { length: 100, height: 15 },
  /** Railings: height over the deck and thickness (standing outside the deck's edge); solid from `below` under the deck. */
  rail: { road: { top: 1, thick: 0.25 }, trail: { top: 1.1, thick: 0.12 }, below: 0.6 },
};

/** Street kinds whose bridges carry sidewalks. */
const sidewalked = (kind: Kind) => kind >= Kind.Primary && kind <= Kind.Service;
/** Street kinds whose long, high bridges get shoulders. */
const shouldered = (kind: Kind) => kind >= Kind.Primary && kind <= Kind.Residential;

type DeckWidth = Pick<Edge, 'width' | 'shoulder' | 'sidewalk'>;

/** From the deck's center line to the inside of its railing. */
export function deckHalf(e: DeckWidth) {
  return e.width / 2 + (e.shoulder ?? 0) + (e.sidewalk ?? 0);
}

/** From the center line to the middle of the sidewalk, where people walk; null with none. */
export function sidewalkOffset(e: DeckWidth): number | null {
  return e.sidewalk ? e.width / 2 + (e.shoulder ?? 0) + e.sidewalk / 2 : null;
}

/** Height of the deck's surface `across` meters from its center line, over the deck at the road: the curb's on the sidewalk. */
export function curbAt(e: DeckWidth, across: number) {
  return e.sidewalk && Math.abs(across) > e.width / 2 + (e.shoulder ?? 0) ? bridgeRules.curb : 0;
}

/** (x, z), or the nearest point at least `margin` inside the deck's railings. */
export function insideDeck(e: Edge, x: number, z: number, margin: number): Point {
  let best = { d: Infinity, x, z };
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1],
      b = e.points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const qx = a.x + dx * t,
      qz = a.z + dz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best.d) best = { d, x: qx, z: qz };
  }
  const limit = deckHalf(e) - margin;
  if (best.d <= limit) return { x, z };
  return { x: best.x + ((x - best.x) / best.d) * limit, z: best.z + ((z - best.z) / best.d) * limit };
}

/** The deck's height `along` meters from its `a` end. */
export function deckHeight(edge: Edge, along: number) {
  let i = 1;
  while (i < edge.lengths.length - 1 && edge.lengths[i] < along) i++;
  const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (along - edge.lengths[i - 1]) / span));
  return edge.deck![i - 1] + (edge.deck![i] - edge.deck![i - 1]) * t;
}

function edgesAtNodes(edges: Edge[]) {
  const at = new Map<number, Edge[]>();
  for (const e of edges)
    for (const n of e.a === e.b ? [e.a] : [e.a, e.b]) {
      let list = at.get(n);
      if (!list) at.set(n, (list = []));
      list.push(e);
    }
  return at;
}

/**
 * Sets each deck's sidewalks and shoulders: sidewalks on street bridges, shoulders on street
 * bridges that are long and high (counting every deck piece joined to them).
 */
export function fitDecks(edges: Edge[], heightAt: (x: number, z: number) => number) {
  const at = edgesAtNodes(edges);
  const seen = new Set<Edge>();
  for (const start of edges) {
    if (!start.deck || seen.has(start)) continue;
    const bridge = [start];
    seen.add(start);
    for (let k = 0; k < bridge.length; k++)
      for (const n of [bridge[k].a, bridge[k].b])
        for (const o of at.get(n) ?? [])
          if (o.deck && !seen.has(o)) {
            seen.add(o);
            bridge.push(o);
          }
    let length = 0,
      high = 0;
    for (const e of bridge) {
      length += e.length;
      e.points.forEach((p, i) => (high = Math.max(high, e.deck![i] - Math.max(heightAt(p.x, p.z), 0))));
    }
    const viaduct = length >= bridgeRules.viaduct.length && high >= bridgeRules.viaduct.height;
    for (const e of bridge) {
      if (sidewalked(e.kind)) e.sidewalk = bridgeRules.sidewalk;
      if (viaduct && shouldered(e.kind)) e.shoulder = bridgeRules.shoulder;
    }
  }
}

/**
 * One straight length of railing: its center line from a to b (the deck's height at each end),
 * the way out from the deck, and its make. Solid `half` either side of the line.
 */
export interface Rail {
  edge: Edge;
  /** Meters along the edge beside a and b, for drawing it with the pieces of the road it's beside. */
  alongA: number;
  alongB: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ya: number;
  yb: number;
  /** Unit, pointing away from the deck. */
  nx: number;
  nz: number;
  top: number;
  half: number;
  rustic: boolean;
}

const rustic = (e: Edge) => e.unpaved || e.kind >= Kind.Track;
const railOf = (e: Edge) => (rustic(e) ? bridgeRules.rail.trail : bridgeRules.rail.road);

/** The unit way along `e` leaving `node`. */
function leaving(e: Edge, node: number): Point {
  const pts = e.a === node ? e.points : [...e.points].reverse();
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[0].x,
      dz = pts[i].z - pts[0].z;
    const l = Math.hypot(dx, dz);
    if (l > 1e-6) return { x: dx / l, z: dz / l };
  }
  return { x: 1, z: 0 };
}

/** Right of travel along `d`. */
const right = (d: Point) => ({ x: -d.z, z: d.x });

/** The offset to a parallel line 1 m to the right at a corner from way `d1` into way `d2`. */
function miter(d1: Point, d2: Point): Point {
  const r1 = right(d1),
    r2 = right(d2);
  const mx = r1.x + r2.x,
    mz = r1.z + r2.z;
  const l = Math.hypot(mx, mz);
  if (l < 1e-6) return r1;
  const k = 1 / Math.max(0.35, (mx * r1.x + mz * r1.z) / l);
  return { x: (mx / l) * k, z: (mz / l) * k };
}

/** The other deck piece a bridge runs straight on into at `node`, if that's all that meets there. */
function continuation(e: Edge, node: number, at: Map<number, Edge[]>) {
  const list = at.get(node) ?? [];
  if (list.length !== 2) return null;
  const other = list[0] === e ? list[1] : list[0];
  return other !== e && other.deck ? other : null;
}

/** Half the surface of a road or deck. */
const surfaceHalf = (e: Edge) => (e.deck ? deckHalf(e) : e.width / 2);

function distanceToEdge(e: Edge, x: number, z: number) {
  let best = Infinity;
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1],
      b = e.points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}

/** The nearest point of a deck's center line to (x, z): how far, and the deck's height there. */
function nearestOnDeck(e: Edge, i: number, x: number, z: number) {
  const a = e.points[i - 1],
    b = e.points[i];
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return { d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t), y: e.deck![i - 1] + (e.deck![i] - e.deck![i - 1]) * t };
}

/**
 * Every bridge's railings: along both edges of each deck piece, mitered round its bends and
 * where it runs on into the next piece (with a cross wall where their widths differ), open at
 * the bridge's ends and wherever another road or path at a junction runs onto the deck. Nor
 * does one stand on another deck at about its height (a sidewalk mapped as a footbridge of
 * its own beside the road's, or two carriageways' decks side by side): there the decks join.
 */
export function bridgeRails(edges: Edge[]): Rail[] {
  const at = edgesAtNodes(edges);
  const rails: Rail[] = [];
  for (const e of edges) if (e.deck && e.points.length >= 2) rails.push(...edgeRails(e, at));
  // Deck pieces by 40 m cell.
  const size = 40;
  const cells = new Map<string, { e: Edge; i: number }[]>();
  for (const e of edges) {
    if (!e.deck) continue;
    const r = deckHalf(e) + 1;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      for (let cx = Math.floor((Math.min(a.x, b.x) - r) / size); cx <= Math.floor((Math.max(a.x, b.x) + r) / size); cx++)
        for (let cz = Math.floor((Math.min(a.z, b.z) - r) / size); cz <= Math.floor((Math.max(a.z, b.z) + r) / size); cz++) {
          const k = `${cx},${cz}`;
          let list = cells.get(k);
          if (!list) cells.set(k, (list = []));
          list.push({ e, i });
        }
    }
  }
  const partners = (e: Edge) => [continuation(e, e.a, at), continuation(e, e.b, at)];
  return rails.flatMap((r) => {
    const own = [r.edge, ...partners(r.edge)];
    const mx = (r.ax + r.bx) / 2,
      mz = (r.az + r.bz) / 2,
      my = (r.ya + r.yb) / 2;
    const reach = Math.hypot(r.bx - r.ax, r.bz - r.az) / 2;
    const near = new Set<{ e: Edge; i: number }>();
    for (let cx = Math.floor((Math.min(r.ax, r.bx) - 1) / size); cx <= Math.floor((Math.max(r.ax, r.bx) + 1) / size); cx++)
      for (let cz = Math.floor((Math.min(r.az, r.bz) - 1) / size); cz <= Math.floor((Math.max(r.az, r.bz) + 1) / size); cz++)
        for (const s of cells.get(`${cx},${cz}`) ?? []) {
          if (own.includes(s.e)) continue;
          const hit = nearestOnDeck(s.e, s.i, mx, mz);
          if (hit.d < deckHalf(s.e) + reach && Math.abs(hit.y - my) < 3) near.add(s);
        }
    if (!near.size) return [r];
    const covered = (x: number, z: number) => {
      const y = r.ya; // within a few meters along, the railing's height hardly changes
      for (const s of near) {
        const hit = nearestOnDeck(s.e, s.i, x, z);
        if (hit.d < deckHalf(s.e) - 0.05 && Math.abs(hit.y - y) < 1.5) return true;
      }
      return false;
    };
    return clip(r, covered);
  });
}

function edgeRails(e: Edge, at: Map<number, Edge[]>): Rail[] {
  const kind = railOf(e);
  const half = kind.thick / 2;
  const R = deckHalf(e) + half;
  // The edge's own points (none doubled), and how far along each is.
  const pts: Point[] = [],
    runs: number[] = [];
  e.points.forEach((p, i) => {
    if (i && Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) < 1e-6) return;
    pts.push(p);
    runs.push(e.lengths[i]);
  });
  if (pts.length < 2) return [];
  const dirs: Point[] = [];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x,
      dz = pts[i].z - pts[i - 1].z;
    const l = Math.hypot(dx, dz);
    dirs.push({ x: dx / l, z: dz / l });
  }
  const n = pts.length;
  const startOn = continuation(e, e.a, at),
    endOn = continuation(e, e.b, at);
  const offsets = pts.map((_, i) => {
    if (i > 0 && i < n - 1) return miter(dirs[i - 1], dirs[i]);
    if (i === 0) {
      if (!startOn) return right(dirs[0]);
      const o = leaving(startOn, e.a);
      return miter({ x: -o.x, z: -o.z }, dirs[0]);
    }
    if (!endOn) return right(dirs[n - 2]);
    return miter(dirs[n - 2], leaving(endOn, e.b));
  });
  const out: Rail[] = [];
  const height = (along: number) => deckHeight(e, along);
  for (const side of [-1, 1]) {
    for (let i = 1; i < n; i++) {
      const r = right(dirs[i - 1]);
      out.push({
        edge: e,
        alongA: runs[i - 1],
        alongB: runs[i],
        ax: pts[i - 1].x + offsets[i - 1].x * R * side,
        az: pts[i - 1].z + offsets[i - 1].z * R * side,
        bx: pts[i].x + offsets[i].x * R * side,
        bz: pts[i].z + offsets[i].z * R * side,
        ya: height(runs[i - 1]),
        yb: height(runs[i]),
        nx: r.x * side,
        nz: r.z * side,
        top: kind.top,
        half,
        rustic: rustic(e),
      });
    }
    // A cross wall to the next piece where it's narrower or wider (drawn once, by the lower index).
    for (const [other, i] of [
      [startOn, 0],
      [endOn, n - 1],
    ] as const) {
      if (!other || other.index < e.index) continue;
      const otherHalf = railOf(other).thick / 2;
      const R2 = deckHalf(other) + otherHalf;
      if (Math.abs(R2 - R) < 0.01) continue;
      const p = pts[i],
        o = offsets[i];
      const y = height(runs[i]);
      const along = runs[i];
      const dir = i === 0 ? dirs[0] : dirs[n - 2];
      // The wall faces back along the narrower piece.
      const toward = (R2 > R ? 1 : -1) * (i === 0 ? -1 : 1);
      out.push({
        edge: e,
        alongA: along,
        alongB: along,
        ax: p.x + o.x * R * side,
        az: p.z + o.z * R * side,
        bx: p.x + o.x * R2 * side,
        bz: p.z + o.z * R2 * side,
        ya: y,
        yb: y,
        nx: dir.x * toward,
        nz: dir.z * toward,
        top: Math.max(kind.top, railOf(other).top),
        half: Math.max(half, otherHalf),
        rustic: rustic(e) && rustic(other),
      });
    }
  }
  // Open where another road or path at a junction at either end runs onto the deck, also where the
  // bridge runs on (the Dipsea Trail crosses Muir Woods Road at such a joint).
  let clipped = out;
  for (const [node, on] of [
    [e.a, startOn],
    [e.b, endOn],
  ] as const) {
    const others = (at.get(node) ?? []).filter((o) => o !== e && o !== on);
    if (!others.length) continue;
    // A path in short pieces goes on past the railing as another: open for that too.
    for (const o of [...others]) {
      if (o.deck || o.length > R + 1) continue;
      for (const next of at.get(o.a === node ? o.b : o.a) ?? []) if (next !== e && next !== on && !next.deck && !others.includes(next)) others.push(next);
    }
    const c = (node === e.a ? e.points[0] : e.points[e.points.length - 1]) as Point;
    const reach = R + Math.max(...others.map(surfaceHalf)) + 2;
    const covered = (x: number, z: number) => others.some((o) => distanceToEdge(o, x, z) < surfaceHalf(o) - 0.05);
    clipped = clipped.flatMap((r) => (Math.min(Math.hypot(r.ax - c.x, r.az - c.z), Math.hypot(r.bx - c.x, r.bz - c.z)) > reach + Math.hypot(r.bx - r.ax, r.bz - r.az) ? [r] : clip(r, covered)));
  }
  return clipped;
}

/** The parts of a railing not `covered`, cut 10 cm at a time. */
function clip(r: Rail, covered: (x: number, z: number) => boolean): Rail[] {
  const length = Math.hypot(r.bx - r.ax, r.bz - r.az);
  const steps = Math.max(1, Math.ceil(length / 0.1));
  const keep: Rail[] = [];
  let from = -1;
  const piece = (k0: number, k1: number): Rail => {
    const t0 = k0 / steps,
      t1 = k1 / steps;
    return {
      ...r,
      ax: r.ax + (r.bx - r.ax) * t0,
      az: r.az + (r.bz - r.az) * t0,
      bx: r.ax + (r.bx - r.ax) * t1,
      bz: r.az + (r.bz - r.az) * t1,
      ya: r.ya + (r.yb - r.ya) * t0,
      yb: r.ya + (r.yb - r.ya) * t1,
      alongA: r.alongA + (r.alongB - r.alongA) * t0,
      alongB: r.alongA + (r.alongB - r.alongA) * t1,
    };
  };
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) / steps;
    const open = covered(r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t);
    if (!open && from < 0) from = k;
    if (open && from >= 0) {
      keep.push(piece(from, k));
      from = -1;
    }
  }
  if (from >= 0) keep.push(from === 0 ? r : piece(from, steps));
  return keep;
}

/** Push-out for an upright cylinder (`radius` round, from `y0` up to `y1`) against a railing, or null when clear. */
export function railContact(r: Rail, x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
  const dx = r.bx - r.ax,
    dz = r.bz - r.az;
  const t = Math.max(0, Math.min(1, ((x - r.ax) * dx + (z - r.az) * dz) / (dx * dx + dz * dz || 1)));
  const qx = r.ax + dx * t,
    qz = r.az + dz * t;
  const d = Math.hypot(x - qx, z - qz);
  const reach = radius + r.half;
  if (d >= reach) return null;
  const y = r.ya + (r.yb - r.ya) * t;
  if (y0 >= y + r.top || y1 <= y - bridgeRules.rail.below) return null;
  // Dead on the line: back onto the deck.
  if (d < 1e-6) return { nx: -r.nx, nz: -r.nz, depth: reach };
  return { nx: (x - qx) / d, nz: (z - qz) / d, depth: reach - d };
}
