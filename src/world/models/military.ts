// Bolinas Ridge Air Base's buildings (specs/38-military-base.md): low-poly, base at the origin,
// front (the doors, the entrance) toward -z. Their solid parts are in `militaryColliders`.
import { MeshData, orientToward, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';

export const militaryKinds = [
  'shelter',
  'bigHangar',
  'headquarters',
  'messHall',
  'barracks',
  'motorPool',
  'fuelTank',
  'waterTower',
  'radarDome',
  'flagpole',
  'obstacleCourse',
  'firingRange',
  'helipad',
  'guardHouse',
  'fence',
] as const;
export type MilitaryKind = (typeof militaryKinds)[number];

/** Full sizes, m: a shelter and a hangar inside their walls, and their door openings. */
export const militarySizes = {
  shelter: { width: 24, depth: 34, height: 10, door: 18 },
  bigHangar: { width: 60, depth: 45, height: 19, door: 54, doorHeight: 14 },
};

const concrete: Paint = { bottom: 0x8f8d84, top: 0xb4b1a6 };
const slab = 0x9c9a92;
const olive = 0x5d6447;
const tan: Paint = { bottom: 0xb3a27a, top: 0xcdbd94 };
const cream: Paint = { bottom: 0xd9cfb4, top: 0xebe3cc };
const roof = 0x5a5f56;
const steel = 0x8d9399;
const dark = 0x2b2d2f;
const white = 0xf2f0ea;
const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };
const earth: Paint = { bottom: 0x6e5a3e, top: 0x8f7a55 };

/** An arch's cross-section at depth `z`: the outer curve, then the inner one back (a closed ring). */
function archRing(half: number, rise: number, thick: number, z: number, n = 8): Vec3[] {
  const curve = (h: number, r: number) =>
    Array.from({ length: n + 1 }, (_, i): Vec3 => {
      const a = Math.PI - (Math.PI * i) / n;
      return [Math.cos(a) * h, Math.sin(a) * r, z];
    });
  return [...curve(half, rise), ...curve(half - thick, rise - thick).reverse()];
}

/** The face of an arch's end, outer curve to inner, facing `toward`. */
function archEnd(m: MeshData, half: number, rise: number, thick: number, z: number, toward: number, paint: Color, n = 8) {
  const ring = archRing(half, rise, thick, z, n);
  for (let i = 0; i < n; i++) {
    const quad: Vec3[] = [ring[i], ring[i + 1], ring[2 * n + 1 - (i + 1)], ring[2 * n + 1 - i]];
    m.polygon(orientToward(quad, [0, rise / 2, z + toward * 10]), paint);
  }
}

/** A row of windows along x on the wall at depth z. */
function windows(m: MeshData, x0: number, x1: number, y: number, z: number, count: number, w = 1.2, h = 1.2) {
  for (let i = 0; i < count; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / count, y, z, w, h, 0.08, glass);
}

/** A gable roof over a w × d box whose walls stand `wall` high, ridge along x. */
function gable(m: MeshData, w: number, d: number, wall: number, rise: number, paint: Color) {
  const x = w / 2 + 0.4,
    z = d / 2 + 0.5;
  m.polygon(orientToward([[-x, wall, -z], [x, wall, -z], [x, wall + rise, 0], [-x, wall + rise, 0]], [0, wall + 50, -50]), paint);
  m.polygon(orientToward([[-x, wall, z], [x, wall, z], [x, wall + rise, 0], [-x, wall + rise, 0]], [0, wall + 50, 50]), shade(paint, -0.06));
  for (const s of [-1, 1]) m.polygon(orientToward([[s * (w / 2), wall, -d / 2], [s * (w / 2), wall, d / 2], [s * (w / 2), wall + rise * (1 - 0.5 / z), 0]], [s * 50, wall, 0]), shade(paint, 0.1));
}

/** A hardened aircraft shelter: a squat concrete arch, its door open toward -z, closed at the back. */
function shelter() {
  const m = new MeshData();
  const { width, depth, height } = militarySizes.shelter;
  const half = width / 2,
    D = depth / 2;
  m.tube([archRing(half, height, 1.6, -D), archRing(half, height, 1.6, D)], concrete, { caps: false, y0: 0, y1: height });
  archEnd(m, half, height, 1.6, -D, -1, shade(slab, 0.05));
  // The back wall, both faces.
  const back = archRing(half - 1.6, height - 1.6, 0, D - 0.5).slice(0, 9);
  m.polygon(orientToward(back, [0, 4, D + 10]), slab);
  m.polygon(orientToward(back, [0, 4, D - 10]), shade(slab, -0.1));
  m.box(0, 0.03, 0, width - 3.2, 0.06, depth, 0x7a7972);
  // Number on the door frame.
  m.box(0, height - 2.6, -D - 0.02, 2.4, 1.2, 0.05, 0xe0c24a);
  return m;
}

/** A big hangar: steel walls, a shallow arched roof, open across its front. */
function bigHangar() {
  const m = new MeshData();
  const { width, depth, height, doorHeight } = militarySizes.bigHangar;
  const W = width / 2,
    D = depth / 2;
  const eave = doorHeight + 1;
  // Walls.
  for (const s of [-1, 1]) {
    m.box(s * (W - 0.4), eave / 2, 0, 0.8, eave, depth, tan);
    for (let i = 0; i <= 6; i++) m.box(s * (W - 0.02), eave / 2, -D + 1 + (i * (depth - 2)) / 6, 0.12, eave, 0.4, shade(0xb3a27a, -0.12));
  }
  m.box(0, eave / 2, D - 0.4, width, eave, 0.8, tan);
  // The wall over the door, and the roof's arch.
  m.box(0, (doorHeight + eave) / 2, -D + 0.4, width, eave - doorHeight, 0.8, tan);
  const rise = height - eave;
  const roofRing = (z: number) => archRing(W + 0.6, rise, 0.5, z, 10).map(([x, y]): Vec3 => [x, y + eave, z]);
  m.tube([roofRing(-D - 0.6), roofRing(D + 0.6)], roof, { caps: false, y0: eave, y1: height });
  for (const [z, toward] of [
    [-D, -1],
    [D, 1],
  ] as const) {
    const curve = Array.from({ length: 11 }, (_, i): Vec3 => {
      const a = Math.PI - (Math.PI * i) / 10;
      return [Math.cos(a) * W, eave + Math.sin(a) * rise, z + toward * 0.02];
    });
    m.polygon(orientToward(curve, [0, eave, z + toward * 50]), shade(0xb3a27a, 0.06));
  }
  // Door rails, the floor and a stripe across the door.
  m.box(0, 0.03, 0, width - 1.6, 0.06, depth, 0x7c7b74);
  m.box(0, doorHeight + 0.3, -D - 0.05, width, 0.6, 0.12, olive);
  return m;
}

/** Headquarters: two stories, flat roof, a porch with columns at the entrance. */
function headquarters() {
  const m = new MeshData();
  m.box(0, 4, 0, 30, 8, 14, cream);
  m.box(0, 8.15, 0, 30.6, 0.3, 14.6, roof);
  for (const y of [2, 5.6]) {
    windows(m, -14, -2.5, y, -7.02, 4);
    windows(m, 2.5, 14, y, -7.02, 4);
    windows(m, -14, 14, y, 7.02, 6);
  }
  // The porch.
  m.box(0, 0.1, -8, 8, 0.2, 3, slab);
  m.box(0, 4.2, -8, 8.4, 0.4, 3.2, white);
  for (const x of [-3.5, -1.2, 1.2, 3.5]) m.cylinder([x, 0.3, -9.2], [x, 4, -9.2], 0.25, 0.25, 6, white);
  m.box(0, 1.4, -7.04, 2.4, 2.8, 0.1, 0x4a3a2a);
  // The sign over the door.
  m.box(0, 6.8, -7.06, 8, 1.1, 0.08, olive);
  return m;
}

/** The mess hall: one story under a gable roof. */
function messHall() {
  const m = new MeshData();
  m.box(0, 2.5, 0, 24, 5, 14, tan);
  gable(m, 24, 14, 5, 3, roof);
  windows(m, -11, 11, 2.6, -7.02, 6, 1.8, 1.4);
  windows(m, -11, 11, 2.6, 7.02, 6, 1.8, 1.4);
  m.box(0, 1.3, -7.04, 2.6, 2.6, 0.1, 0x4a3a2a);
  // Vents on the roof.
  for (const x of [-6, 6]) m.cylinder([x, 6.5, 2], [x, 8.6, 2], 0.4, 0.4, 6, steel);
  return m;
}

/** A barracks: a long two-story block with rows of windows and a gable roof. */
function barracks() {
  const m = new MeshData();
  m.box(0, 3.25, 0, 36, 6.5, 12, cream);
  gable(m, 36, 12, 6.5, 2.4, 0x6b5a48);
  for (const y of [1.9, 4.8])
    for (const z of [-6.02, 6.02]) windows(m, -17, 17, y, z, 8, 1, 1.2);
  // Doors at each end of the front, with steps.
  for (const x of [-12, 12]) {
    m.box(x, 1.2, -6.04, 1.4, 2.4, 0.1, 0x4a3a2a);
    m.box(x, 0.1, -6.8, 2.4, 0.2, 1.4, slab);
  }
  return m;
}

/** The motor pool: a long open-fronted shed, its roof on posts. */
function motorPool() {
  const m = new MeshData();
  m.box(0, 0.03, 0, 40, 0.06, 16, 0x7c7b74);
  m.box(0, 3, 7.6, 40, 6, 0.8, olive);
  for (const s of [-1, 1]) m.box(s * 19.6, 3, 0, 0.8, 6, 16, olive);
  for (let i = 1; i < 5; i++) m.box(-20 + i * 8, 3, -7.6, 0.5, 6, 0.5, steel);
  m.box(0, 6.2, 0, 40.8, 0.4, 16.8, roof, [1, 0.94]);
  // Bay numbers.
  for (let i = 0; i < 5; i++) m.box(-16 + i * 8, 5.4, -7.9, 1, 0.6, 0.05, white);
  return m;
}

/** A white fuel tank with a domed top and a ladder. */
function fuelTank() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 9, 0], 7, 7, 14, { bottom: 0xd6d6d0, top: 0xf2f2ec });
  m.cylinder([0, 9, 0], [0, 10.4, 0], 7, 1.2, 14, 0xe4e4de);
  m.box(0, 3.5, -7, 1.2, 0.5, 0.05, 0xc2452f);
  for (const x of [-0.4, 0.4]) m.box(x, 4.6, -7.04, 0.08, 9.2, 0.08, steel);
  m.cylinder([0, 0, 0], [0, 0.2, 0], 7.6, 7.6, 14, slab);
  return m;
}

/** A water tower: a round tank on four splayed legs. */
function waterTower() {
  const m = new MeshData();
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    m.cylinder([x * 4.6, 0.06, z * 4.6], [x * 2.8, 16, z * 2.8], 0.35, 0.3, 6, steel);
  for (const y of [5, 10]) {
    const r = 4.6 - (1.8 * y) / 16;
    m.box(0, y, -r, r * 2, 0.2, 0.2, steel).box(0, y, r, r * 2, 0.2, 0.2, steel).box(-r, y, 0, 0.2, 0.2, r * 2, steel).box(r, y, 0, 0.2, 0.2, r * 2, steel);
  }
  m.cylinder([0, 16, 0], [0, 22, 0], 5, 5, 12, { bottom: 0xa8b4b8, top: 0xd0dadd });
  m.cone([0, 22, 0], [0, 24.5, 0], 5.2, 12, 0x8e9a9e);
  m.box(0, 19, -5.02, 4, 1.4, 0.06, olive);
  return m;
}

/** A radar dome: a white ball on a lattice tower. */
function radarDome() {
  const m = new MeshData();
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    m.cylinder([x * 4, 0, z * 4], [x * 2.6, 12, z * 2.6], 0.3, 0.3, 5, steel);
  for (const y of [4, 8]) {
    const r = 4 - (1.4 * y) / 12;
    for (const s of [-1, 1]) m.box(0, y, s * r, r * 2, 0.15, 0.15, steel).box(s * r, y, 0, 0.15, 0.15, r * 2, steel);
  }
  m.box(0, 12.2, 0, 6, 0.4, 6, slab);
  m.blob(0, 17, 0, 6, 5.4, 6, { bottom: 0xdedcd4, top: 0xffffff }, 12);
  return m;
}

/** A flagpole on a paved parade square, the flag flying. */
function flagpole() {
  const m = new MeshData();
  m.box(0, 0.03, 0, 14, 0.06, 10, 0xa9a69c);
  m.cylinder([0, 0, 0], [0, 12, 0], 0.15, 0.08, 6, white);
  m.blob(0, 12.1, 0, 0.18, 0.18, 0.18, 0xd9b23a, 4);
  // A flag in stripes: red and white, with a blue canton.
  for (let i = 0; i < 7; i++) m.box(1.6, 11.6 - i * 0.22, 0, 3, 0.22, 0.04, i % 2 ? white : 0xb3222e);
  m.box(0.75, 11.15, -0.01, 1.3, 1.0, 0.05, 0x2a3a78);
  m.cylinder([-0.6, 0, -0.6], [-0.6, 0.25, -0.6], 0.6, 0.6, 6, slab);
  return m;
}

/** An obstacle course, 80 m along x: low and high walls, hurdles, a climbing frame, a beam and a tire run. */
function obstacleCourse() {
  const m = new MeshData();
  m.box(0, 0.02, 0, 80, 0.04, 6, earth);
  const wood = 0x8a6440;
  m.box(-34, 0.6, 0, 0.4, 1.2, 4, wood);
  m.box(-24, 1.25, 0, 0.4, 2.5, 4, wood);
  for (const x of [-16, -12, -8]) {
    for (const z of [-1.8, 1.8]) m.box(x, 0.45, z, 0.15, 0.9, 0.15, wood);
    m.box(x, 0.9, 0, 0.15, 0.12, 3.8, wood);
  }
  // The climbing frame.
  for (const x of [0, 6]) for (const z of [-2, 2]) m.cylinder([x, 0, z], [x, 4, z], 0.12, 0.12, 5, wood);
  for (let y = 1; y <= 4; y++) for (const z of [-2, 2]) m.box(3, y, z, 6, 0.1, 0.1, wood);
  for (let x = 0; x <= 6; x += 1.5) m.box(x, 4, 0, 0.1, 0.1, 4, wood);
  // The balance beam.
  m.box(16, 0.8, 0, 10, 0.2, 0.25, wood);
  for (const x of [11.5, 20.5]) m.box(x, 0.4, 0, 0.2, 0.8, 0.6, wood);
  // The tire run.
  for (let i = 0; i < 8; i++) m.cylinder([26 + (i % 4) * 1.8, 0, (i < 4 ? -1 : 1) * 0.9], [26 + (i % 4) * 1.8, 0.25, (i < 4 ? -1 : 1) * 0.9], 0.6, 0.6, 5, dark);
  // A rope net at the end.
  for (const z of [-2, 2]) m.cylinder([37, 0, z], [37, 3.5, z], 0.12, 0.12, 5, wood);
  m.box(37, 1.75, 0, 0.05, 3.4, 4, 0xc2b28a);
  return m;
}

/** A firing range, 70 m along z: a covered shooting bench at the front, targets, and an earth berm. */
function firingRange() {
  const m = new MeshData();
  m.box(0, 0.02, 0, 30, 0.04, 70, { bottom: 0x7f8b52, top: 0x93a05f });
  // The bench and its shade roof, at the front.
  m.box(0, 0.45, -30, 24, 0.9, 1.2, slab);
  for (const x of [-12, 12]) for (const z of [-31.5, -28.5]) m.box(x, 1.5, z, 0.3, 3, 0.3, steel);
  m.box(0, 3.1, -30, 25, 0.2, 4, roof);
  for (let i = 0; i < 6; i++) m.box(-10 + i * 4, 0.05, -24, 0.1, 0.1, 50, white);
  // Six targets on stands, then the berm.
  for (let i = 0; i < 6; i++) {
    const x = -10 + i * 4;
    m.box(x, 0.6, 22, 0.12, 1.2, 0.12, 0x8a6440);
    m.box(x, 1.7, 22, 1.2, 1.2, 0.06, white);
    m.box(x, 1.7, 21.96, 0.6, 0.6, 0.04, 0xb3222e);
    m.box(x, 1.7, 21.94, 0.2, 0.2, 0.04, white);
  }
  m.box(0, 2.5, 30, 30, 5, 10, earth, [1, 0.3]);
  return m;
}

/** A helipad: a painted circle with an H. */
function helipad() {
  const m = new MeshData();
  const ring = (r: number, y: number, color: Color) => {
    const pts = Array.from({ length: 16 }, (_, i): Vec3 => [Math.cos((i * Math.PI) / 8) * r, y, Math.sin((i * Math.PI) / 8) * r]);
    m.polygon(orientToward(pts, [0, 10, 0]), color, 1);
  };
  ring(10, 0.04, 0x6d6e6a);
  ring(9, 0.05, 0xf2f0ea);
  ring(8.4, 0.06, 0x6d6e6a);
  const h = (x0: number, z0: number, x1: number, z1: number) =>
    m.polygon(orientToward([[x0, 0.07, z0], [x1, 0.07, z0], [x1, 0.07, z1], [x0, 0.07, z1]], [0, 10, 0]), 0xf2f0ea, 2);
  h(-3, -4, -1.8, 4);
  h(1.8, -4, 3, 4);
  h(-1.8, -0.6, 1.8, 0.6);
  return m;
}

/** The guard house: a booth with windows all round, and a striped barrier arm raised beside it. */
function guardHouse() {
  const m = new MeshData();
  m.box(0, 1.4, 0, 3.4, 2.8, 3, white);
  m.box(0, 2.95, 0, 4, 0.3, 3.6, olive);
  windows(m, -1.2, 1.2, 1.8, -1.52, 2, 1, 1);
  windows(m, -1.2, 1.2, 1.8, 1.52, 2, 1, 1);
  m.box(-1.72, 1.8, 0, 0.08, 1, 2, glass);
  // The barrier's post on the road side (−x), its arm raised.
  m.box(-3.6, 0.5, 0, 0.5, 1, 0.5, 0xd9b23a);
  for (let i = 0; i < 6; i++) m.box(-3.6 + 0.08, 1.2 + i * 0.9, 0, 0.12, 0.9, 0.12, i % 2 ? white : 0xc2452f);
  return m;
}

/** A 10 m chain-link fence panel along x, with posts at its ends. */
function fence() {
  const m = new MeshData();
  m.box(0, 1.15, 0, 10, 2.1, 0.04, 0x9aa0a3);
  for (const x of [-4.95, 4.95]) m.box(x, 1.2, 0, 0.1, 2.4, 0.1, 0x6e7478);
  return m;
}

export function militaryModel(kind: MilitaryKind): MeshData {
  switch (kind) {
    case 'shelter':
      return shelter();
    case 'bigHangar':
      return bigHangar();
    case 'headquarters':
      return headquarters();
    case 'messHall':
      return messHall();
    case 'barracks':
      return barracks();
    case 'motorPool':
      return motorPool();
    case 'fuelTank':
      return fuelTank();
    case 'waterTower':
      return waterTower();
    case 'radarDome':
      return radarDome();
    case 'flagpole':
      return flagpole();
    case 'obstacleCourse':
      return obstacleCourse();
    case 'firingRange':
      return firingRange();
    case 'helipad':
      return helipad();
    case 'guardHouse':
      return guardHouse();
    case 'fence':
      return fence();
  }
}

/**
 * Four legs leaning in from `foot` (at the ground, out along each diagonal's x and z) to `top`
 * at height `height`, as upright pieces 2 m tall, each centered on the leg at its middle.
 */
function splayedLegs(foot: number, top: number, height: number, radius: number): Collider[] {
  const out: Collider[] = [];
  const step = 2;
  const lean = ((foot - top) * step) / height;
  for (let y = 0; y < height; y += step) {
    const at = foot - ((foot - top) * (y + step / 2)) / height;
    for (const x of [-1, 1])
      for (const z of [-1, 1]) out.push({ x: x * at, z: z * at, radius: radius + (lean * Math.SQRT2) / 2, height: y + step, ...(y > 0 && { bottom: y }) });
  }
  return out;
}

/** The solid parts of each building, in its own frame. Painted ground, the helipad and low slabs have none. */
export function militaryColliders(kind: MilitaryKind): Collider[] {
  switch (kind) {
    case 'shelter': {
      // The arch's sides in 1 m bands, each between the inner and outer curves at its middle,
      // then the roof overhead; the back wall closes it.
      const { width, depth, height } = militarySizes.shelter;
      const half = width / 2,
        thick = 1.6;
      // Where the drawn (eight-segment) curve crosses height y, on the right.
      const across = (h: number, r: number, y: number) => {
        const pts = archRing(h, r, 0, 0).slice(0, 9).filter(([x]) => x >= -1e-9);
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1],
            [x1, y1] = pts[i];
          if ((y - y0) * (y - y1) <= 0 && y0 !== y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
        }
        return 0;
      };
      const bands: Collider[] = [];
      for (let y = 0; y < 6; y++) {
        // The shell's widest and narrowest in this band.
        const outer = Math.max(across(half, height, y), across(half, height, y + 1)),
          inner = Math.min(across(half - thick, height - thick, y), across(half - thick, height - thick, y + 1));
        for (const s of [-1, 1]) bands.push(boxCollider((s * (outer + inner)) / 2, 0, outer - inner, depth, y + 1, 0, y === 0 ? undefined : y));
      }
      const roofY = 6;
      return [...bands, boxCollider(0, 0, 2 * across(half, height, roofY + 0.4), depth, height, 0, roofY), boxCollider(0, depth / 2 - 0.5, width - 2 * thick, 1, height - thick)];
    }
    case 'bigHangar': {
      const { width, depth, height, door, doorHeight } = militarySizes.bigHangar;
      const wall = (width - door) / 2;
      return [
        ...[-1, 1].map((s) => boxCollider(s * (width / 2 - wall / 2), 0, wall, depth, doorHeight + 1)),
        boxCollider(0, depth / 2 - 0.5, width, 1, doorHeight + 1),
        boxCollider(0, 0, width, depth, height, 0, doorHeight),
      ];
    }
    case 'headquarters':
      return [boxCollider(0, 0, 30, 14, 8.3), ...[-3.5, -1.2, 1.2, 3.5].map((x) => ({ x, z: -9.2, radius: 0.25, height: 4 }))];
    case 'messHall':
      return [boxCollider(0, 0, 24, 14, 8)];
    case 'barracks':
      return [boxCollider(0, 0, 36, 12, 8.9)];
    case 'motorPool':
      return [
        boxCollider(0, 7.6, 40, 0.8, 6),
        ...[-1, 1].map((s) => boxCollider(s * 19.6, 0, 0.8, 16, 6)),
        ...[1, 2, 3, 4].map((i) => boxCollider(-20 + i * 8, -7.6, 0.5, 0.5, 6)),
        boxCollider(0, 0, 40.8, 16.8, 6.4, 0, 6),
      ];
    case 'fuelTank':
      return [{ x: 0, z: 0, radius: 7, height: 10.4 }];
    case 'waterTower':
      return [...splayedLegs(4.6, 2.8, 16, 0.35), { x: 0, z: 0, radius: 5, height: 24.5, bottom: 16 }];
    case 'radarDome':
      return [...splayedLegs(4, 2.6, 12, 0.3), { x: 0, z: 0, radius: 6, height: 22.4, bottom: 12 }];
    case 'flagpole':
      return [{ x: 0, z: 0, radius: 0.2, height: 12 }];
    case 'obstacleCourse':
      return [
        boxCollider(-34, 0, 0.4, 4, 1.25),
        boxCollider(-24, 0, 0.4, 4, 2.5),
        ...[0, 6].flatMap((x) => [-2, 2].map((z) => ({ x, z, radius: 0.15, height: 4 }))),
        ...[-2, 2].map((z) => ({ x: 37, z, radius: 0.15, height: 3.5 })),
        boxCollider(37, 0, 0.1, 4, 3.4),
        // Hurdles, and the balance beam on its posts.
        ...[-16, -12, -8].map((x) => boxCollider(x, 0, 0.15, 3.8, 0.96)),
        boxCollider(16, 0, 10, 0.25, 0.95, 0, 0.65),
        ...[11.5, 20.5].map((x) => boxCollider(x, 0, 0.2, 0.6, 0.8)),
      ];
    case 'firingRange':
      return [
        boxCollider(0, -30, 24, 1.2, 0.95),
        ...[-12, 12].flatMap((x) => [-31.5, -28.5].map((z) => boxCollider(x, z, 0.3, 0.3, 3))),
        boxCollider(0, 30, 30, 10, 5),
        ...[0, 1, 2, 3, 4, 5].map((i) => boxCollider(-10 + i * 4, 22, 1.2, 0.2, 2.3)),
      ];
    case 'helipad':
      return [];
    case 'guardHouse':
      return [boxCollider(0, 0, 3.4, 3, 3.1), boxCollider(-3.6, 0, 0.5, 0.5, 6.6)];
    case 'fence':
      return [boxCollider(0, 0, 10, 0.2, 2.4)];
  }
}
