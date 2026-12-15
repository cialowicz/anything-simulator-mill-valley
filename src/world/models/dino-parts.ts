// The building blocks of the dinosaurs' models (./dinosaurs.ts and ./predators.ts): each is
// a tree of jointed parts, facing −z with its feet at y = 0 standing at rest.
import { MeshData, type Color, type Paint, type Vec3 } from '../lowpoly';
import type { DinoSpecies } from './dinosaurs';

export interface DinoPart {
  name: string;
  mesh: MeshData;
  /** Its joint, in its parent's frame (the root's for the body). */
  pivot: Vec3;
  parent: string | null;
}

/** A leg in two parts: the knee from the hip joint, and the foot from the knee, standing at rest. */
export interface DinoLeg {
  upper: string;
  lower: string;
  knee: Vec3;
  foot: Vec3;
  /** Sole below the ankle and its reach ahead and behind, in metres. */
  sole: { drop: number; toe: number; heel: number };
  /** Where in the stride it steps, 0–1. */
  phase: number;
}

export interface DinoModel {
  species: DinoSpecies;
  /** Parents before their children. */
  parts: DinoPart[];
  legs: DinoLeg[];
  /** The body joint's height standing. */
  hip: number;
  /** Half the body's girth, for lying down. */
  girth: number;
  /** A walking stride's length, m. */
  stride: number;
  /**
   * A running stride over a walking one (1.6 unless given). It must divide 8, so the walked
   * distance's wrap at 8 walking strides ends a running stride too.
   */
  run?: number;
  /**
   * A heavy runner's bounding gait (specs/45-mesozoic-mountain.md#footfalls), in place of `run`:
   * past a walk it lengthens its stride rather than quickening it, from `steps[0]` steps a minute
   * to `steps[1]` at `full` m/s; each foot down for at most `reach` m of ground, the rest of the
   * stride in the air.
   */
  bound?: { steps: [number, number]; full: number; reach: number };
  /** Neck, neck and head turns (degrees about x) that bring the head down to eat. */
  graze: [number, number, number];
  /** The tip of the mouth, in the head's frame: where food goes and a held player hangs. */
  mouth: Vec3;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * A rounded tube through points in the y–z plane, each with its half height (and `squash`
 * times that across): a body, neck or tail.
 */
export function spine(m: MeshData, points: [at: Vec3, radius: number][], squash: number, paint: Paint, sides = 7) {
  const rings = points.map(([at, r], i) => {
    const a = points[Math.max(0, i - 1)][0],
      b = points[Math.min(points.length - 1, i + 1)][0];
    const dir = unit(sub(b, a));
    const u: Vec3 = [1, 0, 0];
    const v = unit(cross(dir, u));
    const ring = Array.from({ length: sides }, (_, k): Vec3 => {
      const t = (2 * Math.PI * k) / sides;
      const c = Math.cos(t) * Math.max(r, 0.01) * squash,
        s = Math.sin(t) * Math.max(r, 0.01);
      return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s];
    });
    return ring.reverse();
  });
  m.loft(rings, paint);
  return m;
}

export const eyes = (m: MeshData, x: number, y: number, z: number, size = 0.1) => {
  for (const s of [-1, 1]) m.box(s * x, y, z, size * 0.6, size, size, 0x14120f);
};

/** One leg in two parts, its foot ending on the ground `drop` below the hip joint. */
export function leg(parts: DinoPart[], legs: DinoLeg[], name: string, pivot: Vec3, drop: number, radius: number, color: Color, phase: number, bend: number, footLength: number, splayed = false) {
  const footHeight = radius * 0.9;
  const total = drop - footHeight;
  const knee: Vec3 = [0, -total * 0.52, -bend];
  const foot: Vec3 = [0, -total * 0.48, bend * 0.8];
  const upper = new MeshData();
  if (splayed) {
    // A rounded hip flows into a broad extensor and narrows again at the knee.
    spine(upper, [
      [[0, radius * 1.3, 0], radius * 0.85],
      [[0, 0, 0], radius * 1.7],
      [[0, knee[1] * 0.42, knee[2] * 0.36], radius * 1.8],
      [knee, radius * 1.03],
    ], 0.82, color, 9);
  } else upper.cylinder([0, radius * 0.3, 0], knee, radius * 1.45, radius, 6, color);
  const lower = new MeshData();
  lower.cylinder([0, 0, 0], foot, radius * 1.02, radius * 0.78, 6, color);
  if (splayed) {
    const scale = radius / 0.36;
    const bottom = foot[1] - footHeight;
    lower.box(0, foot[1] - footHeight / 2, foot[2], radius * 2, footHeight, footLength * 0.6, color, [0.72, 0.9]);
    for (const side of [-1, 0, 1]) {
      const tip = foot[2] - footLength * (side ? 0.61 : 0.7);
      const toe = (x: number, y: number, z: number, width: number): Vec3[] => [
        [x - width, bottom, z], [x + width, bottom, z], [x + width * 0.72, y, z], [x - width * 0.72, y, z],
      ];
      const end = toe(side * 0.31 * scale, bottom + 0.14 * scale, tip + 0.1 * scale, 0.081 * scale);
      lower.loft([toe(side * 0.21 * scale, bottom + 0.24 * scale, foot[2] - 0.16 * scale, 0.12 * scale), end], color);
      lower.loft([end, toe(side * 0.34 * scale, bottom + 0.045 * scale, tip, 0.027 * scale)], 0x332921);
    }
  } else lower.box(foot[0], foot[1] - footHeight / 2, foot[2] - footLength * 0.2, radius * 2.1, footHeight, footLength, color);
  parts.push({ name: `${name}u`, mesh: upper, pivot, parent: 'body' }, { name: `${name}l`, mesh: lower, pivot: knee, parent: `${name}u` });
  legs.push({ upper: `${name}u`, lower: `${name}l`, knee, foot, phase, sole: { drop: footHeight, toe: 0.7 * footLength, heel: 0.3 * footLength } });
}

/** Four legs, front and back, in a walking order. */
export function fourLegs(parts: DinoPart[], legs: DinoLeg[], o: { x: number; front: Vec3; back: Vec3; hip: number; radius: number; color: Color; foot: number; bend?: number }) {
  const bend = o.bend ?? 0;
  for (const [name, side, at, phase] of [
    ['fl', -1, o.front, 0.25],
    ['fr', 1, o.front, 0.75],
    ['bl', -1, o.back, 0],
    ['br', 1, o.back, 0.5],
  ] as const) {
    const pivot: Vec3 = [side * o.x, at[1], at[2]];
    leg(parts, legs, name, pivot, o.hip + at[1], o.radius, o.color, phase, name[0] === 'f' ? -bend : bend, o.foot);
  }
}
