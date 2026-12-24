// What the close-up car bodies are built with (specs/50-vehicle-silhouettes.md#detailed-bodies).
//
// A body is one wall swept round the car's plan, from the middle of the nose to the middle of the
// tail, cut away over the wheels, with a hood, trunk, roof and glass laid over it from the car's
// own profile. Everything on the wall (lamps, grilles, bumpers, stripes, shut lines) is placed by
// how far round it is (s) and how high (y), so it follows the corners.
import type { CarSpec } from '../../gameplay/vehicles';
import type { Pane } from '../../gameplay/damage';
import { gradient, MeshData, mix, shade, type Color, type Vec3 } from '../lowpoly';
import { markPaint } from './glass';
import { rearLamps } from './headlight-pool';
import { archDepth } from './rally-cars';
import type { VehicleModel } from './types';
import { carShape, type CarShape } from './vehicles';

export const black = 0x24272a,
  plastic = 0x303336,
  underbody = 0x2a2b2d,
  rubber = 0x2b2d30,
  silver = 0xc8cdd1,
  lamp = 0xfff3cf,
  red = 0xc22a22,
  amber = 0xf08a1c,
  dark = 0x15171a;
const pane = { bottom: 0x1b3443, top: 0x5f97a8 };

export type P2 = [number, number];

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const flip = ([x, y, z]: Vec3): Vec3 => [-x, y, z];
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A value along a line of [at, value] points, held at its ends. */
export function along(points: readonly P2[], at: number) {
  if (at <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, va] = points[i - 1],
      [b, vb] = points[i];
    if (at <= b) return lerp(va, vb, (at - a) / (b - a || 1));
  }
  return points[points.length - 1][1];
}

/** The same, along a smooth curve through the points that never overshoots them. */
export function curve(points: readonly P2[]) {
  const n = points.length;
  if (n < 3) return (at: number) => along(points, at);
  const steep = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0] || 1));
  const slope = points.map((_, i) => {
    if (i === 0) return steep[0];
    if (i === n - 1) return steep[n - 2];
    const [a, b] = [steep[i - 1], steep[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (at: number) => {
    if (at <= points[0][0]) return points[0][1];
    if (at >= points[n - 1][0]) return points[n - 1][1];
    let i = 1;
    while (points[i][0] < at) i++;
    const [x0, y0] = points[i - 1],
      [x1, y1] = points[i],
      h = x1 - x0,
      t = (at - x0) / h;
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + slope[i - 1] * h * t * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) + slope[i] * h * t * t * (t - 1);
  };
}

/** A polygon turned to face `out`. */
export function face(m: MeshData, points: Vec3[], color: Color | Color[], out: Vec3, layer = 0) {
  let nx = 0,
    ny = 0,
    nz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) m.polygon(points, color, layer);
  else m.polygon(points.slice().reverse(), typeof color === 'number' ? color : color.slice().reverse(), layer);
}

/** A grid of points skinned with quads, each cell colored by its row and column (null leaves a hole). */
export function skin(m: MeshData, grid: Vec3[][], color: (row: number, col: number) => Color | null, out: (p: Vec3) => Vec3) {
  for (let i = 1; i < grid.length; i++)
    for (let j = 1; j < grid[i].length; j++) {
      const c = color(i - 1, j - 1);
      if (c === null) continue;
      const [a, b, d, e] = [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]];
      // Two triangles, since a curved cell's corners aren't in one plane.
      face(m, [a, b, d], c, out(a));
      face(m, [a, d, e], c, out(a));
    }
}

/** The area between two outlines, the inner one convex, in the shortest triangles that don't cross the hole. */
export function annulus(m: MeshData, outer: P2[], inner: P2[], at: (p: P2) => Vec3, color: Color, out: Vec3) {
  const o = wound(outer),
    n = wound(inner);
  const [O, N] = [o.length, n.length];
  /** How far p lies outside the hole's edge from its corner k on. */
  const beyond = (k: number, p: P2) => {
    const [a, b] = [n[(k + N) % N], n[(k + 1) % N]];
    return ((b[1] - a[1]) * (p[0] - a[0]) - (b[0] - a[0]) * (p[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  };
  // Crossing the hole costs far more than any way round it, by how far it reaches in: a hole whose
  // edge bends inward by a hair still has a way round.
  const into = (d: number) => 1000 * Math.max(0, -d);
  const far = (p: P2, k: number) => Math.hypot(p[0] - n[k % N][0], p[1] - n[k % N][1]) + into(Math.max(beyond(k, p), beyond(k - 1, p)));
  // Round both from the closest pair of corners, each step on along one or the other.
  let [i0, j0, least] = [0, 0, Infinity];
  for (let i = 0; i < O; i++)
    for (let j = 0; j < N; j++)
      if (far(o[i], j) < least) [i0, j0, least] = [i, j, far(o[i], j)];
  const cost = Array.from({ length: O + 1 }, () => new Array<number>(N + 1).fill(Infinity));
  const alongOuter = Array.from({ length: O + 1 }, () => new Array<boolean>(N + 1).fill(false));
  cost[0][0] = 0;
  for (let i = 0; i <= O; i++)
    for (let j = 0; j <= N; j++) {
      if (!i && !j) continue;
      const p = o[(i0 + i) % O];
      const one = i ? cost[i - 1][j] : Infinity,
        two = j ? cost[i][j - 1] + into(beyond(j0 + j - 1, p)) : Infinity;
      alongOuter[i][j] = one <= two;
      cost[i][j] = Math.min(one, two) + far(p, j0 + j);
    }
  for (let i = O, j = N; i || j; ) {
    const outward = i > 0 && (j === 0 || alongOuter[i][j]);
    const three = outward ? [o[(i0 + i - 1) % O], o[(i0 + i) % O], n[(j0 + j) % N]] : [o[(i0 + i) % O], n[(j0 + j) % N], n[(j0 + j - 1) % N]];
    // A hair's breadth between two edges in line shows nothing, and the side's curve may turn it over.
    if (area(three) > 2e-4) face(m, three.map((p) => at(p)), color, out);
    if (outward) i--;
    else j--;
  }
}

/** An outline with its corners rounded off, but for any that `keep` picks. */
export function rounded(points: P2[], r: number, keep: (p: P2) => boolean = () => false): P2[] {
  return points.flatMap((p, i): P2[] => {
    if (keep(p)) return [p];
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    const toward = (q: P2): P2 => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]),
        k = Math.min(r / d, 0.45);
      return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
    };
    const s = toward(a),
      e = toward(b);
    const c = (u: number): P2 => [(1 - u) ** 2 * s[0] + 2 * u * (1 - u) * p[0] + u * u * e[0], (1 - u) ** 2 * s[1] + 2 * u * (1 - u) * p[1] + u * u * e[1]];
    return [s, c(0.33), c(0.67), e];
  });
}

/** An outline the other way round where it has to be, so it runs counterclockwise. */
const wound = (points: P2[]) => (points.reduce((t, p, i) => t + p[0] * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * p[1], 0) < 0 ? points.slice().reverse() : points);

/** An outline grown by `d` all round (shrunk, below 0), its corners kept. */
export function grown(points: P2[], d: number): P2[] {
  const p = wound(points),
    n = p.length;
  const out = p.map((_, i): P2 => {
    const q = p[(i + 1) % n],
      l = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]) || 1;
    return [(q[1] - p[i][1]) / l, -(q[0] - p[i][0]) / l];
  });
  return p.map(([x, y], i): P2 => {
    const a = out[(i + n - 1) % n],
      b = out[i];
    // Along both edges' normals, a sharp corner held to twice the distance.
    const k = d / Math.max(0.5, (1 + a[0] * b[0] + a[1] * b[1]) / 1);
    return [x + (a[0] + b[0]) * k, y + (a[1] + b[1]) * k];
  });
}

/** The part of a convex outline where `keep` is positive. */
export function kept(points: P2[], keep: (p: P2) => number): P2[] {
  const out: P2[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length],
      a = keep(p),
      b = keep(q);
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push([lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))]);
  });
  return out;
}

const area = (p: P2[]) => Math.abs(p.reduce((t, a, i) => t + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)) / 2;

/** An outline cut into convex pieces: itself, where it's convex, or its triangles. */
export function pieces(points: P2[]): P2[][] {
  const p = wound(points);
  const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (p.every((b, i) => turn(p[(i + p.length - 1) % p.length], b, p[(i + 1) % p.length]) >= -1e-9)) return [p];
  const left = p.slice(),
    out: P2[][] = [];
  while (left.length > 3) {
    const n = left.length;
    let cut = left.findIndex((b, i) => {
      const [a, c] = [left[(i + n - 1) % n], left[(i + 1) % n]];
      return turn(a, b, c) > 1e-12 && !left.some((q) => q !== a && q !== b && q !== c && turn(a, b, q) > 0 && turn(b, c, q) > 0 && turn(c, a, q) > 0);
    });
    if (cut < 0) cut = 0;
    out.push([left[(cut + n - 1) % n], left[cut], left[(cut + 1) % n]]);
    left.splice(cut, 1);
  }
  out.push(left);
  return out;
}

/** What's left of convex pieces with a convex hole cut in them. */
function minus(list: P2[][], hole: P2[]): P2[][] {
  const out: P2[][] = [];
  for (const piece of list) {
    let rest = piece;
    for (let i = 0; i < hole.length && rest.length > 2; i++) {
      const [a, b] = [hole[i], hole[(i + 1) % hole.length]];
      const inside = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const off = kept(rest, (p) => -inside(p));
      if (off.length > 2 && area(off) > 1e-8) out.push(off);
      rest = kept(rest, inside);
    }
  }
  return out;
}

/** A point of the wall in plan: where it is at its widest and which way it faces. */
export interface Station {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Meters round the wall from the middle of the nose. */
  s: number;
}

/** What makes one car's body its own; the rest comes from its shape in ./vehicles.ts. */
export interface Design {
  /** The nose's and tail's farthest points, m. */
  nose: number;
  tail: number;
  /** How each end rounds off in plan: how far back its corners run, m, and how square it is (2 is an ellipse, 6 nearly a box). */
  noseRound: P2;
  tailRound: P2;
  /** Half the body's width at its widest, m, before arches. */
  half?: number;
  /** How far in the wall stands at each height, [y, m]: the sides, the nose and the tail. */
  side: P2[];
  front: P2[];
  back: P2[];
  /** The hood's, belt's and trunk's height at each z, if not the shape's. */
  top?: P2[];
  /** How far the side narrows at z, m, and how far it swells at (z, y): over the wheels, say. */
  narrow?: (z: number) => number;
  swell?: (z: number, y: number) => number;
  /** The bottom edge: under the nose, between the wheels, under the tail. */
  foot: [number, number, number];
  /** The wheel openings' radius, m. */
  arch?: number;
  /** Heights and places along the car the wall is divided at, besides the usual ones. */
  rows?: number[];
  zs?: number[];
  /** How far the shoulder rises above the wall, and how far in it reaches at the nose and tail, m. */
  shoulder?: P2;
  /** How far the windshield's and rear window's feet bow out in the middle, m. */
  bow?: P2;
  /** How far the hood's and trunk's middles stand above their edges, m, and shapes pressed into them. */
  crown?: P2;
  hood?: (u: number, t: number) => number;
  /** The rear window stands on the tail itself, with no trunk. */
  hatch?: boolean;
  /** Nothing behind the cab but what the car adds itself (a pickup's bed). */
  bed?: boolean;
  /** The windshield's posts: how far out the glass's frame starts, as a share of its width. */
  posts?: number;
  /** Where the glass starts and ends up the windshield and rear window, as shares of their height. */
  shield?: P2;
  rear?: P2;
  /** The windows' corners, m; the frame round them, its width and color. */
  corners?: number;
  frame?: [number, Color];
  /** A bright strip round all the side windows together, this wide, m. */
  bright?: number;
  /** Which posts between side windows are dark, from the front. */
  darkPosts?: number[];
  /** The rain gutters' color. */
  gutter?: Color;
  roofPaint?: Color;
  postPaint?: Color;
  /** A color for part of the wall, at (s, y). */
  zone?: (w: Station, y: number) => Color | null;
  /** The shape's profile point the rear window or tailgate starts from, where it has no glass. */
  rearFrom?: number;
  /** The roof is glass too, one pane with the rear window. */
  glassRoof?: boolean;
  /** How far in the shoulder may reach to the glass, m. */
  reach?: number;
  /** The trunk widens to the tail's corners, for a car whose corners are tight. */
  square?: boolean;
}

/** A spoke pattern and rim for `closeWheel`. */
export interface WheelLook {
  color: Color;
  /** The rim's radius as a share of the tire's. */
  rim: number;
  /** Spokes: how many, and their half-widths at the hub, middle and rim. None: a pressed steel wheel. */
  spokes: number;
  wide: [number, number, number];
  /** Each spoke split in two, this far apart. */
  split?: number;
  /** The hub's radius, and its cap's color. */
  hub?: number;
  cap?: Color;
  /** Holes round a steel wheel or a hubcap's edge, and the disc's color. */
  holes?: number;
  hole?: [at: number, radius: number];
  /** The brake caliper's color. */
  caliper?: Color;
  /** How far the spokes stand back from the rim's face, m (a deep dish). */
  dish?: number;
  /** Tread blocks standing out of the tire. */
  knobs?: boolean;
}

export class CloseKit {
  readonly s: CarShape;
  /** The two axles' z, and the hubs' height. */
  readonly axles: P2;
  readonly hubY: number;
  /** The car's farthest points ahead and behind. */
  readonly zF: number;
  readonly zR: number;
  readonly half: number;
  readonly arch: number;
  readonly wall: Station[] = [];
  /** Meters round the wall to the middle of the tail. */
  readonly round: number;
  /** Where the inner edge of the shoulder runs, a point for each station. */
  readonly ledge: Vec3[];
  /** Trim on the right half, mirrored at the end; and what there is one of. */
  readonly t = new MeshData();
  readonly one = new MeshData();
  /** The night faces of the lamps, on the right half. */
  readonly lamps = new MeshData();
  readonly brakes = new MeshData();
  readonly reversing = new MeshData();
  private readonly holes: P2[][] = [];
  private readonly nosePoints: P2[];
  private readonly tailPoints: P2[];
  private readonly sideIn: (y: number) => number;
  private readonly frontIn: (y: number) => number;
  private readonly backIn: (y: number) => number;
  private readonly topAt: (z: number) => number;
  private readonly rows: number[];
  /** The stations at the front corner, the windshield's foot, the rear window's, and the rear corner. */
  private readonly marks: [number, number, number, number];
  private readonly hoodGrid: Vec3[][];
  private readonly deckGrid: Vec3[][] | null;
  private readonly rail: Vec3[];
  private readonly belt: Vec3[];
  private readonly crownAt: (z: number) => number;
  private readonly coat;

  constructor(
    readonly spec: CarSpec,
    readonly paint: Color,
    readonly plain: VehicleModel,
    readonly d: Design,
  ) {
    const s = (this.s = carShape(spec, paint));
    this.axles = [plain.wheels[0].position[2], plain.wheels[2].position[2]];
    this.hubY = spec.wheelRadius;
    this.zF = this.axles[0] - spec.frontOverhang;
    this.zR = this.zF + spec.length;
    this.half = d.half ?? spec.width / 2 - (archDepth[spec.style] ?? 0) - 0.006;
    this.arch = d.arch ?? spec.wheelRadius * 1.1;
    this.coat = gradient(paint);
    this.sideIn = curve(d.side);
    this.frontIn = curve(d.front);
    this.backIn = curve(d.back);
    const [up, endIn] = d.shoulder ?? [0.03, 0.03];
    const profile = curve(d.top ?? s.top);
    this.topAt = (z) => profile(z) - up;
    const narrow = d.narrow ?? (() => 0);

    // The plan: an end, a side with stations round each arch, an end.
    const cabin = s.cabin,
      last = cabin[cabin.length - 1];
    const [bowF, bowR] = d.bow ?? [0.055, 0.04];
    const cowlZ = cabin[0][0] + bowF,
      rearZ = last[0] - bowR;
    const end = (at: number, dir: 1 | -1, [depth, square]: P2) => {
      const wide = this.half - narrow(at + dir * depth);
      const fine = Array.from({ length: 121 }, (_, i): P2 => {
        const a = (i / 120) * (Math.PI / 2);
        return [wide * Math.sin(a) ** (2 / square), at + dir * depth * (1 - Math.max(0, Math.cos(a)) ** (2 / square))];
      });
      // Points spaced by length and by turning both, so the corner gets its share.
      let turned = 0,
        before = 0;
      const steps = fine.map((p, i) => {
        if (!i) return 0;
        const [dx, dz] = [p[0] - fine[i - 1][0], Math.abs(p[1] - fine[i - 1][1])],
          angle = Math.atan2(dz, dx);
        turned += Math.hypot(dx, dz) * 0.9 + (i > 1 ? Math.abs(angle - before) * 0.65 : 0);
        before = angle;
        return turned;
      });
      return Array.from({ length: 12 }, (_, k): P2 => {
        const want = (k / 11) * turned;
        const at2 = (n: 0 | 1) => along(steps.map((v, i): P2 => [v, fine[i][n]]), want);
        return [at2(0), at2(1)];
      });
    };
    const nose = (this.nosePoints = end(d.nose, 1, d.noseRound)),
      tail = (this.tailPoints = end(d.tail, -1, d.tailRound));
    const zs = new Set([cowlZ, rearZ, ...(d.zs ?? [])]);
    for (const a of this.axles) {
      for (let k = -6; k <= 6; k++) zs.add(a + Math.sin((k * Math.PI) / 12) * this.arch);
      // Just outside the opening, where the wall drops straight to its foot.
      for (const sign of [-1, 1]) zs.add(a + sign * (this.arch + 0.003));
    }
    const [z0, z1] = [nose[nose.length - 1][1], tail[tail.length - 1][1]];
    const inside = [...zs].filter((z) => z > z0 + 0.008 && z < z1 - 0.008).sort((a, b) => a - b);
    const sides: number[] = [];
    [...inside, z1].forEach((z, i) => {
      const was = i ? inside[i - 1] : z0;
      // Too close to the last but not one of the marks: left out. Too far: divided.
      const n = Math.ceil((z - was) / 0.27);
      for (let k = 1; k < n; k++) sides.push(lerp(was, z, k / n));
      if (z !== z1) sides.push(z);
    });
    const plan: P2[] = [...nose, ...sides.map((z): P2 => [this.half - narrow(z), z]), ...tail.slice().reverse()];
    const wall = this.wall;
    plan.forEach(([x, z], i) => {
      const [ax, az] = plan[Math.max(0, i - 1)],
        [bx, bz] = plan[Math.min(plan.length - 1, i + 1)];
      const l = Math.hypot(bx - ax, bz - az);
      const tip = i === 0 || i === plan.length - 1;
      wall.push({ x, z, nx: tip ? 0 : (bz - az) / l, nz: i === 0 ? -1 : i === plan.length - 1 ? 1 : -(bx - ax) / l, s: i ? wall[i - 1].s + Math.hypot(x - ax, z - az) : 0 });
    });
    this.round = wall[wall.length - 1].s;
    const near = (z: number) => wall.reduce((best, w, i) => (Math.abs(w.z - z) < Math.abs(wall[best].z - z) && w.nx > 0.7 ? i : best), Math.floor(wall.length / 2));
    const corner = wall.findIndex((w) => w.nx > 0.7),
      corner2 = wall.length - 1 - wall.slice().reverse().findIndex((w) => w.nx > 0.7);
    this.marks = [corner, near(cowlZ), d.hatch ? corner2 : near(rearZ), corner2];

    // The shoulder's inner edge meets the glass where the plain car's does.
    const lean = Math.tan((s.lean * Math.PI) / 180),
      beltY = cabin[0][1],
      foot = (this.spec.width / 2 - (archDepth[spec.style] ?? 0)) * (s.shoulder ?? 0.86);
    const plainX = (y: number, z: number) => foot * (1 - ((s.taper ?? 0.06) * clamp(z - cabin[0][0], 0, last[0] - cabin[0][0])) / (last[0] - cabin[0][0])) - (y - beltY) * lean;
    const reach = (w: Station) => {
      const across = clamp(w.x - this.inset(w, this.topOf(w)) - plainX(beltY, w.z), 0.02, d.reach ?? 0.24) * (d.square ? lerp(1, 0.25, clamp((w.z - rearZ) / (z1 - rearZ), 0, 1)) : 1);
      return lerp(endIn, across, w.nx ** 4);
    };
    this.shoulder = wall.map((w) => {
      const y = this.topOf(w),
        r = reach(w);
      return [30, 62, 90].map((deg): Vec3 => {
        const a = (deg * Math.PI) / 180;
        const p = this.on(w, y, -r * (1 - Math.cos(a)));
        return [p[0], y + up * Math.sin(a), p[2]];
      });
    });
    // Reaching further in than a tight corner's radius, the inner edge would double back and lift the
    // hood's or trunk's end into an overhang: past the corner it only ever runs on.
    const [, ahead, behind] = this.marks;
    const pull = (i: number, k: 0 | 2, to: number) => {
      const [, half, edge] = this.shoulder[i];
      half[k] += (to - edge[k]) / 2;
      edge[k] = to;
    };
    const step = 0.0015;
    for (const [c, end, stop] of [[corner, -1, ahead], [corner2, 1, behind]] as const) {
      for (let i = c + end; i >= 0 && i < wall.length; i += end) pull(i, 0, Math.min(this.shoulder[i][2][0], Math.max(0, this.shoulder[i - end][2][0] - step)));
      for (let i = c - end; (i - stop) * end > 0; i -= end) {
        const was = this.shoulder[i + end][2][2] - end * step;
        pull(i, 2, end < 0 ? Math.max(this.shoulder[i][2][2], was) : Math.min(this.shoulder[i][2][2], was));
      }
    }
    this.ledge = this.shoulder.map((p) => p[2]);
    const sillY = Math.min(...d.foot);
    const tops = wall.map((w) => this.topOf(w)),
      high = Math.max(...tops);
    const list = [...(d.rows ?? [])];
    const even = Math.round((high - sillY) / 0.1);
    for (let k = 1; k < even; k++) {
      const y = lerp(sillY, high, k / even);
      if (!list.some((r) => Math.abs(r - y) < 0.05)) list.push(y);
    }
    this.rows = list.filter((y) => y < high - 0.015).sort((a, b) => a - b);

    // The hood and trunk, between their ends' edges, the fenders' and the glass's foot.
    const [, a0, a1] = this.marks;
    const [crownF, crownR] = d.crown ?? [0.014, 0.01];
    const footLine = (i: number, centerY: number, z: number) => (u: number): Vec3 => [this.ledge[i][0] * u, lerp(centerY, this.ledge[i][1], u ** 2), lerp(z, this.ledge[i][2], u * u)];
    this.cowl = footLine(a0, Math.max(cabin[0][1], this.ledge[a0][1]), cabin[0][0]);
    const count = wall.length;
    this.hoodGrid = this.panel(this.ledge.slice(0, corner + 1), this.ledge.slice(corner, a0 + 1), this.cowl, profile, crownF, d.hood);
    if (d.hatch) {
      const line = this.ledge.slice(corner2).reverse();
      this.rearFoot = (u) => {
        const x = this.ledge[corner2][0] * u;
        return [x, along(line.map((p): P2 => [p[0], p[1]]), x), along(line.map((p): P2 => [p[0], p[2]]), x)];
      };
      this.deckGrid = null;
    } else {
      this.rearFoot = footLine(a1, d.bed ? this.ledge[a1][1] : last[1], last[0]);
      this.deckGrid = d.bed ? null : this.panel(this.ledge.slice(corner2, count).reverse(), this.ledge.slice(a1, corner2 + 1).reverse(), this.rearFoot, profile, crownR);
    }

    // The roof: rails down each side, a crown between them.
    const glassy = (i: number) => i >= 0 && s.glassEdges[i];
    let front = s.glassEdges.indexOf(true);
    while (front > 0 && glassy(front)) front++;
    if (glassy(0)) front = 1;
    this.scuttle = glassy(0) ? 0 : (cabin[s.glassEdges.indexOf(true)][1] - cabin[0][1]) / (cabin[front][1] - cabin[0][1]);
    let back = s.glassEdges.lastIndexOf(true);
    while (back > front && glassy(back - 1)) back--;
    if (d.rearFrom !== undefined) back = d.rearFrom;
    const roofline = curve(cabin.slice(front, back + 1));
    const [rise, inward] = s.rail ?? [0.04, 0.07],
      crown = s.crown ?? 0.045,
      wrapF = s.wrap ?? 0.06,
      wrapR = s.rearWrap ?? wrapF;
    const [r0, r1] = [cabin[front][0] + wrapF, cabin[back][0] - wrapR];
    this.rail = Array.from({ length: 8 }, (_, i): Vec3 => {
      const z = lerp(r0, r1, i / 7),
        y = roofline(i === 0 ? cabin[front][0] : i === 7 ? cabin[back][0] : z) - crown;
      return [plainX(y - rise, z) - inward * 0.35, y - rise * 0.12, z];
    });
    this.roofBow = [-wrapF, wrapR];
    this.crownAt = () => crown + rise * 0.12;
    this.belt = this.ledge.slice(a0, a1 + 1);
    const between = (from: number, to: number, share: number) => {
      const [p, q] = [cabin[from], cabin[to]],
        chord: P2 = [lerp(p[0], q[0], share), lerp(p[1], q[1], share)];
      // How far the profile bellies out from a straight line at its middle.
      const mid = along(cabin.slice(Math.min(from, to), Math.max(from, to) + 1), chord[0]) - chord[1];
      return Math.max(0, mid);
    };
    const steepF = Math.atan2(cabin[front][1] - cabin[0][1], cabin[front][0] - cabin[0][0]),
      steepR = Math.atan2(cabin[back][1] - last[1], last[0] - cabin[back][0]);
    const bulge = (raw: number, steep: number): P2 => [Math.cos(steep) * (raw * Math.cos(steep) + 0.012), Math.sin(steep) * (raw * Math.cos(steep) + 0.012)];
    this.bellies = [bulge(between(0, front, 0.5), steepF), bulge(between(back, cabin.length - 1, 0.5), steepR)];
  }

  private readonly shoulder: Vec3[][];
  private readonly cowl: (u: number) => Vec3;
  private readonly rearFoot: (u: number) => Vec3;
  private readonly scuttle: number;
  private readonly roofBow: P2;
  private readonly bellies: [P2, P2];

  // Places on the wall ----------------------------------------------------------------------------

  private topOf(w: Station) {
    return this.topAt(w.z);
  }

  /** How far in from the plan the wall stands at height y. */
  private inset(w: Station, y: number) {
    const swell = this.d.swell && w.nx > 0.05 ? this.d.swell(w.z, y) : 0;
    return (this.sideIn(y) - swell) * w.nx ** 2 + (w.nz < 0 ? this.frontIn(y) : this.backIn(y)) * w.nz ** 2;
  }

  private on(w: Station, y: number, off = 0): Vec3 {
    const d = off - this.inset(w, y);
    return [Math.max(0, w.x + w.nx * d), y, w.z + w.nz * d];
  }

  private foot(w: Station) {
    const [a, b] = this.axles,
      [front, sill, back] = this.d.foot;
    let y = w.z < a ? front : w.z > b ? back : sill;
    for (const z of this.axles) {
      const d = w.z - z;
      if (Math.abs(d) <= this.arch + 1e-6 && w.nx > 0.5) y = Math.max(y, this.hubY + Math.sqrt(Math.max(0, this.arch ** 2 - d * d)));
    }
    return y;
  }

  /** The wall's plan anywhere round it. */
  station(s: number): Station {
    const wall = this.wall;
    let i = 1;
    while (i < wall.length - 1 && wall[i].s < s) i++;
    const a = wall[i - 1],
      b = wall[i],
      t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    const [nx, nz] = [lerp(a.nx, b.nx, t), lerp(a.nz, b.nz, t)],
      l = Math.hypot(nx, nz);
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, s };
  }

  at(s: number, y: number, off = 0): Vec3 {
    return this.on(this.station(s), y, off);
  }

  /** Meters round to z along the side; to x out from the middle of the nose; and of the tail. */
  Z(z: number) {
    const wall = this.wall,
      half = Math.floor(wall.length / 2);
    if (z < wall[half].z) {
      for (let i = half; i > 0; i--) if (wall[i - 1].z <= z) return lerp(wall[i - 1].s, wall[i].s, (z - wall[i - 1].z) / (wall[i].z - wall[i - 1].z || 1));
      return 0;
    }
    for (let i = half + 1; i < wall.length; i++) if (wall[i].z >= z) return lerp(wall[i - 1].s, wall[i].s, (z - wall[i - 1].z) / (wall[i].z - wall[i - 1].z || 1));
    return this.round;
  }
  N(x: number) {
    return along(this.nosePoints.map(([px], i): P2 => [px, this.wall[i].s]), x);
  }
  T(x: number) {
    const n = this.wall.length - 1;
    return along(this.tailPoints.map(([px], i): P2 => [px, this.wall[n - i].s]), x);
  }
  /** Outlines on the nose, tail and side given in x or z and y. */
  nose(points: P2[]) {
    return points.map(([x, y]): P2 => [this.N(x), y]);
  }
  tail(points: P2[]) {
    return points.map(([x, y]): P2 => [this.T(x), y]);
  }
  side(points: P2[]) {
    return points.map(([z, y]): P2 => [this.Z(z), y]);
  }

  /** The paint, a little darker toward the ground. */
  painted(y: number, of = this.paint) {
    const coat = of === this.paint ? this.coat : gradient(of);
    const [sill, belt] = [this.d.foot[1], this.s.cabin[0][1]];
    return mix(shade(of, -0.16), coat.top, clamp((y - sill - 0.03) / (belt - sill), 0, 1));
  }

  /** The hood's, roof's or trunk's height at (x, z), or null off them. */
  topY(x: number, z: number): number | null {
    const ax = Math.abs(x);
    for (const grid of [this.hoodGrid, this.deckGrid, this.roofGrid()])
      for (let i = 1; grid && i < grid.length; i++)
        for (let j = 1; j < grid[i].length; j++)
          for (const [a, b, c] of [
            [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j]],
            [grid[i - 1][j - 1], grid[i][j], grid[i][j - 1]],
          ]) {
            const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
            if (Math.abs(det) < 1e-12) continue;
            const u = ((b[2] - c[2]) * (ax - c[0]) + (c[0] - b[0]) * (z - c[2])) / det,
              v = ((c[2] - a[2]) * (ax - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
            if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return a[1] * u + b[1] * v + c[1] * (1 - u - v);
          }
    return null;
  }

  // Drawing on the wall ---------------------------------------------------------------------------

  /** An outline cut where the wall's own divisions run, so a piece never spans a bend. */
  private divided(outline: P2[], fine = true): P2[][] {
    const lo = [Math.min(...outline.map((p) => p[0])), Math.min(...outline.map((p) => p[1]))],
      hi = [Math.max(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[1]))];
    let list = [wound(outline)];
    const cuts: [0 | 1, number][] = [...this.wall.map((w): [0, number] => [0, w.s]), ...(fine ? this.rows.map((y): [1, number] => [1, y]) : [])];
    for (const [k, v] of cuts) {
      if (v <= lo[k] + 0.002 || v >= hi[k] - 0.002) continue;
      list = list.flatMap((p) => (p.every((q) => q[k] <= v + 1e-9) || p.every((q) => q[k] >= v - 1e-9) ? [p] : [kept(p, (q) => v - q[k]), kept(p, (q) => q[k] - v)].filter((q) => q.length > 2 && area(q) > 1e-9)));
    }
    return list.flatMap(pieces);
  }

  /** Paint or plastic lying on the wall, `off` proud of it; two colors run from its bottom to its top. */
  decal(outline: P2[], off: number, color: Color | [Color, Color], layer = 1, into = this.t) {
    const [y0, y1] = [Math.min(...outline.map((p) => p[1])), Math.max(...outline.map((p) => p[1]))];
    for (const p of this.divided(outline)) {
      const w = this.station(p.reduce((t, q) => t + q[0], 0) / p.length);
      const tone = typeof color === 'number' ? color : p.map(([, y]) => mix(color[0], color[1], clamp((y - y0) / (y1 - y0 || 1), 0, 1)));
      face(into, p.map(([s, y]) => this.at(s, y, off)), tone, [w.nx, 0, w.nz], layer);
    }
  }

  /** An outline with its corners rounded off, but for those on the car's middle, where it meets its mirror image. */
  soft(outline: P2[], r: number) {
    return rounded(outline, r, ([s]) => s < 1e-6 || s > this.round - 1e-6);
  }

  /** An outline grown (or shrunk), but not across the car's middle, where it meets its mirror image. */
  private grown(outline: P2[], d: number) {
    return grown(outline, d).map(([s, y], i): P2 => [outline[i][0] < 1e-6 ? 0 : outline[i][0] > this.round - 1e-6 ? this.round : s, y]);
  }

  /** Paint on one side only, right (1) or left (-1), for letters and numbers that have to read. */
  paintSide(side: 1 | -1, outline: P2[], off: number, color: Color, layer = 4) {
    const m = new MeshData();
    this.decal(outline, off, color, layer, m);
    if (side > 0) this.one.append(m);
    else {
      const whole = new MeshData().append(m).mirrorX();
      // The mirror's half comes second.
      const n = m.vertexCount;
      const half = new MeshData();
      half.positions.push(...whole.positions.slice(n * 3));
      half.normals.push(...whole.normals.slice(n * 3));
      half.colors.push(...whole.colors.slice(n * 4));
      this.one.append(half);
    }
  }

  /** Words on both doors: each letter's strokes on a grid 4 wide and 6 high, `size` tall. */
  letters(words: readonly (readonly P2[][])[], z: number, y: number, size: number, color: Color, slant = 0.12) {
    const cell = size / 6,
      step = cell * 5.1,
      long = step * words.length - cell * 1.1;
    for (const side of [1, -1] as const)
      words.forEach((strokes, i) => {
        for (const stroke of strokes)
          this.paintSide(
            side,
            this.side(stroke.map(([u, v]): P2 => {
              const across = i * step + u * cell + v * cell * slant - long / 2;
              // From the right the nose is to the right, so words run toward it; from the left, away.
              return [z - side * across, y + v * cell];
            })),
            0.003,
            color,
          );
      });
  }

  /** An outline's edges, each cut short enough to follow the wall. */
  private edges(outline: P2[], visit: (a: P2, b: P2, i: number, t0: number, t1: number) => void) {
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length];
      if (Math.max(p[0], q[0]) < 1e-6 || Math.min(p[0], q[0]) > this.round - 1e-6) return;
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.07));
      for (let k = 0; k < n; k++) visit([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)], [lerp(p[0], q[0], (k + 1) / n), lerp(p[1], q[1], (k + 1) / n)], i, k / n, (k + 1) / n);
    });
  }

  /** A band between two outlines point for point, each at its own height off the wall. */
  private band(a: P2[], offA: number, b: P2[], offB: number, color: Color, toward: 'out' | 'in' | 'face', layer = 0) {
    const mid: P2 = [a.reduce((t, p) => t + p[0], 0) / a.length, a.reduce((t, p) => t + p[1], 0) / a.length],
      c = this.at(...mid);
    this.edges(a, (p, q, i, t0, t1) => {
      const [u, v] = [b[i], b[(i + 1) % b.length]];
      const on = (t: number): P2 => [lerp(u[0], v[0], t), lerp(u[1], v[1], t)];
      const quad = [this.at(...p, offA), this.at(...q, offA), this.at(...on(t1), offB), this.at(...on(t0), offB)];
      const w = this.station((p[0] + q[0]) / 2);
      const away: Vec3 = [quad[0][0] + quad[1][0] - 2 * c[0], quad[0][1] + quad[1][1] - 2 * c[1], quad[0][2] + quad[1][2] - 2 * c[2]];
      // A slope faces out and to its side at once.
      const out: Vec3 = toward === 'face' ? [w.nx, 0, w.nz] : toward === 'in' ? [-away[0], -away[1], -away[2]] : away;
      face(this.t, [quad[0], quad[1], quad[2]], color, out, layer);
      face(this.t, [quad[0], quad[2], quad[3]], color, out, layer);
    });
  }

  /** A raised piece with sloping edges: a lens, a pad, a badge's plate. */
  block(outline: P2[], off: number, color: Color | [Color, Color], edge: Color = dark, bevel = 0.004) {
    const p = wound(outline),
      inner = this.grown(p, -bevel);
    this.band(p, 0, inner, off, edge, 'out');
    this.decal(inner, off, color, 0);
  }

  /** A hole in the wall with sides and a floor `depth` behind it. */
  recess(outline: P2[], depth: number, floor: Color | [Color, Color] = dark, walls: Color = black, shrink = 0.012) {
    const p = wound(outline),
      inner = this.grown(p, -shrink);
    this.holes.push(...this.divided(p, false));
    this.band(p, 0, inner, -depth, walls, 'in');
    this.decal(inner, -depth, floor, 0);
  }

  /** Crossed slats behind a convex outline, `step` apart, leaning by `slant` (0 for upright and level ones). */
  mesh(outline: P2[], off: number, step: number, wide: number, color: Color, slant = 1) {
    const p = wound(outline);
    const [s0, s1] = [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0]))],
      [y0, y1] = [Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
    const cut = (quad: P2[]) => {
      let rest = quad;
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length];
        if (rest.length > 2) rest = kept(rest, (q) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
      });
      if (rest.length > 2 && area(rest) > 1e-6) this.decal(rest, off, color, 1);
    };
    const h = y1 - y0;
    if (slant)
      for (const dir of [-1, 1])
        for (let s = s0 - h * slant; s < s1 + h * slant; s += step) cut([[s - wide / 2, y0], [s + wide / 2, y0], [s + wide / 2 + dir * h * slant, y1], [s - wide / 2 + dir * h * slant, y1]]);
    else {
      for (let s = s0 + step; s < s1; s += step) cut([[s - wide / 2, y0], [s + wide / 2, y0], [s + wide / 2, y1], [s - wide / 2, y1]]);
      for (let y = y0 + step; y < y1; y += step) cut([[s0, y - wide / 2], [s1, y - wide / 2], [s1, y + wide / 2], [s0, y + wide / 2]]);
    }
  }

  /** A raised rim round an outline, `wide` across and `high` off the wall. */
  rim(outline: P2[], wide: number, high: number, color: Color, inside = 0.012) {
    const p = wound(outline);
    this.band(this.grown(p, wide), 0, this.grown(p, wide * 0.7), high, color, 'out');
    this.band(this.grown(p, wide * 0.7), high, p, high * 0.9, shade(color, 0.06), 'face');
    this.band(p, high * 0.9, p, -inside, shade(color, -0.3), 'in');
  }

  /** A dark line in the wall along these points; a closed one runs back to its start. */
  seam(points: P2[], wide = 0.006, color: Color = black, closed = false) {
    const list = closed ? [...points, points[0]] : points;
    const steps: P2[] = [];
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.09));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) steps.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
    }
    const sides = steps.map((p, i): [P2, P2] => {
      const a = steps[Math.max(0, i - 1)],
        b = steps[Math.min(steps.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: P2 = [(-(b[1] - a[1]) / l) * (wide / 2), ((b[0] - a[0]) / l) * (wide / 2)];
      return [
        [p[0] + n[0], p[1] + n[1]],
        [p[0] - n[0], p[1] - n[1]],
      ];
    });
    for (let i = 1; i < sides.length; i++) {
      const w = this.station(steps[i][0]);
      const [[a, b], [c, d]] = [sides[i - 1], sides[i]];
      face(this.t, [a, b, d, c].map((p) => this.at(...p, 0.0018)), color, [w.nx, 0, w.nz], 3);
    }
  }

  /** The stations between two places round the wall, with its own corners kept. */
  private stops(s0: number, s1: number) {
    return [s0, ...this.wall.map((w) => w.s).filter((s) => s > s0 + 0.004 && s < s1 - 0.004), s1];
  }

  /** A strip along the wall whose section is [out from the wall, height] points, from its bottom up; its ends closed. */
  sweep(s0: number, s1: number, section: P2[], color: Color | ((k: number) => Color), reach: (w: Station) => number = () => 1, into = this.t) {
    const tone = typeof color === 'number' ? () => color : color;
    const stops = this.stops(s0, s1);
    const grid = stops.map((s) => {
      const w = this.station(s),
        k = reach(w);
      return section.map(([off, y]) => this.on(w, y, off * k));
    });
    const m = new MeshData();
    for (let i = 1; i < grid.length; i++)
      for (let j = 1; j < section.length; j++) {
        const [a, b, c, d] = [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]];
        const w = this.station((stops[i - 1] + stops[i]) / 2);
        const [ox, oy] = [section[j][1] - section[j - 1][1], section[j - 1][0] - section[j][0]];
        const out: Vec3 = [w.nx * ox, oy, w.nz * ox];
        face(m, [a, b, c], tone(j - 1), out);
        face(m, [a, c, d], tone(j - 1), out);
      }
    for (const [ring, other] of [
      [grid[0], grid[1]],
      [grid[grid.length - 1], grid[grid.length - 2]],
    ]) {
      const dir: Vec3 = [ring[0][0] - other[0][0], 0, ring[0][2] - other[0][2]];
      // The two ends on the car's middle meet their mirror image.
      if (Math.abs(ring[0][0]) < 1e-6 && Math.abs(dir[0]) > 1e-6) continue;
      for (let j = 2; j < ring.length; j++) face(m, [ring[0], ring[j - 1], ring[j]], tone(0), dir);
    }
    into.append(level(m.smooth(28)));
  }

  /** A rounded lip over an arch, `flare` wide and `out` proud, its underside turned in to the wheel. */
  lip(axle: number, flare: number, out: number, color: Color, low = this.d.foot[1] + 0.02, steps = 12) {
    const a = this.arch,
      wide = a + flare,
      [ahead, , behind] = this.d.foot;
    // No lower at either end than the body beside it.
    const ends = [axle === this.axles[0] ? Math.max(low, ahead + 0.006) : low, axle === this.axles[1] ? Math.max(low, behind + 0.006) : low];
    const [from, to] = ends.map((y) => Math.asin(clamp((y - this.hubY) / wide, -0.95, 0.95)));
    const ring = Array.from({ length: steps + 1 }, (_, k) => {
      const g = lerp(from, Math.PI - to, k / steps);
      const p = (r: number, off: number): Vec3 => {
        // Straight down below the hub, as the opening goes.
        const [z, y] = [axle - (Math.sin(g) < 0 ? Math.sign(Math.cos(g)) : Math.cos(g)) * r, Math.max(ends[k * 2 < steps ? 0 : 1] - 0.004, this.hubY + Math.sin(g) * r)];
        return this.at(this.Z(z), y, off);
      };
      return [p(wide + 0.004, 0), p(lerp(a, wide, 0.93), out * 0.55), p(lerp(a, wide, 0.6), out * 0.88), p(a + 0.01, out), p(a - 0.001, out * 0.55), p(a - 0.001, -0.055)];
    });
    const m = new MeshData();
    skin(m, ring, (_, j) => (j === 4 ? 0x1c1e20 : color), (p) => [1, (p[1] - this.hubY) * 0.2, (p[2] - axle) * 0.2]);
    this.t.append(m.smooth(50));
  }

  /** Where an arch of radius r crosses height y, ahead of (-1) or behind (1) its axle. */
  archAt(axle: number, sign: number, r: number, y: number) {
    return axle + sign * Math.sqrt(Math.max(0, r * r - (y - this.hubY) ** 2));
  }

  // Lamps -----------------------------------------------------------------------------------------

  /** A lamp's lit face over an outline on the nose, seen at night. */
  headlit(outline: P2[], off = 0.004) {
    this.decal(outline, off, lamp, 0, this.lamps);
  }
  /** A taillight's two: running and braking. */
  taillit(outline: P2[], off = 0.016) {
    const { running, braking } = rearLamps;
    this.decal(outline, off, [running.bottom, running.top], 0, this.lamps);
    this.decal(outline, off + 0.004, [braking.bottom, braking.top], 0, this.brakes);
  }

  /** Where the reversing lamps light, over a clear lens and ahead of the brakes' face. */
  reverselit(outline: P2[], off = 0.026) {
    this.decal(outline, off, [0xe8eeff, 0xffffff], 0, this.reversing);
  }

  /** A round lamp facing ahead: a dark ring, a bright bowl, and fluted glass over it. `lit` adds its night face. */
  roundLamp([x, y, z]: Vec3, r: number, { ring: edge = 0x1a1c1e as Color, glass = [0x7f8b93, 0xf6f9fb] as [Color, Color], lit = true, n = 20, dir = -1 } = {}) {
    const into = this.t;
    const circle = (rr: number, zz: number) => Array.from({ length: n }, (_, i): Vec3 => [x + Math.cos((i * 2 * Math.PI) / n) * rr, y + Math.sin((i * 2 * Math.PI) / n) * rr, z + zz * -dir]);
    const rings = [circle(r + 0.013, 0.01), circle(r + 0.012, -0.026), circle(r, -0.03), circle(r - 0.004, -0.022)];
    for (let k = 1; k < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          p = rings[k - 1][i],
          outside = k === 1 ? 1 : k === 2 ? 0.1 : -1;
        face(into, [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]], k === 2 ? shade(edge, 0.25) : edge, [(p[0] - x) * outside * 20, (p[1] - y) * outside * 20, k === 1 ? 0 : dir]);
      }
    const rr = r - 0.004;
    const lens = (k: number, i: number): Vec3 => {
      const a = (i * 2 * Math.PI) / n;
      return [x + Math.cos(a) * rr * k, y + Math.sin(a) * rr * k, z + dir * (0.022 + 0.016 * (1 - k * k))];
    };
    // A pale middle and a darker upper half, as a bowl looks behind its glass.
    const tone = (k: number, i: number) => {
      const up = Math.sin((i * 2 * Math.PI) / n) * k;
      return mix(glass[0], glass[1], clamp(1.02 - 0.75 * k ** 3 - 0.35 * Math.max(0, up) + 0.12 * Math.max(0, -up), 0, 1));
    };
    const steps = n < 14 ? [0, 0.68, 1] : [0, 0.45, 0.78, 1];
    for (let k = 1; k < steps.length; k++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [steps[k - 1], steps[k]];
        const points = k === 1 ? [lens(a, 0), lens(b, i), lens(b, i + 1)] : [lens(a, i), lens(b, i), lens(b, i + 1), lens(a, i + 1)];
        const tones = k === 1 ? [tone(a, 0), tone(b, i), tone(b, i + 1)] : [tone(a, i), tone(b, i), tone(b, i + 1), tone(a, i + 1)];
        face(into, points, tones, [0, 0, dir]);
      }
    if (lit) face(this.lamps, circle(rr * 0.97, -0.041), lamp, [0, 0, dir]);
  }

  private nosed?: [Vec3, Vec3, Vec3][];
  /** Where a line from p along -n meets the front of the body (the wall, its shoulder and the hood), or null. */
  private onto(p: Vec3, n: Vec3): Vec3 | null {
    this.nosed ??= (() => {
      const list: [Vec3, Vec3, Vec3][] = [];
      const upto = this.marks[1];
      const low = this.hubY;
      const wall = this.wall.slice(0, upto + 1).map((w, i) => {
        const top = this.topOf(w);
        return [...[0, 0.25, 0.5, 0.75, 1].map((t) => this.on(w, lerp(low, top, t))), ...this.shoulder[i]];
      });
      for (const grid of [wall, this.hoodGrid])
        for (let i = 1; i < grid.length; i++)
          for (let j = 1; j < grid[i].length; j++) {
            const [a, b, c, d] = [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]];
            list.push([a, b, c], [a, c, d]);
          }
      return list;
    })();
    let best = Infinity;
    const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const from: Vec3 = [p[0] + n[0] * 0.4, p[1] + n[1] * 0.4, p[2] + n[2] * 0.4],
      dir: Vec3 = [-n[0], -n[1], -n[2]];
    for (const [a, b, c] of this.nosed) {
      const [e, f] = [less(b, a), less(c, a)],
        h = cross(dir, f),
        det = dot(e, h);
      if (Math.abs(det) < 1e-10) continue;
      const t = less(from, a),
        u = dot(t, h) / det,
        q = cross(t, e),
        v = dot(dir, q) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const far = dot(f, q) / det;
      if (far > 0 && far < best) best = far;
    }
    return best < 0.8 ? [from[0] + dir[0] * best, from[1] + dir[1] * best, from[2] + dir[2] * best] : null;
  }

  /**
   * An oval lamp lying on the nose or a fender round `c`, facing `out`: a gasket, and glass bulging out of the body over a
   * bowl. `turn` rolls it, in radians; `lights` are bright points in it, at [across, up] of its half-sizes.
   */
  dome(c: Vec3, out: Vec3, rx: number, ry: number, { edge = black as Color, glass = [0x8c989f, 0xf4f8fa] as [Color, Color], bulge = 0.03, square = 2, turn = 0, lights = [] as P2[], light = 0.03 } = {}) {
    const l = Math.hypot(...out),
      n: Vec3 = [out[0] / l, out[1] / l, out[2] / l],
      flat = Math.hypot(n[0], n[2]);
    // Across it, level; and up it.
    const u: Vec3 = [-n[2] / flat, 0, n[0] / flat],
      v: Vec3 = [n[1] * u[2], n[2] * u[0] - n[0] * u[2], -n[1] * u[0]];
    if (v[1] < 0) for (const k of [0, 1, 2] as const) v[k] = -v[k];
    const count = 20,
      [ct, st] = [Math.cos(turn), Math.sin(turn)];
    const spot = (x0: number, y0: number, h: number): Vec3 => {
      const [x, y] = [x0 * ct - y0 * st, x0 * st + y0 * ct];
      const p = [0, 1, 2].map((i) => c[i] + u[i] * x + v[i] * y) as Vec3,
        q = this.onto(p, n) ?? p;
      return [q[0] + n[0] * h, q[1] + n[1] * h, q[2] + n[2] * h];
    };
    const ring = (k: number, h: number) =>
      Array.from({ length: count }, (_, i) => {
        const a = (i * 2 * Math.PI) / count,
          [cx, sy] = [Math.cos(a), Math.sin(a)];
        return spot(Math.sign(cx) * Math.abs(cx) ** (2 / square) * rx * k, Math.sign(sy) * Math.abs(sy) ** (2 / square) * ry * k, h);
      });
    const high = (k: number) => 0.007 + bulge * (1 - (k / 0.94) ** 2);
    const tone = (i: number, k: number) => mix(glass[0], glass[1], clamp(1 - 0.7 * k ** 3 - 0.3 * Math.max(0, Math.sin((i * 2 * Math.PI) / count)) * k, 0, 1));
    const m = new MeshData();
    const steps = [1.05, 1.01, 0.94, 0.68, 0.36],
      heights = [-0.004, 0.009, 0.007, high(0.68), high(0.36)];
    const rings = steps.map((k, i) => ring(k, heights[i])),
      mid = spot(0, 0, high(0)),
      night = ring(0.92, high(0.92) + 0.006),
      nightMid = spot(0, 0, high(0) + 0.006);
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      for (let k = 1; k < rings.length; k++) {
        const [a, b, d, e] = [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]];
        const [t, w] = [steps[k - 1], steps[k]];
        const tones = k < 3 ? edge : [tone(i, t), tone(j, t), tone(j, w), tone(i, w)];
        face(m, [a, b, d], typeof tones === 'number' ? tones : [tones[0], tones[1], tones[2]], n);
        face(m, [a, d, e], typeof tones === 'number' ? tones : [tones[0], tones[2], tones[3]], n);
      }
      face(m, [rings[4][i], rings[4][j], mid], [tone(i, 0.36), tone(j, 0.36), tone(0, 0)], n);
      face(this.lamps, [night[i], night[j], nightMid], lamp, n);
    }
    for (const [x, y] of lights) {
      const k = Math.hypot(x, y),
        q = spot(x * rx, y * ry, high(k) + 0.003);
      const disc = (r: number, up: number) => Array.from({ length: 8 }, (_, i): Vec3 => {
        const a = (i * Math.PI) / 4;
        return [0, 1, 2].map((d) => q[d] + u[d] * Math.cos(a) * r + v[d] * Math.sin(a) * r + n[d] * up) as Vec3;
      });
      const [a, b] = [disc(light, 0), disc(light * 0.62, 0.007)];
      for (let i = 0; i < 8; i++) face(m, [a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]], 0xaeb8bf, n);
      face(m, b, 0xf2f7fa, n);
    }
    this.t.append(m.smooth(40));
  }

  /** A projector or bowl set in a lamp's housing at (s, y): a bright ring round a dark, glinting lens. */
  projector(s: number, y: number, r: number, off: number, ring: Color = 0xd5dbdf, lens: [Color, Color] = [0x3f4b54, 0xf4f8fb]) {
    const w = this.station(s),
      c = this.at(s, y, off),
      n = 12;
    const p = (rr: number, i: number, out: number): Vec3 => {
      const a = (i * 2 * Math.PI) / n;
      return [c[0] - w.nz * Math.cos(a) * rr + w.nx * out, c[1] + Math.sin(a) * rr, c[2] + w.nx * Math.cos(a) * rr + w.nz * out];
    };
    const front: Vec3 = [w.nx, 0, w.nz];
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      face(this.t, [p(r, i, 0.004), p(r, j, 0.004), p(r * 0.8, j, 0.012), p(r * 0.8, i, 0.012)], ring, front);
      face(this.t, [p(r * 0.8, i, 0.012), p(r * 0.8, j, 0.012), p(0, 0, 0.018)], [mix(lens[0], lens[1], 0.5 - 0.5 * Math.sin((i * 2 * Math.PI) / n)), mix(lens[0], lens[1], 0.5 - 0.5 * Math.sin((j * 2 * Math.PI) / n)), mix(lens[0], lens[1], 0.55)], front);
    }
  }

  // Small parts -----------------------------------------------------------------------------------

  /** A door handle on the wall: a scoop behind a grip. */
  handle(z: number, y: number, color: Color, { long = 0.17, high = 0.026, out = 0.024 } = {}) {
    const [a, b] = [this.Z(z - long / 2), this.Z(z + long / 2)];
    this.decal(rounded([[a + 0.012, y - high * 1.25], [b - 0.03, y - high * 1.25], [b - 0.03, y + high * 1.25], [a + 0.012, y + high * 1.25]], 0.02), 0.002, shade(this.paint, -0.5), 1);
    this.sweep(a, b, [[0.001, y - high * 0.5], [out, y - high * 0.36], [out + 0.002, y + high * 0.3], [0.001, y + high * 0.62]], color);
  }

  /** Where the tail's plate went. */
  plateAt?: VehicleModel['plate'];

  /** A plate with dark characters, on the nose (-1) or tail (1), its face `off` out from the wall there. */
  plate(dir: -1 | 1, y: number, off: number, { w = 0.31, h = 0.15, color = 0xf3f1ea as Color, ink = 0x3c434c as Color, chars = 7 } = {}) {
    const z = this.at(dir < 0 ? 0 : this.round, y)[2] + dir * off,
      m = this.one,
      out: Vec3 = [0, 0, dir];
    if (dir > 0) this.plateAt = { y, z: z + dir * 0.002, w, h };
    const quad = (x0: number, x1: number, y0: number, y1: number, zz: number, c: Color, layer = 0) => face(m, [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]], c, out, layer);
    m.box(0, y, z - dir * 0.006, w + 0.02, h + 0.02, 0.012, 0x1a1c1e);
    quad(-w / 2, w / 2, y - h / 2, y + h / 2, z + dir * 0.002, color, 1);
    const step = (w * 0.86) / chars;
    for (let k = 0; k < chars; k++) {
      const x = -w * 0.43 + (k + 0.16) * step;
      quad(x, x + step * 0.66, y - h * 0.26, y + h * 0.2, z + dir * 0.003, ink, 3);
    }
  }

  /** A plain ring with a chevron in it, where a maker's badge would be. */
  roundel(p: Vec3, r: number, dir: number, color: Color = silver) {
    const n = 18,
      m = this.one;
    const ring = (rr: number, z: number) => Array.from({ length: n }, (_, i): Vec3 => [p[0] + Math.cos((i * 2 * Math.PI) / n) * rr, p[1] + Math.sin((i * 2 * Math.PI) / n) * rr, p[2] + dir * z]);
    const [a, b, c] = [ring(r, 0), ring(r, 0.01), ring(r * 0.8, 0.011)];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      face(m, [a[i], a[j], b[j], b[i]], shade(color, -0.3), [b[i][0] - p[0], b[i][1] - p[1], 0]);
      face(m, [b[i], b[j], c[j], c[i]], color, [0, 0, dir]);
    }
    face(m, ring(r * 0.8, 0.008), 0x16181a, [0, 0, dir]);
    for (const sign of [-1, 1]) face(m, [[p[0] + sign * r * 0.56, p[1] + r * 0.5, p[2] + dir * 0.011], [p[0] + sign * r * 0.3, p[1] + r * 0.5, p[2] + dir * 0.011], [p[0], p[1] - r * 0.12, p[2] + dir * 0.011], [p[0], p[1] - r * 0.62, p[2] + dir * 0.011]], color, [0, 0, dir], 1);
  }

  /** A tailpipe ending at z, round or oval, with a dark bore; on one side, or mirrored. */
  pipe(x: number, y: number, z: number, r: number | P2, { long = 0.22, color = silver as Color, both = false } = {}) {
    const [rx, ry] = typeof r === 'number' ? [r, r] : r,
      m = both ? this.t : this.one,
      n = 14;
    const ring = (k: number, zz: number) => Array.from({ length: n }, (_, i): Vec3 => [x + Math.cos((i * 2 * Math.PI) / n) * rx * k, y + Math.sin((i * 2 * Math.PI) / n) * ry * k, zz]);
    const [p0, p1, p2, p3] = [ring(1, z - long), ring(1, z), ring(0.82, z), ring(0.8, z - 0.03)];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        out: Vec3 = [p0[i][0] - x, p0[i][1] - y, 0];
      face(m, [p0[i], p0[j], p1[j], p1[i]], shade(color, -0.22), out);
      face(m, [p1[i], p1[j], p2[j], p2[i]], color, [0, 0, 1]);
      face(m, [p2[i], p2[j], p3[j], p3[i]], 0x3a3d40, [-out[0], -out[1], 0]);
    }
    face(m, p3, 0x0e0f10, [0, 0, 1]);
  }

  /** A bar standing on a surface, from a to b: a wiper's arm or blade. */
  bar(a: Vec3, b: Vec3, w: number, lift: Vec3, color: Color = black, [lo, hi]: P2 = [0.004, 0.017]) {
    const dir: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...dir);
    const wide: Vec3 = [((dir[1] * lift[2] - dir[2] * lift[1]) / l) * w, ((dir[2] * lift[0] - dir[0] * lift[2]) / l) * w, ((dir[0] * lift[1] - dir[1] * lift[0]) / l) * w];
    const p = (q: Vec3, sx: number, up: number): Vec3 => [q[0] + wide[0] * sx + lift[0] * up, q[1] + wide[1] * sx + lift[1] * up, q[2] + wide[2] * sx + lift[2] * up];
    face(this.one, [p(a, -0.6, hi), p(b, -0.6, hi), p(b, 0.6, hi), p(a, 0.6, hi)], shade(color, 0.12), lift);
    for (const s of [-1, 1]) face(this.one, [p(a, s, lo), p(b, s, lo), p(b, s * 0.6, hi), p(a, s * 0.6, hi)], color, [wide[0] * s, wide[1] * s, wide[2] * s]);
  }

  /** A point on the windshield (0) or rear window (1): x across, v up it from its foot. */
  private onGlass(end: 0 | 1, x: number, v: number): Vec3 {
    const foot = end ? this.rearFoot : this.cowl,
      rail = this.rail[end ? this.rail.length - 1 : 0];
    const u = Math.min(1, Math.abs(x) / lerp(foot(1)[0], rail[0], v));
    const p = this.slopeAt(end, u, v);
    return [x, p[1], p[2]];
  }

  /** An outline [x, y] on the rear window's slope, where that's a painted panel; the right half, mirrored, or with `one` just there. */
  onTail(outline: P2[], off: number, color: Color | [Color, Color], { one = false, layer = 1 } = {}) {
    const [a, b] = [this.onGlass(1, 0, 0), this.onGlass(1, 0, 1)];
    const l = Math.hypot(b[1] - a[1], b[2] - a[2]),
      out: Vec3 = [0, (a[2] - b[2]) / l, (b[1] - a[1]) / l];
    const ys = outline.map((p) => p[1]);
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const points = outline.map(([x, y]): Vec3 => {
      let v = clamp((y - a[1]) / (b[1] - a[1]), 0, 1);
      for (let i = 0; i < 3; i++) v = clamp(v + (y - this.onGlass(1, x, v)[1]) / (b[1] - a[1]), 0, 1);
      const p = this.onGlass(1, x, v);
      return [x, p[1] + out[1] * off, p[2] + out[2] * off];
    });
    face(one ? this.one : this.t, points, typeof color === 'number' ? color : ys.map((y) => mix(color[0], color[1], (y - y0) / (y1 - y0))), out, layer);
  }

  /** The bed behind a pickup's cab: its walls inside the rails, its ribbed floor, and the cab's back. */
  bed(from: number, floor: number, color: Color) {
    const line = this.ledge.filter((_, i) => this.wall[i].z >= from);
    const ahead: Vec3 = [line[0][0], line[0][1], from];
    const all = [[0, ahead[1], from] as Vec3, ahead, ...line];
    const low = (p: Vec3): Vec3 => [p[0], floor, p[2]];
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1], all[i]];
      if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 1e-5) continue;
      const [cx, cz] = [0, (from + line[line.length - 1][2]) / 2];
      const inward: Vec3 = [cx - (a[0] + b[0]) / 2, 0, cz - (a[2] + b[2]) / 2];
      face(this.t, [a, b, low(b), low(a)], [color, color, shade(color, -0.25), shade(color, -0.25)], i === 1 ? [0, 0, 1] : Math.abs(b[2] - a[2]) > Math.abs(b[0] - a[0]) ? [-1, 0, 0] : inward);
      if (i > 1) face(this.t, [low(a), low(b), [0, floor, b[2]], [0, floor, a[2]]].filter((p, k, q) => k === 0 || Math.hypot(p[0] - q[k - 1][0], p[2] - q[k - 1][2]) > 1e-6) as Vec3[], shade(color, -0.12), [0, 1, 0]);
    }
    const [wide, back] = [ahead[0] - 0.03, line[line.length - 1][2] - 0.02];
    for (let x = 0.07; x < wide; x += 0.14) this.t.box(x, floor + 0.006, (from + back) / 2, 0.05, 0.012, back - from - 0.06, shade(color, 0.05));
  }

  /** Tires carried on the car: standing against `z` (axis 'z') or lying (axis 'y'), with a pressed disc. */
  spare([x, y, z]: Vec3, axis: 'y' | 'z', r: number, w: number, disc: Color) {
    const n = 20,
      m = new MeshData();
    const at = (a: number, rr: number, h: number): Vec3 => (axis === 'y' ? [x + Math.cos(a) * rr, y + h, z + Math.sin(a) * rr] : [x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + h]);
    const section: [number, number, Color][] = [[r * 0.9, -w / 2, rubber], [r, -w * 0.36, shade(rubber, -0.12)], [r, w * 0.36, shade(rubber, -0.12)], [r * 0.9, w / 2, rubber], [r * 0.6, w / 2, shade(rubber, 0.06)], [r * 0.57, w * 0.42, disc], [r * 0.48, w * 0.2, disc], [r * 0.24, w * 0.24, disc], [r * 0.2, w * 0.34, shade(disc, -0.1)]];
    const up: Vec3 = axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i * 2 * Math.PI) / n, ((i + 1) * 2 * Math.PI) / n],
        round = at(a, 1, 0).map((v, k) => v - [x, y, z][k]) as Vec3;
      for (let k = 1; k < section.length; k++) {
        const [p, q] = [section[k - 1], section[k]];
        const [dr, dh] = [q[0] - p[0], q[1] - p[1]];
        face(m, [at(a, p[0], p[1]), at(b, p[0], p[1]), at(b, q[0], q[1]), at(a, q[0], q[1])], k > 5 ? q[2] : p[2], round.map((v, d) => v * dh - up[d] * dr) as Vec3);
      }
      // Tread blocks.
      if (i % 2) face(m, [at(a, r * 0.88, w / 2 + 0.004), at(b, r * 0.88, w / 2 + 0.004), at(b, r * 0.99, w * 0.38 + 0.004), at(a, r * 0.99, w * 0.38 + 0.004)], shade(rubber, 0.16), up, 1);
    }
    face(m, Array.from({ length: n }, (_, i) => at((i * 2 * Math.PI) / n, r * 0.2, w * 0.34)), 0x3a3e42, up);
    for (let i = 0; i < 8; i++) {
      const [cx, cy] = [Math.cos((i * Math.PI) / 4) * r * 0.4, Math.sin((i * Math.PI) / 4) * r * 0.4];
      face(m, Array.from({ length: 6 }, (_, k): Vec3 => {
        const [u, v] = [cx + Math.cos((k * Math.PI) / 3) * r * 0.05, cy + Math.sin((k * Math.PI) / 3) * r * 0.05];
        return axis === 'y' ? [x + u, y + w * 0.235, z + v] : [x + u, y + v, z + w * 0.235];
      }), 0x1c1e20, up, 1);
    }
    this.one.append(m.smooth(35));
  }

  /** Wipers on the windshield, [pivot x, tip x] each, or on the rear window. */
  wipers(end: 0 | 1, pairs: P2[], v0 = 0.02 + this.scuttle, rise = 0.1) {
    const [a, b] = [this.onGlass(end, 0, 0.1), this.onGlass(end, 0, 0.9)],
      l = Math.hypot(b[1] - a[1], b[2] - a[2]);
    const up: Vec3 = [0, Math.abs(b[2] - a[2]) / l, ((end ? 1 : -1) * (b[1] - a[1])) / l];
    for (const [x0, x1] of pairs) {
      this.bar(this.onGlass(end, x0, v0), this.onGlass(end, lerp(x0, x1, 0.55), v0 + rise), 0.009, up);
      this.bar(this.onGlass(end, x0 + (x1 - x0) * 0.1, v0 + rise * 0.98), this.onGlass(end, x1 + (x1 - x0) * 0.05, v0 + rise * 0.8), 0.006, up);
    }
  }

  /** Door mirrors: a housing tapering out to `x`, its glass facing back, on a foot in the window's corner. */
  mirrors(z: number, y: number, color: Color, { x = this.spec.width / 2 + 0.026, wide = 0.15, high = 0.1, deep = 0.12, foot = true, stalk = false, under = 0 as Color } = {}) {
    const inner = x - wide;
    const start = this.sidePoint([z, Math.max(y - high * 0.35, this.beltAt(z)[1] + 0.02)])[0];
    const ring = (xx: number, k: number): Vec3[] =>
      [[-0.5, 0.02], [-0.42, -0.42], [0.4, -0.5], [0.5, -0.34], [0.5, 0.42], [0.36, 0.5], [-0.26, 0.46], [-0.46, 0.28]].map(([dz, dy]): Vec3 => [xx, y + dy * high * k, z + dz * deep * k + deep * 0.16 * (1 - k)]);
    const m = new MeshData();
    m.tube([ring(inner, 0.7), ring(inner + wide * 0.14, 0.97), ring(x - wide * 0.14, 1), ring(x, 0.8)], (_, i) => (under && (i === 0 || i === 1) ? under : color));
    this.t.append(m.smooth(42));
    face(this.t, [[inner + 0.022, y - high * 0.36], [x - 0.018, y - high * 0.36], [x - 0.018, y + high * 0.36], [inner + 0.022, y + high * 0.36]].map(([px, py]): Vec3 => [px, py, z + deep / 2 + 0.002]), [0x4c6a78, 0x4c6a78, 0x9fb9c4, 0x9fb9c4], [0, 0, 1], 1);
    // An arm in to the glass's plane or the door's skin.
    const arm = stalk ? 0.022 : 0.05;
    this.t.box((start + inner) / 2 - 0.004, y - high * 0.28, z + 0.005, Math.max(0.03, inner - start + 0.03), stalk ? 0.022 : high * 0.34, arm, under || color);
    if (foot) {
      const b = this.beltAt(z)[1] + 0.004;
      this.onSide([[z - 0.13, b], [z + 0.07, b], [z + 0.07, b + 0.11]], 0.008, plastic, 1);
    }
  }

  // The greenhouse --------------------------------------------------------------------------------

  private railAt(z: number): Vec3 {
    return [along(this.rail.map((p): P2 => [p[2], p[0]]), z), along(this.rail.map((p): P2 => [p[2], p[1]]), z), z];
  }
  private beltAt(z: number): Vec3 {
    return [along(this.belt.map((p): P2 => [p[2], p[0]]), z), along(this.belt.map((p): P2 => [p[2], p[1]]), z), z];
  }
  /** A point of the side glass's plane at [z, y]. */
  sidePoint([z, y]: P2, off = 0): Vec3 {
    const b = this.beltAt(z),
      r = this.railAt(z),
      t = clamp((y - b[1]) / (r[1] - b[1] || 1), 0, 1);
    return [lerp(b[0], r[0], t) + 0.012 * Math.sin(Math.PI * t) + off * 0.93, y + off * 0.36, z];
  }
  /** An outline on the side glass's plane. */
  onSide(outline: P2[], off: number, color: Color, layer = 1) {
    let list = pieces(outline);
    const b = this.beltAt(0)[1],
      top = this.railAt(0.4)[1];
    for (const f of [0.33, 0.66]) {
      const y = lerp(b, top, f);
      list = list.flatMap((p) => [kept(p, (q) => y - q[1]), kept(p, (q) => q[1] - y)].filter((q) => q.length > 2 && area(q) > 1e-8));
    }
    for (const p of list) face(this.t, p.map((q) => this.sidePoint(q, off)), color, [1, 0.3, 0], layer);
  }

  private roofU() {
    const p = this.d.posts ?? 0.93;
    return [0, 0.25, 0.5, 0.75, p - 0.025, p, 1];
  }
  private roofGrid() {
    const n = this.rail.length - 1;
    return this.rail.map((r, i) =>
      this.roofU().map((u): Vec3 => [r[0] * u, r[1] + this.crownAt(r[2]) * (1 - u ** 2.4), r[2] + (i === 0 ? this.roofBow[0] : i === n ? this.roofBow[1] : 0) * (1 - u * u)]),
    );
  }
  /** The windshield's (0) or rear window's (1) surface, u out from its middle and v up it. */
  private slopeAt(end: 0 | 1, u: number, v: number): Vec3 {
    const r = this.rail[end ? this.rail.length - 1 : 0],
      bow = this.roofBow[end];
    const top: Vec3 = [r[0] * u, r[1] + this.crownAt(r[2]) * (1 - u ** 2.4), r[2] + bow * (1 - u * u)];
    const p = lerp3((end ? this.rearFoot : this.cowl)(u), top, v);
    const k = Math.sin(Math.PI * v) * (1 - u ** 4),
      [dy, dz] = this.bellies[end];
    return [p[0], p[1] + k * dy, p[2] + (end ? dz : -dz) * k];
  }

  /** A curved panel between an end's edge, a fender's edge and the glass's foot. */
  private panel(end: Vec3[], fender: Vec3[], foot: (u: number) => Vec3, profile: (z: number) => number, crown: number, pressed?: (u: number, t: number) => number) {
    const n = end.length - 1,
      far = foot(0),
      us = end.map((p) => p[0] / end[n][0]);
    const [za, zb] = [end[0][2], far[2]];
    const [pa, pb] = [profile(za), profile(zb)];
    return fender.map((edge) => {
      const t = clamp((edge[2] - fender[0][2]) / (fender[fender.length - 1][2] - fender[0][2] || 1), 0, 1);
      const z = lerp(za, zb, t);
      const middle: Vec3 = [0, lerp(end[0][1], far[1], t) + profile(z) - lerp(pa, pb, t) + crown * Math.sin(Math.PI * t), z];
      return us.map((u, j): Vec3 => {
        const f = end[j],
          b = foot(u);
        const e = [0, 1, 2].map((k) => lerp(f[k], b[k], t) + lerp(middle[k], edge[k], u) - lerp(lerp(end[0][k], end[n][k], u), lerp(far[k], foot(1)[k], u), t));
        return [Math.max(0, e[0]), e[1] + (pressed?.(u, t) ?? 0), e[2]];
      });
    });
  }

  /** The hood's shut line down its sides and, for `ahead`, across its front, `in` from the edge; and the trunk's. */
  shutTop(part: 'hood' | 'trunk', inward = 0.007, ahead = true) {
    const grid = part === 'hood' ? this.hoodGrid : this.deckGrid;
    if (!grid) return;
    const n = grid[0].length - 1;
    const run = [...(ahead ? grid[0].slice(0, n + 1) : []), ...grid.slice(ahead ? 1 : 0).map((row) => row[n])];
    for (let i = 1; i < run.length; i++) {
      const [a, b] = [run[i - 1], run[i]];
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      // In from the edge is toward the panel's middle.
      const mid = grid[Math.floor(grid.length / 2)][0];
      let nn: P2 = [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
      if (nn[0] * (mid[0] - a[0]) + nn[1] * (mid[2] - a[2]) < 0) nn = [-nn[0], -nn[1]];
      const p = (q: Vec3, d: number): Vec3 => [Math.max(0, q[0] + nn[0] * d), q[1] + 0.003, q[2] + nn[1] * d];
      face(this.t, [p(a, inward - 0.003), p(b, inward - 0.003), p(b, inward + 0.003), p(a, inward + 0.003)], black, [0, 1, 0], 3);
    }
  }

  /** An outline [x, z] on the hood, roof or trunk; the right half, mirrored, or with `one` just there. */
  onTop(outline: P2[], off: number, color: Color, { one = false, layer = 2 } = {}) {
    const step = 0.09;
    let list = pieces(outline);
    for (const k of [0, 1] as const) {
      const lo = Math.min(...outline.map((p) => p[k])),
        hi = Math.max(...outline.map((p) => p[k]));
      for (let v = lo + step; v < hi - 0.01; v += step) list = list.flatMap((p) => [kept(p, (q) => v - q[k]), kept(p, (q) => q[k] - v)].filter((q) => q.length > 2 && area(q) > 1e-8));
    }
    for (const p of list) {
      const q = p.map(([x, z]): Vec3 | null => {
        const y = this.topY(x, z);
        return y === null ? null : [x, y + off, z];
      });
      if (q.every((v) => v)) face(one ? this.one : this.t, q as Vec3[], color, [0, 1, 0], layer);
    }
  }

  /** Each side window's outline, [z, y], read off the plain model's panes, in its order. */
  private windows(): P2[][] {
    const { positions: p } = this.plain.body;
    const list: P2[][] = [];
    for (const { start, end } of this.plain.panes!) {
      let x = 0;
      for (let v = start; v < end; v++) x += p[v * 3];
      if (x / (end - start) < 0.1) continue;
      // The edges only one triangle has are the outline's.
      const key = (v: number) => `${p[v * 3 + 2].toFixed(4)},${p[v * 3 + 1].toFixed(4)}`;
      const edges = new Set<string>();
      for (let v = start; v < end; v += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [key(v + k), key(v + ((k + 1) % 3))];
          if (!edges.delete(`${b} ${a}`)) edges.add(`${a} ${b}`);
        }
      const next = new Map([...edges].map((e) => e.split(' ') as [string, string]));
      const first = next.keys().next().value!;
      const outline: P2[] = [];
      for (let at = first; outline.length <= next.size; ) {
        outline.push(at.split(',').map(Number) as P2);
        at = next.get(at)!;
        if (at === first || at === undefined) break;
      }
      // Without its near-straight corners, or ones a centimeter apart.
      for (let i = 0; i < outline.length && outline.length > 3; ) {
        const a = outline[(i + outline.length - 1) % outline.length],
          b = outline[i],
          c = outline[(i + 1) % outline.length];
        const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
        const [lu, lv] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
        if (lu < 0.012 || Math.abs(ux * vy - uy * vx) < 0.035 * lu * lv) outline.splice(i, 1);
        else i++;
      }
      list.push(wound(outline));
    }
    return list;
  }

  // Putting it together ---------------------------------------------------------------------------

  finish(wheel: MeshData): VehicleModel {
    const { d, wall, plain } = this;
    const body = this.shellMesh();
    const glass = this.greenhouse(body);
    body.append(this.t);
    body.mirrorX();
    this.lamps.mirrorX();
    this.brakes.mirrorX();
    this.reversing.mirrorX();
    body.append(this.one);

    // Wells round the wheels, and the floor under the glass, for a car with its windows broken.
    const inner = this.wellHalf();
    for (const a of this.axles) {
      // Arched like the openings, so its corners stay under a low hood.
      const low = Math.max(...d.foot, this.hubY * 0.7) + 0.02,
        R = this.arch + 0.004,
        from = Math.asin(clamp((low - this.hubY) / R, -0.9, 0.9));
      const ring = (x: number) =>
        Array.from({ length: 9 }, (_, i): Vec3 => {
          const g = lerp(from, Math.PI - from, i / 8);
          return [x, this.hubY + Math.sin(g) * R, a - Math.cos(g) * R];
        });
      body.tube([ring(-inner), ring(inner)], underbody);
    }
    const [, a0, a1] = this.marks,
      y = Math.min(this.ledge[a0][1], this.ledge[a1][1]) - 0.03;
    const x = Math.min(this.ledge[a0][0], this.ledge[a1][0]) - 0.04;
    face(body, [[-x, y, wall[a0].z + 0.03], [x, y, wall[a0].z + 0.03], [x, y, wall[a1].z - 0.03], [-x, y, wall[a1].z - 0.03]], 0x3e3b38, [0, 1, 0]);
    const panes = glass(body);
    return { ...plain, body, panes, plate: this.plateAt, lamps: this.lamps, brakes: this.brakes, ...(this.reversing.vertexCount && { reversing: this.reversing }), wheel };
  }

  private wellHalf() {
    return Math.min(0.68, this.spec.track / 2 - this.spec.wheelWidth / 2 - 0.02);
  }

  /** The wall with its holes, the underside, the shoulder, the hood and the trunk: the right half. */
  private shellMesh() {
    const { d, wall } = this;
    const shell = new MeshData(),
      m = new MeshData();
    const boxes = this.holes.map((h) => [Math.min(...h.map((p) => p[0])), Math.max(...h.map((p) => p[0])), Math.min(...h.map((p) => p[1])), Math.max(...h.map((p) => p[1]))]);
    const columns = wall.map((w) => {
      const [lo, hi] = [this.foot(w), this.topOf(w)];
      return [lo, ...this.rows, hi].map((y) => clamp(y, lo, Math.max(lo, hi)));
    });
    for (let i = 1; i < wall.length; i++) {
      const [a, b] = [wall[i - 1], wall[i]];
      const out: Vec3 = [a.nx + b.nx, 0, a.nz + b.nz];
      const mid = this.station((a.s + b.s) / 2);
      for (let r = 1; r < columns[i].length; r++) {
        const [a0, a1, b0, b1] = [columns[i - 1][r - 1], columns[i - 1][r], columns[i][r - 1], columns[i][r]];
        if (a1 - a0 < 1e-5 && b1 - b0 < 1e-5) continue;
        const zone = d.zone?.(mid, (a0 + a1 + b0 + b1) / 4) ?? undefined;
        const tone = (y: number) => this.painted(y, zone);
        const cell: P2[] = [[a.s, a0], [b.s, b0], [b.s, b1], [a.s, a1]];
        const [y0, y1] = [Math.min(a0, b0), Math.max(a1, b1)];
        const cut = this.holes.filter((_, k) => boxes[k][0] < b.s && boxes[k][1] > a.s && boxes[k][2] < y1 && boxes[k][3] > y0);
        if (!cut.length) {
          const p = [this.on(a, a0), this.on(b, b0), this.on(b, b1), this.on(a, a1)],
            c = [tone(a0), tone(b0), tone(b1), tone(a1)];
          face(shell, [p[0], p[1], p[2]], [c[0], c[1], c[2]], out);
          face(shell, [p[0], p[2], p[3]], [c[0], c[2], c[3]], out);
          continue;
        }
        let list: P2[][] = [cell];
        for (const hole of cut) list = minus(list, hole);
        for (const p of list) face(shell, p.map(([s, y]) => this.at(s, y)), p.map(([, y]) => tone(y)), out);
      }
    }
    // Underneath, in to the middle: the wheels' ceilings and the floor.
    const inner = this.wellHalf() - 0.02;
    skin(
      m,
      wall.map((w) => {
        const y = this.foot(w),
          z = clamp(w.z, d.nose + 0.06, d.tail - 0.06);
        return [this.on(w, y), [Math.min(w.x, inner), y, z], [0, y, z]];
      }),
      () => underbody,
      () => [0, -1, 0],
    );
    // The shoulder: the wall's top edge rounded over, all the way round.
    const rows = wall.map((w, i) => [this.on(w, this.topOf(w)), ...this.shoulder[i]]);
    for (let i = 1; i < wall.length; i++) {
      const w = wall[i - 1],
        y = this.topOf(w) + 0.02,
        color = this.painted(y, d.zone?.(w, y) ?? undefined);
      skin(shell, [rows[i - 1], rows[i]], () => color, () => [w.nx + wall[i].nx, 1, w.nz + wall[i].nz]);
    }
    skin(shell, this.hoodGrid, (i, j) => this.painted(this.hoodGrid[i][j][1]), () => [0, 1, 0]);
    if (this.deckGrid) skin(shell, this.deckGrid, (i, j) => this.painted(this.deckGrid![i][j][1]), () => [0, 1, 0]);
    markPaint(shell, this.paint);
    return level(shell.smooth(38)).append(level(m.smooth(30)));
  }

  /** The posts, roof and frames, onto the right half; returns what lays the glass, once both halves are there. */
  private greenhouse(body: MeshData) {
    const { d } = this;
    const shell = new MeshData(),
      m = new MeshData();
    const posts = this.painted(9, d.postPaint),
      roof = this.painted(9, d.roofPaint);
    const zy = (p: Vec3): P2 => [p[2], p[1]];
    const [frame, frameColor] = d.frame ?? [0, black];
    const [f, g] = [this.belt[0], this.rail[0]],
      [e, h] = [this.belt[this.belt.length - 1], this.rail[this.rail.length - 1]];
    const holes = this.windows().map((w) => {
      // Inside the posts at both ends and the belt, wherever the plain car's glass ran past them.
      const post = (a: Vec3, b: Vec3, dir: number) => ([z, y]: P2) => (dir * ((z - a[2]) * (b[1] - a[1]) - (y - a[1]) * (b[2] - a[2]))) / Math.hypot(b[1] - a[1], b[2] - a[2]) - 0.022 - frame;
      const cut = kept(kept(w, post(f, g, 1)), post(e, h, -1)).map(([z, y]): P2 => [z, Math.max(y, this.beltAt(z)[1] + 0.01 + frame)]);
      return rounded(cut.filter((p, i) => Math.hypot(p[0] - cut[(i + 1) % cut.length][0], p[1] - cut[(i + 1) % cut.length][1]) > 0.012), d.corners ?? 0.045);
    });
    // Each window's own part of the side, cut from its neighbors' halfway along the posts between them.
    const order = holes.map((_, i) => i).sort((a, b) => holes[a].reduce((t, p) => t + p[0], 0) / holes[a].length - holes[b].reduce((t, p) => t + p[0], 0) / holes[b].length);
    const whole = [...this.belt.map(zy), ...this.rail.map(zy).reverse()];
    /** How far ahead (-1) or behind (1) a window reaches at height y. */
    const reach = (w: P2[], y: number, dir: number) => {
      let best = -Infinity;
      w.forEach((p, i) => {
        const q = w[(i + 1) % w.length];
        if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) best = Math.max(best, dir * lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1])));
      });
      return best === -Infinity ? null : best * dir;
    };
    const lines: ((p: P2) => number)[] = [];
    const gaps: [P2, P2, P2, P2][] = [];
    for (let k = 1; k < order.length; k++) {
      const [a, b] = [holes[order[k - 1]], holes[order[k]]];
      const low = Math.max(Math.min(...a.map((p) => p[1])), Math.min(...b.map((p) => p[1]))) + 0.05,
        high = Math.min(Math.max(...a.map((p) => p[1])), Math.max(...b.map((p) => p[1]))) - 0.05;
      const ends = [low, Math.max(high, low + 0.01)].map((y): [number, number, number] => [y, reach(a, y, 1)!, reach(b, y, -1)!]);
      const at = (y: number, n: 1 | 2) => lerp(ends[0][n], ends[1][n], (y - ends[0][0]) / (ends[1][0] - ends[0][0]));
      lines.push(([z, y]) => (at(y, 1) + at(y, 2)) / 2 - z);
      const [y0, y1] = [Math.min(...a.map((p) => p[1]), ...b.map((p) => p[1])) - 0.002, high + 0.05];
      gaps.push([[at(y0, 1), y0], [at(y0, 2), y0], [at(y1, 2), y1], [at(y1, 1), y1]]);
    }
    const glassy: Vec3[][][] = [];
    order.forEach((n, k) => {
      const hole = holes[n];
      const c: P2 = [hole.reduce((t, p) => t + p[0], 0) / hole.length, hole.reduce((t, p) => t + p[1], 0) / hole.length];
      let outline = whole;
      if (k > 0) outline = kept(outline, (p) => -lines[k - 1](p));
      if (k < lines.length) outline = kept(outline, lines[k]);
      annulus(shell, outline, hole, (p) => this.sidePoint(p), posts, [1, 0.3, 0]);
      // A rubber seal all round, standing a little proud, and the glass set back inside it.
      const last = hole.length,
        inner = grown(hole, -0.013),
        outer = frame ? grown(hole, frame) : [];
      for (let q = 0; q < last; q++) {
        const r = (q + 1) % last;
        const side = (p: P2, off: number) => this.sidePoint(p, off);
        if (frame) face(m, [side(outer[q], 0.0025), side(outer[r], 0.0025), side(hole[r], 0.0025), side(hole[q], 0.0025)], frameColor, [1, 0.3, 0], 1);
        face(m, [side(hole[q], 0.004), side(hole[r], 0.004), side(inner[r], 0.004), side(inner[q], 0.004)], rubber, [1, 0.3, 0], 1);
        face(m, [side(inner[q], 0.004), side(inner[r], 0.004), side(inner[r], -0.007), side(inner[q], -0.007)], black, [0, c[1] - (inner[q][1] + inner[r][1]) / 2, c[0] - (inner[q][0] + inner[r][0]) / 2]);
      }
      glassy[n] = pieces(inner).filter((piece) => area(piece) > 2e-4).map((piece) => piece.map((p) => this.sidePoint(p, -0.007)));
    });
    for (const i of d.darkPosts ?? []) {
      const g = gaps[i];
      if (g) this.onSide([[g[0][0] - 0.004, g[0][1] - frame], [g[1][0] + 0.004, g[1][1] - frame], [g[2][0] + 0.004, g[2][1] + frame], [g[3][0] - 0.004, g[3][1] + frame]], 0.003, frameColor, 2);
    }
    if (d.bright) {
      // Round the windows' common outline, just outside their frames.
      const line = hull(holes.flatMap((h) => grown(h, frame + 0.001))),
        ring = grown(line, d.bright);
      line.forEach((p, i) => {
        const j = (i + 1) % line.length;
        for (let a = 0, n = Math.ceil(Math.hypot(line[j][0] - p[0], line[j][1] - p[1]) / 0.12); a < n; a++) {
          const on = (l: P2[], t: number): P2 => [lerp(l[i][0], l[j][0], t), lerp(l[i][1], l[j][1], t)];
          face(m, [this.sidePoint(on(line, a / n), 0.006), this.sidePoint(on(line, (a + 1) / n), 0.006), this.sidePoint(on(ring, (a + 1) / n), 0.004), this.sidePoint(on(ring, a / n), 0.004)], silver, [1, 0.3, 0], 2);
        }
      });
    }

    // The roof, the windshield and the rear window share their divisions across.
    const top = this.roofGrid(),
      us = this.roofU();
    skin(shell, top, (_, j) => ((d.gutter !== undefined && j === 5) || (d.glassRoof && j < 5) ? null : roof), () => [0, 1, 0]);
    if (d.glassRoof) skin(m, top, (_, j) => (j === 4 ? black : null), () => [0, 1, 0]);
    if (d.gutter !== undefined) skin(m, top, (_, j) => (j === 5 ? d.gutter! : null), () => [0, 1, 0]);
    const hasRear = this.s.glassEdges.some((g, i) => g && i > 0 && !(this.scuttle && i <= this.s.glassEdges.indexOf(true) + 1));
    const [f0, f1] = d.shield ?? [Math.max(0.045, this.scuttle + 0.02), 0.955],
      [b0, b1] = d.rear ?? [0.045, 0.955];
    const slopes = ([[0, f0, f1], [1, b0, b1]] as const).map(([end, lo, hi]) => [0, lo, lo + 0.03, lerp(lo, hi, 0.36), lerp(lo, hi, 0.68), hi - 0.03, hi, 1].map((v) => us.map((u) => this.slopeAt(end, u, v))));
    slopes.forEach((grid, end) => {
      const out: Vec3 = [0, 0.6, end ? 1 : -1];
      const solid = end === 1 && !hasRear;
      const kind = (i: number, j: number) => (solid || j === 5 || i === 0 || i === 6 ? 'paint' : j === 4 || i === 1 || i === 5 ? 'black' : null);
      skin(shell, grid, (i, j) => (kind(i, j) === 'paint' ? (end === 0 && i === 0 && !this.scuttle ? black : i === 6 ? roof : posts) : null), () => out);
      skin(m, grid, (i, j) => (kind(i, j) === 'black' ? black : null), () => out);
    });
    markPaint(shell, this.paint);
    body.append(level(shell.smooth(38))).append(level(m.smooth(30)));

    return (whole: MeshData) => {
      const panes: Pane[] = [];
      const [low, high] = [this.belt[0][1], this.rail[3][1]];
      const tint = (p: Vec3) => mix(pane.bottom, pane.top, clamp((p[1] - low) / (high - low), 0, 1));
      const glaze = (kind: Pane['kind'], polygons: Vec3[][], out: Vec3) => {
        const start = whole.vertexCount;
        const glass = new MeshData();
        for (const p of polygons) face(glass, p, p.map(tint), out);
        whole.append(glass.smooth(30));
        panes.push({ start, end: whole.vertexCount, kind });
      };
      const cells = (grid: Vec3[][], from = 2, to = 5) => {
        const list: Vec3[][] = [];
        for (const sign of [1, -1])
          for (let i = from; i < to; i++)
            for (let j = 0; j < 4; j++) {
              const q = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]].map((p) => (sign > 0 ? p : flip(p)));
              list.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
            }
        return list;
      };
      glaze('windshield', cells(slopes[0]), [0, 0.6, -1]);
      if (hasRear) glaze('window', [...(d.glassRoof ? cells(top, 0, top.length - 1) : []), ...cells(slopes[1])], [0, d.glassRoof ? 1 : 0.6, d.glassRoof ? 0.3 : 1]);
      for (const sign of [-1, 1])
        for (const g of glassy) {
          glaze('window', g.map((piece) => piece.map((p) => (sign > 0 ? p : flip(p)))), [sign, 0.3, 0]);
          // One even curve over the whole pane, whichever way it was cut into triangles.
          const all = g.flat(),
            midZ = all.reduce((sum, p) => sum + p[2], 0) / all.length,
            lean = Math.tan((this.s.lean * Math.PI) / 180);
          for (let v = panes[panes.length - 1].start; v < whole.vertexCount; v++) {
            const [y, z] = [whole.positions[v * 3 + 1], whole.positions[v * 3 + 2]];
            const [ny, nz] = [lean + (y - (low + high) / 2) * 0.3, (z - midZ) * 0.08],
              l = Math.hypot(1, ny, nz);
            [sign / l, ny / l, nz / l].forEach((c, k) => (whole.normals[v * 3 + k] = c));
          }
        }
      return panes;
    };
  }
}

/** The middle of a half that will be mirrored faces straight ahead, so no crease shows where the halves meet. */
function level(m: MeshData) {
  for (let v = 0; v < m.vertexCount; v++) {
    const n = m.normals;
    if (Math.abs(m.positions[v * 3]) > 1e-5 || Math.abs(n[v * 3]) > 0.6) continue;
    const l = Math.hypot(n[v * 3 + 1], n[v * 3 + 2]);
    n[v * 3] = 0;
    n[v * 3 + 1] /= l;
    n[v * 3 + 2] /= l;
  }
  return m;
}

/** The outline round a set of points, as a string pulled tight. */
function hull(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]) => {
    const out: P2[] = [];
    for (const c of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

/** A wheel up close: a rounded tire, a rim lip, spokes with depth or a pressed disc, a brake behind and a cap. */
export function closeWheel(spec: CarSpec, look: WheelLook) {
  const m = new MeshData();
  const r = spec.wheelRadius,
    w = spec.wheelWidth / 2,
    n = look.spokes ? 28 : 24,
    { color, rim } = look,
    dish = look.dish ?? 0;
  const ring = (x: number, rr: number, count = n) => Array.from({ length: count }, (_, i): Vec3 => [x, Math.sin((i * 2 * Math.PI) / count) * rr * r, Math.cos((i * 2 * Math.PI) / count) * rr * r]);
  const wall = 1 - rim;
  const section: [number, number, Color][] = [
    [w * 0.35 - dish, rim - 0.065, shade(color, -0.3)],
    [w * 0.9, rim - 0.01, color],
    [w + 0.003, rim, shade(color, 0.12)],
    [w + 0.003, rim + 0.022, shade(rubber, -0.25)],
    [w * 1.0, rim + wall * 0.2, rubber],
    [w + 0.004, rim + wall * 0.48, shade(rubber, 0.06)],
    [w * 0.93, rim + wall * 0.83, rubber],
    [w * 0.74, 1, shade(rubber, -0.12)],
    [0, 1, shade(rubber, -0.12)],
  ];
  const between = (a: Vec3[], b: Vec3[], c: Color, out: (p: Vec3) => Vec3) => {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face(m, [a[i], a[j], b[j], b[i]], c, out(a[i]));
    }
  };
  for (const sign of [-1, 1]) {
    const X = (x: number) => x * sign;
    const across: Vec3 = [sign, 0, 0];
    for (let k = 1; k < section.length; k++) {
      const [a, b] = [section[k - 1], section[k]];
      const dr = (b[1] - a[1]) * r,
        dx = b[0] - a[0];
      between(ring(X(a[0]), a[1]), ring(X(b[0]), b[1]), a[2], k === 1 ? (q) => [sign, -q[1] * 2, -q[2] * 2] : (q) => [sign * dr, (-dx * q[1]) / (a[1] * r), (-dx * q[2]) / (a[1] * r)]);
    }
    if (look.knobs)
      for (let i = 0; i < n; i += 2) {
        // Blocks wrapping from the tread down the shoulder.
        const a0 = ((i + 0.15) * 2 * Math.PI) / n,
          a1 = ((i + 1.25) * 2 * Math.PI) / n;
        const p = (a: number, rr: number, x: number): Vec3 => [X(x), Math.sin(a) * rr * r, Math.cos(a) * rr * r];
        face(m, [p(a0, 0.88, w + 0.003), p(a1, 0.88, w + 0.003), p(a1, 0.97, w * 0.93), p(a0, 0.97, w * 0.93)], shade(rubber, 0.16), across, 1);
      }
    const face0 = w * 0.42 - dish;
    // The dark behind the spokes, the brake disc in it, and its caliper.
    face(m, ring(X(w * 0.35 - dish), rim - 0.065), 0x17181a, across);
    if (look.spokes) {
      face(m, ring(X(face0), rim * 0.68, 20), 0x767c80, across);
      if (look.caliper !== undefined) {
        const p = (a: number, rr: number): Vec3 => [X(face0 + 0.012), Math.sin(a) * rr * r, Math.cos(a) * rr * r];
        const arc = [0, 1, 2, 3].map((k) => 0.55 + k * 0.27);
        for (let k = 1; k < arc.length; k++) face(m, [p(arc[k - 1], rim * 0.42), p(arc[k], rim * 0.42), p(arc[k], rim * 0.8), p(arc[k - 1], rim * 0.8)], look.caliper, across, 1);
      }
    }
    const at = (a: number, rr: number, side: number, x: number): Vec3 => [X(x - dish), (Math.sin(a) * rr + Math.cos(a) * side) * r, (Math.cos(a) * rr - Math.sin(a) * side) * r];
    const hub = look.hub ?? 0.2;
    if (look.spokes)
      for (let k = 0; k < look.spokes; k++)
        for (const part of look.split ? [-1, 1] : [0]) {
          const a = (k * 2 * Math.PI) / look.spokes + Math.PI / 2;
          const profile = (rr: number, wide: number, x: number, drop: number, shift: number) => [at(a, rr, shift - wide - 0.016, x - drop), at(a, rr, shift - wide, x), at(a, rr, shift + wide, x), at(a, rr, shift + wide + 0.016, x - drop)];
          const split = (look.split ?? 0) * part;
          const rows = [profile(hub * 0.75, look.wide[0], w + 0.004, 0.03, split * 0.25), profile(lerp(hub, rim, 0.45), look.wide[1], w + 0.001, 0.03, split * 0.65), profile(rim - 0.01, look.wide[2], w - 0.006, 0.02, split)];
          for (let q = 1; q < rows.length; q++) {
            const [p, o] = [rows[q - 1], rows[q]];
            face(m, [p[1], p[2], o[2], o[1]], color, across);
            face(m, [p[0], p[1], o[1], o[0]], shade(color, -0.28), [sign * 0.3, -Math.cos(a), Math.sin(a)]);
            face(m, [p[2], p[3], o[3], o[2]], shade(color, -0.28), [sign * 0.3, Math.cos(a), -Math.sin(a)]);
          }
        }
    else {
      // A pressed disc: a raised ring, holes round it, and a hub.
      const plate: [number, number][] = [
        [w * 0.55 - dish, rim - 0.045],
        [w * 0.82 - dish, rim * 0.8],
        [w * 0.82 - dish, rim * 0.62],
        [w * 0.6 - dish, rim * 0.46],
        [w * 0.6 - dish, hub],
      ];
      for (let k = 1; k < plate.length; k++) between(ring(X(plate[k - 1][0]), plate[k - 1][1]), ring(X(plate[k][0]), plate[k][1]), shade(color, k === 3 ? -0.12 : 0), () => across);
      const [where, size] = look.hole ?? [0.71, 0.055];
      for (let k = 0; k < (look.holes ?? 0); k++) {
        const a = (k * 2 * Math.PI) / look.holes!;
        const c: Vec3 = [X(w * 0.82 - dish + 0.002), Math.sin(a) * rim * where * r, Math.cos(a) * rim * where * r];
        face(m, Array.from({ length: 7 }, (_, i): Vec3 => [c[0], c[1] + Math.sin((i * 2 * Math.PI) / 7) * size * r, c[2] + Math.cos((i * 2 * Math.PI) / 7) * size * r]), 0x141517, across, 1);
      }
    }
    // The hub and its cap.
    const x = look.spokes ? w - dish : w * 0.6 - dish;
    const [h0, h1, h2] = [ring(X(x - 0.02), hub, 16), ring(X(x + 0.012), hub * 0.94, 16), ring(X(Math.min(w + 0.012, x + 0.018)), hub * 0.6, 16)];
    between(h0, h1, shade(color, -0.12), (q) => [0, q[1], q[2]]);
    between(h1, h2, color, () => across);
    face(m, h2, look.cap ?? 0x3a3e42, across);
    if (look.spokes)
      for (let k = 0; k < 5; k++) {
        const a = ((k + 0.5) * 2 * Math.PI) / 5;
        const c = at(a, hub * 0.76, 0, 0);
        face(m, Array.from({ length: 6 }, (_, i): Vec3 => [X(x + 0.0165), c[1] + Math.sin((i * Math.PI) / 3) * 0.014 * r * 1.6, c[2] + Math.cos((i * Math.PI) / 3) * 0.014 * r * 1.6]), 0x24272a, across, 2);
      }
  }
  return m.smooth(32);
}
