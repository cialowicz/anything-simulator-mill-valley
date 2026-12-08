// Lofted shapes the Halloween props and costumes share (specs/52-autumn.md#r4--halloween-night):
// turned shapes round an axis, tubes along a path, and the jack-o'-lanterns' carved faces.
import { MeshData, type Paint, type Vec3 } from '../lowpoly';

const TAU = Math.PI * 2;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** One row of a lathe: its height, half-width (x), half-depth (z) and how far back its middle sits. */
export interface LatheRow {
  y: number;
  rx: number;
  rz?: number;
  cz?: number;
}

/**
 * A turned shape round the y axis through `rows` (bottom to top), `sides` corners round, the
 * first on the front (-z). `radial(i)` scales corner i's radius (ribs); `wave(i, row)` lifts it.
 */
export function lathe(m: MeshData, rows: LatheRow[], sides: number, paint: Paint | ((segment: number, side: number) => Paint), options: { radial?: (i: number, row: number) => number; wave?: (i: number, row: number) => number; caps?: boolean; at?: Vec3 } = {}) {
  const { radial = () => 1, wave = () => 0, caps = true, at = [0, 0, 0] } = options;
  const rings = rows.map((r, row) =>
    Array.from({ length: sides }, (_, i): Vec3 => {
      const a = (TAU * i) / sides;
      const k = radial(i, row);
      return [at[0] + Math.sin(a) * r.rx * k, at[1] + r.y + wave(i, row), at[2] + (r.cz ?? 0) - Math.cos(a) * (r.rz ?? r.rx) * k];
    }),
  );
  m.tube(rings, paint, { caps });
  return rings;
}

/** A tube along a path, `sides` round, its radius at each point; `ref` is a direction never along the path. */
export function pathTube(m: MeshData, points: Vec3[], radii: number[], sides: number, paint: Paint | ((segment: number, side: number) => Paint), options: { ref?: Vec3; caps?: boolean; flat?: number } = {}) {
  const { ref = [0, 0, 1], caps = true, flat = 1 } = options;
  const rings = points.map((p, k) => {
    const t = unit(sub(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    let u = cross(t, ref);
    if (Math.hypot(...u) < 1e-6) u = cross(t, [1, 0, 0]);
    u = unit(u);
    const v = cross(u, t);
    return Array.from({ length: sides }, (_, i): Vec3 => {
      const a = (TAU * (i + 0.5)) / sides;
      return add(p, add(scale(u, Math.cos(a) * radii[k]), scale(v, Math.sin(a) * radii[k] * flat)));
    });
  });
  m.tube(rings, paint, { caps });
}

/** An oval's corners, `n` of them, round (x, y) in the xy plane. */
export const oval = (x: number, y: number, w: number, h: number, n = 6): [number, number][] => Array.from({ length: n }, (_, i) => [x + (Math.cos((TAU * i) / n + Math.PI / 2) * w) / 2, y + (Math.sin((TAU * i) / n + Math.PI / 2) * h) / 2]);

/** The jack-o'-lanterns' four carved faces, as polygons in (across, up) on the skin: [shape, how bright it glows]. */
export function faceShapes(face: number): [number, number][][] {
  const mirror = (p: [number, number][]) => p.map(([u, v]): [number, number] => [-u, v]).reverse();
  const strip = (from: number, to: number, n: number, top: (u: number) => number, bottom: (u: number) => number, skip: number[] = []) => {
    const out: [number, number][][] = [];
    for (let k = 0; k < n; k++) {
      if (skip.includes(k)) continue;
      const u0 = from + ((to - from) * k) / n,
        u1 = from + ((to - from) * (k + 1)) / n;
      out.push([
        [u0, bottom(u0)],
        [u1, bottom(u1)],
        [u1, top(u1)],
        [u0, top(u0)],
      ]);
    }
    return out;
  };
  if (face === 0) {
    // Classic: triangle eyes, a triangle nose and a grin with two teeth.
    const eye: [number, number][] = [
      [-0.56, 0.55],
      [-0.18, 0.55],
      [-0.37, 0.73],
    ];
    const grin = strip(-0.62, 0.62, 6, (u) => 0.36 + 0.1 * (u / 0.62) ** 2, (u) => 0.22 + 0.14 * (u / 0.62) ** 2);
    grin[1][2][1] -= 0.06;
    grin[1][3][1] -= 0.06;
    grin[4][2][1] -= 0.06;
    grin[4][3][1] -= 0.06;
    return [eye, mirror(eye), [[-0.08, 0.45], [0.08, 0.45], [0, 0.53]], ...grin];
  }
  if (face === 1) {
    // Angry: slanted eyes and a jagged mouth.
    const eye: [number, number][] = [
      [-0.6, 0.68],
      [-0.14, 0.56],
      [-0.46, 0.53],
    ];
    const jag = strip(-0.6, 0.6, 6, (u) => 0.38 + (Math.round((u + 0.6) / 0.2) % 2 ? 0.05 : -0.03), (u) => 0.24 + 0.04 * (u / 0.6) ** 2);
    return [eye, mirror(eye), ...jag];
  }
  if (face === 2) {
    // Surprised: round eyes and a round mouth.
    return [oval(-0.34, 0.6, 0.26, 0.2), oval(0.34, 0.6, 0.26, 0.2), oval(0, 0.32, 0.26, 0.22, 7)];
  }
  // Goofy: crescent eyes and a big smile with one tooth gap.
  const crescent = (x: number) => strip(x - 0.18, x + 0.18, 3, (u) => 0.66 - 0.5 * (u - x) ** 2 * 4, (u) => 0.6 - 0.5 * (u - x) ** 2 * 4);
  return [...crescent(-0.34), ...crescent(0.34), ...strip(-0.66, 0.66, 6, (u) => 0.4 - 0.06 * (u / 0.66) ** 2 + 0.06 * (u / 0.66) ** 4, (u) => 0.2 + 0.16 * (u / 0.66) ** 2, [3])];
}

