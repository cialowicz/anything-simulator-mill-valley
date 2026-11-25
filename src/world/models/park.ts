// Playground and sports equipment for Mill Valley's parks, at real-world sizes in meters.
// Base at the origin (y = 0 is the ground), front toward -z. Variants 0–3 repaint the
// playground pieces in bright primary colors and their metal posts dark gray or green.
import { MeshData, orientToward, shade, turn, type Paint, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';

export const parkKinds = [
  'swings',
  'playStructure',
  'slide',
  'seesaw',
  'springRider',
  'climbingDome',
  'sandbox',
  'merryGoRound',
  'basketballHoop',
  'soccerGoal',
  'tennisNet',
  'backstop',
  'bleachers',
  'fitnessBars',
] as const;
export type ParkKind = (typeof parkKinds)[number];

/** A solid part in the model's own frame: `height` is the top of the part above the ground. */
export type ParkCollider = Collider;

/** Where a basketball hoop's rim sits: regulation 3.05 m up, its inner edge 15 cm off the board. */
export const hoopRim = { y: 3.05, z: -1.605, radius: 0.229 } as const;

const brights = [0xd93a2b, 0x2f6fd6, 0xf2c12e, 0x3e9e4a] as const;
const white = 0xf4f3ee;
const silver = 0xb9bfc4;
const wood = 0xa8794a;
const sand = 0xe3cf9a;
const dark = 0x2a2d30;
const orange = 0xe8661e;

/** The colors of one variant: three brights and a post color. */
function palette(variant: number) {
  const v = Number.isFinite(variant) ? ((Math.round(variant) % 4) + 4) % 4 : 0;
  return { main: brights[v], second: brights[(v + 1) % 4], third: brights[(v + 2) % 4], post: v % 2 ? 0x2f5a40 : 0x3d4247 };
}
type Palette = ReturnType<typeof palette>;

/** A straight bar between two points: an open tube unless `caps`, its ends hidden in joints or the ground. */
function bar(m: MeshData, from: Vec3, to: Vec3, r: number, paint: Paint, sides = 4, caps = false) {
  const axis: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...axis);
  const d: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
  const helper: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u: Vec3 = [d[1] * helper[2] - d[2] * helper[1], d[2] * helper[0] - d[0] * helper[2], d[0] * helper[1] - d[1] * helper[0]];
  const ul = Math.hypot(...u);
  u[0] /= ul;
  u[1] /= ul;
  u[2] /= ul;
  const v: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const ring = (c: Vec3) =>
    Array.from({ length: sides }, (_, i): Vec3 => {
      // Half a step of phase squares a four-sided upright post with the axes.
      const a = (Math.PI * (2 * i + 1)) / sides;
      return [
        c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
        c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
        c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r,
      ];
    });
  m.tube([ring(from), ring(to)], paint, { caps });
}

/** A convex polygon turned so its front faces away from a point inside the solid. */
function outward(points: Vec3[], inside: Vec3): Vec3[] {
  const c = points.reduce<Vec3>((s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length, s[2] + p[2] / points.length], [0, 0, 0]);
  return orientToward(points, [2 * c[0] - inside[0], 2 * c[1] - inside[1], 2 * c[2] - inside[2]]);
}

/** A four-sided pyramid roof over a w × d base at height y. */
function pyramid(m: MeshData, y: number, w: number, d: number, h: number, paint: Paint) {
  const corners: Vec3[] = [
    [-w / 2, y, -d / 2],
    [w / 2, y, -d / 2],
    [w / 2, y, d / 2],
    [-w / 2, y, d / 2],
  ];
  const apex: Vec3 = [0, y + h, 0];
  const inside: Vec3 = [0, y + h * 0.25, 0];
  for (let i = 0; i < 4; i++) m.paintedPolygon(outward([corners[i], corners[(i + 1) % 4], apex], inside), paint, y, y + h);
  m.paintedPolygon(outward(corners, inside), shade(typeof paint === 'number' ? paint : paint.bottom, -0.25), y, y + h);
}

/** A closed ring of square section lying flat around `c`: a basketball rim. */
function hoop(m: MeshData, c: Vec3, radius: number, t: number, segments: number, paint: Paint) {
  const at = (i: number, dr: number, dy: number): Vec3 => {
    const a = (Math.PI * 2 * i) / segments;
    return [c[0] + Math.cos(a) * (radius + dr), c[1] + dy, c[2] + Math.sin(a) * (radius + dr)];
  };
  for (let i = 0; i < segments; i++) {
    const a = (Math.PI * 2 * (i + 0.5)) / segments;
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const faces: [Vec3[], Vec3][] = [
      [[at(i, t, -t), at(i + 1, t, -t), at(i + 1, t, t), at(i, t, t)], out],
      [[at(i, -t, -t), at(i + 1, -t, -t), at(i + 1, -t, t), at(i, -t, t)], [-out[0], 0, -out[2]]],
      [[at(i, -t, t), at(i + 1, -t, t), at(i + 1, t, t), at(i, t, t)], [0, 1, 0]],
      [[at(i, -t, -t), at(i + 1, -t, -t), at(i + 1, t, -t), at(i, t, -t)], [0, -1, 0]],
    ];
    for (const [quad, dir] of faces) {
      const p = quad[0];
      m.paintedPolygon(orientToward(quad, [p[0] + dir[0], p[1] + dir[1], p[2] + dir[2]]), paint, c[1] - t, c[1] + t);
    }
  }
}

/** A flat polygon that is visible from both sides. */
function twoSided(m: MeshData, points: Vec3[], paint: Paint, y0: number, y1: number, toward: Vec3) {
  const front = orientToward(points, toward);
  m.paintedPolygon(front, paint, y0, y1);
  m.paintedPolygon(front.slice().reverse(), shade(typeof paint === 'number' ? paint : paint.bottom, -0.06), y0, y1);
}

/** A slide's chute down a path of [y, z] points: a bed between two low walls, 0.6 m wide. */
function chute(m: MeshData, path: [number, number][], paint: Paint) {
  const along = (profile: [number, number][]) =>
    m.tube(
      path.map(([y, z]) => profile.map(([dx, dy]): Vec3 => [dx, y + dy, z])),
      paint,
      { y0: path[path.length - 1][0], y1: path[0][0] + 0.2 },
    );
  along([
    [-0.3, -0.04],
    [0.3, -0.04],
    [0.3, 0],
    [-0.3, 0],
  ]);
  for (const side of [-1, 1])
    along([
      [side * 0.26, 0],
      [side * 0.3, 0],
      [side * 0.3, 0.2],
      [side * 0.26, 0.2],
    ]);
}

/** A ladder of `rungs` between two rails, from the ground at `foot` up to `top` (x = ±half). */
function ladder(m: MeshData, foot: [number, number], top: [number, number], half: number, rungs: number, rail: Paint, rung: Paint) {
  const [z0] = foot,
    [z1, y1] = top;
  for (const side of [-1, 1]) bar(m, [side * half, 0, z0], [side * half, y1, z1], 0.03, rail);
  for (let k = 1; k <= rungs; k++) {
    const t = k / (rungs + 1);
    const z = z0 + (z1 - z0) * t;
    bar(m, [-half, y1 * t, z], [half, y1 * t, z], 0.022, rung);
  }
}

function swings(c: Palette) {
  const m = new MeshData();
  const top = 2.33;
  bar(m, [-1.85, top, 0], [1.85, top, 0], 0.06, c.main, 6, true);
  for (const x of [-1.75, 1.75]) {
    for (const z of [-0.9, 0.9]) bar(m, [x, 0, z], [x, top, 0], 0.05, c.post);
    // A cross brace holds each A-frame open.
    const z = 0.9 * (1 - 0.9 / top);
    bar(m, [x, 0.9, -z], [x, 0.9, z], 0.03, c.post);
  }
  [c.main, c.second].forEach((seat, i) => {
    const x = i ? 0.8 : -0.8;
    for (const dx of [-0.2, 0.2]) m.box(x + dx, 1.4, 0, 0.02, 1.86, 0.02, 0x8a9094);
    m.box(x, 0.47, 0, 0.46, 0.05, 0.18, seat);
  });
  return m;
}

function playStructure(c: Palette) {
  const m = new MeshData();
  const deck = 1.2;
  m.box(0, deck - 0.05, 0, 2.0, 0.1, 2.0, shade(c.second, -0.2));
  for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) bar(m, [x, 0, z], [x, 2.6, z], 0.06, c.post);
  pyramid(m, 2.6, 2.5, 2.5, 0.65, c.main);
  // Railing panels with top rails; the ladder (+z), slide (-z) and climbing wall (+x) have openings.
  const panelY = deck + 0.35,
    railY = deck + 0.67;
  m.box(-0.97, panelY, 0, 0.05, 0.55, 1.8, c.second);
  bar(m, [-0.97, railY, -0.95], [-0.97, railY, 0.95], 0.03, c.post);
  for (const s of [-1, 1]) {
    m.box(0.97, panelY, s * 0.65, 0.05, 0.55, 0.6, c.second);
    bar(m, [0.97, railY, s * 0.35], [0.97, railY, s * 0.95], 0.03, c.post);
    for (const z of [-0.97, 0.97]) {
      m.box(s * 0.65, panelY, z, 0.6, 0.55, 0.05, c.third);
      bar(m, [s * 0.35, railY, z], [s * 0.95, railY, z], 0.03, c.post);
    }
  }
  // Ladder up the back, with handholds above the deck.
  ladder(m, [1.75, 0], [1.0, deck], 0.3, 4, c.post, c.third);
  for (const s of [-1, 1]) bar(m, [s * 0.3, deck, 1.0], [s * 0.3, deck + 0.6, 1.0], 0.03, c.post);
  // The slide down the front, on two short legs at its end.
  chute(m, deckPath, c.third);
  for (const s of [-1, 1]) bar(m, [s * 0.25, 0, -3.3], [s * 0.25, 0.28, -3.3], 0.03, c.post);
  // A climbing wall leaning up to the right side, with handholds.
  const L = Math.hypot(1.0, deck);
  const climb = new MeshData();
  climb.box(0, L / 2, 0, 0.06, L, 1.2, c.main);
  [
    [0.3, -0.3, c.second],
    [0.6, 0.25, c.third],
    [0.95, -0.15, c.second],
    [1.25, 0.3, c.third],
  ].forEach(([y, z, color]) => climb.box(0.05, y, z, 0.05, 0.1, 0.14, color));
  m.append(climb, ...turn('z', Math.atan2(1.0, deck), [2.0, 0.02, 0]));
  // A fire pole on the left.
  bar(m, [-1.55, 0, 0], [-1.55, 2.2, 0], 0.035, silver, 6, true);
  bar(m, [-1.55, 2.12, 0], [-0.97, railY, 0], 0.03, silver);
  return m;
}

function slide(c: Palette) {
  const m = new MeshData();
  const deck = 1.5,
    rail = 1.8;
  ladder(m, [2.0, 0], [1.4, deck], 0.28, 4, c.post, c.second);
  for (const s of [-1, 1]) {
    bar(m, [s * 0.28, deck, 1.4], [s * 0.28, rail, 1.4], 0.03, c.post);
    bar(m, [s * 0.28, 0, 0.85], [s * 0.28, rail, 0.85], 0.03, c.post);
    bar(m, [s * 0.28, rail, 0.85], [s * 0.28, rail, 1.4], 0.025, c.post, 4, true);
  }
  m.box(0, deck - 0.03, 1.12, 0.6, 0.06, 0.6, c.third);
  chute(m, slidePath, c.main);
  for (const s of [-1, 1]) bar(m, [s * 0.25, 0, -1.85], [s * 0.25, 0.28, -1.85], 0.03, c.post);
  return m;
}

const seesawPivot = 0.55,
  seesawTilt = 0.21;
/** A point on the tilted seesaw beam, from beam coordinates (x along the beam, y above its center). */
function seesawPoint(x: number, y: number): [number, number] {
  const cs = Math.cos(seesawTilt),
    sn = Math.sin(seesawTilt);
  return [x * cs - y * sn, x * sn + y * cs + seesawPivot];
}

function seesaw(c: Palette) {
  const m = new MeshData();
  m.box(0, 0.25, 0, 0.36, 0.5, 0.5, c.post, [0.55, 0.6]);
  bar(m, [0, seesawPivot, -0.2], [0, seesawPivot, 0.2], 0.06, silver, 6, true);
  // A rubber bumper under the end that rests on the ground.
  m.box(-1.56, 0.08, 0, 0.22, 0.16, 0.22, dark);
  const beam = new MeshData();
  beam.box(0, 0, 0, 3.6, 0.1, 0.22, c.main);
  beam.box(0, -0.07, 0, 0.22, 0.06, 0.28, c.post);
  for (const s of [-1, 1]) {
    beam.box(s * 1.6, 0.07, 0, 0.36, 0.04, 0.3, c.second);
    bar(beam, [s * 1.3, 0.05, 0], [s * 1.3, 0.4, 0], 0.025, c.post);
    bar(beam, [s * 1.3, 0.4, -0.15], [s * 1.3, 0.4, 0.15], 0.025, c.third, 4, true);
  }
  m.append(beam, ...turn('z', seesawTilt, [0, seesawPivot, 0]));
  return m;
}

function springRider(c: Palette) {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.06, 0], 0.28, 0.27, 8, 0x8d8f8c);
  // The coil: two and a half turns of heavy wire.
  const turns = 2.5,
    segments = 10;
  const coil = (k: number): Vec3 => {
    const a = (Math.PI * 2 * turns * k) / segments;
    return [Math.cos(a) * 0.12, 0.08 + (0.28 * k) / segments, Math.sin(a) * 0.12];
  };
  for (let k = 0; k < segments; k++) bar(m, coil(k), coil(k + 1), 0.022, silver);
  // A pony facing -z.
  m.blob(0, 0.48, 0.02, 0.14, 0.13, 0.32, c.main, 6);
  for (const z of [-0.2, 0.22]) m.box(0, 0.33, z, 0.22, 0.16, 0.07, shade(c.main, -0.1));
  m.box(0, 0.62, -0.24, 0.11, 0.26, 0.12, c.main, [0.9, 0.9]);
  m.box(0, 0.76, -0.35, 0.12, 0.13, 0.28, c.main, [0.9, 0.9]);
  m.box(0, 0.79, -0.4, 0.125, 0.025, 0.03, dark);
  m.box(0, 0.72, -0.19, 0.04, 0.2, 0.1, c.second);
  for (const x of [-0.035, 0.035]) m.cone([x, 0.82, -0.26], [x, 0.9, -0.25], 0.025, 4, c.main);
  m.box(0, 0.61, 0.06, 0.2, 0.04, 0.24, c.second);
  m.box(0, 0.5, 0.36, 0.05, 0.16, 0.06, c.second, [1.4, 1]);
  m.cylinder([-0.17, 0.72, -0.3], [0.17, 0.72, -0.3], 0.018, 0.018, 4, c.third);
  m.cylinder([-0.22, 0.38, -0.08], [0.22, 0.38, -0.08], 0.02, 0.02, 4, c.third);
  return m;
}

const domeRadius = 1.72,
  domeHeight = 1.97;

function climbingDome(c: Palette) {
  const m = new MeshData();
  const at = (elevation: number, azimuth: number): Vec3 => {
    const e = (elevation * Math.PI) / 180,
      a = (azimuth * Math.PI) / 180;
    return [domeRadius * Math.cos(e) * Math.cos(a), domeHeight * Math.sin(e), domeRadius * Math.cos(e) * Math.sin(a)];
  };
  // Ten feet, a ring of ten at 30°, a ring of five at 62° and the top, braced in triangles.
  const feet = Array.from({ length: 10 }, (_, i) => at(0, i * 36));
  const low = Array.from({ length: 10 }, (_, i) => at(30, i * 36 + 18));
  const high = Array.from({ length: 5 }, (_, j) => at(62, j * 72 + 18));
  const apex: Vec3 = [0, domeHeight, 0];
  const r = 0.03;
  for (let i = 0; i < 10; i++) {
    bar(m, feet[i], low[i], r, c.main);
    bar(m, feet[(i + 1) % 10], low[i], r, c.main);
    bar(m, low[i], low[(i + 1) % 10], r, c.second);
  }
  for (let j = 0; j < 5; j++) {
    for (const i of [2 * j - 1, 2 * j, 2 * j + 1]) bar(m, low[(i + 10) % 10], high[j], r, c.third);
    bar(m, high[j], high[(j + 1) % 5], r, c.second);
    bar(m, high[j], apex, r, c.main);
  }
  return m;
}

function sandbox(c: Palette) {
  const m = new MeshData();
  for (const s of [-1, 1]) {
    m.box(0, 0.15, s * 1.4, 3.0, 0.3, 0.2, wood);
    m.box(s * 1.4, 0.15, 0, 0.2, 0.3, 2.6, wood);
  }
  m.box(0, 0.1, 0, 2.6, 0.2, 2.6, sand);
  m.lump(0.4, 0.18, 0.3, 0.55, 0.15, 0.45, sand);
  // Corner seats.
  for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) m.box(x, 0.32, z, 0.42, 0.04, 0.42, shade(wood, 0.1));
  // A bucket and spade someone left behind.
  m.cylinder([-0.6, 0.2, -0.5], [-0.6, 0.38, -0.5], 0.1, 0.13, 6, c.main);
  m.box(0.3, 0.215, -0.6, 0.06, 0.03, 0.34, c.second);
  m.box(0.3, 0.215, -0.84, 0.14, 0.03, 0.16, c.second);
  return m;
}

function merryGoRound(c: Palette) {
  const m = new MeshData();
  const R = 1.2,
    top = 0.38;
  m.cylinder([0, 0, 0], [0, 0.25, 0], 0.25, 0.25, 6, c.post);
  m.cylinder([0, 0.25, 0], [0, top, 0], R, R, 12, c.main);
  // Alternate wedges of the deck in a second color. Points follow the cylinder's own ring.
  const rim = (i: number): Vec3 => {
    const a = (Math.PI * 2 * i) / 12;
    return [-Math.sin(a) * (R - 0.02), top + 0.004, -Math.cos(a) * (R - 0.02)];
  };
  for (let w = 0; w < 6; w += 2) m.polygon(orientToward([[0, top + 0.004, 0], rim(2 * w), rim(2 * w + 1), rim(2 * w + 2)], [0, 10, 0]), c.second);
  bar(m, [0, top, 0], [0, 0.95, 0], 0.05, c.post, 6, true);
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI * (2 * k + 1)) / 6;
    const x = Math.cos(a),
      z = Math.sin(a);
    bar(m, [x * 1.0, top, z * 1.0], [x * 1.0, 0.85, z * 1.0], 0.025, c.third);
    bar(m, [x * 0.05, 0.9, z * 0.05], [x * 1.02, 0.85, z * 1.02], 0.025, c.third);
  }
  return m;
}

function basketballHoop(c: Palette) {
  const m = new MeshData();
  m.box(0, 0.06, 0, 0.5, 0.12, 0.5, 0x9a9b97);
  m.cylinder([0, 0, 0], [0, 3.25, 0], 0.08, 0.07, 6, c.post);
  bar(m, [0, 3.15, 0], [0, 3.25, -1.17], 0.035, c.post);
  bar(m, [0, 2.55, 0], [0, 3.05, -1.17], 0.035, c.post);
  // The backboard: bottom edge 15 cm under the rim, with the shooter's square.
  const boardZ = -1.2;
  m.box(0, 3.43, boardZ, 1.83, 1.07, 0.05, white);
  m.box(0, 3.275, boardZ - 0.032, 0.61, 0.47, 0.012, orange);
  m.box(0, 3.285, boardZ - 0.04, 0.53, 0.39, 0.01, white);
  m.box(0, hoopRim.y - 0.02, -1.3, 0.2, 0.05, 0.15, orange);
  hoop(m, [0, hoopRim.y, hoopRim.z], hoopRim.radius, 0.01, 10, orange);
  // A few strands of net, twisted as they taper.
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI * 2 * k) / 6,
      b = a + 0.5;
    bar(
      m,
      [Math.cos(a) * hoopRim.radius, hoopRim.y - 0.012, hoopRim.z + Math.sin(a) * hoopRim.radius],
      [Math.cos(b) * 0.14, hoopRim.y - 0.42, hoopRim.z + Math.sin(b) * 0.14],
      0.008,
      white,
      3,
    );
  }
  return m;
}

const goalHalf = 3.72,
  goalHeight = 2.44,
  goalDepth = 1.5;

function soccerGoal() {
  const m = new MeshData();
  const t = 0.12;
  for (const s of [-1, 1]) {
    m.box(s * goalHalf, goalHeight / 2, 0, t, goalHeight, t, white);
    m.box(s * goalHalf, 0.03, goalDepth / 2, 0.06, 0.06, goalDepth, white);
    bar(m, [s * goalHalf, goalHeight - t / 2, 0.06], [s * goalHalf, 0.06, goalDepth], 0.03, white);
  }
  m.box(0, goalHeight - t / 2, 0, goalHalf * 2 + t, t, t, white);
  m.box(0, 0.03, goalDepth, goalHalf * 2, 0.06, 0.06, white);
  // The net, suggested by strings down the sloping back and across it.
  const net = 0xdfe3e6;
  for (let i = -2; i <= 2; i++) bar(m, [i * 1.2, goalHeight - t, 0.06], [i * 1.2, 0.04, goalDepth], 0.012, net, 3);
  for (const f of [0.25, 0.5, 0.75]) {
    const y = goalHeight - t / 2 - (goalHeight - t / 2 - 0.06) * f,
      z = 0.06 + (goalDepth - 0.06) * f;
    bar(m, [-goalHalf, y, z], [goalHalf, y, z], 0.012, net, 3);
  }
  return m;
}

const netHalf = 6.4,
  netPost = 1.07,
  netMiddle = 0.914;
const netTop = (x: number) => netMiddle + ((netPost - netMiddle) * Math.abs(x)) / netHalf;

function tennisNet() {
  const m = new MeshData();
  for (const s of [-1, 1]) m.cylinder([s * netHalf, 0, 0], [s * netHalf, netPost, 0], 0.045, 0.04, 6, 0x2f4a3a);
  const mesh = { bottom: 0x1f2723, top: 0x323d36 };
  for (const s of [-1, 1])
    twoSided(
      m,
      [
        [s * netHalf, 0.03, 0],
        [0, 0.03, 0],
        [0, netMiddle - 0.05, 0],
        [s * netHalf, netPost - 0.05, 0],
      ],
      mesh,
      0,
      netPost,
      [0, 0.5, -10],
    );
  // The white tape along the top, held down in the middle by the center strap.
  const tape = (x: number): Vec3[] => [
    [x, netTop(x) - 0.06, -0.015],
    [x, netTop(x) - 0.06, 0.015],
    [x, netTop(x), 0.015],
    [x, netTop(x), -0.015],
  ];
  m.tube([tape(-netHalf), tape(0), tape(netHalf)], white);
  m.box(0, netMiddle / 2, 0, 0.05, netMiddle - 0.02, 0.035, white);
  return m;
}

const backstopRadius = 7,
  backstopSpread = Math.PI / 3,
  backstopHeight = 4.0;
const backstopAt = (a: number): [number, number] => [backstopRadius * Math.sin(a), backstopRadius * Math.cos(a)];

function backstop(c: Palette) {
  const m = new MeshData();
  const posts = 7;
  const angles = Array.from({ length: posts }, (_, i) => -backstopSpread + (2 * backstopSpread * i) / (posts - 1));
  for (const a of angles) {
    const [x, z] = backstopAt(a);
    bar(m, [x, 0, z], [x, backstopHeight, z], 0.05, c.post, 6);
  }
  for (let i = 0; i < posts - 1; i++) {
    const [x0, z0] = backstopAt(angles[i]),
      [x1, z1] = backstopAt(angles[i + 1]);
    bar(m, [x0, backstopHeight - 0.05, z0], [x1, backstopHeight - 0.05, z1], 0.035, c.post);
    for (const y of [0.1, 1.35, 2.65]) bar(m, [x0, y, z0], [x1, y, z1], 0.02, shade(c.post, 0.25), 3);
  }
  return m;
}

const rows = 3;
const seatZ = (k: number) => 0.15 + 0.8 * k,
  seatY = (k: number) => 0.45 + 0.4 * k;

function bleachers(c: Palette) {
  const m = new MeshData();
  const plank = { bottom: 0x9ea4a8, top: 0xdfe3e5 };
  for (let k = 0; k < rows; k++) {
    m.box(0, seatY(k) - 0.025, seatZ(k), 6.0, 0.05, 0.28, plank);
    if (k > 0) m.box(0, seatY(k - 1) - 0.02, seatZ(k) - 0.4, 6.0, 0.04, 0.28, plank);
  }
  for (const x of [-2.8, 0, 2.8]) {
    for (let k = 0; k < rows; k++) m.box(x, (seatY(k) - 0.05) / 2, seatZ(k), 0.06, seatY(k) - 0.05, 0.06, c.post);
    bar(m, [x, 0.03, -0.05], [x, seatY(rows - 1) - 0.06, seatZ(rows - 1) + 0.1], 0.03, c.post);
  }
  // A guard rail behind the top row.
  const back = seatZ(rows - 1) + 0.2;
  for (const x of [-2.9, 2.9]) bar(m, [x, 0, back], [x, 2.15, back], 0.03, c.post, 4, true);
  bar(m, [-2.9, 2.1, back], [2.9, 2.1, back], 0.03, c.post);
  return m;
}

function fitnessBars(c: Palette) {
  const m = new MeshData();
  // Two pull-up bars, a tall and a low one, on three posts.
  const posts: [number, number][] = [
    [-1.6, 2.2],
    [-0.4, 2.2],
    [0.6, 1.6],
  ];
  for (const [x, h] of posts) m.box(x, h / 2, 0, 0.1, h, 0.1, c.main);
  bar(m, [-1.6, 2.05, 0], [-0.4, 2.05, 0], 0.02, silver, 6);
  bar(m, [-0.4, 1.5, 0], [0.6, 1.5, 0], 0.02, silver, 6);
  // Parallel bars for dips.
  for (const x of [1.3, 1.8]) {
    for (const z of [-0.5, 0.5]) m.box(x, 0.55, z, 0.08, 1.1, 0.08, c.second);
    bar(m, [x, 1.12, -0.65], [x, 1.12, 0.65], 0.025, silver, 6, true);
  }
  return m;
}

/** A piece of park equipment with its base at the origin and its front toward -z. */
export function parkModel(kind: ParkKind, variant = 0): MeshData {
  const c = palette(variant);
  switch (kind) {
    case 'swings':
      return swings(c);
    case 'playStructure':
      return playStructure(c);
    case 'slide':
      return slide(c);
    case 'seesaw':
      return seesaw(c);
    case 'springRider':
      return springRider(c);
    case 'climbingDome':
      return climbingDome(c);
    case 'sandbox':
      return sandbox(c);
    case 'merryGoRound':
      return merryGoRound(c);
    case 'basketballHoop':
      return basketballHoop(c);
    case 'soccerGoal':
      return soccerGoal();
    case 'tennisNet':
      return tennisNet();
    case 'backstop':
      return backstop(c);
    case 'bleachers':
      return bleachers(c);
    case 'fitnessBars':
      return fitnessBars(c);
  }
}

/** Boxes down a slide's chute (see `chute`), each `step` long, as high as its walls at its top end. */
function chuteBoxes(path: [number, number][], step = 0.5): Collider[] {
  const out: Collider[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [y0, z0] = path[i],
      [y1, z1] = path[i + 1];
    const n = Math.max(1, Math.round(Math.abs(z1 - z0) / step));
    for (let k = 0; k < n; k++) {
      const za = z0 + ((z1 - z0) * k) / n,
        zb = z0 + ((z1 - z0) * (k + 1)) / n;
      const top = Math.max(y0 + ((y1 - y0) * k) / n, y0 + ((y1 - y0) * (k + 1)) / n);
      out.push(boxCollider(0, (za + zb) / 2, 0.64, Math.abs(zb - za) + 0.02, top + 0.22));
    }
  }
  return out;
}

const deckPath: [number, number][] = [
  [1.2, -1.0],
  [0.35, -3.0],
  [0.3, -3.5],
];
const slidePath: [number, number][] = [
  [1.5, 0.82],
  [0.35, -1.7],
  [0.3, -2.0],
];

/** The tilted seesaw beam as boxes, each as high as its seat or handle and open underneath. */
function seesawBoxes(): Collider[] {
  const out: Collider[] = [];
  const ends = [-1.8, -1.15, -0.4, 0.4, 1.15, 1.8];
  for (let i = 0; i + 1 < ends.length; i++) {
    const a = ends[i],
      b = ends[i + 1];
    // The handles stand 0.4 m up off the beam, 1.3 m out from the pivot.
    const handle = Math.min(Math.abs(a), Math.abs(b)) < 1.3 && Math.max(Math.abs(a), Math.abs(b)) > 1.3;
    const top = Math.max(seesawPoint(a, 0.1)[1], seesawPoint(b, 0.1)[1], handle ? seesawPoint(Math.sign(a + b) * 1.3, 0.43)[1] : 0);
    const under = Math.min(seesawPoint(a, -0.1)[1], seesawPoint(b, -0.1)[1]);
    const [xa] = seesawPoint(a, 0),
      [xb] = seesawPoint(b, 0);
    out.push(boxCollider((xa + xb) / 2, 0, Math.abs(xb - xa), 0.34, top, 0, under > 0.35 ? under : undefined));
  }
  return out;
}

/**
 * The solid parts of a piece, as upright circles and boxes in the model's frame (same
 * orientation as `parkModel`). Flat things, like the sandbox, have none; neither do parts
 * under about 0.2 m, which you step over.
 */
export function parkColliders(kind: ParkKind): Collider[] {
  switch (kind) {
    case 'swings':
      return [
        // Each A-frame narrows toward the top bar; each seat hangs on its chains.
        ...[-1.75, 1.75].flatMap((x) => [
          boxCollider(x, 0, 0.16, 1.9, 0.95),
          boxCollider(x, 0, 0.16, 1.12, 1.6, 0, 0.95),
          boxCollider(x, 0, 0.16, 0.6, 2.4, 0, 1.6),
        ]),
        ...[-0.8, 0.8].map((x) => boxCollider(x, 0, 0.5, 0.2, 2.33)),
      ];
    case 'playStructure':
      return [
        boxCollider(0, 0, 2.04, 2.04, 3.25),
        // The ladder, the slide and the climbing wall leaning up to the right.
        boxCollider(0, 1.4, 0.66, 0.8, 1.25),
        ...chuteBoxes(deckPath),
        boxCollider(1.82, 0, 0.26, 1.24, 0.45),
        boxCollider(1.56, 0, 0.32, 1.24, 0.85),
        boxCollider(1.2, 0, 0.4, 1.24, 1.25),
        { x: -1.55, z: 0, radius: 0.06, height: 2.2 },
      ];
    case 'slide':
      return [
        boxCollider(0, 1.12, 0.62, 0.64, 1.85),
        boxCollider(0, 1.58, 0.62, 0.3, 1.55),
        boxCollider(0, 1.87, 0.62, 0.3, 0.8),
        ...chuteBoxes(slidePath),
      ];
    case 'seesaw':
      return [boxCollider(0, 0, 0.4, 0.5, 0.62), ...seesawBoxes()];
    case 'springRider':
      return [
        { x: 0, z: -0.2, radius: 0.3, height: 0.95 },
        { x: 0, z: 0.13, radius: 0.28, height: 0.72 },
      ];
    case 'climbingDome':
      // Rings that shrink with the dome as it rises.
      return [
        { x: 0, z: 0, radius: domeRadius + 0.03, height: 0.7 },
        { x: 0, z: 0, radius: 1.62, height: 1.3, bottom: 0.7 },
        { x: 0, z: 0, radius: 1.3, height: 1.75, bottom: 1.3 },
        { x: 0, z: 0, radius: 0.85, height: domeHeight + 0.03, bottom: 1.75 },
      ];
    case 'sandbox':
      return [];
    case 'merryGoRound':
      return [{ x: 0, z: 0, radius: 1.2, height: 0.95 }];
    case 'basketballHoop':
      return [{ x: 0, z: 0, radius: 0.12, height: 3.25 }];
    case 'soccerGoal': {
      // The posts, and the net sloping back from the crossbar in four bands.
      const netZ = (y: number) => 0.06 + ((goalDepth - 0.06) * (goalHeight - y)) / (goalHeight - 0.06);
      const bands = [0, 0.6, 1.2, 1.8, goalHeight];
      return [
        ...[-1, 1].map((s) => boxCollider(s * goalHalf, 0, 0.14, 0.14, goalHeight)),
        ...bands.slice(0, -1).map((y0, i) => {
          const y1 = bands[i + 1];
          const z0 = netZ(y1),
            z1 = Math.min(goalDepth, netZ(y0)) + 0.04;
          return boxCollider(0, (z0 + z1) / 2, goalHalf * 2 + 0.12, z1 - z0, y1, 0, y0 || undefined);
        }),
      ];
    }
    case 'tennisNet':
      return [boxCollider(0, 0, netHalf * 2 + 0.1, 0.1, netPost)];
    case 'backstop': {
      // A fence from post to post: the drawing shows its rails; the chain link is implied.
      const posts = 7;
      return Array.from({ length: posts - 1 }, (_, i) => {
        const [x0, z0] = backstopAt(-backstopSpread + (2 * backstopSpread * i) / (posts - 1)),
          [x1, z1] = backstopAt(-backstopSpread + (2 * backstopSpread * (i + 1)) / (posts - 1));
        return boxCollider((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) + 0.1, 0.12, backstopHeight, Math.atan2(-(z1 - z0), x1 - x0));
      });
    }
    case 'bleachers':
      // Three steps up, then the posts of the guard rail behind.
      return [
        ...[0, 1, 2].map((k) => {
          const z0 = k ? seatZ(k) - 0.55 : seatZ(0) - 0.16,
            z1 = seatZ(k) + 0.15;
          return boxCollider(0, (z0 + z1) / 2, 6.04, z1 - z0, seatY(k) + 0.03);
        }),
        ...[-2.9, 2.9].map((x) => ({ x, z: seatZ(rows - 1) + 0.2, radius: 0.05, height: 2.15 })),
      ];
    case 'fitnessBars':
      return [
        boxCollider(-1.6, 0, 0.12, 0.12, 2.2),
        boxCollider(-0.4, 0, 0.12, 0.12, 2.2),
        boxCollider(0.6, 0, 0.12, 0.12, 1.65),
        boxCollider(0.1, 0, 1.1, 0.08, 1.55, 0, 1.44),
        ...[1.3, 1.8].map((x) => boxCollider(x, 0, 0.1, 1.36, 1.16)),
      ];
  }
}
