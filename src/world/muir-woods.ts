// Muir Woods (specs/55-muir-woods.md#the-place): the entrance arch, the ranger's kiosk, the tree
// slice, the boardwalk through the grove, a hollow giant you can walk into, fallen logs and the
// ferns. Everything is worked out from the map when it loads (no map build): where the main
// trail runs, which redwood is hollow, where the logs lie. The meshes are in muir-woods-mesh.ts.
import { V3 } from '../physics/math';
import { boxCollider, placeColliders, type GroundHit, type Obstacle } from '../physics/world';
import { Kind, type Edge, type MillValley, type Point } from './map';

export const muirWoodsRules = {
  /** The map's points for the grove and the tree slice. */
  grovePoi: 'Founders Grove',
  slicePoi: 'Redwood Tree Slice',
  /** The arch stands on the main trail where it passes nearest here, between the visitor center and Bridge 1. */
  archNear: { x: -2182, z: 1510 },
  /** The plaza's middle, this far back along the trail from the arch, and its reach. */
  plazaBack: 14,
  plazaRadius: 13,
  /** Post to post (centers), the posts' radius, the stone plinths' side and height, and the beam's height, m. */
  arch: { span: 5, post: 0.26, plinth: 1.0, plinthHeight: 1.0, height: 4.6 },
  /** The kiosk: width along the trail, depth, wall height and how far it stands off the trail. */
  kiosk: { w: 2.6, d: 2.0, wall: 2.4, aside: 7 },
  /** The slice: its radius, its frame's width, depth and height, and how far it stands off the boardwalk. */
  slice: { radius: 1.2, frame: 3.0, depth: 0.7, height: 3.1, off: 3.2 },
  /** The boardwalk's width, its surface over the ground, and how near the creek it gets a railing. */
  boardwalk: { width: 3, raise: 0.2, rail: 6 },
  /** The hollow redwood: within `reach` of the grove, at least `minHeight` tall; its room's radius and its opening. */
  hollow: { reach: 150, minHeight: 45, room: 1.1, door: 1.1, doorHeight: 2.6 },
  /** Fallen logs: how many, how far from the grove, their lengths and radii. */
  logs: { count: 20, within: 300, length: [6, 20] as const, radius: [0.35, 0.7] as const },
  /** Ferns grow within this of the grove, on cells this big. */
  ferns: { radius: 400, cell: 2.5 },
  /** The location panel says Muir Woods within this of the grove. */
  name: 700,
  /** No monsters within this circle: the middle of the Canopy Line (specs/55-muir-woods.md#the-place). */
  safe: { x: -2250, z: 950, radius: 600 },
};

/** Forward is (−sin yaw, −cos yaw), as for everything placed in the world. */
export type Spot = Point & { yaw: number; y: number };

export interface FallenLog {
  a: Point;
  b: Point;
  /** The log's center line's height at each end. */
  ya: number;
  yb: number;
  radius: number;
}

export interface HollowTree extends Point {
  /** The ground at its foot, and the room's plank floor. */
  y: number;
  floor: number;
  /** The opening faces this way (toward the boardwalk). */
  yaw: number;
  /** The trunk's radius outside, and the room's inside. */
  outer: number;
  room: number;
  height: number;
  /** The scanned crown's radius. */
  crown: number;
}

type Segment = { a: Point; b: Point; half: number };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Distance from (x, z) to the segment a–b, and how far along it (0–1). */
function onSegment(x: number, z: number, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return { d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t), t };
}

/** Segments bucketed by 16 m square, for quick lookups near a point. */
class SegmentGrid {
  private readonly cells = new Map<number, Segment[]>();
  private static readonly size = 16;
  add(s: Segment) {
    const n = SegmentGrid.size;
    const r = s.half + 2;
    for (let cx = Math.floor((Math.min(s.a.x, s.b.x) - r) / n); cx <= Math.floor((Math.max(s.a.x, s.b.x) + r) / n); cx++)
      for (let cz = Math.floor((Math.min(s.a.z, s.b.z) - r) / n); cz <= Math.floor((Math.max(s.a.z, s.b.z) + r) / n); cz++) {
        const key = (cx + 32768) * 65536 + (cz + 32768);
        const list = this.cells.get(key);
        if (list) list.push(s);
        else this.cells.set(key, [s]);
      }
  }
  /** The nearest segment's edge: distance from (x, z) less the segment's half-width (negative inside). */
  clearance(x: number, z: number) {
    const n = SegmentGrid.size;
    const list = this.cells.get((Math.floor(x / n) + 32768) * 65536 + (Math.floor(z / n) + 32768));
    let best = Infinity;
    if (list) for (const s of list) best = Math.min(best, onSegment(x, z, s.a, s.b).d - s.half);
    return best;
  }
}

/** Repeatable 0–1 value for an integer pair and a salt. */
function hash(a: number, b: number, salt: number) {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise, 0–1, with features about `size` m across. */
function noise(x: number, z: number, size: number, salt: number) {
  const fx = x / size,
    fz = z / size;
  const ix = Math.floor(fx),
    iz = Math.floor(fz);
  const sx = fx - ix,
    sz = fz - iz;
  const ux = sx * sx * (3 - 2 * sx),
    uz = sz * sz * (3 - 2 * sz);
  const v00 = hash(ix, iz, salt),
    v10 = hash(ix + 1, iz, salt),
    v01 = hash(ix, iz + 1, salt),
    v11 = hash(ix + 1, iz + 1, salt);
  return (v00 * (1 - ux) + v10 * ux) * (1 - uz) + (v01 * (1 - ux) + v11 * ux) * uz;
}

/** The shortest way over the trails from `from` (node ids with starting distances), as distance and the edge each node was reached by. */
function shortest(edges: Edge[], from: Map<number, number>) {
  const out = new Map<number, Edge[]>();
  for (const e of edges) {
    for (const n of [e.a, e.b]) {
      const list = out.get(n);
      if (list) list.push(e);
      else out.set(n, [e]);
    }
  }
  const distance = new Map(from);
  const via = new Map<number, Edge>();
  const open = new Set(from.keys());
  while (open.size) {
    let node = -1,
      best = Infinity;
    for (const n of open) if (distance.get(n)! < best) (best = distance.get(n)!), (node = n);
    open.delete(node);
    for (const e of out.get(node) ?? []) {
      const next = e.a === node ? e.b : e.a;
      const d = best + e.length;
      if (d < (distance.get(next) ?? Infinity)) {
        distance.set(next, d);
        via.set(next, e);
        open.add(next);
      }
    }
  }
  return { distance, via };
}

/** The points from node `to` back along `via` to where the search began, in order from there to `to`. */
function walkBack(via: Map<number, Edge>, to: number): Point[] {
  const pieces: Point[][] = [];
  let node = to;
  for (let guard = 0; via.has(node) && guard < 500; guard++) {
    const e = via.get(node)!;
    pieces.unshift(e.b === node ? e.points : [...e.points].reverse());
    node = e.a === node ? e.b : e.a;
  }
  return join(pieces);
}

/** Polylines end to end, dropping each one's first point where it repeats the last. */
function join(pieces: Point[][]): Point[] {
  const out: Point[] = [];
  for (const p of pieces) for (const q of p) if (!out.length || dist(out[out.length - 1], q) > 0.05) out.push({ x: q.x, z: q.z });
  return out;
}

export class MuirWoods {
  readonly grove: Point;
  readonly plaza: Point & { radius: number };
  readonly arch: Spot;
  readonly kiosk: Spot;
  /** Ranger Ash, beside the kiosk's window, looking out over the plaza. */
  readonly ash: Spot;
  readonly slice: Spot;
  /** The boardwalk's center line, from the arch to Bridge 2. */
  readonly boardwalk: Point[];
  readonly hollow: HollowTree;
  readonly logs: FallenLog[];
  /** The box everything here lies within, for a quick miss. */
  private readonly box: { minX: number; maxX: number; minZ: number; maxZ: number };
  private readonly walk = new SegmentGrid();
  private readonly trails = new SegmentGrid();
  private readonly creeks = new SegmentGrid();
  /** The scanned trees round the grove, by index. */
  private readonly local: number[] = [];

  constructor(
    private readonly world: MillValley,
    grove: Point,
    slicePoi: Point,
  ) {
    const r = muirWoodsRules;
    const height = (x: number, z: number) => world.terrain.heightAt(x, z);
    this.grove = { x: grove.x, z: grove.z };
    const near = (p: Point, reach: number) => dist(p, grove) < reach;

    // Trails and creeks round about, for keeping ferns and logs off them.
    const reach = r.ferns.radius + 120;
    const trailEdges = world.edges.filter((e) => e.kind >= Kind.Service && e.kind <= Kind.Footway && e.points.some((p) => near(p, reach)));
    for (const e of trailEdges) for (let i = 1; i < e.points.length; i++) this.trails.add({ a: e.points[i - 1], b: e.points[i], half: e.width / 2 });
    for (const s of world.streams) if (s.some((p) => near(p, reach))) for (let i = 1; i < s.length; i++) this.creeks.add({ a: s[i - 1], b: s[i], half: 0 });
    const trees = world.trees;
    if (trees) for (let i = 0; i < trees.count; i++) if (Math.abs(trees.x[i] - grove.x) < reach && Math.abs(trees.z[i] - grove.z) < reach) this.local.push(i);

    // The arch: on the footway nearest `archNear`, facing along it toward the grove.
    const footways = trailEdges.filter((e) => e.kind === Kind.Footway || e.kind === Kind.Path);
    let entry = { e: footways[0], i: 1, d: Infinity, t: 0 };
    for (const e of footways)
      for (let i = 1; i < e.points.length; i++) {
        const hit = onSegment(r.archNear.x, r.archNear.z, e.points[i - 1], e.points[i]);
        if (hit.d < entry.d) entry = { e, i, d: hit.d, t: hit.t };
      }
    const { e: inEdge, i: inSeg, t: inT } = entry;
    const pa = inEdge.points[inSeg - 1],
      pb = inEdge.points[inSeg];
    const archAt = { x: pa.x + (pb.x - pa.x) * inT, z: pa.z + (pb.z - pa.z) * inT };
    // Into the grove is toward whichever end of that edge is nearer the grove.
    const towardEnd = dist(inEdge.points[inEdge.points.length - 1], grove) < dist(inEdge.points[0], grove);
    const firstLeg = towardEnd ? [archAt, ...inEdge.points.slice(inSeg)] : [archAt, ...inEdge.points.slice(0, inSeg).reverse()];
    const junction = towardEnd ? inEdge.b : inEdge.a;
    const dir = { x: (towardEnd ? pb.x - pa.x : pa.x - pb.x) / Math.max(0.01, dist(pa, pb)), z: (towardEnd ? pb.z - pa.z : pa.z - pb.z) / Math.max(0.01, dist(pa, pb)) };
    this.arch = { ...archAt, y: height(archAt.x, archAt.z), yaw: Math.atan2(-dir.x, -dir.z) };

    // The plaza, back along the trail from the arch; the kiosk off its side, on the flatter side.
    const back = { x: archAt.x - dir.x * r.plazaBack, z: archAt.z - dir.z * r.plazaBack };
    this.plaza = { ...back, radius: r.plazaRadius };
    const side = { x: -dir.z, z: dir.x };
    const kioskAt = [1, -1]
      .map((s) => ({ x: back.x + side.x * s * r.kiosk.aside, z: back.z + side.z * s * r.kiosk.aside, s }))
      .sort((a, b) => Math.abs(height(a.x, a.z) - height(back.x, back.z)) - Math.abs(height(b.x, b.z) - height(back.x, back.z)))[0];
    // Its window looks out across the plaza.
    this.kiosk = { x: kioskAt.x, z: kioskAt.z, y: height(kioskAt.x, kioskAt.z), yaw: Math.atan2(kioskAt.x - back.x, kioskAt.z - back.z) };
    const out = { x: -Math.sin(this.kiosk.yaw), z: -Math.cos(this.kiosk.yaw) };
    // A step out from the window, and a little toward the arch.
    const toArch = Math.sign(dir.x * -out.z + dir.z * out.x) || 1;
    const ashAt = { x: kioskAt.x + out.x * (r.kiosk.d / 2 + 1.1) - out.z * toArch * 0.6, z: kioskAt.z + out.z * (r.kiosk.d / 2 + 1.1) + out.x * toArch * 0.6 };
    this.ash = { ...ashAt, y: height(ashAt.x, ashAt.z), yaw: this.kiosk.yaw };

    // The boardwalk: from the arch to the junction, then by the trail past the grove to Bridge 2.
    const trailsOnly = footways.filter((e) => !e.name.startsWith('Bridge 1'));
    const bridge2 = world.edges.find((e) => e.name === 'Bridge 2' && e.points.some((p) => near(p, 500)));
    const fromArch = shortest(trailsOnly, new Map([[junction, 0]]));
    const ends = bridge2 ? new Map([bridge2.a, bridge2.b].map((n) => [n, 0])) : new Map<number, number>();
    const fromBridge = shortest(
      trailsOnly.filter((e) => e !== bridge2),
      ends,
    );
    // Through the trail that passes nearest the grove.
    let via: { e: Edge; first: number; second: number; cost: number } | null = null;
    for (const e of trailsOnly) {
      if (e === bridge2 || Math.min(...e.points.map((p) => dist(p, grove))) > 20) continue;
      for (const [first, second] of [
        [e.a, e.b],
        [e.b, e.a],
      ]) {
        const cost = (fromArch.distance.get(first) ?? Infinity) + e.length + (fromBridge.distance.get(second) ?? Infinity);
        if (cost < (via?.cost ?? Infinity)) via = { e, first, second, cost };
      }
    }
    const pieces: Point[][] = [firstLeg];
    if (via) {
      pieces.push(walkBack(fromArch.via, via.first));
      pieces.push(via.e.a === via.first ? via.e.points : [...via.e.points].reverse());
      pieces.push(walkBack(fromBridge.via, via.second).reverse());
    }
    this.boardwalk = join(pieces);
    const halfWalk = r.boardwalk.width / 2;
    for (let i = 1; i < this.boardwalk.length; i++) this.walk.add({ a: this.boardwalk[i - 1], b: this.boardwalk[i], half: halfWalk });

    // The tree slice: at its point, stood off the boardwalk, facing it.
    const nearestOnWalk = (x: number, z: number) => {
      let best = { d: Infinity, p: this.boardwalk[0], i: 1 };
      for (let i = 1; i < this.boardwalk.length; i++) {
        const a = this.boardwalk[i - 1],
          b = this.boardwalk[i];
        const hit = onSegment(x, z, a, b);
        if (hit.d < best.d) best = { d: hit.d, p: { x: a.x + (b.x - a.x) * hit.t, z: a.z + (b.z - a.z) * hit.t }, i };
      }
      return best;
    };
    const s0 = nearestOnWalk(slicePoi.x, slicePoi.z);
    let ux = slicePoi.x - s0.p.x,
      uz = slicePoi.z - s0.p.z;
    if (Math.hypot(ux, uz) < 0.5) {
      // On the boardwalk itself: square to it, away from the creek.
      const a = this.boardwalk[s0.i - 1],
        b = this.boardwalk[s0.i];
      ux = -(b.z - a.z);
      uz = b.x - a.x;
      if (this.creeks.clearance(s0.p.x + ux, s0.p.z + uz) < this.creeks.clearance(s0.p.x - ux, s0.p.z - uz)) (ux = -ux), (uz = -uz);
    }
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const sliceAt = { x: s0.p.x + ux * r.slice.off, z: s0.p.z + uz * r.slice.off };
    // Its face, the model's −z, looks back at the boardwalk.
    this.slice = { ...sliceAt, y: height(sliceAt.x, sliceAt.z), yaw: Math.atan2(ux, uz) };

    // The hollow giant: the tallest redwood near the grove standing a few steps off the boardwalk, alone.
    this.hollow = this.findHollow(nearestOnWalk) ?? { x: grove.x, z: grove.z, y: height(grove.x, grove.z), floor: height(grove.x, grove.z), yaw: 0, outer: 0, room: 0, height: 0, crown: 0 };

    this.logs = this.layLogs();
    const all = [...this.boardwalk, archAt, back, this.hollow, ...this.logs.flatMap((l) => [l.a, l.b])];
    const pad = r.ferns.radius + 10;
    this.box = {
      minX: Math.min(grove.x - pad, ...all.map((p) => p.x - 10)),
      maxX: Math.max(grove.x + pad, ...all.map((p) => p.x + 10)),
      minZ: Math.min(grove.z - pad, ...all.map((p) => p.z - 10)),
      maxZ: Math.max(grove.z + pad, ...all.map((p) => p.z + 10)),
    };
  }

  private findHollow(nearestOnWalk: (x: number, z: number) => { d: number; p: Point }): HollowTree | null {
    const s = this.world.trees;
    if (!s) return null;
    const r = muirWoodsRules.hollow;
    const redwood = s.kinds.indexOf('redwood');
    let best: HollowTree | null = null;
    for (const i of this.local) {
      if (s.kind[i] !== redwood || s.h[i] < r.minHeight || (best && s.h[i] <= best.height)) continue;
      const x = s.x[i],
        z = s.z[i];
      if (Math.hypot(x - this.grove.x, z - this.grove.z) > r.reach) continue;
      const outer = Math.max(2.4, Math.min(3.4, s.h[i] * 0.05));
      const w = nearestOnWalk(x, z);
      if (w.d < outer + muirWoodsRules.boardwalk.width / 2 + 1 || w.d > outer + 6) continue;
      // Alone: no other tree's trunk within reach of its walls.
      let crowded = false;
      for (const j of this.local) {
        if (crowded) break;
        if (j === i || Math.abs(s.x[j] - x) > outer + 8 || Math.abs(s.z[j] - z) > outer + 8) continue;
        const d = Math.hypot(s.x[j] - x, s.z[j] - z);
        if (d < outer + 1.5 + Math.min(4, s.h[j] * 0.06)) crowded = true;
      }
      if (crowded) continue;
      const n = this.world.terrain.normalAt(x, z);
      if (n.y < Math.cos((15 * Math.PI) / 180)) continue;
      if (this.creeks.clearance(x, z) < outer + 2 || this.trails.clearance(x, z) < outer + 0.5) continue;
      const y = this.world.terrain.heightAt(x, z);
      const yaw = Math.atan2(-(w.p.x - x), -(w.p.z - z));
      // The floor is level with the ground in the doorway.
      const sill = this.world.terrain.heightAt(x - Math.sin(yaw) * r.room, z - Math.cos(yaw) * r.room);
      best = { x, z, y, floor: sill + 0.06, yaw, outer, room: r.room, height: s.h[i], crown: s.crown[i] };
    }
    return best;
  }

  /** About 20 fallen logs round the grove, along the slope, off the trails and clear of the trunks and each other. */
  private layLogs(): FallenLog[] {
    const r = muirWoodsRules.logs;
    const s = this.world.trees;
    const t = this.world.terrain;
    const logs: FallenLog[] = [];
    for (let k = 0; k < 4000 && logs.length < r.count; k++) {
      const a = hash(k, 1, 11) * Math.PI * 2,
        d = Math.sqrt(hash(k, 2, 11)) * r.within;
      const mx = this.grove.x + Math.cos(a) * d,
        mz = this.grove.z + Math.sin(a) * d;
      const n = t.normalAt(mx, mz);
      if (n.y < Math.cos((30 * Math.PI) / 180)) continue;
      // Along the slope's contour, give or take 25°.
      const across = Math.atan2(n.x, n.z) + Math.PI / 2 + (hash(k, 3, 11) - 0.5) * 0.9;
      const length = r.length[0] + hash(k, 4, 11) * (r.length[1] - r.length[0]);
      const radius = r.radius[0] + ((length - r.length[0]) / (r.length[1] - r.length[0])) * (r.radius[1] - r.radius[0]) * (0.7 + hash(k, 5, 11) * 0.3);
      const ux = Math.cos(across),
        uz = Math.sin(across);
      const A = { x: mx - (ux * length) / 2, z: mz - (uz * length) / 2 },
        B = { x: mx + (ux * length) / 2, z: mz + (uz * length) / 2 };
      const ya = t.heightAt(A.x, A.z) + radius * 0.75,
        yb = t.heightAt(B.x, B.z) + radius * 0.75;
      if (Math.abs(ya - yb) > 1.2) continue;
      let ok = true;
      for (let q = 0; q <= Math.ceil(length) && ok; q++) {
        const f = q / Math.ceil(length);
        const x = A.x + (B.x - A.x) * f,
          z = A.z + (B.z - A.z) * f;
        const ground = t.heightAt(x, z),
          center = ya + (yb - ya) * f;
        if (center - radius > ground + 0.3 || center < ground + 0.1) ok = false;
        else if (this.trails.clearance(x, z) < 3.5 || this.walk.clearance(x, z) < 3.5 || this.creeks.clearance(x, z) < radius + 1.5) ok = false;
        else if (this.world.roadAt(x, z) || this.world.onDeck(x, z, 2)) ok = false;
        else if (this.nearBuilt(x, z, radius + 4)) ok = false;
      }
      if (!ok) continue;
      if (logs.some((l) => segmentsApart(l.a, l.b, A, B) < 1.5 + l.radius + radius)) continue;
      // Clear of every trunk, with room to spare for the broad old redwoods.
      if (s) {
        const minX = Math.min(A.x, B.x) - 12,
          maxX = Math.max(A.x, B.x) + 12,
          minZ = Math.min(A.z, B.z) - 12,
          maxZ = Math.max(A.z, B.z) + 12;
        for (const i of this.local) {
          if (!ok) break;
          const x = s.x[i],
            z = s.z[i];
          if (x < minX || x > maxX || z < minZ || z > maxZ || s.kinds[s.kind[i]] === 'bush') continue;
          if (onSegment(x, z, A, B).d < s.h[i] * 0.12 + radius + 0.6) ok = false;
        }
      }
      if (ok) logs.push({ a: A, b: B, ya, yb, radius });
    }
    return logs;
  }

  /** Within `margin` of the plaza's things: the arch, the kiosk, the slice or the hollow tree. */
  private nearBuilt(x: number, z: number, margin: number) {
    const r = muirWoodsRules;
    if (Math.hypot(x - this.arch.x, z - this.arch.z) < r.arch.span / 2 + r.arch.plinth + margin) return true;
    if (Math.hypot(x - this.kiosk.x, z - this.kiosk.z) < r.kiosk.w / 2 + margin) return true;
    if (Math.hypot(x - this.slice.x, z - this.slice.z) < r.slice.frame / 2 + margin) return true;
    if (this.hollow && Math.hypot(x - this.hollow.x, z - this.hollow.z) < this.hollow.outer + margin) return true;
    return Math.hypot(x - this.plaza.x, z - this.plaza.z) < this.plaza.radius + margin;
  }

  /** Whether a scanned tree here gives way: the hollow giant (drawn by us), and any on the arch, the kiosk or the slice. */
  clears(x: number, z: number) {
    if (this.hollow.outer && Math.hypot(x - this.hollow.x, z - this.hollow.z) < 0.5) return true;
    return this.onPlazaThing(x, z);
  }

  /** On the arch's plinths, the kiosk or the slice's frame, give or take a meter. */
  private onPlazaThing(x: number, z: number) {
    const r = muirWoodsRules;
    const across = { x: Math.cos(this.arch.yaw), z: -Math.sin(this.arch.yaw) };
    for (const s of [-1, 1]) if (Math.hypot(x - (this.arch.x + across.x * s * (r.arch.span / 2)), z - (this.arch.z + across.z * s * (r.arch.span / 2))) < r.arch.plinth + 1) return true;
    if (Math.hypot(x - this.kiosk.x, z - this.kiosk.z) < r.kiosk.w / 2 + 1.5) return true;
    return Math.hypot(x - this.slice.x, z - this.slice.z) < r.slice.frame / 2 + 1;
  }

  /** Whether (x, z) is clear of the arch, the kiosk, the slice and the hollow tree by `margin` (for spots to stand). */
  clear(x: number, z: number, margin: number) {
    const r = muirWoodsRules;
    const across = { x: Math.cos(this.arch.yaw), z: -Math.sin(this.arch.yaw) };
    for (const s of [-1, 1]) if (Math.hypot(x - (this.arch.x + across.x * s * (r.arch.span / 2)), z - (this.arch.z + across.z * s * (r.arch.span / 2))) < r.arch.plinth * 0.75 + margin) return false;
    if (Math.hypot(x - this.kiosk.x, z - this.kiosk.z) < Math.hypot(r.kiosk.w, r.kiosk.d) / 2 + margin) return false;
    if (Math.hypot(x - this.slice.x, z - this.slice.z) < r.slice.frame / 2 + margin) return false;
    return !(this.hollow.outer && Math.hypot(x - this.hollow.x, z - this.hollow.z) < this.hollow.outer + margin);
  }

  /** The boardwalk, the logs' tops and the hollow tree's floor, where they're the ground (or null). */
  ground(x: number, z: number, fromY: number): GroundHit | null {
    const b = this.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return null;
    let best: GroundHit | null = null;
    if (this.walk.clearance(x, z) <= 0) {
      const y = this.world.terrain.heightAt(x, z) + muirWoodsRules.boardwalk.raise;
      if (y <= fromY + 0.5) best = { y, normal: this.world.terrain.normalAt(x, z), surface: 'pavement' };
    }
    for (const log of this.logs) {
      if (x < Math.min(log.a.x, log.b.x) - log.radius || x > Math.max(log.a.x, log.b.x) + log.radius) continue;
      if (z < Math.min(log.a.z, log.b.z) - log.radius || z > Math.max(log.a.z, log.b.z) + log.radius) continue;
      const hit = onSegment(x, z, log.a, log.b);
      if (hit.d >= log.radius) continue;
      const y = log.ya + (log.yb - log.ya) * hit.t + Math.sqrt(log.radius * log.radius - hit.d * hit.d);
      if (y > fromY + 0.5 || (best && best.y >= y)) continue;
      best = { y, normal: new V3(0, 1, 0), surface: 'dirt' };
    }
    const h = this.hollow;
    if (h.outer && Math.hypot(x - h.x, z - h.z) < h.room + 0.2 && h.floor <= fromY + 0.5 && (!best || best.y < h.floor)) best = { y: h.floor, normal: new V3(0, 1, 0), surface: 'pavement' };
    return best;
  }

  /** How far (x, z) is from the boardwalk's edge (negative on it). */
  boardwalkClearance(x: number, z: number) {
    return this.walk.clearance(x, z);
  }
  /** How far (x, z) is from the nearest trail's or road's edge round here. */
  trailClearance(x: number, z: number) {
    return this.trails.clearance(x, z);
  }
  /** How far (x, z) is from the nearest creek's line. */
  creekDistance(x: number, z: number) {
    return this.creeks.clearance(x, z);
  }
}

/** The least distance between two segments (they don't cross, for logs lying side by side). */
function segmentsApart(a: Point, b: Point, c: Point, d: Point) {
  const cross = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = cross(a, b, c),
    d2 = cross(a, b, d),
    d3 = cross(c, d, a),
    d4 = cross(c, d, b);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(onSegment(c.x, c.z, a, b).d, onSegment(d.x, d.z, a, b).d, onSegment(a.x, a.z, c, d).d, onSegment(b.x, b.z, c, d).d);
}

/** Muir Woods on this map, or null where the map doesn't reach it. */
export function muirWoods(world: MillValley): MuirWoods | null {
  const grove = world.pois.find((p) => p.name === muirWoodsRules.grovePoi);
  const slice = world.pois.find((p) => p.name === muirWoodsRules.slicePoi);
  if (!grove || !slice) return null;
  return new MuirWoods(world, grove, slice);
}

/** Whether the location panel calls (x, z) Muir Woods. */
export function inMuirWoods(site: MuirWoods, x: number, z: number) {
  return Math.hypot(x - site.grove.x, z - site.grove.z) < muirWoodsRules.name;
}

/** Whether a fern grows at (x, z): in patches round the grove, off the trails, the boardwalk, the creeks and the logs. */
export function fernAt(site: MuirWoods, world: MillValley, x: number, z: number) {
  const r = muirWoodsRules;
  if (Math.hypot(x - site.grove.x, z - site.grove.z) > r.ferns.radius) return false;
  // Patchy: big drifts broken up by smaller gaps.
  if (noise(x, z, 22, 3) * 0.7 + noise(x, z, 7, 5) * 0.3 < 0.42) return false;
  if (site.boardwalkClearance(x, z) < 0.4 || site.trailClearance(x, z) < 0.5 || site.creekDistance(x, z) < 2.2) return false;
  if (!site.clear(x, z, 1) || Math.hypot(x - site.plaza.x, z - site.plaza.z) < site.plaza.radius) return false;
  if (world.roadAt(x, z) || world.onDeck(x, z, 1)) return false;
  for (const log of site.logs) if (onSegment(x, z, log.a, log.b).d < log.radius + 0.4) return false;
  return world.terrain.normalAt(x, z).y > Math.cos((40 * Math.PI) / 180);
}

/** The arch's posts and plinths, the kiosk, the slice's frame and the hollow tree's walls: solid to people and cars. */
export function muirWoodsObstacles(site: MuirWoods): Obstacle[] {
  const r = muirWoodsRules;
  const out: Obstacle[] = [];
  const { arch, kiosk, slice, hollow } = site;
  const across = { x: Math.cos(arch.yaw), z: -Math.sin(arch.yaw) };
  for (const s of [-1, 1]) {
    const x = arch.x + across.x * s * (r.arch.span / 2),
      z = arch.z + across.z * s * (r.arch.span / 2);
    out.push(...placeColliders([boxCollider(0, 0, r.arch.plinth, r.arch.plinth, r.arch.plinthHeight)], x, z, arch.yaw, arch.y));
    out.push({ x, z, radius: r.arch.post, height: arch.y + r.arch.height + 0.4 });
  }
  out.push(...placeColliders([boxCollider(0, 0, r.kiosk.w, r.kiosk.d, r.kiosk.wall + 1)], kiosk.x, kiosk.z, kiosk.yaw, kiosk.y));
  out.push(...placeColliders([boxCollider(0, 0, r.slice.frame, r.slice.depth, r.slice.height)], slice.x, slice.z, slice.yaw, slice.y));
  if (hollow.outer) {
    // The walls as rings of posts filling the trunk's thickness, but for the opening.
    const top = hollow.y + 12;
    const post = 0.35;
    const out0 = { x: -Math.sin(hollow.yaw), z: -Math.cos(hollow.yaw) };
    for (let ring = hollow.room + post * 0.8; ring <= hollow.outer - post * 0.5 + 0.01; ring += 0.5) {
      const n = Math.ceil((Math.PI * 2 * ring) / 0.45);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = Math.cos(a) * ring,
          pz = Math.sin(a) * ring;
        const ahead = px * out0.x + pz * out0.z,
          lateral = Math.abs(px * out0.z - pz * out0.x);
        if (ahead > 0 && lateral < r.hollow.door / 2 + post + 0.12) continue;
        out.push({ x: hollow.x + px, z: hollow.z + pz, radius: post, height: top });
      }
    }
  }
  return out;
}
