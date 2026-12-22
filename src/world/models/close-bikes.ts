// The motorcycles, up close (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): panels with
// soft edges over a frame, an engine and its pipes, forks, and wheels with round tires. Measured as
// the plain ones are (./bikes.ts), in meters back from the front axle and up, so the rider's hands,
// seat and feet land in the same places.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { along, clamp, grown, rounded } from './close-kit';
import { band, chrome, flat, pad, patch, pipe, plus, raise, sub, turned, type P2, type Skin, type Tint, skinOf } from './close-skin';
import { endCap, hull, pod, shell, strut, type Hull, type Rib } from './close-air';
import type { Shop } from './close-shop';
import type { VehicleModel } from './types';

export const black = 0x232528,
  rubber = 0x222426,
  steel = 0x9ba1a6,
  alloy = 0xb9bec2;
const gold = 0xb8934f,
  chainGold = 0x9c7f45;

/** Draws one motorcycle: its helpers take [back from the front axle, up] and work on the right half. */
export class BikeKit {
  /** Where `at` measures back from: the front axle, unless told otherwise. */
  constructor(readonly k: Pick<Shop, 'fa' | 'trim' | 'one'>, readonly from = k.fa) {}
  at([z, y]: P2, x = 0): Vec3 {
    return [x, y, this.from + z];
  }
  /** A side of the bike: how far out it stands at each point. */
  flank(x: (z: number, y: number) => number, step = 0.14): Skin {
    const { from } = this;
    const zs = Array.from({ length: Math.ceil(2.4 / step) }, (_, i) => -0.4 + i * step),
      ys = Array.from({ length: Math.ceil(1.4 / step) }, (_, i) => 0.05 + i * step);
    return skinOf((z, y) => [x(z, y), y, from + z], zs, ys, [1, 0, 0], [0.7, 0.6]);
  }
  /** A panel on a side: its face, its edge turned in `thick` deep, and its back if that can be seen. */
  plate(m: MeshData, skin: Skin, outline: P2[], tint: Color, { thick = 0.02, bevel = 0.008, r = 0.015, back = false, holes = [] as P2[][] } = {}) {
    // Drawn in before its corners are rounded: a tight curve drawn in crosses itself.
    const soft = (points: P2[]) => (r ? rounded(points, r) : points);
    const o = soft(grown(outline, 0)),
      inner = soft(grown(outline, -bevel));
    patch(m, skin, inner, [shade(tint, -0.1), shade(tint, 0.03)], { holes });
    band(m, skin, o, -bevel, inner, 0, shade(tint, 0.06), 'out');
    if (thick > bevel) band(m, skin, o, -thick, o, -bevel, shade(tint, -0.12), 'out');
    for (const h of holes) band(m, skin, h, 0, h, -thick, shade(tint, -0.3), 'in');
    if (back) {
      const turnedIn: Skin = { ...skin, at: (u, v, off = 0) => skin.at(u, v, -off), normal: (u, v) => skin.normal(u, v).map((c) => -c) as Vec3 };
      patch(m, turnedIn, o, shade(tint, -0.25), { off: thick });
    }
  }
  /** A part in the flat, seen from the side: `x` out, `thick` through. */
  cut(m: MeshData, outline: P2[], x: number, thick: number, tint: Color, { bevel = 0.008, r = 0, back = false } = {}) {
    this.plate(m, flat([x, 0, this.from], [0, 0, 1], [0, 1, 0], [1, 0, 0]), outline, tint, { thick, bevel, r, back });
  }
  /** A closed form lofted through ribs down the middle: a tank, a seat, a tail. */
  form(m: MeshData, ribs: readonly Rib[], tint: Tint, { around = 12, every = 0.07, ends = tint as Tint | null } = {}): Hull {
    const h = hull(ribs.map((r) => ({ ...r, z: r.z + this.from })), { around, every });
    shell(m, h, tint);
    if (ends !== null) for (const [z, dir] of [[h.us[0], -1], [h.us[h.us.length - 1], 1]] as const) endCap(m, h, z, dir, typeof ends === 'number' ? ends : typeof tint === 'number' ? tint : black);
    return h;
  }
  /** A thin curved sheet along [back, up, half its width]: a mudguard, a mask, a screen. Its sides droop away. Returns its right edge. */
  sheet(m: MeshData, path: readonly (readonly [number, number, number])[], { droop = 0.03, thick = 0.008, tint, smooth = 55, across = 6 }: { droop?: number; thick?: number; tint: Color | { bottom: Color; top: Color }; smooth?: number; across?: number }) {
    const part = new MeshData(),
      edge: Vec3[] = [];
    part.tube(
      path.map(([z, y, half], i) => {
        const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [nz, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        const p = (t: number, off: number): Vec3 => {
          const d = off - droop * t * t;
          return this.at([z + nz * d, y + ny * d], t * half);
        };
        edge.push(p(1, 0));
        const ts = Array.from({ length: across + 1 }, (_, j) => (j / across) * 2 - 1);
        return [...ts.map((t) => p(t, -thick)), ...ts.reverse().map((t) => p(t, 0))];
      }),
      tint,
    );
    m.append(part.smooth(smooth));
    return edge;
  }
  /** A spring round a damper from a to b. */
  spring(m: MeshData, a: Vec3, b: Vec3, r: number, tint: Color, coils = 4) {
    const l = Math.hypot(...sub(b, a));
    turned(m, a, sub(b, a), [[0, 0], [0, r * 0.55], [l, r * 0.55], [l, 0]], steel, { sides: 8 });
    const path = Array.from({ length: coils * 6 + 1 }, (_, i): Vec3 => {
      const t = i / (coils * 6),
        c = (i * Math.PI) / 3;
      return plus([a[0] + Math.cos(c) * r, a[1], a[2] + Math.sin(c) * r], sub(b, a), t);
    });
    pipe(m, path, r * 0.2, tint, { sides: 4 });
  }
  /** The bars and grips through points on the right, from the middle out, with the brake lever in front. */
  bars(points: readonly Vec3[], grip: number, r = 0.012, tint: Color = black, lever = true) {
    const { trim } = this.k,
      end = points[points.length - 1],
      before = points[points.length - 2];
    pipe(trim, points, r, tint, { sides: 7 });
    const d = sub(end, before),
      l = Math.hypot(...d),
      from = plus(end, d, -grip / l);
    turned(trim, from, d, [[-0.004, 0], [-0.004, 0.03], [0.006, 0.03], [0.012, 0.019], [grip * 0.5, 0.0205], [grip - 0.012, 0.0195], [grip - 0.01, 0.024], [grip, 0.022], [grip, 0]], rubber, { sides: 9 });
    const base = plus(end, d, -(grip + 0.05) / l);
    pad(trim, [base[0] - 0.02, base[1] - 0.022, base[2] - 0.035], [base[0] + 0.025, base[1] + 0.022, base[2] + 0.022], 0.01, black);
    if (lever) pipe(trim, [plus(base, [0.01, 0, -0.03]), plus(base, [0.05, -0.004, -0.06]), plus(end, [-0.02, -0.012, -0.055])], 0.0065, steel, { sides: 5 });
  }
  /** The chain round a gearbox sprocket and the wheel's, on the right at x. */
  chain(from: P2, small: number, to: P2, big: number, x: number, tint: Color) {
    const { one } = this.k;
    const tilt = Math.atan2(from[1] - to[1], to[0] - from[0]);
    const up = (c: P2, r: number, s: number): P2 => [c[0] + Math.sin(tilt) * r * s, c[1] + Math.cos(tilt) * r * s];
    for (const s of [1, -1]) {
      const [a, b] = [up(from, small, s), up(to, big, s)];
      strut(one, this.at(a, x), this.at(b, x), [0.014, 0.014], [0.01, 0.01], tint, 4);
    }
    turned(one, this.at(to, x - 0.004), [1, 0, 0], [[0, big * 0.72], [0, big], [0.008, big], [0.008, big * 0.72], [0, big * 0.72]], steel, { sides: 14 });
  }
  /** A disc brake's caliper on the fork, on the right. */
  caliper([z, y]: P2, x: number) {
    pad(this.k.trim, this.at([z - 0.03, y - 0.045], x - 0.012), this.at([z + 0.03, y + 0.045], x + 0.022), 0.012, 0x3b3e42);
  }
}

interface BikeWheel {
  r: number;
  /** The tire's width, and how deep it stands off its rim. */
  w: number;
  deep: number;
  rim: Color;
  spokes: 'wire' | 'cast' | 'disc';
  knobs?: boolean;
  /** Brake discs: their radius, and whether there's one each side or only on the left. */
  brake?: { r: number; both: boolean };
  hub: Color;
}

/** A motorcycle's wheel, turning about x: a round tire (or a knobbly one), a rim with a lip, spokes, a hub and its brake discs. */
export function bikeWheel({ r, w, deep, rim, spokes, knobs, brake, hub }: BikeWheel) {
  const m = new MeshData(),
    h = w / 2,
    sides = 22;
  const base = knobs ? r - 0.014 : r,
    inner = r - deep;
  const arc = (knobs ? [-90, -50, -18, 18, 50, 90] : [-90, -58, -30, 0, 30, 58, 90]).map((d): [number, number] => {
    const a = (d * Math.PI) / 180;
    return [Math.sin(a) * h * (Math.abs(d) === 90 ? 0.92 : 1), base - deep * 0.62 + Math.cos(a) * deep * 0.62];
  });
  const bead = h * 0.62;
  turned(m, [0, 0, 0], [1, 0, 0], [[-bead, inner], ...arc, [bead, inner]], rubber, { sides, soft: true });
  // The rim: a lip each side and the well between.
  const lip = h * 0.66;
  turned(m, [0, 0, 0], [1, 0, 0], [[-bead, inner + 0.006], [-lip, inner + 0.008], [-lip, inner - 0.004], [-lip * 0.5, inner - 0.022], [lip * 0.5, inner - 0.022], [lip, inner - 0.004], [lip, inner + 0.008], [bead, inner + 0.006]].reverse() as [number, number][], rim, { sides });
  if (knobs) {
    const n = 13;
    for (let i = 0; i < n; i++)
      for (const [row, half, phase] of [[0, 0.2, 0], [0.62, 0.17, 0.5], [-0.62, 0.17, 0.5]] as const) {
        const a = ((i + phase) * 2 * Math.PI) / n,
          lean = row * 0.95,
          low = base - deep * 0.62 + Math.cos(lean) * deep * 0.62 - 0.004;
        const p = (x: number, d: number, up: number): Vec3 => {
          const q = low + up * (row ? 0.85 : 1);
          const s = a + d / r;
          return [row * h * 1.05 + x * h + Math.sign(row) * up * 0.5, Math.cos(s) * q, Math.sin(s) * q];
        };
        const [c, t] = [r * 0.05, 0.02];
        const [low4, top4] = [0, t].map((up) => [p(-half, -c, up), p(half, -c, up), p(half, c, up), p(-half, c, up)]);
        const middle = p(0, 0, 0);
        const side = (q: Vec3[], tint: Color) => {
          const mid = [0, 1, 2].map((j) => q.reduce((s, v) => s + v[j], 0) / q.length) as Vec3;
          const [e1, e2] = [sub(q[1], q[0]), sub(q[2], q[0])];
          const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const o = sub(mid, middle);
          m.polygon(g[0] * o[0] + g[1] * o[1] + g[2] * o[2] > 0 ? q : q.slice().reverse(), tint);
        };
        side(top4, 0x2d2f32);
        for (let j = 0; j < 4; j++) side([low4[j], low4[(j + 1) % 4], top4[(j + 1) % 4], top4[j]], 0x1b1d1f);
      }
  }
  const eye = inner - 0.02;
  if (spokes === 'wire') {
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI) / 10,
        b = a + (i % 4 < 2 ? 0.32 : -0.32),
        x = (i % 2 ? 1 : -1) * h * 0.5;
      m.cylinder([x, Math.cos(a) * 0.036, Math.sin(a) * 0.036], [x * 0.2, Math.cos(b) * eye, Math.sin(b) * eye], 0.0026, 0.0026, 3, alloy);
    }
  } else if (spokes === 'cast') {
    for (let i = 0; i < 5; i++)
      for (const fork of [-1, 1]) {
        const a = (i * 2 * Math.PI) / 5,
          b = a + fork * 0.27;
        strut(m, [0, Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2], [0, Math.cos(b) * eye, Math.sin(b) * eye], [0.03, 0.02], [h * 0.5, h * 0.7], rim, 6);
      }
  } else {
    // A pressed or cast wheel with slots: broad spokes that dish in toward the hub.
    for (const s of [-1, 1]) turned(m, [0, 0, 0], [s, 0, 0], [[h * 0.5, eye + 0.004], [h * 0.3, r * 0.42], [h * 0.42, r * 0.26], [h * 0.42, 0]], rim, { sides: 18 });
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        const q = [[-0.16, r * 0.36], [0.16, r * 0.36], [0.2, eye - 0.012], [-0.2, eye - 0.012]].map(([d, k]): Vec3 => [s * (h * (k > r * 0.4 ? 0.5 : 0.36) + 0.002), Math.cos(a + d) * k, Math.sin(a + d) * k]);
        m.polygon(s > 0 ? q.slice().reverse() : q, 0x2a2c2f, 1);
      }
  }
  turned(m, [0, 0, 0], [1, 0, 0], [[-h * 0.9, 0], [-h * 0.9, 0.024], [-h * 0.6, 0.026], [-h * 0.6, r * 0.13], [-h * 0.3, r * 0.1], [h * 0.3, r * 0.1], [h * 0.6, r * 0.13], [h * 0.6, 0.026], [h * 0.9, 0.024], [h * 0.9, 0]], hub, { sides: 10 });
  if (brake)
    for (const s of brake.both ? [-1, 1] : [-1]) {
      const x = h * 0.84;
      turned(m, [0, 0, 0], [s, 0, 0], [[x - 0.004, brake.r * 0.68], [x - 0.004, brake.r], [x, brake.r], [x, brake.r * 0.68], [x - 0.004, brake.r * 0.68]], 0xa7adb1, { sides: 16 });
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        m.cylinder([s * (x - 0.004), Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1], [s * (x - 0.004), Math.cos(a + 0.35) * brake.r * 0.72, Math.sin(a + 0.35) * brake.r * 0.72], 0.006, 0.006, 3, 0x2f3134);
      }
    }
  return m;
}

/** A motocross bike (docs/vehicle-references/land/dirt-bike.png). */
export function dirtBike(k: Shop): VehicleModel {
  const b = new BikeKit(k),
    { skin, skinOne, trim, one, paint, spec } = k,
    wb = spec.wheelbase,
    r = spec.wheelRadius;
  const at = b.at.bind(b);
  const dark = 0x2d2f33;
  // The fork: gold stanchions in triple clamps, dark legs, and guards in the paint down their fronts.
  const top: P2 = [0.41, 1.22],
    on = (t: number): P2 => [top[0] * t, r + (top[1] - r) * t];
  pipe(trim, [at(on(0.45), 0.1), at(on(1), 0.1)], 0.026, gold, { sides: 12 });
  turned(trim, at(on(0.52), 0.1), [0, -(top[1] - r), -top[0]], [[0, 0.026], [0.004, 0.034], [0.05, 0.034], [0.055, 0.031], [0.42, 0.028], [0.42, 0]], dark, { sides: 12 });
  strut(skin, plus(at(on(0.5), 0.104), [0, 0, -0.012]), plus(at(on(0.07), 0.104), [0, 0, -0.012]), [0.095, 0.075], [0.076, 0.066], paint, 10);
  pad(trim, at([-0.03, r - 0.03], 0.075), at([0.035, r + 0.035], 0.125), 0.012, steel);
  for (const [t, deep] of [[0.985, 0.03], [0.79, 0.034]]) pad(one, at([on(t)[0] - 0.045, on(t)[1] - deep], -0.14), at([on(t)[0] + 0.045, on(t)[1] + deep], 0.14), 0.014, dark);
  pipe(one, [at([0.43, 1.18]), at([0.37, 0.94])], 0.03, dark, { sides: 8 });
  // The bars, a padded crossbar between them, and guards round the hands.
  b.bars([at([0.41, 1.245]), at([0.415, 1.245], 0.08), at([0.455, 1.275], 0.17), at([0.495, 1.27], 0.28), at([0.52, 1.27], 0.41)], 0.13);
  pipe(one, [at([0.45, 1.285], -0.13), at([0.45, 1.285], 0.13)], 0.024, black, { sides: 8 });
  const guard = flat(at([0.262, 0]), [1, 0, 0.1], [0, 0.99, 0.12], [0.1, 0.12, -0.99]);
  b.plate(skin, guard, [[0.262, 1.235], [0.275, 1.315], [0.4, 1.32], [0.446, 1.28], [0.43, 1.23]], paint, { thick: 0.016, back: true });
  pipe(trim, [at([0.45, 1.275], 0.428), at([0.485, 1.272], 0.436), at([0.525, 1.27], 0.415)], 0.011, dark, { sides: 6 });
  // The mask round its lamp, and the beak of a mudguard under it.
  b.sheet(skinOne, [[0.225, 0.95, 0.075], [0.25, 1.02, 0.1], [0.3, 1.13, 0.108], [0.365, 1.235, 0.085], [0.405, 1.29, 0.035]], { droop: 0.06, thick: 0.01, tint: paint });
  const mask = flat(at([0.262, 1.06]), [1, 0, 0], [0, 0.915, 0.4], [0, 0.4, -0.915]);
  const lamp: P2[] = rounded([[-0.055, -0.075], [0.055, -0.075], [0.078, 0.045], [0.0, 0.075], [-0.078, 0.045]], 0.012);
  raise(one, mask, grown(lamp, 0.012), 0.012, black, { from: -0.03 });
  raise(one, mask, lamp, 0.02, [0x9fb0b8, 0xe9f0f3], { from: 0.012 });
  patch(k.lamps, mask, lamp.filter(([x]) => x >= 0).concat([[0, 0.07], [0, -0.07]]).sort((p, q) => Math.atan2(p[1], p[0] - 0.03) - Math.atan2(q[1], q[0] - 0.03)), 0xfffbe8, { off: 0.024 });
  b.sheet(skinOne, [[-0.375, 0.81, 0.022], [-0.33, 0.838, 0.06], [-0.22, 0.873, 0.082], [-0.06, 0.905, 0.09], [0.1, 0.925, 0.088], [0.24, 0.935, 0.07], [0.33, 0.95, 0.05]], { droop: 0.035, thick: 0.01, tint: paint });
  // The tank and its cap, the long seat, and the tail sweeping up behind.
  b.form(trim, [{ z: 0.47, y0: 0.9, y1: 0.98, w: 0.06 }, { z: 0.54, y0: 0.82, y1: 1.045, w: 0.095 }, { z: 0.66, y0: 0.8, y1: 1.055, w: 0.105 }, { z: 0.8, y0: 0.8, y1: 1.0, w: 0.1 }, { z: 0.92, y0: 0.8, y1: 0.93, w: 0.09 }], 0x303236);
  turned(one, at([0.6, 1.045]), [0, 1, 0], [[0, 0.04], [0.02, 0.04], [0.028, 0.03], [0.028, 0]], black, { sides: 12 });
  pipe(one, [at([0.6, 1.07]), at([0.57, 1.13]), at([0.47, 1.17])], 0.006, black, { sides: 5 });
  b.form(trim, [{ z: 0.66, y0: 0.99, y1: 1.05, w: 0.055 }, { z: 0.78, y0: 0.95, y1: 1.035, w: 0.085, top: 3 }, { z: 1.0, y0: 0.88, y1: 1.0, w: 0.118, top: 3.2 }, { z: 1.2, y0: 0.9, y1: 1.005, w: 0.12, top: 3.2 }, { z: 1.38, y0: 0.955, y1: 1.02, w: 0.1, top: 3 }, { z: 1.45, y0: 0.985, y1: 1.01, w: 0.06 }], black, { every: 0.09 });
  b.sheet(skinOne, [[1.2, 0.955, 0.11], [1.36, 0.985, 0.105], [1.5, 1.005, 0.095], [1.64, 1.02, 0.075], [1.755, 1.03, 0.03]], { droop: 0.03, thick: 0.012, tint: paint });
  // The shrouds round the radiators, and the side panels under the seat.
  const side = b.flank((z, y) => along([[0.3, 0.2], [0.5, 0.182], [0.75, 0.135], [0.92, 0.13], [1.12, 0.172], [1.28, 0.184], [1.42, 0.15]], z) - clamp(0.85 - y, 0, 0.3) * 0.16);
  b.plate(skin, side, [[0.31, 0.875], [0.46, 0.985], [0.625, 1.0], [0.475, 0.905], [0.75, 0.945], [0.93, 0.862], [0.82, 0.822], [0.69, 0.845], [0.56, 0.825], [0.53, 0.655], [0.475, 0.632]], paint, { thick: 0.024 });
  b.plate(skin, side, [[0.94, 0.86], [1.38, 0.95], [1.4, 0.9], [1.23, 0.72], [0.985, 0.6], [1.0, 0.7], [0.945, 0.79]], shade(paint, -0.04), { thick: 0.024 });
  patch(trim, side, [[1.08, 0.7], [1.22, 0.745], [1.33, 0.875], [1.24, 0.86]], shade(paint, 0.14), { off: 0.002, layer: 1 });
  pad(trim, at([0.37, 0.6], 0.05), at([0.43, 0.88], 0.165), 0.012, 0x1c1e20);
  for (let i = 0; i < 6; i++) pad(trim, at([0.362, 0.625 + i * 0.04], 0.058), at([0.372, 0.638 + i * 0.04], 0.158), 0.002, 0x55595d);
  // The frame, the engine with its finned cylinder, and the plate that guards its belly.
  pipe(one, [at([0.4, 0.98]), at([0.47, 0.72]), at([0.53, 0.52]), at([0.56, 0.42])], 0.026, dark, { sides: 8 });
  b.cut(trim, [[0.72, 0.86], [0.8, 0.86], [0.99, 0.62], [0.98, 0.5], [0.92, 0.37], [0.85, 0.37], [0.9, 0.52], [0.9, 0.6]], 0.092, 0.035, dark, { back: true });
  pipe(trim, [at([0.92, 0.8], 0.07), at([1.36, 0.945], 0.065)], 0.014, dark, { sides: 7 });
  pipe(trim, [at([0.97, 0.62], 0.075), at([1.3, 0.92], 0.065)], 0.013, dark, { sides: 7 });
  b.cut(trim, [[0.56, 0.6], [0.84, 0.6], [0.9, 0.52], [0.88, 0.4], [0.76, 0.355], [0.6, 0.36], [0.54, 0.46]], 0.1, 0.1, 0x5b5f64, { bevel: 0.02, r: 0.03 });
  const cylinder = (z: number, y: number, up: number, wide: number, tint: Color) => {
    const q = (dz: number, dy: number): P2 => [z + dz - dy * 0.13, y + dy];
    b.cut(trim, [q(-wide, 0), q(wide, 0), q(wide, up), q(-wide, up)], 0.075, 0.075, tint, { bevel: 0.006 });
  };
  for (let i = 0; i < 6; i++) cylinder(0.69 - i * 0.003, 0.585 + i * 0.022, 0.013, 0.085, i % 2 ? 0x8b9196 : 0x9aa0a5);
  cylinder(0.675, 0.6, 0.12, 0.074, 0x6b6f74);
  cylinder(0.66, 0.72, 0.075, 0.085, black);
  turned(trim, at([0.7, 0.465], 0.098), [1, 0, 0], [[0, 0.1], [0.018, 0.098], [0.03, 0.08], [0.032, 0.045], [0.026, 0.04], [0.026, 0]], 0x878d92, { sides: 18 });
  for (let i = 0; i < 5; i++) turned(trim, at([0.7 + Math.cos(i * 1.257) * 0.088, 0.465 + Math.sin(i * 1.257) * 0.088], 0.112), [1, 0, 0], [[0, 0.009], [0.01, 0.007], [0.01, 0]], chrome, { sides: 6 });
  b.sheet(one, [[0.82, 0.325, 0.1], [0.6, 0.345, 0.1], [0.53, 0.41, 0.085], [0.5, 0.52, 0.06]], { droop: 0.03, thick: 0.01, tint: 0x6f747a });
  // The exhaust: out of the front of the head, round under the shroud and back to its silencer on the right.
  pipe(one, [at([0.6, 0.72], 0.02), at([0.53, 0.72], 0.04), at([0.5, 0.65], 0.09), at([0.53, 0.57], 0.135), at([0.62, 0.55], 0.15), at([0.82, 0.6], 0.15), at([1.0, 0.645], 0.125), at([1.16, 0.69], 0.115)], 0.023, 0x9a7f5e, { sides: 9 });
  turned(one, at([1.13, 0.675], 0.108), [0.0, 0.24, 0.42], [[0, 0.024], [0.04, 0.042], [0.07, 0.05], [0.3, 0.053], [0.4, 0.053], [0.46, 0.042], [0.5, 0.032], [0.5, 0.022], [0.44, 0.02, shade(steel, -0.7)], [0.44, 0]], alloy, { sides: 14 });
  // Behind: the swingarm, the shock in the paint's color, the chain, and the pegs.
  strut(trim, at([0.9, 0.475], 0.098), at([wb + 0.05, r], 0.098), [0.095, 0.06], [0.034, 0.03], alloy, 8);
  pad(trim, at([wb - 0.06, r - 0.03], 0.082), at([wb + 0.075, r + 0.03], 0.118), 0.01, 0xa3a9ae);
  turned(trim, at([wb, r], 0.114), [1, 0, 0], [[0, 0.022], [0.012, 0.02], [0.012, 0]], chrome, { sides: 6 });
  b.spring(one, at([1.0, 0.74]), at([1.03, 0.5]), 0.038, paint);
  b.chain([0.86, 0.47], 0.03, [wb, r], 0.085, 0.074, chainGold);
  for (const s of [k.trim]) {
    pad(s, at([0.862, 0.428], 0.15), at([0.918, 0.45], 0.255), 0.006, steel);
    for (let i = 0; i < 4; i++) pad(s, at([0.862, 0.449], 0.165 + i * 0.025), at([0.918, 0.4525], 0.172 + i * 0.025), 0.001, 0x6a6f74);
  }
  b.caliper([0.075, 0.42], 0.092);
  pipe(k.left, [at([0.08, 0.46], 0.12), at([0.17, 0.62], 0.135), at([0.36, 0.95], 0.13), at([0.43, 1.22], 0.12)], 0.006, black, { sides: 5 });
  // The taillight under the tip of the mudguard.
  const tail = flat(at([1.745, 0]), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  pad(one, at([1.68, 0.965], -0.065), at([1.742, 1.012], 0.065), 0.012, dark);
  raise(one, tail, rounded([[-0.052, 0.972], [0.052, 0.972], [0.052, 1.006], [-0.052, 1.006]], 0.008), 0.014, 0xc33228, { from: -0.004 });
  k.taillit(tail, rounded([[0, 0.974], [0.05, 0.974], [0.05, 1.004], [0, 1.004]], 0.004), 0.018);
  return k.finish({ color: 0, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0 }, { wheel: bikeWheel({ r, w: 0.12, deep: 0.075, rim: 0x2b2d30, spokes: 'wire', knobs: true, brake: { r: 0.12, both: false }, hub: 0x5d6166 }) });
}

/** A sport bike (docs/vehicle-references/land/sport-bike.png). */
export function sportBike(k: Shop): VehicleModel {
  const b = new BikeKit(k),
    { skin, skinOne, trim, one, paint, spec } = k,
    wb = spec.wheelbase,
    r = spec.wheelRadius;
  const at = b.at.bind(b);
  const dark = 0x2a2c30,
    engine = 0x3d4045;
  // The fork and its mudguard.
  const fork = (t: number): P2 => [0.25 * t, r + 0.57 * t];
  pipe(trim, [at(fork(0.5), 0.105), at(fork(1), 0.105)], 0.025, gold, { sides: 12 });
  turned(trim, at(fork(0.56), 0.105), [0, -0.57, -0.25], [[0, 0.026], [0.004, 0.034], [0.06, 0.034], [0.065, 0.03], [0.3, 0.03], [0.34, 0.036], [0.37, 0.03], [0.37, 0]], dark, { sides: 12 });
  b.caliper([0.105, 0.39], 0.088);
  b.sheet(skinOne, [[-0.210, 0.622, 0.045], [-0.129, 0.663, 0.075], [-0.033, 0.685, 0.088], [0.065, 0.680, 0.09], [0.171, 0.645, 0.088], [0.252, 0.589, 0.075]], { droop: 0.03, thick: 0.008, tint: paint });
  b.cut(skin, [[-0.05, 0.63], [0.1, 0.63], [0.1, 0.52], [0.04, 0.39], [0.0, 0.42], [-0.01, 0.52]], 0.095, 0.01, paint, { back: true, r: 0.02 });
  // The nose: a cowl drawn in to a point under a smoked screen, slim lamps slashed back along it.
  const nose = b.form(skin, [
    { z: -0.15, y0: 0.712, y1: 0.738, w: 0.028 }, { z: -0.11, y0: 0.682, y1: 0.795, w: 0.085, mid: 0.45 }, { z: -0.04, y0: 0.655, y1: 0.885, w: 0.135, mid: 0.42 },
    { z: 0.06, y0: 0.65, y1: 0.94, w: 0.172, mid: 0.4 }, { z: 0.15, y0: 0.64, y1: 0.985, w: 0.19, mid: 0.4 }, { z: 0.225, y0: 0.63, y1: 1.005, w: 0.195, mid: 0.38 },
  ], [shade(paint, -0.06), shade(paint, 0.06)], { around: 13, every: 0.07, ends: 0x1a1b1e });
  const fa = k.fa;
  const lampLine = nose.line([[fa - 0.118, 0.722], [fa - 0.02, 0.738], [fa + 0.045, 0.83], [fa - 0.05, 0.785]], 0.05);
  k.lens(nose, lampLine, [0x8fa3ad, 0xf2f7f9], 0x17191b, 0.012);
  k.headlit(nose, grown(lampLine, -0.006), 0.016);
  b.sheet(one, [[-0.075, 0.862, 0.055], [-0.02, 0.92, 0.095], [0.07, 1.015, 0.112], [0.14, 1.09, 0.1], [0.195, 1.148, 0.055]], { droop: 0.085, thick: 0.005, tint: { bottom: 0x1b3443, top: 0x2e5161 }, across: 6 });
  // The dash behind the screen.
  pad(one, at([0.2, 0.985], -0.075), at([0.23, 1.055], 0.075), 0.012, black);
  pad(one, at([0.228, 0.995], -0.055), at([0.234, 1.045], 0.055), 0.002, 0x4a6470);
  // The side fairing with its vent, and the belly pan.
  const side = b.flank((z, y) => along([[0, 0.166], [0.1, 0.194], [0.3, 0.21], [0.55, 0.208], [0.8, 0.186]], z) * along([[0.14, 0.52], [0.3, 0.76], [0.5, 0.93], [0.68, 1], [0.86, 0.97]], y));
  const vent: P2[] = [[0.31, 0.675], [0.6, 0.605], [0.495, 0.545], [0.44, 0.47], [0.385, 0.565]];
  b.plate(skin, side, [[0.03, 0.68], [0.12, 0.848], [0.3, 0.852], [0.45, 0.812], [0.8, 0.627], [0.6, 0.585], [0.51, 0.52], [0.545, 0.37], [0.62, 0.285], [0.76, 0.25], [0.84, 0.158], [0.315, 0.142], [0.295, 0.42], [0.13, 0.6]], paint, { thick: 0.03, r: 0, holes: [vent] });
  // A crease of lighter paint down the panel, and the edge of the one under it.
  patch(trim, side, [[0.16, 0.755], [0.47, 0.73], [0.72, 0.625], [0.46, 0.7]], shade(paint, 0.16), { off: 0.002, layer: 1 });
  patch(trim, side, [[0.36, 0.17], [0.78, 0.185], [0.72, 0.225], [0.4, 0.2]], shade(paint, 0.12), { off: 0.002, layer: 1 });
  b.cut(trim, [[0.6, 0.27], [0.86, 0.28], [1.1, 0.27], [1.14, 0.175], [0.83, 0.15], [0.6, 0.16]], 0.1, 0.1, dark, { bevel: 0.02 });
  b.cut(trim, [[0.2, 0.86], [0.5, 0.84], [0.62, 0.62], [0.5, 0.3], [0.33, 0.25], [0.32, 0.5], [0.16, 0.64]], 0.13, 0.13, 0x191a1c, { bevel: 0.03 });
  // The tank, the rider's seat, the pillion's, and the tail with its lamp.
  const tank = b.form(skin, [
    { z: 0.37, y0: 0.8, y1: 0.875, w: 0.1 }, { z: 0.44, y0: 0.76, y1: 0.955, w: 0.17, mid: 0.4 }, { z: 0.56, y0: 0.74, y1: 1.008, w: 0.198, mid: 0.42 }, { z: 0.69, y0: 0.74, y1: 1.015, w: 0.196, mid: 0.42 },
    { z: 0.82, y0: 0.76, y1: 0.965, w: 0.15, mid: 0.4 }, { z: 0.91, y0: 0.78, y1: 0.885, w: 0.095 }, { z: 0.945, y0: 0.79, y1: 0.83, w: 0.05 },
  ], [shade(paint, -0.06), shade(paint, 0.06)], { around: 13, every: 0.08 });
  turned(one, plus(tank.at(fa + 0.6, tank.crown), [0, -0.012, 0]), [0, 1, 0.02], [[0, 0.044], [0.016, 0.044], [0.02, 0.038], [0.018, 0]], 0x6d7278, { sides: 14 });
  b.form(trim, [{ z: 0.88, y0: 0.775, y1: 0.84, w: 0.075 }, { z: 0.96, y0: 0.77, y1: 0.86, w: 0.125, top: 3.2 }, { z: 1.08, y0: 0.77, y1: 0.872, w: 0.142, top: 3.4 }, { z: 1.2, y0: 0.8, y1: 0.905, w: 0.125, top: 3 }, { z: 1.27, y0: 0.86, y1: 0.945, w: 0.09 }], black);
  const rear = b.form(skin, [
    { z: 1.06, y0: 0.748, y1: 0.79, w: 0.1, mid: 0.5 }, { z: 1.18, y0: 0.785, y1: 0.882, w: 0.136, mid: 0.55 }, { z: 1.3, y0: 0.825, y1: 0.985, w: 0.134, mid: 0.6 }, { z: 1.42, y0: 0.868, y1: 1.01, w: 0.112, mid: 0.65 },
    { z: 1.56, y0: 0.93, y1: 1.026, w: 0.078, mid: 0.7 }, { z: 1.66, y0: 0.985, y1: 1.032, w: 0.045, mid: 0.6 },
  ], paint, { around: 11, every: 0.1 });
  b.form(trim, [{ z: 1.24, y0: 0.92, y1: 0.955, w: 0.07 }, { z: 1.3, y0: 0.95, y1: 1.008, w: 0.092, top: 3 }, { z: 1.4, y0: 0.97, y1: 1.028, w: 0.084, top: 3 }, { z: 1.46, y0: 0.99, y1: 1.02, w: 0.05 }], 0x2a2c2f, { every: 0.05 });
  const lens = rear.line([[fa + 1.545, 0.955], [fa + 1.645, 0.993], [fa + 1.65, 1.008], [fa + 1.56, 0.985]], 0.05);
  raise(trim, rear, lens, 0.008, [0xa81f1c, 0xe8443a]);
  k.taillit(rear, grown(lens, -0.003), 0.011);
  // The number plate on its hanger, with an indicator each side.
  b.cut(trim, [[1.44, 0.87], [1.62, 0.875], [1.655, 0.85], [1.755, 0.655], [1.725, 0.645], [1.61, 0.835], [1.46, 0.83]], 0.028, 0.028, black, { bevel: 0.006 });
  const plate = flat(at([1.69, 0.77]), [1, 0, 0], [0, 0.89, -0.45], [0, 0.45, 0.89]);
  raise(one, plate, rounded([[-0.07, -0.1], [0.07, -0.1], [0.07, 0.0], [-0.07, 0.0]], 0.01), 0.008, 0xdedfda, { from: 0.003 });
  // The lamp wraps round the end of the tail.
  const end = flat(at([1.66, 1.009]), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  raise(one, end, rounded([[-0.034, -0.014], [0.034, -0.014], [0.03, 0.014], [-0.03, 0.014]], 0.006), 0.01, [0xa81f1c, 0xe8443a], { from: -0.002 });
  k.taillit(end, [[0, -0.012], [0.03, -0.012], [0.027, 0.012], [0, 0.012]], 0.013);
  pipe(trim, [at([1.6, 0.86], 0.02), at([1.61, 0.862], 0.085)], 0.008, black, { sides: 6 });
  pad(trim, at([1.585, 0.848], 0.08), at([1.64, 0.878], 0.125), 0.012, 0xe58a25);
  // The frame's spars, the subframe, the engine and its covers.
  b.cut(trim, [[0.5, 0.84], [0.62, 0.79], [0.86, 0.68], [0.98, 0.55], [0.96, 0.38], [0.88, 0.34], [0.84, 0.5], [0.7, 0.62], [0.5, 0.7]], 0.152, 0.05, 0x33363b, { bevel: 0.016 });
  b.cut(trim, [[0.8, 0.79], [1.1, 0.79], [1.34, 0.88], [1.3, 0.84], [1.06, 0.7], [0.95, 0.6], [0.86, 0.66]], 0.105, 0.105, dark, { bevel: 0.016 });
  b.cut(trim, [[0.5, 0.6], [0.86, 0.6], [0.93, 0.44], [0.86, 0.24], [0.6, 0.22], [0.52, 0.36]], 0.128, 0.128, engine, { bevel: 0.02 });
  turned(trim, at([0.685, 0.425], 0.125), [1, 0, 0], [[0, 0.112], [0.022, 0.108], [0.034, 0.09], [0.036, 0.062], [0.03, 0.058], [0.03, 0.02], [0.034, 0]], 0x4a4e54, { sides: 16 });
  for (let i = 0; i < 6; i++) turned(trim, at([0.685 + Math.cos(i * 1.047) * 0.1, 0.425 + Math.sin(i * 1.047) * 0.1], 0.142), [1, 0, 0], [[0, 0.008], [0.009, 0.007], [0.009, 0]], steel, { sides: 6 });
  turned(trim, at([0.83, 0.38], 0.12), [1, 0, 0], [[0, 0.055], [0.018, 0.05], [0.024, 0.03], [0.024, 0]], 0x4a4e54, { sides: 12 });
  // The swingarm, braced over the top, the chain and the shock.
  b.cut(trim, [[0.92, 0.55], [1.06, 0.555], [1.24, 0.5], [1.5, 0.35], [1.52, 0.3], [1.44, 0.272], [1.1, 0.4], [0.92, 0.42]], 0.128, 0.034, dark, { back: true, bevel: 0.012 });
  turned(trim, at([wb, r], 0.126), [1, 0, 0], [[0, 0.036], [0.008, 0.034], [0.012, 0.02], [0.02, 0.018], [0.02, 0]], steel, { sides: 8 });
  b.chain([0.93, 0.47], 0.035, [wb, r], 0.085, 0.092, 0x77736a);
  b.spring(one, at([1.02, 0.7]), at([1.02, 0.46]), 0.034, 0xb8322a);
  // The silencer tucked in low on the right, and its pipe under the engine.
  pipe(one, [at([0.62, 0.23], 0.06), at([0.9, 0.24], 0.11), at([1.06, 0.3], 0.15)], 0.028, 0x8a8478, { sides: 8 });
  turned(one, at([1.03, 0.29], 0.158), [0.03, 0.11, 0.3], [[0, 0.03], [0.03, 0.052], [0.06, 0.062], [0.27, 0.066], [0.31, 0.05], [0.31, 0.036], [0.27, 0.034, 0x101113], [0.27, 0]], 0x6d7177, { sides: 8 });
  // Clip-on bars, the mirrors on their stalks, and the pegs on their brackets.
  pipe(trim, [at([0.27, 0.9], 0.07), at([0.31, 0.905], 0.12)], 0.026, dark, { sides: 8 });
  b.bars([at([0.3, 0.9], 0.11), at([0.4, 0.885], 0.2), at([0.44, 0.88], 0.34)], 0.125);
  pad(one, at([0.2, 0.88], -0.13), at([0.31, 0.915], 0.13), 0.014, dark);
  pipe(trim, [at([0.1, 0.945], 0.155), at([0.115, 0.985], 0.235), at([0.115, 1.0], 0.315)], 0.009, black, { sides: 6 });
  pod(trim, [{ z: k.fa + 0.075, y0: 0.995, y1: 1.02, w: 0.025 }, { z: k.fa + 0.1, y0: 0.972, y1: 1.045, w: 0.056, top: 3 }, { z: k.fa + 0.135, y0: 0.968, y1: 1.05, w: 0.062, top: 3 }], 0.35, black, { around: 8, caps: 0x7c8d99 });
  b.cut(trim, [[0.86, 0.5], [0.9, 0.53], [1.02, 0.56], [0.96, 0.46], [0.9, 0.4]], 0.17, 0.02, steel);
  pad(trim, at([0.89, 0.438], 0.16), at([0.95, 0.4625], 0.24), 0.008, steel);
  return k.finish({ color: 0, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0 }, { wheel: bikeWheel({ r, w: 0.155, deep: 0.085, rim: 0x25272a, spokes: 'cast', brake: { r: 0.15, both: true }, hub: 0x3a3d41 }) });
}
