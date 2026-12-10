// Muir Woods (specs/55-muir-woods.md#the-place): the entrance arch, the ranger's kiosk, the tree
// slice, the boardwalk through the grove, a hollow giant you can walk into, fallen logs and the
// ferns. Everything is worked out from the map when it loads (no map build): where the main
// trail runs, which redwood is hollow, where the logs lie. The meshes are in muir-woods-mesh.ts.
import { V3 } from '../physics/math';
import { boxCollider, placeColliders, type GroundHit, type Obstacle } from '../physics/world';
import { Kind, type Edge, type MillValley, type Point, type ScannedTrees } from './map';
import { canopyLine, canopyRules, treeAt, type CanopyLine } from './canopy-line';
import { routeTrail } from './trail-route';
import { scannedTree } from './trees';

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
  /**
   * The canyon grown grander than life (specs/55-muir-woods.md#the-place, the giants): redwoods
   * stretched up to `1 + stretch` times their height (never past `tallest`), fully within `radius`
   * of `center` and below `floor` m up, fading over `fade` m outward and up to `top` m. Where the
   * stretch is at least `plantFrom`, redwoods are planted on a `cell` grid, kept where a hash falls
   * under `keep` times the stretch, `height` tall before the stretch, crowns `crown` of that, clear
   * of other trunks, roads and trails, the boardwalk, the creek and the plaza's things by `clear`,
   * made slimmer to fit beside trails (down to a `slimmest` trunk).
   * Eucalyptus is redwood wherever the outward fade (at any height) is over `eucalyptus`.
   */
  giants: {
    center: { x: -2420, z: 1080 },
    radius: 800,
    fade: 450,
    floor: 120,
    top: 230,
    stretch: 0.5,
    tallest: 115,
    plantFrom: 0.34,
    cell: 7,
    keep: 0.6,
    height: [38, 70] as const,
    crown: 0.14,
    eucalyptus: 0.25,
    clear: { trunk: 2.5, road: 1.5, walk: 1.5, creek: 2, built: 1 },
    /** In a tight spot a planted tree is made slimmer (and so shorter) to fit, down to this trunk. */
    slimmest: 1.6,
  },
  /**
   * Ranger Ash's salmon count (specs/55-muir-woods.md#salmon-count-winter-only): spots for redds in
   * Redwood Creek every `step` m, from Bridge 1 at the entrance up to Bridge 4, within `trail` m of a
   * trail, the boardwalk or a footbridge. In winter the creek keeps running in a circle round them
   * all, `thawMargin` m past the farthest.
   */
  redds: { step: 10, trail: 30, from: 'Bridge 1', to: 'Bridge 4', thawMargin: 40 },
  /**
   * The Canopy Line Trail (specs/55-muir-woods.md#the-course): its width, m; the steepest it routes
   * at (under the spec's 20%, for the ground between its lattice points); the lattice, m, and how
   * far round it may wander; how much it shuns climbing; and how far it keeps off the creek, the
   * decks' ladders and trunks, m. It leaves the nearest trail to the landing deck within `join` m.
   */
  canopyTrail: { width: 1.6, grade: 0.17, cell: 2, margin: 120, climb: 6, creek: 3, ladder: 3, trunk: 1.2, join: 60 },
  /** The Last Clutch (specs/55-muir-woods.md#the-last-clutch): in the creek this far upstream of this footbridge, m. */
  clutch: { bridge: 'Bridge 2', upstream: 25 },
  /**
   * Where a lost hiker can sit (specs/55-muir-woods.md#lost-hiker): `aside` m off one of these
   * trails' edges, every `step` m along them, `near`–`far` m from Ash, on ground at least `level`
   * flat (the normal's height) and more than `dry` m from a creek.
   */
  lost: {
    trails: ['Redwood Creek Trail', 'Fern Creek Trail', 'Hillside Trail', 'Ben Johnson Trail', 'Bootjack Trail', 'Canopy View Trail', 'Dipsea Trail'],
    step: 30,
    aside: 2.5,
    near: 300,
    far: 1500,
    level: 0.95,
    dry: 6,
  },
};

/** How much the canyon's giants are stretched at (x, z), `y` m up: 1 on the canyon floor, 0 out of it. */
export function giantWeight(x: number, z: number, y: number) {
  const g = muirWoodsRules.giants;
  return inCanyon(x, z) * smooth(1 - (y - g.floor) / (g.top - g.floor));
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** How far into the canyon (x, z) is, at any height: 1 within the giants' radius, fading to 0 past it. */
function inCanyon(x: number, z: number) {
  const g = muirWoodsRules.giants;
  return smooth(1 - (Math.hypot(x - g.center.x, z - g.center.z) - g.radius) / g.fade);
}

/**
 * About how far a tree's trunk reaches from its middle, as the game draws it: a redwood (or
 * eucalyptus) about half its crown's radius, but at least about 7% of its height (the model is never
 * drawn narrower than 0.6 of its height's scale); other trees about a third of their crown.
 */
export function trunkGuess(kind: string, crown: number, height = 0) {
  if (kind === 'bush') return 0.5;
  if (kind === 'redwood' || kind === 'eucalyptus') return 0.5 * Math.max(crown, 0.069 * height);
  return 0.3 * crown;
}

/**
 * The canyon's redwoods stretched taller, and its eucalyptus made redwoods, in place. Done before
 * the site is laid out, so the hollow giant and the logs see the trees as they'll stand.
 */
export function stretchGiants(world: MillValley, trees: ScannedTrees) {
  const g = muirWoodsRules.giants;
  const redwood = trees.kinds.indexOf('redwood'),
    eucalyptus = trees.kinds.indexOf('eucalyptus');
  if (redwood < 0) return;
  const reach = g.radius + g.fade;
  for (let i = 0; i < trees.count; i++) {
    const x = trees.x[i],
      z = trees.z[i];
    if (Math.abs(x - g.center.x) > reach || Math.abs(z - g.center.z) > reach) continue;
    if (trees.kind[i] === eucalyptus && inCanyon(x, z) > g.eucalyptus) trees.kind[i] = redwood;
    const w = giantWeight(x, z, world.terrain.heightAt(x, z));
    if (w <= 0) continue;
    if (trees.kind[i] === redwood && trees.h[i] < g.tallest) trees.h[i] = Math.min(g.tallest, trees.h[i] * (1 + g.stretch * w));
  }
}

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
  /**
   * The nearest segment's edge: distance from (x, z) less the segment's half-width (negative
   * inside). Exact up to `reach` m out (every cell that near is looked in); past that, Infinity
   * or something farther.
   */
  clearance(x: number, z: number, reach = 4) {
    const n = SegmentGrid.size;
    let best = Infinity;
    for (let cx = Math.floor((x - reach) / n); cx <= Math.floor((x + reach) / n); cx++)
      for (let cz = Math.floor((z - reach) / n); cz <= Math.floor((z + reach) / n); cz++) {
        const list = this.cells.get((cx + 32768) * 65536 + (cz + 32768));
        if (list) for (const s of list) best = Math.min(best, onSegment(x, z, s.a, s.b).d - s.half);
      }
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
  /** How many redwoods were planted, at the end of the map's trees (see `plant`). */
  planted = 0;
  /** The Canopy Line's zip lines (specs/55-muir-woods.md#the-canopy-line), or null if the map's trees can't hold it. */
  readonly course: CanopyLine | null;
  /** Spots for coho redds in Redwood Creek, upstream from the entrance: how far upstream each is, m, and the yaw facing upstream. */
  readonly redds: (Point & { y: number; along: number; yaw: number })[];
  /** The Last Clutch's egg cluster, half sunk in Redwood Creek past Bridge 2, and how far upstream it is (as the redds' `along`). */
  readonly clutch: (Point & { y: number; along: number }) | null;
  /** Redwood Creek from Bridge 1 up to Bridge 4. */
  private creekWay: Point[] = [];
  /** Where Redwood Creek keeps running in winter, so the coho have water: a circle round the redds. */
  readonly thaw: Point & { radius: number };
  /** Spots a lost hiker can sit, beside the named trails, and which trail. */
  readonly lostSpots: (Point & { y: number; trail: string })[];
  /** The Canopy Line Trail's bends, from by the landing deck up to the launch's ladder (empty without a course). */
  readonly canopyTrail: Point[];
  /** For each bend, whether it's off the other trails (drawn as the trail's own dirt) or on one. */
  readonly canopyTrailOwn: boolean[];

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
    // And on out through the canyon the giants grow in, for planting clear of them.
    const g = r.giants;
    const inCanyon = (p: Point) => dist(p, g.center) < g.radius + g.fade + 50;
    for (const e of world.edges)
      if (e.kind >= Kind.Service && e.kind <= Kind.Footway && !trailEdges.includes(e) && e.points.some(inCanyon))
        for (let i = 1; i < e.points.length; i++) this.trails.add({ a: e.points[i - 1], b: e.points[i], half: e.width / 2 });
    for (const s of world.streams) if (s.some((p) => near(p, reach) || inCanyon(p))) for (let i = 1; i < s.length; i++) this.creeks.add({ a: s[i - 1], b: s[i], half: 0 });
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
    // The zip lines, on the trees as they stand now (before any is cleared or planted).
    this.course = world.trees ? canopyLine(world, this, world.trees) : null;
    this.redds = this.findRedds();
    this.clutch = this.findClutch();
    this.thaw = this.thawCircle();
    this.lostSpots = this.findLostSpots();
    // Then the trail back up, a trail like any other from here on: trees aren't planted on it.
    this.canopyTrail = this.course ? (this.routeCanopyTrail(this.course) ?? []) : [];
    // Where it runs on another trail (over Bridge 1), that one's drawn; the rest is its own.
    this.canopyTrailOwn = this.canopyTrail.map((p) => this.trails.clearance(p.x, p.z, 2) > 0.3);
    for (let i = 1; i < this.canopyTrail.length; i++) this.trails.add({ a: this.canopyTrail[i - 1], b: this.canopyTrail[i], half: r.canopyTrail.width / 2 });
    const all = [...this.boardwalk, archAt, back, this.hollow, ...this.logs.flatMap((l) => [l.a, l.b]), ...this.canopyTrail];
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

  /**
   * `trees` with redwoods planted in the canyon's gaps, after them (specs/55-muir-woods.md#the-place,
   * the giants). Sets `planted`. Call once the site is laid out and its own clearing is done.
   */
  plant(trees: ScannedTrees): ScannedTrees {
    const g = muirWoodsRules.giants;
    const { world } = this;
    const redwood = trees.kinds.indexOf('redwood');
    if (redwood < 0) return trees;
    const reach = g.radius + g.fade;
    // Every tree in the canyon by 20 m bucket, as x, z and trunk.
    const bucket = 20;
    const key = (bx: number, bz: number) => (bx + 32768) * 65536 + (bz + 32768);
    const buckets = new Map<number, number[]>();
    const put = (x: number, z: number, trunk: number) => {
      const k = key(Math.floor(x / bucket), Math.floor(z / bucket));
      const list = buckets.get(k);
      if (list) list.push(x, z, trunk);
      else buckets.set(k, [x, z, trunk]);
    };
    for (let i = 0; i < trees.count; i++) {
      const x = trees.x[i],
        z = trees.z[i];
      if (Math.abs(x - g.center.x) > reach + 30 || Math.abs(z - g.center.z) > reach + 30) continue;
      put(x, z, trunkGuess(trees.kinds[trees.kind[i]], trees.crown[i], trees.h[i]));
    }
    const crowded = (x: number, z: number, trunk: number) => {
      const bx = Math.floor(x / bucket),
        bz = Math.floor(z / bucket);
      for (let i = bx - 1; i <= bx + 1; i++)
        for (let j = bz - 1; j <= bz + 1; j++) {
          const list = buckets.get(key(i, j));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 3) if (Math.hypot(list[k] - x, list[k + 1] - z) < trunk + list[k + 2] + g.clear.trunk) return true;
        }
      return false;
    };
    const steep = Math.cos((35 * Math.PI) / 180);
    const added: number[] = [];
    const c0 = Math.floor((g.center.x - reach) / g.cell),
      c1 = Math.floor((g.center.x + reach) / g.cell),
      r0 = Math.floor((g.center.z - reach) / g.cell),
      r1 = Math.floor((g.center.z + reach) / g.cell);
    for (let cx = c0; cx <= c1; cx++)
      for (let cz = r0; cz <= r1; cz++) {
        const x = (cx + 0.15 + 0.7 * hash(cx, cz, 31)) * g.cell,
          z = (cz + 0.15 + 0.7 * hash(cx, cz, 32)) * g.cell;
        const y = world.terrain.heightAt(x, z);
        if (y < 2) continue;
        const w = giantWeight(x, z, y);
        if (w < g.plantFrom || hash(cx, cz, 33) >= g.keep * w) continue;
        const before = g.height[0] + (g.height[1] - g.height[0]) * hash(cx, cz, 34);
        let h = Math.min(g.tallest, before * (1 + g.stretch * w)),
          crown = g.crown * before;
        const full = trunkGuess('redwood', crown, h);
        if (world.terrain.normalAt(x, z).y < steep) continue;
        // As thick as the trails, the boardwalk and the creek leave room for; a slimmer redwood is
        // a shorter one too (the model is never drawn narrower than 0.6 of its height's scale).
        const reach = full + 4;
        const trunk = Math.min(
          full,
          this.trails.clearance(x, z, reach) - g.clear.road,
          this.walk.clearance(x, z, reach) - g.clear.walk,
          this.creeks.clearance(x, z, reach) - g.clear.creek,
        );
        if (trunk < g.slimmest) continue;
        if (trunk < full) {
          crown = Math.min(crown, 2 * trunk);
          h = Math.min(h, trunk / (0.5 * 0.069));
        }
        // Trunks stay under the buckets' reach: 2 × ~8 m + 2.5 m < 20 m.
        if (this.nearBuilt(x, z, trunk + g.clear.built) || !this.clear(x, z, trunk + g.clear.built)) continue;
        if (this.logs.some((l) => onSegment(x, z, l.a, l.b).d < l.radius + trunk + g.clear.built)) continue;
        if (world.onDeck(x, z, trunk + 2) || world.solid(x, z, trunk + 1, y, y + 10)) continue;
        let road = !!world.roadAt(x, z);
        for (let k = 0; k < 8 && !road; k++) {
          const a = (k / 8) * Math.PI * 2;
          road = !!world.roadAt(x + Math.cos(a) * (trunk + g.clear.road), z + Math.sin(a) * (trunk + g.clear.road));
        }
        if (road || crowded(x, z, trunk) || this.course?.blocks(x, z, trunk, { y, height: h, crown })) continue;
        put(x, z, trunk);
        added.push(x, z, h, crown);
      }
    const n = added.length / 4;
    this.planted = n;
    if (!n) return trees;
    const count = trees.count + n;
    const grow = <T extends Float32Array | Uint8Array>(from: T, make: (n: number) => T) => {
      const out = make(count);
      out.set(from);
      return out;
    };
    const out: ScannedTrees = {
      count,
      kinds: trees.kinds,
      x: grow(trees.x, (k) => new Float32Array(k)),
      z: grow(trees.z, (k) => new Float32Array(k)),
      h: grow(trees.h, (k) => new Float32Array(k)),
      crown: grow(trees.crown, (k) => new Float32Array(k)),
      kind: grow(trees.kind, (k) => new Uint8Array(k)),
    };
    for (let k = 0; k < n; k++) {
      const i = trees.count + k;
      out.x[i] = added[k * 4];
      out.z[i] = added[k * 4 + 1];
      out.h[i] = added[k * 4 + 2];
      out.crown[i] = added[k * 4 + 3];
      out.kind[i] = redwood;
    }
    return out;
  }

  /** Whether a scanned tree here gives way: the hollow giant and the Canopy Line's anchors (drawn by us), any in the lines' way, and any on the arch, the kiosk or the slice. */
  clears(x: number, z: number) {
    if (this.course && (this.course.cleared.has(treeAt(x, z)) || this.course.drawn.has(treeAt(x, z)))) return true;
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
    // The Canopy Line's decks reach beyond the rest.
    const deck = this.course?.ground(x, z, fromY) ?? null;
    const b = this.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return deck;
    let best: GroundHit | null = deck;
    if (this.walk.clearance(x, z, 0) <= 0) {
      const y = this.world.terrain.heightAt(x, z) + muirWoodsRules.boardwalk.raise;
      if (y <= fromY + 0.5 && (!best || best.y < y)) best = { y, normal: this.world.terrain.normalAt(x, z), surface: 'pavement' };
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

  /** How far (x, z) is from the boardwalk's edge (negative on it); exact to `reach` m. */
  /** Redwood Creek's redd spots: along the stream nearest both footbridges, between them, near a trail. */
  private findRedds() {
    const r = muirWoodsRules.redds;
    const w = this.world;
    const middle = (name: string) => {
      const e = w.edges.find((e) => e.name === name && e.points.some((p) => dist(p, this.ash) < 2500));
      return e ? { x: (e.points[0].x + e.points[e.points.length - 1].x) / 2, z: (e.points[0].z + e.points[e.points.length - 1].z) / 2 } : null;
    };
    const from = middle(r.from),
      to = middle(r.to);
    if (!from || !to) return [];
    // The stream passing nearest both, and where along it each is.
    const nearest = (s: Point[], p: Point) => s.reduce((best, q, i) => (dist(q, p) < dist(s[best], p) ? i : best), 0);
    const creek = w.streams.map((s) => ({ s, gap: dist(s[nearest(s, from)], from) + dist(s[nearest(s, to)], to) })).sort((a, b) => a.gap - b.gap)[0]?.s;
    if (!creek) return [];
    let i0 = nearest(creek, from),
      i1 = nearest(creek, to);
    const line = i0 <= i1 ? creek.slice(i0, i1 + 1) : creek.slice(i1, i0 + 1).reverse();
    this.creekWay = line;
    [i0, i1] = [0, line.length - 1];
    const out: (Point & { y: number; along: number; yaw: number })[] = [];
    let along = 0,
      next = 0;
    for (let i = 1; i <= i1; i++) {
      const a = line[i - 1],
        b = line[i];
      const len = dist(a, b);
      while (next <= along + len) {
        const t = len > 0 ? (next - along) / len : 0;
        const x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t;
        if (Math.min(this.trails.clearance(x, z, r.trail + 2), this.walk.clearance(x, z, r.trail + 2)) <= r.trail)
          out.push({ x, z, y: w.terrain.heightAt(x, z), along: next, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) });
        next += r.step;
      }
      along += len;
    }
    return out;
  }

  /** The Last Clutch: on the creek, `upstream` m on from where it passes nearest its footbridge. */
  private findClutch() {
    const c = muirWoodsRules.clutch;
    const line = this.creekWay;
    const e = this.world.edges.find((e) => e.name === c.bridge && e.points.some((p) => dist(p, this.ash) < 2500));
    if (!e || line.length < 2) return null;
    const mid = { x: (e.points[0].x + e.points[e.points.length - 1].x) / 2, z: (e.points[0].z + e.points[e.points.length - 1].z) / 2 };
    // How far along the creek its nearest point to the bridge lies.
    let along = 0,
      best = { d: Infinity, along: 0 };
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i];
      const len = dist(a, b);
      const t = len > 0 ? Math.max(0, Math.min(1, ((mid.x - a.x) * (b.x - a.x) + (mid.z - a.z) * (b.z - a.z)) / (len * len))) : 0;
      const d = Math.hypot(a.x + (b.x - a.x) * t - mid.x, a.z + (b.z - a.z) * t - mid.z);
      if (d < best.d) best = { d, along: along + len * t };
      along += len;
    }
    const want = best.along + c.upstream;
    along = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i];
      const len = dist(a, b);
      if (along + len >= want && len > 0) {
        const t = (want - along) / len;
        const x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t;
        return { x, z, y: this.world.terrain.heightAt(x, z), along: want };
      }
      along += len;
    }
    return null;
  }

  /** The circle round the redds (their box's middle) where the creek runs all winter. */
  private thawCircle() {
    const r = this.redds;
    if (!r.length) return { x: this.grove.x, z: this.grove.z, radius: 0 };
    const xs = r.map((p) => p.x),
      zs = r.map((p) => p.z);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2,
      z = (Math.min(...zs) + Math.max(...zs)) / 2;
    return { x, z, radius: Math.max(...r.map((p) => Math.hypot(p.x - x, p.z - z))) + muirWoodsRules.redds.thawMargin };
  }

  /** The lost hiker's spots: beside the named trails, on dry, level ground, off the paths. */
  private findLostSpots() {
    const L = muirWoodsRules.lost;
    const w = this.world;
    const out: (Point & { y: number; trail: string })[] = [];
    for (const e of w.edges) {
      if (!L.trails.includes(e.name)) continue;
      let next = 0,
        along = 0;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const len = dist(a, b);
        if (len < 0.01) continue;
        const ux = (b.x - a.x) / len,
          uz = (b.z - a.z) / len;
        while (next <= along + len) {
          const t = (next - along) / len;
          const px = a.x + (b.x - a.x) * t,
            pz = a.z + (b.z - a.z) * t;
          next += L.step;
          const d = Math.hypot(px - this.ash.x, pz - this.ash.z);
          if (d < L.near || d > L.far) continue;
          // Either side: the flatter that's dry and off every path.
          const side = e.width / 2 + L.aside;
          const sides = [1, -1]
            .map((s) => ({ x: px - uz * side * s, z: pz + ux * side * s }))
            .filter((q) => {
              const fromAsh = Math.hypot(q.x - this.ash.x, q.z - this.ash.z);
              return fromAsh >= L.near && fromAsh <= L.far && w.terrain.normalAt(q.x, q.z).y >= L.level && this.creekDistance(q.x, q.z, L.dry + 4) > L.dry && !w.roadAt(q.x, q.z) && this.trails.clearance(q.x, q.z, 3) > 1;
            })
            .sort((p, q) => w.terrain.normalAt(q.x, q.z).y - w.terrain.normalAt(p.x, p.z).y);
          if (sides[0]) out.push({ ...sides[0], y: w.terrain.heightAt(sides[0].x, sides[0].z), trail: e.name });
        }
        along += len;
      }
    }
    return out;
  }

  boardwalkClearance(x: number, z: number, reach = 4) {
    return this.walk.clearance(x, z, reach);
  }
  /** How far (x, z) is from the nearest trail's or small road's edge in the canyon; exact to `reach` m. */
  trailClearance(x: number, z: number, reach = 4) {
    return this.trails.clearance(x, z, reach);
  }
  /** How far (x, z) is from the nearest creek's line in the canyon; exact to `reach` m. */
  creekDistance(x: number, z: number, reach = 4) {
    return this.creeks.clearance(x, z, reach);
  }

  /**
   * The Canopy Line Trail: from the map's trail nearest the landing deck, up to the foot of the
   * launch's ladder, round the creek, the trunks, the logs and the other ladders.
   */
  private routeCanopyTrail(course: CanopyLine): Point[] | null {
    const r = muirWoodsRules.canopyTrail;
    const w = this.world;
    const landing = course.decks[course.decks.length - 1],
      launch = course.decks[0];
    const top = launch.ladder?.foot;
    if (!top) return null;
    // It leaves the nearest of the map's trails to the landing deck, off the creek and its bridges.
    let from: Point | null = null,
      best = r.join;
    for (const e of w.edges) {
      if (e.kind < Kind.Service || e.kind > Kind.Footway || e.deck) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const n = Math.max(1, Math.ceil(dist(a, b) / 2));
        for (let k = 0; k <= n; k++) {
          const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
          const d = dist(p, landing);
          if (d < best && this.creeks.clearance(p.x, p.z, r.creek + 2) >= r.creek + 1) {
            best = d;
            from = p;
          }
        }
      }
    }
    if (!from) return null;
    const to = { x: top.x, z: top.z };
    // The trunks round about, bucketed by 8 m square.
    const trees = w.trees;
    const size = 8;
    const trunks = new Map<number, { x: number; z: number; reach: number }[]>();
    const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
    const box = { minX: Math.min(from.x, to.x) - r.margin - 10, maxX: Math.max(from.x, to.x) + r.margin + 10, minZ: Math.min(from.z, to.z) - r.margin - 10, maxZ: Math.max(from.z, to.z) + r.margin + 10 };
    if (trees)
      for (let i = 0; i < trees.count; i++) {
        const x = trees.x[i],
          z = trees.z[i];
        if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
        const t = scannedTree(w, i);
        if (t.kind === 'bush') continue;
        const k = key(Math.floor(x / size), Math.floor(z / size));
        const list = trunks.get(k);
        const item = { x, z, reach: t.trunk + r.trunk };
        if (list) list.push(item);
        else trunks.set(k, [item]);
      }
    const onTrunk = (x: number, z: number) => {
      for (let cx = Math.floor((x - 6) / size); cx <= Math.floor((x + 6) / size); cx++)
        for (let cz = Math.floor((z - 6) / size); cz <= Math.floor((z + 6) / size); cz++)
          for (const t of trunks.get(key(cx, cz)) ?? []) if (Math.hypot(x - t.x, z - t.z) < t.reach) return true;
      return false;
    };
    const feet = course.decks.flatMap((d) => (d.ladder && d !== launch ? [d.ladder.foot] : []));
    // Like any path, it keeps off the anchors between (specs/55-muir-woods.md#the-course).
    const anchors = course.decks.filter((d) => d.tree !== null && d !== launch);
    const keep = canopyRules.anchor.path + r.width / 2 + 0.5;
    // It crosses the creek only on a footbridge, where it runs on another trail for a stretch.
    const blocked = (x: number, z: number) =>
      (this.creeks.clearance(x, z, r.creek + 1) < r.creek && this.trails.clearance(x, z, 2) > 0) ||
      course.onDeck(landing, x, z, 1.5) ||
      feet.some((f) => Math.hypot(f.x - x, f.z - z) < r.ladder) ||
      anchors.some((d) => Math.hypot(d.x - x, d.z - z) < keep) ||
      this.logs.some((l) => onSegment(x, z, l.a, l.b).d < l.radius + 0.6) ||
      onTrunk(x, z);
    return routeTrail(from, to, { height: (x, z) => w.terrain.heightAt(x, z), blocked, grade: r.grade, cell: r.cell, margin: r.margin, climb: r.climb, openStart: false });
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

/** Muir Woods on this map, or null where the map doesn't reach it. `before` changes the map's trees first (the giants), only if it does. */
export function muirWoods(world: MillValley, before?: (trees: ScannedTrees) => void): MuirWoods | null {
  const grove = world.pois.find((p) => p.name === muirWoodsRules.grovePoi);
  const slice = world.pois.find((p) => p.name === muirWoodsRules.slicePoi);
  if (!grove || !slice) return null;
  // Only where the map has the grove: the canyon's trees change before it's laid out.
  if (before && world.trees) before(world.trees);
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
  if (site.course) out.push(...site.course.obstacles());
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
