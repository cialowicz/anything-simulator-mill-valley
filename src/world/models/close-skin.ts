// Drawing on curved skins, for the close-up bodies that aren't cars': trucks, buses, aircraft and
// boats (specs/50-vehicle-silhouettes.md#other-vehicles-up-close).
//
// A skin is any surface with two measures on it, u and v: round a cab and up it, along a fuselage
// and round it. Panels, windows, seams, vents and lamps are flat outlines in (u, v), cut wherever
// the skin bends and shaded by the skin itself, so they follow it.
import { gradient, MeshData, mix, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import { textBoxes, textWidth } from '../pixel-font';
import { face, grown, kept, lerp, lerp3, pieces, type P2 } from './close-kit';

export const chrome = 0xc4cad0,
  gasket = 0x1d1f21,
  shadow = 0x15171a;
export const glassy: [Color, Color] = [0x1b3443, 0x5f97a8];

/** One color, two from an outline's bottom to its top, or a color for each point. */
export type Tint = Color | [Color, Color] | ((p: Vec3) => Color);

export interface Skin {
  /** The point at (u, v), and `off` m out from it. */
  at(u: number, v: number, off?: number): Vec3;
  /** Which way the skin faces there. */
  normal(u: number, v: number): Vec3;
  /** Where a panel has to be cut to follow it. */
  us: number[];
  vs: number[];
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** A skin from a function of (u, v); `out` points roughly outward from it at the point `probe`. */
export function skinOf(at: (u: number, v: number) => Vec3, us: number[], vs: number[], out: Vec3 | ((p: Vec3) => Vec3), probe: P2 = [lerp(us[0], us[us.length - 1], 0.5), lerp(vs[0], vs[vs.length - 1], 0.5)]): Skin {
  const e = 1e-3;
  const raw = (u: number, v: number) => unit(cross(sub(at(u + e, v), at(u - e, v)), sub(at(u, v + e), at(u, v - e))));
  const hint = typeof out === 'function' ? out(at(...probe)) : out;
  const sign = dot(raw(...probe), hint) < 0 ? -1 : 1;
  const normal = (u: number, v: number): Vec3 => {
    const n = raw(u, v);
    return [n[0] * sign, n[1] * sign, n[2] * sign];
  };
  return { normal, us, vs, at: (u, v, off = 0) => (off ? plus(at(u, v), normal(u, v), off) : at(u, v)) };
}

/** A flat skin: `origin` plus u along one direction and v along another. */
export const flat = (origin: Vec3, along: Vec3, up: Vec3, out: Vec3): Skin => skinOf((u, v) => plus(plus(origin, along, u), up, v), [], [], out, [0, 0]);

/** A line of points [a, b, radius] with its corners rounded, measured along its length. */
export class Path {
  readonly length: number;
  /** Where it bends: each rounded corner's steps. */
  readonly bends: number[] = [];
  private readonly runs: { s: number; l: number; from: P2; to: P2; center?: P2; r?: number; a0?: number; a1?: number }[] = [];
  constructor(points: readonly (readonly [number, number, number?])[], steps = 4) {
    let s = 0,
      from: P2 = [points[0][0], points[0][1]];
    const line = (to: P2) => {
      const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (l > 1e-6) this.runs.push({ s, l, from, to });
      s += l;
      from = to;
    };
    for (let i = 1; i < points.length; i++) {
      const p: P2 = [points[i][0], points[i][1]],
        next = points[i + 1],
        r = points[i][2] ?? 0;
      if (!next || !r) {
        line(p);
        if (next) this.bends.push(s);
        continue;
      }
      const a = unit([points[i - 1][0] - p[0], points[i - 1][1] - p[1], 0]),
        b = unit([next[0] - p[0], next[1] - p[1], 0]);
      const half = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2;
      const back = r / Math.tan(half);
      line([p[0] + a[0] * back, p[1] + a[1] * back]);
      const m = unit([a[0] + b[0], a[1] + b[1], 0]);
      const center: P2 = [p[0] + (m[0] * r) / Math.sin(half), p[1] + (m[1] * r) / Math.sin(half)];
      const end: P2 = [p[0] + b[0] * back, p[1] + b[1] * back];
      const a0 = Math.atan2(from[1] - center[1], from[0] - center[0]);
      let turn = Math.atan2(end[1] - center[1], end[0] - center[0]) - a0;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const l = Math.abs(turn) * r;
      this.runs.push({ s, l, from, to: end, center, r, a0, a1: a0 + turn });
      for (let k = 0; k <= steps; k++) this.bends.push(s + (l * k) / steps);
      s += l;
      from = end;
    }
    this.length = s;
  }
  /** The point `s` along it; beyond an end, straight on. */
  at(s: number): P2 {
    const run = this.runs.find((r) => s <= r.s + r.l) ?? this.runs[this.runs.length - 1];
    const t = (s - run.s) / run.l;
    if (!run.center || t < 0 || t > 1) return [lerp(run.from[0], run.to[0], t), lerp(run.from[1], run.to[1], t)];
    const a = lerp(run.a0!, run.a1!, t);
    return [run.center[0] + Math.cos(a) * run.r!, run.center[1] + Math.sin(a) * run.r!];
  }
  /** How far along its straight runs reach `value` on axis 0 or 1; the first run mostly along that axis, or the `nth`. */
  where(axis: 0 | 1, value: number, nth = 0) {
    const runs = this.runs.filter((r) => !r.center && Math.abs(r.to[axis] - r.from[axis]) > Math.abs(r.to[1 - axis] - r.from[1 - axis]));
    const run = runs[Math.min(nth, runs.length - 1)];
    return run.s + ((value - run.from[axis]) / (run.to[axis] - run.from[axis])) * run.l;
  }
}

export interface Wrap extends Skin {
  plan: Path;
  section: Path;
  /** u at x across the front, at z along the side, and at x across the back. */
  front(x: number): number;
  side(z: number): number;
  back(x: number): number;
  /** v at height y up the wall. */
  up(y: number): number;
  /** The right half's outline at v, front to back. */
  ring(v: number, off?: number): Vec3[];
}

/**
 * The right half of a boxy body: a wall round its `plan` ([x, z, corner radius] from the middle of
 * the front to the middle of the back), standing in and up along its `section` ([how far in, y,
 * corner radius] from the bottom). `warp` then leans or tapers it.
 */
export function wrap(plan: readonly (readonly [number, number, number?])[], section: readonly (readonly [number, number, number?])[], { warp = (p: Vec3) => p, steps = 4 } = {}): Wrap {
  const p = new Path(plan, steps),
    s = new Path(section, steps);
  const e = 1e-3;
  const skin = skinOf(
    (u, v) => {
      const [x, z] = p.at(u),
        [a, b] = [p.at(u - e), p.at(u + e)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [inset, y] = s.at(v);
      return warp([x - ((b[1] - a[1]) / l) * inset, y, z + ((b[0] - a[0]) / l) * inset]);
    },
    p.bends,
    s.bends,
    [1, 0, 0],
    [p.where(1, (plan[1][1] + plan[2][1]) / 2), 0.01],
  );
  return {
    ...skin,
    plan: p,
    section: s,
    front: (x) => p.where(0, x),
    side: (z) => p.where(1, z),
    back: (x) => p.where(0, x, 1),
    up: (y) => s.where(1, y),
    ring: (v, off = 0) => [0, ...new Set(p.bends), p.length].sort((a, b) => a - b).map((u) => skin.at(u, v, off)),
  };
}

export interface Hoop extends Skin {
  profile: Path;
  /** v at height y up the side. */
  up(y: number): number;
  /** The right half's outline at z, from its bottom to its top's middle. */
  ring(z: number): Vec3[];
}

/**
 * The right half of a long body with one profile, [x, y, corner radius] from its bottom edge up its
 * side to the middle of its top; u runs along z. `inset` draws it in, m, toward its ends.
 */
export function hoop(profile: readonly (readonly [number, number, number?])[], zs: number[], inset: (z: number) => number = () => 0, steps = 4): Hoop {
  const p = new Path(profile, steps),
    e = 1e-3;
  /** Straight out from the profile, between its two sides where it bends. */
  const out = (v: number): P2 => {
    const [a, b] = [p.at(v - e), p.at(v + e)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
  };
  const normal = (z: number, v: number) => unit([...out(v), (inset(z + e) - inset(z - e)) / (2 * e)]);
  const skin: Skin = {
    us: zs,
    vs: p.bends,
    normal,
    at: (z, v, off = 0) => {
      const [x, y] = p.at(v),
        n = out(v),
        k = inset(z);
      const at: Vec3 = [x - n[0] * k, y - n[1] * k, z];
      return off ? plus(at, normal(z, v), off) : at;
    },
  };
  return { ...skin, profile: p, up: (y) => p.where(1, y), ring: (z) => [0, ...new Set(p.bends), p.length].sort((a, b) => a - b).map((v) => skin.at(z, v)) };
}

/** Convex pieces with convex holes cut out of them. */
function without(list: P2[][], holes: readonly P2[][]) {
  const size = (q: P2[]) => Math.abs(q.reduce((t, a, i) => t + a[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * a[1], 0)) / 2;
  let out = list;
  for (const hole of holes.flatMap((h) => pieces(h))) {
    // Along its longest edges first, so its rounded corners only nick what's left.
    const edges = hole.map((a, i) => [a, hole[(i + 1) % hole.length]] as const).sort((x, y) => Math.hypot(y[1][0] - y[0][0], y[1][1] - y[0][1]) - Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]));
    const next: P2[][] = [];
    for (const piece of out) {
      let rest = piece;
      for (const [a, b] of edges) {
        if (rest.length < 3) break;
        const inside = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        const off = kept(rest, (p) => -inside(p));
        if (off.length > 2 && size(off) > 1e-7) next.push(off);
        rest = kept(rest, inside);
      }
    }
    out = next;
  }
  return out;
}

/** Convex pieces cut at each of `cuts` along an axis. */
function cutAt(list: P2[][], axis: 0 | 1, cuts: readonly number[]) {
  return list.flatMap((piece) => {
    const [lo, hi] = [Math.min(...piece.map((p) => p[axis])), Math.max(...piece.map((p) => p[axis]))];
    const within = [...new Set(cuts)].filter((c) => c > lo + 1e-5 && c < hi - 1e-5).sort((a, b) => a - b);
    const out: P2[][] = [];
    let rest = piece;
    for (const c of within) {
      out.push(kept(rest, (p) => c - p[axis]));
      rest = kept(rest, (p) => p[axis] - c);
    }
    out.push(rest);
    return out.filter((q) => q.length > 2);
  });
}

const colorAt = (tint: Tint, p: Vec3, t: number): Color => (typeof tint === 'number' ? tint : typeof tint === 'function' ? tint(p) : mix(tint[0], tint[1], Math.max(0, Math.min(1, t))));

/** One triangle with a normal at each corner, wound to face them. */
export function triangle(m: MeshData, p: [Vec3, Vec3, Vec3], n: [Vec3, Vec3, Vec3], c: [Color, Color, Color], layer = 0) {
  const g = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (Math.hypot(...g) < 1e-9) return;
  const facing = n[0].map((v, i) => v + n[1][i] + n[2][i]) as Vec3;
  for (const k of dot(g, facing) >= 0 ? [0, 1, 2] : [0, 2, 1]) {
    m.positions.push(...p[k]);
    m.normals.push(...n[k]);
    m.colors.push((c[k] >> 16) & 255, (c[k] >> 8) & 255, c[k] & 255, 255 - layer);
  }
}

/** Lays an outline on a skin, `off` out from it, with holes cut in it. */
export function patch(m: MeshData, skin: Skin, outline: P2[], tint: Tint, { off = 0, layer = 0, holes = [] as P2[][] } = {}) {
  const vs = outline.map((p) => p[1]);
  const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
  for (const q of cutAt(cutAt(without(pieces(outline), holes), 0, skin.us), 1, skin.vs)) {
    const at = q.map(([u, v]) => skin.at(u, v, off)),
      n = q.map(([u, v]) => skin.normal(u, v)),
      c = at.map((p, i) => colorAt(tint, p, (q[i][1] - lo) / (hi - lo || 1)));
    for (let i = 1; i + 1 < q.length; i++) triangle(m, [at[0], at[i], at[i + 1]], [n[0], n[i], n[i + 1]], [c[0], c[i], c[i + 1]], layer);
  }
}

/** A strip between two outlines point for point, each its own way out from the skin; it faces `toward`. */
export function band(m: MeshData, skin: Skin, a: P2[], offA: number, b: P2[], offB: number, tint: Tint, toward: 'out' | 'in' | 'face', layer = 0, closed = true) {
  const mid: P2 = [a.reduce((t, p) => t + p[0], 0) / a.length, a.reduce((t, p) => t + p[1], 0) / a.length];
  const middle = skin.at(...mid);
  for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
    const j = (i + 1) % a.length;
    const ts = [0, 1];
    for (const [axis, cuts] of [[0, skin.us], [1, skin.vs]] as const)
      for (const c of cuts) {
        const t = (c - a[i][axis]) / (a[j][axis] - a[i][axis]);
        if (t > 1e-4 && t < 1 - 1e-4) ts.push(t);
      }
    ts.sort((x, y) => x - y);
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - ts[k - 1] < 1e-5) continue;
      const on = (o: P2[], t: number): P2 => [lerp(o[i][0], o[j][0], t), lerp(o[i][1], o[j][1], t)];
      const [p, q, r, s] = [on(a, ts[k - 1]), on(a, ts[k]), on(b, ts[k]), on(b, ts[k - 1])];
      const points = [skin.at(p[0], p[1], offA), skin.at(q[0], q[1], offA), skin.at(r[0], r[1], offB), skin.at(s[0], s[1], offB)];
      const n = skin.normal(...p);
      const away = sub(points[0], middle);
      const flatAway = plus(away, n, -dot(away, n));
      const out: Vec3 = toward === 'face' ? n : toward === 'out' ? plus(flatAway, n, 0.05) : plus([-flatAway[0], -flatAway[1], -flatAway[2]], n, 0.05);
      const color = (x: Vec3) => colorAt(tint, x, 0.5);
      face(m, [points[0], points[1], points[2]], points.slice(0, 3).map(color), out, layer);
      face(m, [points[0], points[2], points[3]], [points[0], points[2], points[3]].map(color), out, layer);
    }
  }
}

/** A raised piece with sloping edges: a pad, a lens, a trim panel. */
export function raise(m: MeshData, skin: Skin, outline: P2[], high: number, tint: Tint, { edge = tint, bevel = Math.min(high * 0.6, 0.02), from = 0, layer = 0 }: { edge?: Tint; bevel?: number; from?: number; layer?: number } = {}) {
  const inner = grown(outline, -bevel),
    outer = grown(outline, 0);
  patch(m, skin, inner, tint, { off: high, layer });
  band(m, skin, outer, from, inner, high, edge, 'out', layer);
}

/** Sides and a floor behind a hole in the skin. */
export function recess(m: MeshData, skin: Skin, outline: P2[], depth: number, floor: Tint | null, walls: Tint = shadow) {
  const o = grown(outline, 0);
  if (floor !== null) patch(m, skin, o, floor, { off: -depth });
  band(m, skin, o, 0, o, -depth, walls, 'in');
}

/** A raised frame round an outline, `wide` across and `high` out. */
export function rim(m: MeshData, skin: Skin, outline: P2[], wide: number, high: number, tint: Tint, inside = 0.012) {
  const inner = grown(outline, 0),
    outer = grown(outline, wide);
  const step = Math.min(wide * 0.3, high);
  const [a, b] = [grown(outer, -step), grown(inner, step * 0.6)];
  band(m, skin, outer, 0, a, high, tint, 'out');
  band(m, skin, a, high, b, high, tint, 'face');
  band(m, skin, b, high, inner, -inside, tint, 'in');
}

/** A window: glass set just behind a dark rubber frame. */
export function glaze(m: MeshData, skin: Skin, outline: P2[], { frame = 0.03, color = gasket as Color, high = 0.006, back = 0.006 } = {}) {
  if (frame) rim(m, skin, outline, frame, high, color, back);
  patch(m, skin, grown(outline, 0.004), glassy, { off: -back, layer: 1 });
}

/** A dark line along points on the skin, `wide` across. */
export function seam(m: MeshData, skin: Skin, points: P2[], wide = 0.012, tint: Tint = gasket, { off = 0.0015, layer = 2, closed = false } = {}) {
  const ends = closed ? [...points, points[0]] : points;
  for (let i = 1; i < ends.length; i++) {
    const [a, b] = [ends[i - 1], ends[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const [dx, dy] = [((b[0] - a[0]) / l) * (wide / 2), ((b[1] - a[1]) / l) * (wide / 2)];
    patch(m, skin, [[a[0] - dx + dy, a[1] - dy - dx], [b[0] + dx + dy, b[1] + dy - dx], [b[0] + dx - dy, b[1] + dy + dx], [a[0] - dx - dy, a[1] - dy + dx]], tint, { off, layer });
  }
}

export const rect = (u0: number, v0: number, u1: number, v1: number): P2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/** A rectangle with rounded corners, `steps` to each. */
export function round(u0: number, v0: number, u1: number, v1: number, r: number, steps = 3): P2[] {
  const out: P2[] = [];
  for (const [cu, cv, a] of [[u1 - r, v0 + r, -90], [u1 - r, v1 - r, 0], [u0 + r, v1 - r, 90], [u0 + r, v0 + r, 180]])
    for (let k = 0; k <= steps; k++) {
      const t = ((a + (90 * k) / steps) * Math.PI) / 180;
      out.push([cu + Math.cos(t) * r, cv + Math.sin(t) * r]);
    }
  return out;
}
export const disc = (u: number, v: number, r: number, n = 16, start = 0): P2[] => Array.from({ length: n }, (_, i): P2 => [u + Math.cos(start + (i * 2 * Math.PI) / n) * r, v + Math.sin(start + (i * 2 * Math.PI) / n) * r]);
/** A wheel's opening: over the hub at (u, v) and down to `low`. */
export function archway(u: number, v: number, r: number, low: number, n = 16): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i * Math.PI) / n;
    out.push([u + Math.cos(a) * r, v + Math.sin(a) * r]);
  }
  return low < v ? [...out, [u - r, low], [u + r, low]] : out;
}

/** Slats across a hole, leaning back as they go up (or, `upright`, side to side). */
export function louvers(m: MeshData, skin: Skin, [u0, v0, u1, v1]: [number, number, number, number], n: number, deep: number, tint: Tint, { upright = false, thick = 0.35 } = {}) {
  for (let i = 0; i < n; i++) {
    const at = (t: number) => lerp(upright ? u0 : v0, upright ? u1 : v1, (i + t) / n);
    const [a, b, c] = [at(0.12), at(0.12 + thick), at(0.95)];
    const line = (t: number): P2[] => (upright ? [[t, v0], [t, v1]] : [[u0, t], [u1, t]]);
    band(m, skin, line(a), 0, line(b), 0, tint, 'face', 0, false);
    const dark: Tint = typeof tint === 'number' ? shade(tint, -0.35) : shadow;
    band(m, skin, line(b), 0, line(c), -deep, dark, 'face', 0, false);
  }
}

/** A roll-up door: slats that each bulge a little, a bar along the bottom and its two latches. */
export function shutter(m: MeshData, skin: Skin, [u0, v0, u1, v1]: [number, number, number, number], tint: Color, { pitch = 0.085, latches = true, frame = chrome as Color } = {}) {
  const n = Math.max(3, Math.round((v1 - v0 - 0.08) / pitch)),
    low = v0 + 0.08;
  rim(m, skin, rect(u0, v0, u1, v1), 0.025, 0.012, frame, 0.03);
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [0, 0.3, 1].map((t) => lerp(low, v1, (i + t) / n));
    const line = (v: number): P2[] => [[u0, v], [u1, v]];
    band(m, skin, line(a), -0.03, line(b), -0.012, shade(tint, -0.3), 'face', 0, false);
    band(m, skin, line(b), -0.012, line(c), -0.022, tint, 'face', 0, false);
  }
  patch(m, skin, rect(u0, v0, u1, low), shade(tint, 0.06), { off: -0.008 });
  if (latches) for (const u of [lerp(u0, u1, 0.18), lerp(u0, u1, 0.82)]) raise(m, skin, rect(u - 0.035, v0 + 0.015, u + 0.035, v0 + 0.065), 0.012, gasket, { from: -0.008 });
}

/** A pipe or rail bent through points, `r` thick, shaded round. */
export function pipe(m: MeshData, path: readonly Vec3[], r: number, tint: Tint, { sides = 8, closed = false, caps = true } = {}) {
  const n = path.length;
  const ahead = path.map((p, i) => {
    const a = closed ? path[(i + n - 1) % n] : path[Math.max(0, i - 1)],
      b = closed ? path[(i + 1) % n] : path[Math.min(n - 1, i + 1)];
    return unit(plus(unit(sub(p, a)), unit(sub(b, p))));
  });
  let up = cross(ahead[0], Math.abs(ahead[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  const rings = path.map((p, i) => {
    const next = plus(up, ahead[i], -dot(up, ahead[i]));
    // Round a tight bend the path can turn to run straight along it: keep the side it had instead.
    up = Math.hypot(...next) > 0.2 || !i ? unit(next) : unit(cross(cross(ahead[i - 1], up), ahead[i]));
    const side = cross(ahead[i], up);
    // Wider across a bend, so the pipe keeps its thickness through it.
    const from = i ? unit(sub(p, path[i - 1])) : ahead[i];
    const k = 1 / Math.max(0.6, dot(from, ahead[i]));
    const bend = i && i < n - 1 ? unit(plus(from, ahead[i], -dot(from, ahead[i]))) : up;
    return Array.from({ length: sides }, (_, j) => {
      const a = (j * 2 * Math.PI) / sides;
      const out: Vec3 = [0, 1, 2].map((q) => up[q] * Math.cos(a) + side[q] * Math.sin(a)) as Vec3;
      return { p: plus(plus(p, out, r), bend, dot(out, bend) * r * (k - 1)), n: out };
    });
  });
  const c = (p: Vec3) => colorAt(tint, p, 0.5);
  for (let i = 0; i < n - (closed ? 0 : 1); i++)
    for (let j = 0; j < sides; j++) {
      const [a, b] = [rings[i], rings[(i + 1) % n]],
        k = (j + 1) % sides;
      triangle(m, [a[j].p, b[j].p, b[k].p], [a[j].n, b[j].n, b[k].n], [c(a[j].p), c(b[j].p), c(b[k].p)]);
      triangle(m, [a[j].p, b[k].p, a[k].p], [a[j].n, b[k].n, a[k].n], [c(a[j].p), c(b[k].p), c(a[k].p)]);
    }
  if (caps && !closed)
    for (const [ring, out] of [[rings[0], ahead[0].map((v) => -v) as Vec3], [rings[n - 1], ahead[n - 1]]] as const)
      for (let j = 1; j + 1 < sides; j++) triangle(m, [ring[0].p, ring[j].p, ring[j + 1].p], [out, out, out], [c(ring[0].p), c(ring[j].p), c(ring[j + 1].p)]);
}

/** A round part turned about an axis: [how far along, radius, color of the stretch up to it]. `soft` shades it as one curve. */
export function turned(m: MeshData, origin: Vec3, axis: Vec3, profile: readonly (readonly [number, number, Color?])[], tint: Color, { sides = 16, soft = false, layer = 0 } = {}) {
  const d = unit(axis),
    u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    w = cross(d, u);
  const slope = profile.slice(1).map((p, i) => {
    const [dx, dr] = [p[0] - profile[i][0], p[1] - profile[i][1]],
      l = Math.hypot(dx, dr) || 1;
    return [-dr / l, dx / l] as P2;
  });
  const node = (k: number, seg: number): P2 => {
    if (!soft) return slope[seg];
    const [a, b] = [slope[Math.max(0, k - 1)], slope[Math.min(slope.length - 1, k)]];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let k = 1; k < profile.length; k++) {
    const color = profile[k][2] ?? tint;
    const corner = (i: number, j: number): [Vec3, Vec3] => {
      const a = (j * 2 * Math.PI) / sides,
        round: Vec3 = [0, 1, 2].map((q) => u[q] * Math.cos(a) + w[q] * Math.sin(a)) as Vec3;
      const [nd, nr] = node(i, k - 1);
      return [plus(plus(origin, d, profile[i][0]), round, profile[i][1]), unit([0, 1, 2].map((q) => d[q] * nd + round[q] * nr) as Vec3)];
    };
    for (let j = 0; j < sides; j++) {
      const [a, b, c, e] = [corner(k - 1, j), corner(k, j), corner(k, j + 1), corner(k - 1, j + 1)];
      triangle(m, [a[0], b[0], c[0]], [a[1], b[1], c[1]], [color, color, color], layer);
      triangle(m, [a[0], c[0], e[0]], [a[1], c[1], e[1]], [color, color, color], layer);
    }
  }
}

/** A box from one corner to the other with its edges rounded off by `r`; `place` moves it (`rotate` its normals). */
export function pad(m: MeshData, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, r: number, tint: Tint, place: (p: Vec3) => Vec3 = (p) => p, rotate: (n: Vec3) => Vec3 = (n) => n) {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
    hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  r = Math.min(r, ...lo.map((v, i) => (hi[i] - v) * 0.49));
  // Each corner stands on three faces; every point takes its own face's normal, so the edges between shade round.
  const corner = (s: number[], axis: number) => {
    const p = [0, 1, 2].map((k) => (s[k] > 0 ? hi[k] - (k === axis ? 0 : r) : lo[k] + (k === axis ? 0 : r))) as Vec3,
      n = [0, 1, 2].map((k) => (k === axis ? s[k] : 0)) as Vec3,
      q = place(p);
    return { p: q, n: rotate(n), c: colorAt(tint, q, (p[1] - lo[1]) / (hi[1] - lo[1] || 1)) };
  };
  const put = (...c: ReturnType<typeof corner>[]) => {
    for (let i = 1; i + 1 < c.length; i++) triangle(m, [c[0].p, c[i].p, c[i + 1].p], [c[0].n, c[i].n, c[i + 1].n], [c[0].c, c[i].c, c[i + 1].c]);
  };
  const signs = [-1, 1];
  for (const axis of [0, 1, 2]) {
    const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
    const s = (sa: number, sb: number, sc: number) => {
      const o = [0, 0, 0];
      [o[axis], o[b], o[c]] = [sa, sb, sc];
      return o;
    };
    for (const a of signs) put(corner(s(a, -1, -1), axis), corner(s(a, 1, -1), axis), corner(s(a, 1, 1), axis), corner(s(a, -1, 1), axis));
    // The edges running along this axis.
    for (const sb of signs) for (const sc of signs) put(corner(s(-1, sb, sc), b), corner(s(1, sb, sc), b), corner(s(1, sb, sc), c), corner(s(-1, sb, sc), c));
  }
  for (const a of signs) for (const b of signs) for (const c of signs) put(corner([a, b, c], 0), corner([a, b, c], 1), corner([a, b, c], 2));
}

/** A flat lid over a ring of points, facing up (1) or down (-1). */
export function lid(m: MeshData, ring: Vec3[], up: 1 | -1, tint: Tint) {
  const n: Vec3 = [0, up, 0],
    c = ring.map((p) => colorAt(tint, p, 0.5));
  for (let i = 1; i + 1 < ring.length; i++) triangle(m, [ring[0], ring[i], ring[i + 1]], [n, n, n], [c[0], c[i], c[i + 1]]);
}

/** The top of a hood or fender whose wall is drawn from the middle of its nose back to `end`: closed across to the middle there. */
export function hoodTop(m: MeshData, wall: Wrap, end: number, tint: Tint) {
  const v = wall.section.length,
    ring = [0, ...new Set(wall.plan.bends.filter((u) => u < end - 1e-4)), end].map((u) => wall.at(u, v));
  lid(m, [...ring, [0, ring[ring.length - 1][1], ring[ring.length - 1][2]]], 1, tint);
}

/** The inside of a wheel's arch on the right side, from the wall at `x1` in to `x0`: its curved roof and its back. */
export function wheelhouse(m: MeshData, x0: number, x1: number, y: number, z: number, r: number, low: number, tint: Tint = shadow) {
  const arc = archway(z, y, r, low);
  const n = low < y ? arc.length - 1 : arc.length;
  for (let i = 0; i < arc.length; i++) {
    const [a, b] = [arc[i], arc[(i + 1) % arc.length]];
    if (i === n - 1 && low < y) continue;
    face(m, [[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], colorAt(tint, [0, 0, 0], 0.5), [0, y - a[1], z - a[0]]);
  }
  face(m, arc.map(([w, h]): Vec3 => [x0, h, w]), colorAt(tint, [0, 0, 0], 0.5), [1, 0, 0]);
}

/** The house style's gentle shading, darker at `y0` and lighter at `y1`. */
export function coat(paint: Paint, y0: number, y1: number): (p: Vec3) => Color {
  const g = gradient(paint);
  return (p) => mix(g.bottom, g.top, Math.max(0, Math.min(1, (p[1] - y0) / (y1 - y0))));
}

export { lerp, lerp3, MeshData, type P2, type Vec3, type Color };

/** A mesh's mirror image across x = 0, alone. */
export function turnedOver(m: MeshData) {
  const both = new MeshData().append(m).mirrorX(),
    out = new MeshData(),
    n = m.vertexCount;
  out.positions.push(...both.positions.slice(n * 3));
  out.normals.push(...both.normals.slice(n * 3));
  out.colors.push(...both.colors.slice(n * 4));
  return out;
}

/** Words on a skin, `dot` m a dot, from their bottom at v and centered at u. `run` is which way u goes as they're read. */
export function signText(m: MeshData, skin: Skin, words: string, run: 1 | -1, u: number, v: number, dot: number, tint: Color, off: number) {
  const half = (textWidth(words) * dot) / 2;
  for (const [x0, y0, x1, y1] of textBoxes(words)) {
    const [a, b] = [u + run * (x0 * dot - half), u + run * (x1 * dot - half)];
    patch(m, skin, rect(Math.min(a, b), v + y0 * dot, Math.max(a, b), v + y1 * dot), tint, { off, layer: 4 });
  }
}
