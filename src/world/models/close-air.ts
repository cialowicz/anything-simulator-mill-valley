// What the detailed aircraft share (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): a
// fuselage lofted smoothly through its ribs, wings and tails with a real airfoil, streamlined
// struts, twisted propeller blades and round tires. Moving surfaces are cut out of the wings
// and tail by the same `surface` as the plain models' (flight-surfaces.ts).
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { lerp, type P2 } from './close-kit';
import { pipe, plus, seam, skinOf, triangle, turned, turnedOver, unit, type Skin, type Tint, patch, cross, sub } from './close-skin';

/** Where a fuselage is cut across: its bottom, top and half-width. */
export interface Rib {
  z: number;
  y0: number;
  y1: number;
  w: number;
  /** How far up it's widest, 0 to 1. */
  mid?: number;
  /** How square its top and bottom halves are: 2 is an ellipse, 4 nearly a box. */
  top?: number;
  bottom?: number;
  /** The lines bend sharply here. */
  crease?: boolean;
}

/** The right half of a fuselage: u is z, v goes round from the keel to the spine, in about meters. */
export interface Hull extends Skin {
  /** v at the spine. */
  crown: number;
  /** The skin's point on top at z, x out from the middle, or underneath. */
  over(z: number, x: number, below?: boolean): P2;
  /** The skin's point at z and height y. */
  on(z: number, y: number): P2;
  /** A line through points [z, y], cut short enough to follow the curve. */
  line(points: readonly P2[], step?: number): P2[];
  /** Its outline at z, from the keel to the spine. */
  ring(z: number, off?: number): Vec3[];
}

/** A curve through (x, y) that never overshoots, in pieces between creases. */
function through(xs: number[], ys: number[], crease: boolean[]) {
  const n = xs.length,
    d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  // Each knot's slope before and after it.
  const slopes = xs.map((_, i): P2 => {
    if (i === 0) return [d[0], d[0]];
    if (i === n - 1) return [d[n - 2], d[n - 2]];
    if (crease[i]) return [d[i - 1], d[i]];
    if (d[i - 1] * d[i] <= 0) return [0, 0];
    const [h0, h1] = [xs[i] - xs[i - 1], xs[i + 1] - xs[i]];
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
    const m = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
    return [m, m];
  });
  return (x: number) => {
    let i = xs.findIndex((v) => x < v) - 1;
    if (i === -2) i = n - 2;
    if (i < 0) i = 0;
    const h = xs[i + 1] - xs[i],
      t = (x - xs[i]) / h;
    if (t < 0) return ys[0] + d[0] * (x - xs[0]);
    if (t > 1) return ys[n - 1] + d[n - 2] * (x - xs[n - 1]);
    const t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * slopes[i][1] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * slopes[i + 1][0];
  };
}

/** A skin drawn on the flat faces between its own lines, so whatever is cut out of it or laid on it meets it exactly. */
function faceted(skin: Skin): Skin {
  const { us, vs } = skin,
    grid = us.map((u) => vs.map((v) => skin.at(u, v, 0)));
  const cell = (list: number[], x: number) => {
    let i = list.findIndex((v) => x < v) - 1;
    if (i < 0) i = x < list[0] ? 0 : list.length - 2;
    return [i, (x - list[i]) / (list[i + 1] - list[i])] as const;
  };
  return {
    ...skin,
    at: (u, v, off = 0) => {
      const [i, s] = cell(us, u),
        [j, t] = cell(vs, v);
      const p = [0, 1, 2].map((k) => lerp(lerp(grid[i][j][k], grid[i + 1][j][k], s), lerp(grid[i][j + 1][k], grid[i + 1][j + 1][k], s), t)) as Vec3;
      return off ? plus(p, skin.normal(u, v), off) : p;
    },
  };
}

/** Draws a hull from z0 to z1 with windows and doors cut out of just the faces they touch. */
export function shell(m: MeshData, h: Skin & { crown: number }, tint: Tint, holes: P2[][] = [], z0 = h.us[0], z1 = h.us[h.us.length - 1]) {
  const boxes = holes.map((o) => [0, 1].map((k) => [Math.min(...o.map((p) => p[k])), Math.max(...o.map((p) => p[k]))]));
  const us = [z0, ...h.us.filter((u) => u > z0 + 1e-4 && u < z1 - 1e-4), z1];
  for (let i = 1; i < us.length; i++)
    for (let j = 1; j < h.vs.length; j++) {
      const [a, b, c, d] = [us[i - 1], us[i], h.vs[j - 1], h.vs[j]];
      const cut = holes.filter((_, k) => boxes[k][0][0] < b && boxes[k][0][1] > a && boxes[k][1][0] < d && boxes[k][1][1] > c);
      patch(m, h, [[a, c], [b, c], [b, d], [a, d]], tint, { holes: cut });
    }
}

/** Lofts a fuselage: `around` faces from keel to spine, one about `every` meters along. */
export function hull(ribs: readonly Rib[], { around = 14, every = 0.3 } = {}): Hull {
  const zs = ribs.map((r) => r.z),
    crease = ribs.map((r) => !!r.crease);
  const field = (f: (r: Rib) => number) => through(zs, ribs.map(f), crease);
  const y0 = field((r) => r.y0),
    y1 = field((r) => r.y1),
    w = field((r) => r.w),
    mid = field((r) => r.mid ?? 0.5),
    top = field((r) => r.top ?? 2.6),
    bottom = field((r) => r.bottom ?? 2.6);
  // v is an angle, stretched to the size of the biggest rib.
  const big = ribs.reduce((a, r) => Math.max(a, (r.w + (r.y1 - r.y0) / 2) / 2), 0);
  const us: number[] = [];
  for (let i = 1; i < zs.length; i++) {
    const n = Math.max(1, Math.round((zs[i] - zs[i - 1]) / every));
    for (let k = 0; k < n; k++) us.push(lerp(zs[i - 1], zs[i], k / n));
  }
  us.push(zs[zs.length - 1]);
  const vs = Array.from({ length: around + 1 }, (_, i) => ((i * Math.PI) / around) * big);
  const raise = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e;
  const skin = faceted(skinOf(
    (z, v) => {
      const a = v / big,
        [s, c] = [Math.sin(a), Math.cos(a)];
      const [lo, hi] = [y0(z), y1(z)],
        middle = lerp(lo, hi, mid(z));
      const e = 2 / (c > 0 ? bottom(z) : top(z));
      return [w(z) * raise(s, e), middle - (c > 0 ? middle - lo : hi - middle) * raise(c, e), z];
    },
    us,
    vs,
    [1, 0, 0],
    [lerp(zs[0], zs[zs.length - 1], 0.5), (big * Math.PI) / 2],
  ));
  const on = (z: number, y: number): P2 => {
    const [lo, hi] = [y0(z), y1(z)],
      middle = lerp(lo, hi, mid(z));
    const under = y < middle;
    const k = Math.min(1, Math.max(0, under ? (middle - y) / (middle - lo) : (y - middle) / (hi - middle)));
    const c = Math.acos(k ** ((under ? bottom(z) : top(z)) / 2));
    return [z, (under ? c : Math.PI - c) * big];
  };
  return {
    ...skin,
    crown: Math.PI * big,
    over: (z, x, below = false) => {
      const a = Math.asin(Math.min(1, (x / w(z)) ** ((below ? bottom(z) : top(z)) / 2)));
      return [z, (below ? a : Math.PI - a) * big];
    },
    on,
    line: (points, step = 0.25) =>
      points.flatMap((p, i) => {
        if (!i) return [on(...p)];
        const q = points[i - 1],
          n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / step));
        return Array.from({ length: n }, (_, k) => on(lerp(q[0], p[0], (k + 1) / n), lerp(q[1], p[1], (k + 1) / n)));
      }),
    ring: (z, off = 0) => vs.map((v) => skin.at(z, v, off)),
  };
}

/** A closed body of its own, off to the right at x: a float, a pod, a duct. Its skin is drawn on both its sides; `more` adds to it. */
export function pod(m: MeshData, ribs: readonly Rib[], x: number, tint: Tint, { around = 8, every = 0.5, caps = tint as Tint | null, more }: { around?: number; every?: number; caps?: Tint | null; more?: (m: MeshData, h: Hull) => void } = {}) {
  const h = hull(ribs, { around, every }),
    half = new MeshData();
  patch(half, h, shellOf(h), tint);
  if (caps !== null) for (const [z, dir] of [[h.us[0], -1], [h.us[h.us.length - 1], 1]] as const) endCap(half, h, z, dir, typeof caps === 'number' ? caps : typeof tint === 'number' ? tint : 0x808080);
  more?.(half, h);
  m.append(half.mirrorX(), ([px, y, z]) => [px + x, y, z]);
  return h;
}

/** The whole right half of a hull, or the stretch of it from z0 to z1. */
export const shellOf = (h: Hull, z0 = h.us[0], z1 = h.us[h.us.length - 1]): P2[] => [[z0, 0], [z1, 0], [z1, h.crown], [z0, h.crown]];

/** Closes a hull's right half at one end. */
export function endCap(m: MeshData, h: Hull, z: number, dir: 1 | -1, tint: Color) {
  const ring = h.ring(z),
    n: Vec3 = [0, 0, dir];
  for (let i = 1; i + 1 < ring.length; i++) triangle(m, [ring[0], ring[i], ring[i + 1]], [n, n, n], [tint, tint, tint]);
}

/** A painted band along a hull through [z, its bottom, its top]. */
export function ribbon(m: MeshData, h: Hull, spans: readonly (readonly [number, number, number])[], tint: Tint, { off = 0.003, layer = 1, step = 0.3 } = {}) {
  for (let i = 1; i < spans.length; i++) {
    const [a, b] = [spans[i - 1], spans[i]];
    const n = Math.max(1, Math.ceil((b[0] - a[0]) / step));
    for (let k = 0; k < n; k++) {
      const [s, t] = [k / n, (k + 1) / n].map((q) => [lerp(a[0], b[0], q), lerp(a[1], b[1], q), lerp(a[2], b[2], q)]);
      patch(m, h, [h.on(s[0], s[1]), h.on(t[0], t[1]), h.on(t[0], t[2]), h.on(s[0], s[2])], tint, { off, layer });
    }
  }
}

/** Panel lines: rings round the hull at each z, between heights if given. */
export function rings(m: MeshData, h: Hull, zs: readonly (number | readonly [number, number, number])[], tint: Color, wide = 0.01) {
  for (const z of zs) {
    if (typeof z === 'number') seam(m, h, [[z, 0], [z, h.crown]], wide, tint);
    else seam(m, h, [h.on(z[0], z[1]), h.on(z[0], z[2])], wide, tint);
  }
}

/** Where along the chord an airfoil bends, and how far under and over its line it is there, shares of its thickness. */
const foil: [number, number, number][] = [
  [0.01, -0.1, 0.14],
  [0.05, -0.22, 0.31],
  [0.14, -0.345, 0.49],
  [0.3, -0.4, 0.6],
  [0.5, -0.36, 0.52],
  // Straight from here to the trailing edge, as the flaps tucked under it expect.
  [0.66, -0.266, 0.363],
];

/** A wing's section at span x, from its leading edge under to its trailing edge and back over. */
export function wingRib(x: number, le: number, te: number, y: number, t: number): Vec3[] {
  const c = te - le;
  return [[x, y, le], ...foil.map(([f, lo]): Vec3 => [x, y + lo * t, le + f * c]), [x, y + 0.04 * t, te], ...foil.map(([f, , hi]): Vec3 => [x, y + hi * t, le + f * c]).reverse()];
}

/** A fin's section at height y, the same shape on both sides. */
export function finRib(y: number, le: number, te: number, t: number): Vec3[] {
  const c = te - le;
  const side = (s: number) => foil.map(([f, , hi]): Vec3 => [(s * hi * t) / 1.2, y, le + f * c]);
  return [[0, y, le], ...side(1), [0, y, te], ...side(-1).reverse()];
}

export type WingPlan = (x: number) => { le: number; te: number; y: number; t: number };

/** A wing's top (1) or underside (-1) as a skin: u is the span, v the share of the chord. */
export function wingSkin(plan: WingPlan, side: 1 | -1, us: number[] = []): Skin {
  const nodes: P2[] = [[0, 0], ...foil.map(([f, lo, hi]): P2 => [f, side > 0 ? hi : lo]), [1, 0.04]];
  return skinOf(
    (x, f) => {
      const { le, te, y, t } = plan(x);
      const i = Math.min(nodes.length - 1, Math.max(1, nodes.findIndex((n) => n[0] >= f)));
      const [a, b] = [nodes[i - 1], nodes[i]];
      return [x, y + t * lerp(a[1], b[1], (f - a[0]) / (b[0] - a[0])), le + f * (te - le)];
    },
    us,
    nodes.map((n) => n[0]),
    [0, side, 0],
    [us[0] ?? 1, 0.4],
  );
}

/** A fin's right side as a skin: u is z, v is y. `plan` gives its section at each height. */
export function finSkin(plan: (y: number) => { le: number; te: number; t: number }): Skin {
  const nodes: P2[] = [[0, 0], ...foil.map(([f, , hi]): P2 => [f, hi / 1.2]), [1, 0]];
  return skinOf(
    (z, y) => {
      const { le, te, t } = plan(y),
        f = Math.min(1, Math.max(0, (z - le) / (te - le)));
      const i = Math.max(1, nodes.findIndex((n) => n[0] >= f));
      const [a, b] = [nodes[i - 1], nodes[i]];
      return [t * lerp(a[1], b[1], (f - a[0]) / (b[0] - a[0])), y, z];
    },
    [],
    [],
    [1, 0, 0],
    [plan(0).le, 0],
  );
}

/** A duct's mouth at a hull's end: a rounded lip and a dark throat `deep` in. `x` is how far out the hull stands. */
export function mouth(m: MeshData, h: Hull, x: number, z: number, dir: 1 | -1, { lip = 0.04, deep = 0.7, color = 0xffffff as Color, dark = 0x101214 as Color } = {}) {
  const half = h.ring(z),
    ring = [...half, ...half.slice(1, -1).reverse().map(([px, y, pz]): Vec3 => [-px, y, pz])].map(([px, y, pz]): Vec3 => [px + x, y, pz]);
  const c = ring.reduce<Vec3>((t, p) => [t[0] + p[0] / ring.length, t[1] + p[1] / ring.length, z], [0, 0, z]);
  const inset = (d: number, dz: number) =>
    ring.map(([px, y]): Vec3 => {
      const l = Math.hypot(px - c[0], y - c[1]) || 1;
      return [px - ((px - c[0]) / l) * d, y - ((y - c[1]) / l) * d, z + dir * dz];
    });
  const rows = [
    { p: ring, out: 1, face: 0.4, c: color },
    { p: inset(lip * 0.5, lip * 0.35), out: 0, face: 1, c: color },
    { p: inset(lip, 0), out: -1, face: 0.4, c: shade(color, -0.25) },
    { p: inset(lip * 1.1, -deep), out: -1, face: 0, c: dark },
  ];
  const n = (i: number, k: number): Vec3 => {
    const p = ring[k],
      l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
    return unit([((p[0] - c[0]) / l) * rows[i].out, ((p[1] - c[1]) / l) * rows[i].out, dir * rows[i].face]);
  };
  for (let i = 1; i < rows.length; i++)
    for (let k = 0; k < ring.length; k++) {
      const j = (k + 1) % ring.length,
        [a, b] = [rows[i - 1], rows[i]];
      triangle(m, [a.p[k], a.p[j], b.p[j]], [n(i - 1, k), n(i - 1, j), n(i, j)], [a.c, a.c, b.c]);
      triangle(m, [a.p[k], b.p[j], b.p[k]], [n(i - 1, k), n(i, j), n(i, k)], [a.c, b.c, b.c]);
    }
  const back = rows[3].p,
    f: Vec3 = [0, 0, dir];
  for (let k = 1; k + 1 < back.length; k++) triangle(m, [back[0], back[k], back[k + 1]], [f, f, f], [dark, dark, dark]);
}

/** A jet pipe's rim and throat about z, `r` round at z, open toward +z. */
export function nozzle(m: MeshData, y: number, z0: number, z1: number, r0: number, r1: number, metal: Color, petals = 0) {
  turned(m, [0, y, z0], [0, 0, 1], [[0, r0], [(z1 - z0) * 0.5, lerp(r0, r1, 0.4)], [z1 - z0, r1], [z1 - z0 + 0.012, r1 * 0.96], [z1 - z0, r1 * 0.92], [(z1 - z0) * 0.6, r1 * 0.8, 0x17191b], [(z1 - z0) * 0.6, 0, 0x0d0e10]], metal, { sides: 26, soft: true });
  for (let i = 0; i < petals; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / petals,
      at = (r: number, z: number): Vec3 => [Math.cos(a) * r, y + Math.sin(a) * r, z];
    pipe(m, [at(r0 + 0.002, z0 + 0.02), at(lerp(r0, r1, 0.4) + 0.004, (z0 + z1) / 2), at(r1 + 0.002, z1)], 0.009, shade(metal, -0.35), { sides: 4, caps: false });
  }
}

/** Rounds off a wing, tailplane or fin beyond its last section: `rib(s)` is the section a share s of the way out. */
export function tip(m: MeshData, rib: (s: number) => Vec3[], paint: Color, bounds: { y0: number; y1: number }) {
  m.tube([0, 0.35, 0.65, 0.88, 1].map(rib), paint, bounds);
}

/** Draws a section in by `k` toward a point `f` of its chord: a rounded tip's sections. */
export function shrunk(rib: Vec3[], k: number, f = 0.4): Vec3[] {
  const te = rib[rib.length / 2],
    le = rib[0];
  const c = [0, 1, 2].map((i) => lerp(le[i], te[i], f));
  return rib.map((p) => [0, 1, 2].map((i) => c[i] + (p[i] - c[i]) * k) as Vec3);
}

/** A streamlined strut from a to b, `chord` deep along z and `thick` across. */
export function strut(m: MeshData, a: Vec3, b: Vec3, chord: P2, thick: P2, paint: Color, sides = 10) {
  const along = unit(sub(b, a)),
    back = unit([-along[0] * along[2], -along[1] * along[2], 1 - along[2] * along[2]]),
    side = cross(along, back);
  const at = (p: Vec3, c: number, t: number, i: number) => {
    const q = (i * 2 * Math.PI) / sides,
      // Blunt ahead and sharp behind.
      [f, w] = [Math.cos(q) * (Math.cos(q) > 0 ? 0.62 : 0.38), Math.sin(q) / 2];
    const n = unit([0, 1, 2].map((k) => (back[k] * Math.cos(q)) / c + (side[k] * Math.sin(q)) / t) as Vec3);
    return { p: [0, 1, 2].map((k) => p[k] + back[k] * f * c + side[k] * w * t) as Vec3, n };
  };
  for (let i = 0; i < sides; i++) {
    const [p, q, r, s] = [at(a, chord[0], thick[0], i), at(b, chord[1], thick[1], i), at(b, chord[1], thick[1], i + 1), at(a, chord[0], thick[0], i + 1)];
    triangle(m, [p.p, q.p, r.p], [p.n, q.n, r.n], [paint, paint, paint]);
    triangle(m, [p.p, r.p, s.p], [p.n, r.n, s.n], [paint, paint, paint]);
  }
}

/** A tire on its hub, turned about x: `w` across. */
export function tire(r: number, w: number, hub: Color, { sides = 22, rim = 0.56 } = {}) {
  const m = new MeshData(),
    h = w / 2,
    rubber = 0x232527;
  const half: [number, number, Color?][] = [
    [h * 0.5, 0, hub],
    [h * 0.62, r * 0.14, shade(hub, 0.1)],
    [h * 0.4, r * 0.2, hub],
    [h * 0.5, r * rim * 0.9, shade(hub, -0.15)],
    [h * 0.8, r * rim, shade(hub, 0.1)],
    [h, r * (rim + 0.12), rubber],
    [h * 0.97, r * 0.84, shade(rubber, 0.05)],
    [h * 0.72, r * 0.97, rubber],
    [h * 0.3, r, shade(rubber, -0.12)],
  ];
  // Each stretch takes the color of the point at its outer end.
  const profile: [number, number, Color?][] = [...half.map(([x, y, c]): [number, number, Color?] => [-x, y, c]), ...half.map(([x, y], i): [number, number, Color?] => [x, y, i === half.length - 1 ? half[i][2] : half[i + 1][2]]).reverse()];
  turned(m, [0, 0, 0], [1, 0, 0], profile, rubber, { sides });
  return m;
}

export interface BladeLook {
  /** From the hub's middle to the blade's tip. */
  r: number;
  count: number;
  /** Widest across. */
  chord: number;
  thick: number;
  color: Color;
  /** How long a painted tip is, and its color. */
  tip?: [number, Color];
  /** Blade angle at the root and at the tip, radians. */
  twist?: P2;
}

/** Propeller blades turning about z, the first straight up: twisted, broad in the middle and rounded at the tip. */
export function blades({ r, count, chord, thick, color, tip: painted, twist = [0.95, 0.3] }: BladeLook) {
  const one = new MeshData();
  const tipAt = painted ? 1 - painted[0] / r : 1;
  const stations = [0.06, 0.16, 0.28, 0.5, 0.75, ...(painted ? [tipAt] : [0.88]), 0.96, 1].sort((a, b) => a - b);
  const wide = (s: number) => (s < 0.28 ? lerp(0.34, 0.86, Math.max(0, (s - 0.06) / 0.22)) : s < 0.5 ? lerp(0.86, 1, (s - 0.28) / 0.22) : s < 0.9 ? lerp(1, 0.82, (s - 0.5) / 0.4) : lerp(0.82, 0.3, ((s - 0.9) / 0.1) ** 2));
  const rings = stations.map((s) => {
    const a = lerp(twist[0], twist[1], s),
      c = (chord * wide(s)) / 2,
      t = (thick * lerp(1.6, 0.35, Math.min(1, s * 1.1))) / 2;
    const section: P2[] = [[-1, 0], [-0.55, 0.85], [0.1, 1], [1, 0.12], [1, -0.12], [0.1, -0.55], [-0.55, -0.5]];
    return section.map(([x, z]): Vec3 => [x * c * Math.cos(a) - z * t * Math.sin(a), s * r, x * c * Math.sin(a) + z * t * Math.cos(a)]);
  });
  one.tube(rings, (i) => (painted && stations[i] >= tipAt - 1e-6 ? painted[1] : color));
  one.smooth(50);
  const m = new MeshData();
  for (let k = 0; k < count; k++) {
    const a = (k * 2 * Math.PI) / count,
      [c, s] = [Math.cos(a), Math.sin(a)];
    const spin = ([x, y, z]: Vec3): Vec3 => [x * c - y * s, x * s + y * c, z];
    m.append(one, spin, spin);
  }
  return m;
}

/** A pointed spinner ahead of a hub at the origin, `r` round and `long` ahead of it. */
export function spinner(m: MeshData, r: number, long: number, color: Color, back = 0.1) {
  turned(m, [0, 0, back], [0, 0, -1], [[0, 0], [0, r * 0.96], [0.03, r], [back + long * 0.2, r * 0.97], [back + long * 0.5, r * 0.78], [back + long * 0.78, r * 0.46], [back + long * 0.94, r * 0.17], [back + long, 0]], color, { sides: 18, soft: true });
}

/** The meshes a detailed aircraft is drawn in. */
export class Airframe {
  /** Wings and tail, first so their moving surfaces' ranges hold; whole. */
  readonly foils = new MeshData();
  /** Mirrored to the left. */
  readonly skin = new MeshData();
  readonly trim = new MeshData();
  /** Drawn once. */
  readonly one = new MeshData();
  /** On the left alone, drawn as if on the right. */
  readonly left = new MeshData();

  /** The whole body. */
  body() {
    this.foils.smooth(75);
    return this.foils.append(new MeshData().append(this.skin).append(this.trim).mirrorX()).append(this.one).append(turnedOver(this.left));
  }
}

/** The right half of a body with flat sides and rounded edges: u is z, v counts its corners from the keel to the spine. */
export interface Loft extends Skin {
  crown: number;
  ring(z: number, off?: number): Vec3[];
}

/** Lofts through sections, each its corners [x, y] from the keel's middle to the spine's, the same number in each. `edge` is how much of a side each rounded corner takes. */
export function loft(rows: readonly { z: number; at: readonly P2[]; crease?: boolean }[], { edge = 0.14, every = 0.6 } = {}): Loft {
  const zs = rows.map((r) => r.z),
    crease = rows.map((r) => !!r.crease),
    last = rows[0].at.length - 1;
  const corners = rows[0].at.map((_, k) => [0, 1].map((i) => through(zs, rows.map((r) => r.at[k][i]), crease)));
  const us: number[] = [];
  for (let i = 1; i < zs.length; i++) {
    const n = Math.max(1, Math.round((zs[i] - zs[i - 1]) / every));
    for (let k = 0; k < n; k++) us.push(lerp(zs[i - 1], zs[i], k / n));
  }
  us.push(zs[zs.length - 1]);
  const vs = [0, ...Array.from({ length: last - 1 }, (_, i) => [i + 1 - edge, i + 1, i + 1 + edge]).flat(), last];
  const skin = faceted(skinOf(
    (z, v) => {
      const p = (k: number): P2 => [corners[k][0](z), corners[k][1](z)];
      const mix2 = (a: P2, b: P2, t: number): P2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      const k = Math.round(v),
        d = v - k;
      if (k > 0 && k < last && Math.abs(d) < edge) {
        // Round the corner from one side to the next.
        const t = (d + edge) / (2 * edge),
          c = p(k),
          [a, b] = [mix2(c, p(k - 1), edge), mix2(c, p(k + 1), edge)];
        const [x, y] = mix2(mix2(a, c, t), mix2(c, b, t), t);
        return [x, y, z];
      }
      const i = Math.min(last - 1, Math.max(0, Math.floor(v)));
      const [x, y] = mix2(p(i), p(i + 1), v - i);
      return [x, y, z];
    },
    us,
    vs,
    [1, 0, 0],
    [lerp(zs[0], zs[zs.length - 1], 0.5), last / 2],
  ));
  return { ...skin, crown: last, ring: (z, off = 0) => vs.map((v) => skin.at(z, v, off)) };
}

/** A helicopter's blade along +x from `root` to `r`: a flat airfoil, drawn in at the root and swept at the tip. */
export function rotorBlade(root: number, r: number, chord: number, thick: number, color: Color, painted?: [number, Color], sweep = 0) {
  const m = new MeshData();
  const xs = [root, root + 0.12 * (r - root), ...(painted ? [r - painted[0]] : [lerp(root, r, 0.55)]), r - chord * 0.6, r].sort((a, b) => a - b);
  const wide = (x: number) => (x <= root + 1e-6 ? 0.45 : x >= r - 1e-6 ? 0.7 : 1);
  m.tube(
    xs.map((x) => {
      const c = chord * wide(x),
        z = x >= r - 1e-6 ? sweep : 0,
        t = thick / 2;
      return ([[-0.5, 0], [-0.3, 0.85], [0.05, 1], [0.5, 0.12], [0.5, -0.12], [0.05, -0.6], [-0.3, -0.55]] as P2[]).map(([f, h]): Vec3 => [x, h * t, f * c + z]).reverse();
    }),
    (i) => (painted && xs[i] >= r - painted[0] - 1e-6 ? painted[1] : color),
  );
  return m.smooth(50);
}

/** A flat wall between corners, facing `n`. */
export function wall(m: MeshData, points: Vec3[], n: Vec3, tint: Color) {
  for (let i = 1; i + 1 < points.length; i++) triangle(m, [points[0], points[i], points[i + 1]], [n, n, n], [tint, tint, tint]);
}
