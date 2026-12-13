// The stable's barns and yard pieces at Horse Hill (specs/44-horses.md#the-stable): low-poly,
// base at the origin, front (the open side, the stall doors) toward −z, widths along x. Their
// solid parts are in `stableColliders`.
import { MeshData, orientToward, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';
import { stableRules, type StableKind } from '../stable';

export const stableKinds = ['runInBarn', 'stallBarn', 'trough', 'hayBales', 'hitchRail', 'railFence'] as const satisfies readonly StableKind[];

const boards: Paint = { bottom: 0x7c5f45, top: 0x9a7a58 };
const red: Paint = { bottom: 0x7e3a2c, top: 0x9a4a38 };
const trim = 0xe9e2d3;
const roof = 0x55504a;
const post = 0x6d533b;
const straw = 0xc9a752;
const shadow = 0x2a221b;
const metal = 0x8a9095;

/** A gable roof over a w × d building whose walls stand `wall` high, ridge along x, and its end triangles. */
function gable(m: MeshData, w: number, d: number, wall: number, rise: number, paint: Paint) {
  const x = w / 2 + 0.35,
    z = d / 2 + 0.45;
  const eave = wall - 0.05;
  for (const s of [-1, 1]) {
    const slope = orientToward([[-x, eave, s * z], [x, eave, s * z], [x, wall + rise, 0], [-x, wall + rise, 0]], [0, wall + 50, s * 50]);
    m.polygon(slope, shade(roof, s < 0 ? 0 : -0.06));
    // Its underside, seen from inside a run-in.
    m.polygon(slope.slice().reverse(), shade(roof, -0.25));
    // The gable end.
    const end = orientToward([[(s * w) / 2, wall, -d / 2], [(s * w) / 2, wall, d / 2], [(s * w) / 2, wall + rise * (1 - d / 2 / z), d / 2], [(s * w) / 2, wall + rise, 0], [(s * w) / 2, wall + rise * (1 - d / 2 / z), -d / 2]], [s * 50, wall, 0]);
    m.polygon(end, typeof paint === 'number' ? paint : paint.top);
    m.polygon(end.slice().reverse(), shadow);
  }
}

/** A run-in barn: three plank walls and a roof, open along its front between two posts. */
function runInBarn() {
  const m = new MeshData();
  const { width: W, depth: D, eave } = stableRules.runIn;
  m.box(0, eave / 2, D / 2 - 0.1, W, eave, 0.2, boards);
  for (const s of [-1, 1]) m.box(s * (W / 2 - 0.1), eave / 2, -0.1, 0.2, eave, D - 0.2, boards);
  for (const x of [-W / 6, W / 6]) m.box(x, eave / 2, -D / 2 + 0.1, 0.18, eave, 0.18, post);
  m.box(0, eave - 0.1, -D / 2 + 0.1, W, 0.2, 0.18, post);
  // Straw on the floor, and a hay rack along the back wall above a horse's back.
  m.box(0, 0.015, 0, W - 0.4, 0.03, D - 0.4, straw);
  m.box(0, 2.0, D / 2 - 0.35, W - 1, 0.3, 0.3, straw);
  gable(m, W, D, eave, 0.9, boards);
  return m;
}

/** The long barn: red boards, three Dutch stall doors with their top halves open, and white trim. */
function stallBarn() {
  const m = new MeshData();
  const { width: W, depth: D, eave } = stableRules.stall;
  m.box(0, eave / 2, 0, W, eave, D, red);
  const front = -D / 2 - 0.03;
  for (const x of [-W / 3, 0, W / 3]) {
    // The open top half, the shut bottom half with its brace, and the frame.
    m.box(x, 1.75, front, 1.2, 0.9, 0.04, shadow);
    m.box(x, 0.65, front - 0.02, 1.2, 1.3, 0.06, shade(0x9a4a38, -0.12));
    m.box(x, 1.3, front - 0.04, 1.34, 0.1, 0.06, trim);
    m.box(x, 2.25, front, 1.34, 0.1, 0.05, trim);
    for (const s of [-1, 1]) m.box(x + s * 0.65, 1.12, front, 0.1, 2.24, 0.05, trim);
  }
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) m.box(x, eave / 2, z, 0.14, eave, 0.14, trim);
  gable(m, W, D, eave, 1.4, red);
  return m;
}

/** A galvanized trough with a rolled lip above the waterline. */
function trough() {
  const m = new MeshData();
  const ring = (w: number, y: number, d: number): Vec3[] => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]];
  const base = ring(0.81, 0, 0.26);
  const lip = ring(0.9, 0.62, 0.35);
  const inner = ring(0.84, 0.62, 0.29);
  const surface = ring(0.84, 0.54, 0.29);
  m.polygon(base, metal);
  m.loft([base, ring(0.87, 0.56, 0.32), ring(0.9, 0.57, 0.35), lip], metal, false);
  m.loft([lip, inner], 0xb9c1c5, false);
  m.loft([inner, surface], 0x53616a, false);
  m.polygon(surface.reverse(), [0x42839e, 0x69a6bb, 0x4f8fa8, 0x417689]);
  return m;
}

/** Two hay bales side by side with a third on top, tied with twine. */
function hayBales() {
  const m = new MeshData();
  for (const [x, y] of [
    [-0.6, 0.25],
    [0.6, 0.25],
    [0, 0.75],
  ]) {
    m.box(x, y, 0, 1.16, 0.5, 0.6, { bottom: shade(straw, -0.14), top: straw });
    for (const s of [-0.3, 0.3]) m.box(x + s, y, 0, 0.045, 0.51, 0.61, { bottom: 0x493619, top: 0x84622c });
  }
  return m;
}

/** Posts at `xs` with rails at `rails` heights between the outer two. */
function rails(xs: number[], height: number, rails: number[], paint: Color) {
  const m = new MeshData();
  for (const x of xs) m.box(x, height / 2, 0, 0.14, height, 0.14, post);
  const span = xs[xs.length - 1] - xs[0];
  for (const y of rails) m.box((xs[0] + xs[xs.length - 1]) / 2, y, 0, span, 0.1, 0.07, paint);
  return m;
}

export function stableModel(kind: StableKind): MeshData {
  switch (kind) {
    case 'runInBarn':
      return runInBarn();
    case 'stallBarn':
      return stallBarn();
    case 'trough':
      return trough();
    case 'hayBales':
      return hayBales();
    case 'hitchRail':
      return rails([-1.5, 1.5], 1.1, [1.0], post);
    case 'railFence':
      return rails([-1.5, 0, 1.5], 1.15, [0.55, 1.0], 0x8f7253);
  }
}

export function stableColliders(kind: StableKind): Collider[] {
  switch (kind) {
    case 'runInBarn': {
      const { width: W, depth: D, eave } = stableRules.runIn;
      return [
        boxCollider(0, D / 2 - 0.1, W, 0.2, eave),
        ...[-1, 1].map((s) => boxCollider(s * (W / 2 - 0.1), -0.1, 0.2, D - 0.2, eave)),
        ...[-W / 6, W / 6].map((x) => boxCollider(x, -D / 2 + 0.1, 0.18, 0.18, eave)),
      ];
    }
    case 'stallBarn': {
      const { width: W, depth: D, eave } = stableRules.stall;
      return [boxCollider(0, 0, W + 0.14, D + 0.14, eave)];
    }
    case 'trough':
      return [boxCollider(0, 0, 1.8, 0.7, 0.62)];
    case 'hayBales':
      return [boxCollider(0, 0, 2.36, 0.61, 1.0)];
    case 'hitchRail':
      return [boxCollider(0, 0, 3.14, 0.14, 1.1)];
    case 'railFence':
      return [boxCollider(0, 0, 3.14, 0.14, 1.15)];
  }
}
