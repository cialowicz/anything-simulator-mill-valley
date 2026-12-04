// A skinned shell lofted through rings (specs/07-low-poly-look.md#people): each ring follows two
// bones, each band between two rings has its own color, and the corners share their normals
// (soft) except at a crease, where a hem or a cuff stays a hard edge.
import { MeshData, type Color, type Vec3 } from '../lowpoly';
import type { PersonLook } from './types';

export interface Ring {
  /** The ring's middle, and the way the tube runs through it. */
  at: Vec3;
  along: Vec3;
  /** Half-width (across, in the person's x where it can be) and half-depth (front to back). */
  width: number;
  depth: number;
  /** Superellipse roundness: 2 is an ellipse, more is squarer. */
  round?: number;
  /** The two bones it follows, and how much of the first: [a, b, weight of a]. */
  bones: [number, number, number];
  /** A hard edge here (a hem, a cuff, a collar). */
  crease?: boolean;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function newell(points: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/** A ring's corners: `sides` of them, starting half a step past the width axis. */
export function ringPoints(r: Ring, sides: number): Vec3[] {
  const t = unit(r.along);
  // Depth runs toward +z as far as the tube allows; width is across both.
  let v = sub([0, 0, 1], scale(t, t[2]));
  if (Math.hypot(...v) < 1e-6) v = sub([0, 1, 0], scale(t, t[1]));
  v = unit(v);
  const u = cross(v, t);
  const e = 2 / (r.round ?? 2);
  return Array.from({ length: sides }, (_, i) => {
    const a = (Math.PI * 2 * (i + 0.5)) / sides;
    const c = Math.cos(a),
      s = Math.sin(a);
    const x = r.width * Math.sign(c) * Math.abs(c) ** e,
      z = r.depth * Math.sign(s) * Math.abs(s) ** e;
    return add(r.at, add(scale(u, x), scale(v, z)));
  });
}

export class ShellBuilder {
  readonly mesh = new MeshData();
  readonly joints: number[] = [];
  readonly weights: number[] = [];

  private vertex(p: Vec3, n: Vec3, color: Color, bones: [number, number, number]) {
    this.mesh.positions.push(p[0], p[1], p[2]);
    this.mesh.normals.push(n[0], n[1], n[2]);
    this.mesh.colors.push((color >> 16) & 255, (color >> 8) & 255, color & 255, 255);
    const [a, b, w] = bones;
    this.joints.push(a, w >= 1 ? a : b);
    this.weights.push(w, 1 - w);
    return this.mesh.vertexCount - 1;
  }

  /**
   * Lofts the rings into a tube, closed at the ends asked for. `paint(band, at)` colors the
   * band from ring `band` to the next (by a face's middle, for patterns). Returns, for each
   * ring, the index of one vertex at each of its corners.
   */
  tube(rings: Ring[], sides: number, paint: (band: number, at: Vec3) => Color, caps: [boolean, boolean] = [true, true]) {
    const P = rings.map((r) => ringPoints(r, sides));
    // Which way round faces outward, from the whole tube.
    let outward = 0;
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const quad = [P[k][i], P[k][j], P[k + 1][j], P[k + 1][i]];
        const mid = scale(quad.reduce(add), 0.25);
        outward += dot(newell(quad), sub(mid, scale(add(rings[k].at, rings[k + 1].at), 0.5)));
      }
    const flip = outward < 0;
    const quadNormal = (k: number, i: number) => {
      const j = (i + sides) % sides,
        jj = (i + 1) % sides;
      const n = newell([P[k][j], P[k][jj], P[k + 1][jj], P[k + 1][j]]);
      return flip ? scale(n, -1) : n;
    };
    // A corner's normal on the band below (side 0) or above (side 1) it.
    const normal = (k: number, i: number, side: 0 | 1): Vec3 => {
      let n: Vec3 = [0, 0, 0];
      for (const band of [k - 1, k]) {
        if (band < 0 || band >= rings.length - 1) continue;
        if (rings[k].crease && band !== (side ? k : k - 1)) continue;
        n = add(n, add(quadNormal(band, i - 1), quadNormal(band, i)));
      }
      return unit(n);
    };
    const seen: number[][] = rings.map(() => new Array<number>(sides).fill(-1));
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const corners: [number, number, 0 | 1][] = [
          [k, i, 1],
          [k, j, 1],
          [k + 1, j, 0],
          [k + 1, i, 0],
        ];
        const mid = scale(corners.map(([r, c]) => P[r][c]).reduce(add), 0.25);
        const color = paint(k, mid);
        const order = flip ? [corners[0], corners[3], corners[2], corners[1]] : corners;
        for (const tri of [
          [order[0], order[1], order[2]],
          [order[0], order[2], order[3]],
        ])
          for (const [r, c, side] of tri) {
            const v = this.vertex(P[r][c], normal(r, c, side), color, rings[r].bones);
            if (seen[r][c] < 0) seen[r][c] = v;
          }
      }
    // Caps: a fan to the middle, pushed out a little, flat-shaded.
    const cap = (k: number, sign: number) => {
      const r = rings[k];
      const tip = add(r.at, scale(unit(r.along), sign * 0.3 * Math.min(r.width, r.depth)));
      const color = paint(Math.min(k, rings.length - 2), tip);
      for (let i = 0; i < sides; i++) {
        let tri: Vec3[] = [P[k][i], P[k][(i + 1) % sides], tip];
        const n = newell(tri);
        if (dot(n, scale(unit(r.along), sign)) < 0) tri = [tri[0], tri[2], tri[1]];
        const face = unit(newell(tri));
        for (const p of tri) this.vertex(p, face, color, r.bones);
      }
    };
    if (caps[0]) cap(0, -1);
    if (caps[1]) cap(rings.length - 1, 1);
    return seen;
  }
}

/**
 * A body's measurements, as `bodyModel` lays it out (suits build on the same ones). Heights
 * are in the person's frame (feet at 0), except the head's, which are in the head's frame
 * (its joint at the base of the neck).
 */
export function measureBody(look: PersonLook) {
  const H = look.height;
  const child = H < 1.45;
  const s = H / 1.75;
  const hipY = H * (child ? 0.47 : 0.5);
  const shoulderY = H * (child ? 0.77 : 0.8);
  const wide = 1 + look.build * 0.22;
  const shoulderHalf = 0.17 * s * wide * (child ? 1.12 : 1);
  const hipHalf = 0.085 * s * wide;
  const depth = 0.2 * s * (1 + look.build * 0.15);
  const torsoH = shoulderY - hipY;
  const waist = torsoH * 0.38;
  const chestH = torsoH - waist;
  // The head: 6.5 to an adult's height, 5.5 to a child's, chin to crown (hair included).
  const crown = H - shoulderY;
  const hairCap = look.hairStyle === 'bald' ? 0 : 0.022 * s;
  const chin = crown - H / (child ? 5.5 : 6.5);
  const face = crown - hairCap - chin;
  const ry = face / 2,
    cy = chin + ry;
  const rx = face * (child ? 0.39 : 0.37),
    rz = face * 0.47;
  // A heavy build carries a belly.
  const belly = 1 + Math.max(0, look.build - 0.6) * 0.45;
  const neckR = 0.058 * s * (1 + look.build * 0.12);
  // Arms hang from the shoulder joints, just inside the deltoids.
  const armL = H * (child ? 0.37 : 0.4);
  const armR = 0.05 * s * (1 + look.build * 0.2);
  const upperArmL = armL * 0.48;
  const armX = shoulderHalf * 0.9 + armR * 0.6;
  const palmY = -armL * 0.44;
  // Legs hang from the hips; the shoe's sole sits on the ground.
  const shoeH = 0.08 * s;
  const legW = hipHalf * 1.05 + 0.03 * s;
  // The pelvis's full width, out over the tops of the thighs (ANSUR's hip breadth).
  const hipW = (hipHalf + legW * 0.5 + 0.01 * s) * 2;
  const thighL = (hipY - shoeH) * 0.5;
  const shinL = hipY - thighL;
  const footL = H * (child ? 0.15 : 0.155);
  const footW = H * 0.029 * (1 + look.build * 0.1);
  return { H, child, s, hipY, shoulderY, wide, belly, shoulderHalf, hipHalf, depth, hipW, torsoH, waist, chestH, crown, hairCap, chin, face, rx, ry, rz, cy, neckR, armL, armR, upperArmL, armX, palmY, shoeH, legW, thighL, shinL, footL, footW };
}
export type Body = ReturnType<typeof measureBody>;
