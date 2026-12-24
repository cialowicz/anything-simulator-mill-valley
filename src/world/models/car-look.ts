// Dressing a car's model at a garage (specs/21-garage.md#wheels-stripes-plates-and-finishes).
// Stripes are cut from the body's own painted faces and lie right on them, a depth layer up, so
// they follow every curve, stop at glass, lamps and trim, and dent with the body they join.
import { shade, type Color, type MeshData } from '../lowpoly';
import { textBoxes, textWidth } from '../pixel-font';
import type { CarSpec } from '../../gameplay/vehicles';
import { rimPaint, stripeColorOf, stripePaint, takesStripes, type CarLook, type Rim, type WheelPattern } from '../../gameplay/car-look';
import { closeWheel, type WheelLook } from './close-kit';
import { keepSnowOffGlass, painted, paintLayer, shinePaint } from './glass';
import type { VehicleModel } from './types';
import { wheelMesh } from './vehicles';

/** A corner of a face being cut: its place, normal, and how light the paint is there. */
type Corner = [x: number, y: number, z: number, nx: number, ny: number, nz: number, light: number];
/** A convex outline seen from above (x, z) or from the side (z, y). */
type Outline = readonly (readonly [number, number])[];
interface Art {
  from: 'top' | 'side';
  outline: Outline;
  color: Color;
  layer: number;
}

const rgb = (c: Color) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const bright = (r: number, g: number, b: number) => r * 0.3 + g * 0.6 + b * 0.1;

/** The body's painted faces, as they are before anything's added. */
function paintedFaces(body: MeshData, paint: Color) {
  const { positions: p, normals: n, colors: c } = body;
  const base = bright(...(rgb(paint) as [number, number, number]));
  const out: Corner[][] = [];
  for (let v = 0; v < body.vertexCount; v += 3) {
    if (!painted(c[v * 4 + 3]) || !painted(c[v * 4 + 7]) || !painted(c[v * 4 + 11])) continue;
    out.push(
      [0, 1, 2].map((k): Corner => {
        const i = (v + k) * 3,
          j = (v + k) * 4;
        // The house shading under it, carried over to the stripe; black paint has too little to read.
        const light = base < 40 ? 1 : Math.max(0.72, Math.min(1.12, bright(c[j], c[j + 1], c[j + 2]) / base));
        return [p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2], light];
      }),
    );
  }
  return out;
}

/** The part of a convex polygon where `side` isn't negative. */
function cut(poly: Corner[], side: (c: Corner) => number): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const [da, db] = [side(a), side(b)];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push(a.map((v, k) => v + (b[k] - v) * t) as Corner);
    }
  }
  return out;
}

/** Lays pieces of art on the faces that look its way. */
function lay(body: MeshData, faces: Corner[][], art: Art[]) {
  const across = (f: Corner[]) => (f[0][3] + f[1][3] + f[2][3]) / 3;
  const looks = {
    // Hood, roof and trunk, and the nose and tail below them; not the car's underneath.
    top: faces.filter((f) => f.every((c) => c[4] > -0.25) && Math.abs(across(f)) < 0.75),
    side: faces.filter((f) => Math.abs(across(f)) > 0.4 && f.every((c) => c[0] * across(f) > 0)),
  };
  for (const { from, outline, color, layer } of art) {
    const [iu, iv] = from === 'top' ? [0, 2] : [2, 1];
    // Counterclockwise in (u, v), so inside is left of every edge.
    let turn = 0;
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length];
      turn += a[0] * b[1] - b[0] * a[1];
    });
    const ring = turn > 0 ? outline : outline.slice().reverse();
    const [u0, u1] = [Math.min(...ring.map((q) => q[0])), Math.max(...ring.map((q) => q[0]))],
      [v0, v1] = [Math.min(...ring.map((q) => q[1])), Math.max(...ring.map((q) => q[1]))];
    const tint = rgb(color);
    const alpha = 255 - paintLayer - layer;
    for (const f of looks[from]) {
      if (f.every((c) => c[iu] < u0) || f.every((c) => c[iu] > u1) || f.every((c) => c[iv] < v0) || f.every((c) => c[iv] > v1)) continue;
      let poly = f;
      for (let i = 0; i < ring.length && poly.length > 2; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        poly = cut(poly, (c) => (b[0] - a[0]) * (c[iv] - a[1]) - (b[1] - a[1]) * (c[iu] - a[0]));
      }
      for (let i = 1; i + 1 < poly.length; i++) {
        const tri = [poly[0], poly[i], poly[i + 1]];
        const e = [0, 1, 2].map((k) => tri[1][k] - tri[0][k]),
          g = [0, 1, 2].map((k) => tri[2][k] - tri[0][k]);
        // Slivers left by a cut through a corner.
        if (Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) < 2e-6) continue;
        for (const c of tri) {
          const l = Math.hypot(c[3], c[4], c[5]) || 1;
          body.positions.push(c[0], c[1], c[2]);
          body.normals.push(c[3] / l, c[4] / l, c[5] / l);
          body.colors.push(...tint.map((t) => Math.max(0, Math.min(255, Math.round(t * c[6])))), alpha);
        }
      }
    }
  }
}

/** A flame's tongue from `root` to `tip`, thick at the root (or, `inner`, a leaf within one, pointed at both ends) and curling to a point, as convex pieces. */
function tongue(from: Art['from'], root: [number, number], tip: [number, number], thick: number, curl: number, color: Color, inner = false): Art[] {
  const steps = inner ? 6 : 5,
    layer = inner ? 2 : 1;
  const [du, dv] = [tip[0] - root[0], tip[1] - root[1]],
    l = Math.hypot(du, dv);
  const at = (t: number) => {
    const bow = Math.sin(t * Math.PI * 1.5) * curl;
    return [root[0] + du * t - (dv / l) * bow, root[1] + dv * t + (du / l) * bow] as const;
  };
  const edge = (t: number, side: number): [number, number] => {
    const [a, b] = [at(Math.max(0, t - 0.02)), at(Math.min(1, t + 0.02))];
    const s = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = (thick / 2) * (inner ? Math.sin(Math.PI * t ** 0.55) : (1 - t) ** 0.8) * side;
    const p = at(t);
    return [p[0] - ((b[1] - a[1]) / s) * w, p[1] + ((b[0] - a[0]) / s) * w];
  };
  return Array.from({ length: steps }, (_, i): Art => {
    const [t0, t1] = [i / steps, (i + 1) / steps];
    return { from, outline: t1 === 1 ? [edge(t0, -1), at(1), edge(t0, 1)] : inner && !i ? [at(0), edge(t1, -1), edge(t1, 1)] : [edge(t0, -1), edge(t1, -1), edge(t1, 1), edge(t0, 1)], color, layer };
  });
}

function stripeArt(spec: CarSpec, look: CarLook): Art[] {
  const color = stripePaint[stripeColorOf(look)];
  const axle = -spec.wheelbase / 2 - spec.cgBehind,
    nose = axle - spec.frontOverhang,
    tail = nose + spec.length;
  const W = spec.width;
  const box = (from: Art['from'], u0: number, u1: number, v0: number, v1: number, layer = 1): Art => ({ from, outline: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color, layer });
  const long = [nose - 1, tail + 1] as const;
  // How high a share of the way from the sill to the top of the fenders is.
  const up = (share: number) => spec.clearance + (spec.height - spec.clearance) * 0.62 * share;
  switch (look.stripe) {
    case 'racing':
      return [-1, 1].map((side) => box('top', side * W * 0.135 - W * 0.075, side * W * 0.135 + W * 0.075, ...long));
    case 'center':
      return [box('top', -W * 0.14, W * 0.14, ...long), ...[-1, 1].map((side) => box('top', side * W * 0.19 - W * 0.014, side * W * 0.19 + W * 0.014, ...long))];
    case 'side':
      return [box('side', ...long, up(0.44), up(0.58)), box('side', ...long, up(0.36), up(0.395))];
    case 'flames': {
      const inner = look.stripeColor === 'yellow' ? stripePaint.white : look.stripeColor === 'white' ? 0xbfd8f2 : look.stripeColor === 'black' ? 0x5a5e63 : stripeColorOf(look) === 'orange' || look.stripeColor === 'red' ? 0xffd23a : shade(color, 0.45);
      const back = spec.wheelbase,
        r = spec.wheelRadius;
      const out: Art[] = [];
      // From in front of the door back: four tongues, the longest high up, over the wheel's arch.
      const licks = [
        [0.99, 0.95, 0.68, 0.24, 0.05],
        [0.78, 0.74, 0.94, 0.27, -0.05],
        [0.54, 0.52, 0.74, 0.25, 0.05],
        [0.3, 0.22, 0.52, 0.22, -0.04],
      ] as const;
      for (const [y0, y1, reach, thick, curl] of licks) {
        const root: [number, number] = [axle + r * 0.55, up(y0)],
          tip: [number, number] = [axle + back * reach, up(y1)];
        const tall = up(1) - up(0);
        out.push(...tongue('side', root, tip, tall * thick * 1.25, curl, color));
        const short: [number, number] = [root[0] + (tip[0] - root[0]) * 0.66, root[1] + (tip[1] - root[1]) * 0.66];
        out.push(...tongue('side', root, short, tall * thick * 0.75, curl * 0.7, inner, true));
      }
      // The fender ahead of the door is all flame, up to the nose.
      out.push(box('side', nose - 1, axle + r * 0.6, up(0.16), up(1.2)));
      // The hood's: from the nose back, the middle one longest.
      for (const [x, reach, curl] of [[0, 1.0, 0.03], [0.2, 0.74, -0.04], [-0.2, 0.74, 0.04], [0.37, 0.52, 0.03], [-0.37, 0.52, -0.03]] as const) {
        const root: [number, number] = [x * W, nose + 0.12],
          tip: [number, number] = [x * W * 0.92, nose + 0.2 + spec.length * 0.25 * reach];
        out.push(...tongue('top', root, tip, W * 0.23, curl, color));
        out.push(...tongue('top', root, [x * W * 0.95, root[1] + (tip[1] - root[1]) * 0.62], W * 0.13, curl * 0.7, inner, true));
      }
      out.push(box('top', -W, W, nose - 1, nose + 0.13));
      return out;
    }
    default:
      return [];
  }
}

const patterns: Record<WheelPattern, Omit<WheelLook, 'color'>> = {
  five: { rim: 0.74, spokes: 5, wide: [0.1, 0.085, 0.13], hub: 0.21 },
  split: { rim: 0.8, spokes: 5, wide: [0.034, 0.03, 0.04], split: 0.18, hub: 0.18, caliper: 0xc0281f },
  ten: { rim: 0.78, spokes: 10, wide: [0.034, 0.03, 0.04], hub: 0.18 },
  deep: { rim: 0.78, spokes: 5, wide: [0.085, 0.07, 0.08], hub: 0.2, dish: 0.035 },
  steel: { rim: 0.68, spokes: 0, wide: [0, 0, 0], hub: 0.24, holes: 8, hole: [0.74, 0.065], cap: 0xdfe3e6 },
};
const trucks = new Set(['pickup', 'offroad']);

/** A wheel in one of the garage's patterns, the car's own size. */
function patternWheel(spec: CarSpec, pattern: WheelPattern, rim: Rim, close: boolean) {
  const look = patterns[pattern];
  const color = rimPaint[rim];
  // Trucks and the little Maluch keep their tall tires.
  const share = trucks.has(spec.style) || spec.style === 'maluch' ? Math.min(look.rim, 0.62) : look.rim;
  if (close) return closeWheel(spec, { ...look, rim: share, color, cap: look.cap ?? shade(color, rim === 'black' ? 0.25 : -0.35), ...(trucks.has(spec.style) ? { knobs: true } : {}) });
  return wheelMesh(spec.wheelRadius, spec.wheelWidth, color, undefined, pattern === 'ten' ? 10 : pattern === 'steel' ? 0 : pattern === 'split' ? 7 : 5);
}

/** The plate's letters over a clean plate, a red line above them. */
function letterPlate(body: MeshData, at: NonNullable<VehicleModel['plate']>, text: string) {
  const quad = (x0: number, y0: number, x1: number, y1: number, off: number, color: Color, layer: number) =>
    body.polygon([[x0, at.y + y0, at.z + off], [x1, at.y + y0, at.z + off], [x1, at.y + y1, at.z + off], [x0, at.y + y1, at.z + off]], color, layer);
  const { w, h, blank } = at;
  if (blank)
    for (let v = blank.start; v < blank.end; v++) {
      body.positions[v * 3 + 1] += blank.dy;
      body.positions[v * 3 + 2] += blank.dz;
    }
  quad(-w / 2, -h / 2, w / 2, h / 2, 0.005, 0xf6f4ee, 5);
  quad(-w * 0.2, h * 0.33, w * 0.2, h * 0.41, 0.0065, 0xb8352c, 6);
  const wide = textWidth(text);
  const dot = Math.min((w * 0.88) / wide, (h * 0.62) / 5);
  // Squeezed across for a long word, but never short: letters fill the plate's height.
  const tall = Math.min((h * 0.6) / 5, dot * 1.7);
  for (const [x0, y0, x1, y1] of textBoxes(text)) quad((x0 - wide / 2) * dot, (y0 - 2.5) * tall - h * 0.07, (x1 - wide / 2) * dot, (y1 - 2.5) * tall - h * 0.07, 0.0065, 0x1d2f6b, 6);
}

/**
 * Puts a look on a car's model, whose body it adds to; `close` for its detailed one. The finish
 * is the material's to draw (src/engine/car-paint.ts).
 */
export function dressCar(model: VehicleModel, spec: CarSpec, look: CarLook, close: boolean): VehicleModel {
  // Marked before anything's cut from it.
  keepSnowOffGlass(model);
  shinePaint(model);
  if (look.stripe && takesStripes(spec) && model.paint !== undefined) lay(model.body, paintedFaces(model.body, model.paint), stripeArt(spec, look));
  if (look.plate && model.plate) letterPlate(model.body, model.plate, look.plate);
  return look.wheels ? { ...model, wheel: patternWheel(spec, look.wheels, look.rim ?? 'silver', close) } : model;
}
