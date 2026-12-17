// Street furniture, airfield buildings and bay sailboats. Base at the origin, front toward -z.
import { MeshData, mix, orientToward, shade, turn, type Color, type Paint, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';
import { militaryColliders, militaryKinds, militaryModel, type MilitaryKind } from './military';
import { stableColliders, stableKinds, stableModel } from './stable';
import { mesozoicColliders, mesozoicKinds, mesozoicModel, type MesozoicKind } from './mesozoic';
import type { StableKind } from '../stable';

export const propKinds = [
  'streetlight',
  'stopSign',
  'trafficSignal',
  'barberPole',
  'clothesRack',
  'garageSign',
  'reef',
  'kelp',
  'wreck',
  'bench',
  'hydrant',
  'mailbox',
  'trashCan',
  'sailboat',
  'hangar',
  'controlTower',
  'windsock',
  // The seaplane bases' beacon pole (../airfield-lights.ts).
  'beaconPole',
  'raceGate',
  'fuelPump',
  'picnicTable',
  // Gardner Lookout on the East Peak and the planks of its hang-glider launches.
  'lookout',
  'launchPlank',
  // The vehicle lab's traffic cones (specs/67-dynamics-lab.md#the-drivable-lab-lab).
  'cone',
  // Bolinas Mesa Air Base's buildings (./military.ts).
  ...militaryKinds,
  // The stable at Horse Hill (./stable.ts).
  ...stableKinds,
  // Mesozoic Mountain's gate and watchtowers (./mesozoic.ts).
  ...mesozoicKinds,
] as const;
export type PropKind = (typeof propKinds)[number];

const metal = 0x3f4a46;
const wood = 0xa8794a;
const white = 0xf4f1ea;
const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };
const dark = 0x2c2e30;

/** A flat polygon that is visible from both sides. */
function twoSided(m: MeshData, points: Vec3[], paint: Paint, y0: number, y1: number, toward: Vec3) {
  const front = orientToward(points, toward);
  m.paintedPolygon(front, paint, y0, y1);
  m.paintedPolygon(front.slice().reverse(), shade(typeof paint === 'number' ? paint : paint.bottom, -0.06), y0, y1);
}

/** A regular polygon in a vertical plane at depth z, facing -z. */
function disc(cx: number, cy: number, z: number, r: number, sides: number, offset = 0): Vec3[] {
  const pts = Array.from({ length: sides }, (_, i): Vec3 => {
    const a = offset + (Math.PI * 2 * i) / sides;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
  });
  return orientToward(pts, [cx, cy, z - 10]);
}

function streetlight() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.45, 0], 0.2, 0.15, 8, metal);
  m.cylinder([0, 0.45, 0], [0, 5.7, 0], 0.085, 0.06, 6, metal);
  m.cylinder([0, 5.55, 0], [0, 5.85, -0.45], 0.05, 0.05, 5, metal);
  m.cylinder([0, 5.85, -0.45], [0, 5.88, -1.05], 0.05, 0.05, 5, metal);
  m.box(0, 5.86, -1.25, 0.42, 0.16, 0.62, metal, [0.7, 0.8]);
  m.box(0, 5.76, -1.25, 0.34, 0.05, 0.5, 0xfff1c2);
  m.cylinder([0, 5.7, 0], [0, 5.95, 0], 0.07, 0.02, 6, metal);
  return m;
}

function stopSign() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 2.65, 0], 0.035, 0.035, 6, 0x9aa0a4);
  // Its bottom edge 2.1 m up, clear of people's heads, as the sign rules ask in town.
  const cy = 2.5;
  const off = Math.PI / 8;
  m.polygon(disc(0, cy, -0.045, 0.4, 8, off), white);
  m.paintedPolygon(disc(0, cy, -0.05, 0.36, 8, off), { bottom: 0xa82a22, top: 0xd8392d }, cy - 0.4, cy + 0.4);
  m.polygon(orientToward(disc(0, cy, -0.035, 0.4, 8, off), [0, cy, 10]), 0x8d9296);
  // Flat strokes on a 15 by 5 grid. From the approaching car (-Z), right is -X.
  const stroke = (col: number, row: number, width: number, height: number) => {
    const point = (x: number, y: number): Vec3 => [(7.5 - x) * 0.036, cy + (2.5 - y) * 0.036, -0.06];
    m.polygon([point(col, row), point(col, row + height), point(col + width, row + height), point(col + width, row)], white, 1);
  };
  // S
  for (const row of [0, 2, 4]) stroke(0, row, 3, 1);
  stroke(0, 1, 1, 1);
  stroke(2, 3, 1, 1);
  // T
  stroke(4, 0, 3, 1);
  stroke(5, 1, 1, 4);
  // O and P
  for (const col of [8, 12]) {
    const bottom = col === 8 ? 4 : 2;
    stroke(col, 0, 1, 5);
    stroke(col + 1, 0, 2, 1);
    stroke(col + 2, 1, 1, bottom - 1);
    stroke(col + 1, bottom, 2, 1);
  }
  return m;
}

/** Lamp centers on a traffic signal head, from the top: red, yellow, green. */
export const signalLamps = { red: 3.55, yellow: 3.25, green: 2.95 } as const;
const lensZ = -0.17;

/** A pole with a signal head facing -z, lenses dark; lit lamps are drawn separately. */
function trafficSignal() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.35, 0], 0.14, 0.11, 8, metal);
  m.cylinder([0, 0.35, 0], [0, 3.75, 0], 0.07, 0.06, 6, metal);
  const housing = 0x2f3a2e;
  m.box(0, 3.25, -0.02, 0.36, 1.0, 0.28, housing, [0.95, 1]);
  m.box(0, 3.25, 0.13, 0.5, 1.15, 0.03, 0x1e2420);
  for (const y of Object.values(signalLamps)) {
    m.polygon(disc(0, y, lensZ + 0.005, 0.115, 10), 0x1a1d1c);
    // A small visor over each lamp.
    m.box(0, y + 0.13, lensZ - 0.07, 0.3, 0.025, 0.16, housing);
  }
  return m;
}

/** A rocky reef with sea stars and anemones, on the bay floor. */
function reef(variant: number) {
  const m = new MeshData();
  const rock = { bottom: 0x4e4a44, top: 0x7d776b };
  const rocks: [number, number, number, number, number, number][] = [
    [0, 0.5, 0, 1.4, 0.9, 1.2],
    [1.3, 0.35, 0.6, 0.9, 0.6, 0.8],
    [-1.1, 0.3, -0.5, 1.0, 0.5, 0.9],
    [0.4, 0.25, -1.2, 0.7, 0.45, 0.6],
  ];
  for (const [x, y, z, rx, ry, rz] of rocks) m.lump(x, y, z, rx, ry, rz, rock);
  // Sea stars: five-armed, in orange and purple.
  const stars = [
    [0.3, 1.32, 0.2, 0xe8732c],
    [1.5, 0.92, 0.7, 0x8c3d9c],
    [-1.0, 0.78, -0.4, 0xe8732c],
  ] as const;
  for (const [x, y, z, c] of stars)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + variant;
      m.box(x + Math.cos(a) * 0.09, y, z + Math.sin(a) * 0.09, 0.07 + Math.abs(Math.cos(a)) * 0.1, 0.04, 0.07 + Math.abs(Math.sin(a)) * 0.1, c);
    }
  // Anemones: short stalks with a crown of tentacles.
  for (const [x, z, c] of [
    [-0.4, 0.8, 0xf08aa8],
    [0.9, -0.6, 0x7fd3c2],
    [-1.4, 0.4, 0xf3c86a],
  ] as const) {
    m.cylinder([x, 0, z], [x, 0.35, z], 0.12, 0.1, 6, shade(c, -0.2));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      m.cylinder([x, 0.35, z], [x + Math.cos(a) * 0.16, 0.5, z + Math.sin(a) * 0.16], 0.03, 0.015, 4, c);
    }
  }
  return m;
}

/** The tallest kelp frond, m, blade included: kelp grows only in water deeper than this (`seaRules.kelpDepth`). */
export const kelpTallest = 6;

/** A clump of giant kelp reaching up from the floor, its fronds 3–6 m tall (`kelpTallest`). */
function kelp(variant: number) {
  const m = new MeshData();
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + variant;
    const x = Math.cos(a) * 0.5,
      z = Math.sin(a) * 0.5;
    const tall = 3 + ((k * 7 + variant * 3) % 4);
    let px = x,
      pz = z;
    for (let s = 0; s < 4; s++) {
      const nx = x + Math.sin(s * 1.4 + a) * 0.35,
        nz = z + Math.cos(s * 1.1 + a) * 0.35;
      m.cylinder([px, (tall * s) / 4, pz], [nx, (tall * (s + 1)) / 4, nz], 0.04, 0.035, 4, { bottom: 0x4f5a24, top: 0x7a7d2e });
      // A blade on each joint.
      m.box(nx + 0.12, (tall * (s + 1)) / 4 - 0.1, nz, 0.25, 0.4, 0.03, 0x8a8a34, [0.4, 1]);
      px = nx;
      pz = nz;
    }
  }
  return m;
}

/** A sunken sailboat lying on its side with a broken mast. */
function wreck() {
  const m = new MeshData();
  const boat = sailboat();
  // Roll it 60° onto its side, faded and dark.
  const c = Math.cos(1.05),
    s = Math.sin(1.05);
  m.append(
    boat,
    ([x, y, z]) => [x * c - y * s, x * s + y * c + 0.6, z],
    ([x, y, z]) => [x * c - y * s, x * s + y * c, z],
  );
  // Colors are RGBA bytes: fade the RGB, keep it opaque.
  for (let i = 0; i < m.colors.length; i++) if (i % 4 !== 3) m.colors[i] = Math.round(m.colors[i] * 0.55 + 40);
  m.cylinder([2.5, 0.4, 0.8], [7, 0.2, 1.6], 0.07, 0.05, 5, 0x6b5a45);
  return m;
}

/** A garage's sign on the curb: a blue board with a white wrench, on a post. */
function garageSign() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.1, 0], 0.18, 0.16, 8, metal);
  m.cylinder([0, 0.1, 0], [0, 2.6, 0], 0.06, 0.06, 6, metal);
  m.box(0, 2.55, 0, 1.4, 0.75, 0.08, 0x2b4f86);
  m.box(0, 2.55, 0, 1.5, 0.85, 0.06, 0xf4f1ea);
  // The wrench, on both faces: a handle and an open jaw.
  for (const side of [-1, 1]) {
    const z = side * 0.05;
    m.box(-0.05, 2.55, z, 0.75, 0.12, 0.02, 0xf4f1ea);
    m.box(0.38, 2.63, z, 0.16, 0.08, 0.02, 0xf4f1ea);
    m.box(0.38, 2.47, z, 0.16, 0.08, 0.02, 0xf4f1ea);
    m.box(-0.45, 2.55, z, 0.16, 0.22, 0.02, 0xf4f1ea);
  }
  return m;
}

/** A 70 cm orange traffic cone on its square base, with a reflective white band. */
function trafficCone() {
  const m = new MeshData();
  const orange = 0xf26a1b;
  m.box(0, 0.015, 0, 0.42, 0.03, 0.42, 0x2a2a2a);
  m.cylinder([0, 0.03, 0], [0, 0.32, 0], 0.17, 0.11, 10, orange);
  m.cylinder([0, 0.32, 0], [0, 0.45, 0], 0.11, 0.075, 10, 0xf4f1ea);
  m.cylinder([0, 0.45, 0], [0, 0.7, 0], 0.075, 0.02, 10, orange);
  return m;
}

/** A red, white and blue striped barber pole on a stand. */
function barberPole() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.12, 0], 0.22, 0.2, 8, metal);
  m.cylinder([0, 0.12, 0], [0, 0.45, 0], 0.05, 0.05, 6, metal);
  m.cylinder([0, 0.45, 0], [0, 0.55, 0], 0.16, 0.15, 10, 0xd9d4c8);
  const bands = [0xc8302a, 0xf4f1ea, 0x2f56a6, 0xf4f1ea];
  for (let i = 0; i < 10; i++) {
    const y = 0.55 + i * 0.11;
    m.cylinder([0, y, 0], [0, y + 0.11, 0], 0.12, 0.12, 10, bands[i % 4]);
  }
  m.cylinder([0, 1.65, 0], [0, 1.75, 0], 0.15, 0.16, 10, 0xd9d4c8);
  m.blob(0, 1.84, 0, 0.11, 0.1, 0.11, 0xf4f1ea, 6);
  return m;
}

/** A sidewalk clothing rack with shirts and a sign. */
function clothesRack() {
  const m = new MeshData();
  for (const x of [-0.6, 0.6]) {
    m.box(x, 0.03, 0, 0.08, 0.06, 0.5, metal);
    m.cylinder([x, 0.06, 0], [x, 1.45, 0], 0.025, 0.025, 6, metal);
  }
  m.cylinder([-0.62, 1.45, 0], [0.62, 1.45, 0], 0.022, 0.022, 6, metal);
  const shirts = [0xc0392b, 0x3a6ea5, 0xf2c14e, 0x2e7d5b, 0xd96c8a, 0xebe6da];
  shirts.forEach((c, i) => {
    const x = -0.45 + i * 0.18;
    m.box(x, 1.12, 0, 0.04, 0.6, 0.42, c, [1, 1.25]);
  });
  m.box(0, 1.75, 0, 0.8, 0.32, 0.04, 0xf4f1ea);
  m.box(0, 1.75, -0.025, 0.66, 0.12, 0.01, 0x2b2f36);
  return m;
}

/** One lit signal lamp, to sit just in front of its dark lens. */
export function signalLamp(color: keyof typeof signalLamps) {
  const m = new MeshData();
  const paint = { red: 0xff3b24, yellow: 0xffc43a, green: 0x3dff86 }[color];
  m.polygon(disc(0, signalLamps[color], lensZ - 0.004, 0.11, 10), paint);
  return m;
}

function bench() {
  const m = new MeshData();
  for (const x of [-0.72, 0.72]) {
    m.box(x, 0.22, -0.12, 0.06, 0.44, 0.06, dark);
    m.box(x, 0.22, 0.16, 0.06, 0.44, 0.06, dark);
    m.box(x, 0.45, 0.02, 0.06, 0.05, 0.42, dark);
    m.cylinder([x, 0.45, 0.2], [x, 0.9, 0.3], 0.03, 0.03, 4, dark);
  }
  for (let i = 0; i < 3; i++) m.box(0, 0.49, -0.13 + i * 0.13, 1.7, 0.05, 0.1, wood);
  const back = new MeshData();
  for (let i = 0; i < 2; i++) back.box(0, 0.16 + i * 0.17, 0, 1.7, 0.11, 0.04, wood);
  m.append(back, ...turn('x', 0.22, [0, 0.52, 0.24]));
  return m;
}

function hydrant() {
  const m = new MeshData();
  const red = 0xc9362c;
  m.cylinder([0, 0, 0], [0, 0.08, 0], 0.17, 0.17, 8, red);
  m.cylinder([0, 0.08, 0], [0, 0.6, 0], 0.13, 0.12, 8, red);
  m.cylinder([0, 0.6, 0], [0, 0.66, 0], 0.16, 0.16, 8, red);
  m.cone([0, 0.66, 0], [0, 0.82, 0], 0.13, 8, 0xe9e6dc);
  m.cylinder([0, 0.8, 0], [0, 0.88, 0], 0.035, 0.035, 5, 0xe9e6dc);
  for (const sign of [-1, 1]) m.cylinder([sign * 0.1, 0.45, 0], [sign * 0.22, 0.45, 0], 0.05, 0.05, 6, 0xe9e6dc);
  m.cylinder([0, 0.38, -0.1], [0, 0.38, -0.22], 0.07, 0.07, 6, 0xe9e6dc);
  return m;
}

function mailbox() {
  const m = new MeshData();
  m.box(0, 0.55, 0, 0.1, 1.1, 0.1, { bottom: 0x6d5038, top: 0x8f6a48 });
  m.box(0, 1.1, 0, 0.26, 0.05, 0.4, 0x8f6a48);
  const profile = (z: number): Vec3[] => [
    [-0.13, 1.13, z],
    [-0.13, 1.25, z],
    [-0.09, 1.33, z],
    [0, 1.36, z],
    [0.09, 1.33, z],
    [0.13, 1.25, z],
    [0.13, 1.13, z],
  ];
  m.tube([profile(-0.25), profile(0.25)], (segment) => (segment === -1 ? 0x37506b : 0x4b6b8a));
  m.box(0.15, 1.3, 0.12, 0.02, 0.18, 0.04, 0xd23b2f);
  m.box(0.15, 1.37, 0.07, 0.02, 0.06, 0.12, 0xd23b2f);
  return m;
}

function trashCan() {
  const m = new MeshData();
  const green = 0x3f6b4a;
  m.cylinder([0, 0, 0], [0, 0.92, 0], 0.27, 0.31, 8, green);
  m.cylinder([0, 0.92, 0], [0, 0.98, 0], 0.33, 0.33, 8, shade(green, -0.15));
  m.cone([0, 0.98, 0], [0, 1.12, 0], 0.32, 8, shade(green, 0.08));
  for (const sign of [-1, 1]) m.box(sign * 0.29, 0.75, 0, 0.04, 0.05, 0.12, dark);
  return m;
}

function sailboat() {
  const m = new MeshData();
  // Hull: white topsides, a blue boot stripe at the waterline and red antifouling below.
  const hull = (z: number, w: number, deck: number, keel: number): Vec3[] => {
    const left: Vec3[] = [
      [-w, deck, z],
      [-w * 0.97, 0.12, z],
      [-w * 0.9, -0.03, z],
      [-w * 0.55, keel * 0.7, z],
    ];
    return [...left, [0, keel, z], ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  };
  const stations = [hull(-3.3, 0.04, 1.05, 0.0), hull(-2.4, 0.78, 0.92, -0.32), hull(-0.6, 1.2, 0.82, -0.45), hull(1.6, 1.15, 0.8, -0.4), hull(3.0, 0.85, 0.82, -0.2)];
  m.tube(
    stations,
    (segment, side) => {
      if (segment < 0 || segment > 3) return white;
      if (side === 8) return 0xd9cfb8; // deck
      if (side === 1 || side === 6) return 0x2b5fa8;
      if (side >= 2 && side <= 5) return 0x9c3a2c;
      return white;
    },
    { y0: -0.4, y1: 1.1 },
  );
  // Keel and rudder.
  m.box(0, -0.85, 0.2, 0.12, 0.9, 1.1, 0x9c3a2c, [1, 0.8]);
  m.box(0, -0.4, 2.75, 0.06, 0.6, 0.4, 0x9c3a2c);
  // Cabin with dark ports.
  m.box(0, 1.0, -0.4, 1.5, 0.4, 2.0, white, [0.85, 0.85]);
  for (const sign of [-1, 1])
    for (const z of [-0.9, -0.4, 0.1]) m.box(sign * 0.69, 1.03, z, 0.04, 0.12, 0.3, glass);
  // Mast, boom and sails.
  const mastZ = -0.9;
  m.cylinder([0, 0.85, mastZ], [0, 9.2, mastZ], 0.07, 0.05, 5, 0xc9ced2);
  m.cylinder([0, 1.75, mastZ], [0.55, 1.75, 2.4], 0.05, 0.04, 5, 0xc9ced2);
  const sail = { bottom: 0xe9e4d6, top: 0xfffdf6 };
  twoSided(m, [[0.02, 1.85, mastZ + 0.08], [0.02, 9.0, mastZ + 0.05], [0.55, 1.85, 2.3]], sail, 1.8, 9, [10, 4, 0]);
  twoSided(m, [[0, 8.2, mastZ - 0.08], [0, 1.15, -3.15], [-0.6, 1.3, -1.1]], sail, 1.1, 8.2, [-10, 4, 0]);
  m.cylinder([0, 9.2, mastZ], [0, 9.6, mastZ], 0.015, 0.015, 4, dark);
  return m;
}

function hangar() {
  const m = new MeshData();
  const { W, D, eave, ridge, door, lintel } = hangarSize;
  const walls = 0xece2c8,
    roofRed = 0xb04a3a,
    trimWhite = 0xf6f2ea;
  // Arched roof: a circle through the eaves and the ridge.
  const c = (ridge * ridge - eave * eave - W * W) / (2 * (ridge - eave));
  const R = ridge - c;
  const arc = (r: number, n = 8): ZY[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const x = -W + (2 * W * i) / n;
      return [x, c + Math.sqrt(Math.max(0, r * r - x * x))] as ZY;
    });
  const outer = arc(R),
    inner = arc(R - 0.25).map(([x, y]): ZY => [x * 0.985, y]);
  const ring = (z: number): Vec3[] => [
    ...outer.map(([x, y]): Vec3 => [x, y, z]),
    ...inner
      .slice()
      .reverse()
      .map(([x, y]): Vec3 => [x, y, z]),
  ];
  m.tube([ring(-D - 0.3), ring(D + 0.2)], roofRed, { caps: false, y0: 3, y1: 9 });
  for (const [z, out] of [
    [-D - 0.3, -1],
    [D + 0.2, 1],
  ] as const)
    for (let i = 0; i < outer.length - 1; i++) {
      const quad: Vec3[] = [
        [outer[i][0], outer[i][1], z],
        [outer[i + 1][0], outer[i + 1][1], z],
        [inner[i + 1][0], inner[i + 1][1], z],
        [inner[i][0], inner[i][1], z],
      ];
      m.polygon(orientToward(quad, [0, 6, z + out * 10]), trimWhite);
    }
  // Floor slab.
  m.box(0, 0.025, 0, W * 2 - 0.4, 0.05, D * 2, 0xbab6ad);
  // Side walls with ribs and windows.
  for (const sign of [-1, 1]) {
    m.box(sign * (W - 0.2), eave / 2, 0, 0.3, eave, D * 2, walls);
    for (let i = 0; i <= 8; i++) m.box(sign * (W - 0.03), eave / 2, -D + 0.3 + i * ((D * 2 - 0.6) / 8), 0.08, eave, 0.18, shade(walls, -0.1));
    for (let i = 0; i < 4; i++) m.box(sign * (W - 0.03), 3.0, -D + 3 + i * 6, 0.06, 0.9, 2.2, glass);
  }
  // End walls (two-sided so the inside reads from within): the region under the arch
  // between x0 and x1 and above y0.
  const yAt = (x: number) => c + Math.sqrt(R * R - x * x);
  const gable = (z: number, y0: number, x0: number, x1: number): Vec3[] => {
    const reach = y0 > 0 ? Math.sqrt(R * R - (y0 - c) ** 2) : W;
    const lo = Math.max(x0, -reach),
      hi = Math.min(x1, reach);
    const pts: Vec3[] = [
      [lo, y0, z],
      [hi, y0, z],
    ];
    if (yAt(hi) - y0 > 1e-6) pts.push([hi, yAt(hi), z]);
    for (const [x, y] of outer.slice().reverse()) if (x > lo + 1e-6 && x < hi - 1e-6) pts.push([x, y, z]);
    if (yAt(lo) - y0 > 1e-6) pts.push([lo, yAt(lo), z]);
    return pts;
  };
  const wall = (pts: Vec3[], z: number, out: number) => {
    m.paintedPolygon(orientToward(pts, [0, 4, z + out * 10]), walls, 0, ridge);
    const back = pts.map(([x, y]): Vec3 => [x * 0.99, y, z - out * 0.2]);
    m.paintedPolygon(orientToward(back, [0, 4, z - out * 10]), shade(walls, -0.12), 0, ridge);
  };
  wall(gable(D, 0, -W, W), D, 1);
  wall(gable(-D, lintel, -W, W), -D, -1);
  wall(gable(-D, 0, -W, -door), -D, -1);
  wall(gable(-D, 0, door, W), -D, -1);
  // Red door stripe and a sign board on the lintel.
  m.box(0, lintel + 0.15, -D - 0.08, door * 2, 0.3, 0.12, roofRed);
  m.box(0, lintel + 1.4, -D - 0.08, 7, 1.2, 0.1, trimWhite);
  m.box(0, lintel + 1.4, -D - 0.12, 6.4, 0.5, 0.04, 0x2b5fa8);
  // Sliding door panels stacked at both sides of the opening.
  for (const sign of [-1, 1]) m.box(sign * (door - 1.6), lintel / 2, -D - 0.35, 3.2, lintel - 0.1, 0.12, shade(walls, -0.06));
  return m;
}
type ZY = [number, number];

/** How far below the dock's deck the beacon's pole is driven, m: past the bank and the bed. */
const beaconPoleDepth = 2.5;

/** A seaplane base's beacon pole, from the dock's deck (y = 0): a piling, a ladder's rungs and the beacon's little platform. */
function beaconPole() {
  const m = new MeshData();
  m.cylinder([0, -beaconPoleDepth, 0], [0, 1.2, 0], 0.16, 0.15, 7, 0x5a4a3a);
  m.cylinder([0, 1.2, 0], [0, 5.95, 0], 0.09, 0.07, 7, 0xe9e7df);
  for (let y = 1.5; y < 5.8; y += 0.4) m.box(0, y, 0, 0.36, 0.035, 0.035, 0x9aa0a4);
  m.box(0, 6, 0, 0.6, 0.08, 0.6, 0x9aa0a4);
  return m;
}

function controlTower() {
  const m = new MeshData();
  const cream = 0xe9dfc6;
  m.box(0, 1.6, 0, 6, 3.2, 5, cream);
  m.box(0, 3.25, 0, 6.2, 0.15, 5.2, 0xb04a3a);
  for (let i = 0; i < 3; i++) m.box(-1.8 + i * 1.8, 1.9, -2.52, 1.1, 1.0, 0.06, glass);
  m.box(1.6, 1.0, -2.52, 1.0, 2.0, 0.06, 0x6d5038);
  m.box(0, 7.1, 0.6, 2.6, 7.8, 2.6, cream, [0.9, 0.9]);
  for (let i = 0; i < 3; i++) m.box(0, 5 + i * 2, -0.69, 0.5, 0.7, 0.06, glass);
  const oct = (y: number, r: number) =>
    Array.from({ length: 8 }, (_, i): Vec3 => {
      const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
      return [Math.cos(a) * r, y, 0.6 + Math.sin(a) * r];
    });
  m.tube(
    [oct(10.9, 1.7), oct(11.3, 2.3), oct(11.5, 2.3), oct(13.0, 2.65), oct(13.2, 2.8), oct(13.45, 2.8), oct(13.6, 1.6)],
    (segment) => (segment === 2 ? glass : segment === 3 || segment === 4 ? 0xb04a3a : segment === 1 ? cream : cream),
    { y0: 10.9, y1: 13.6 },
  );
  m.cylinder([0.6, 13.6, 0.6], [0.6, 14.4, 0.6], 0.04, 0.03, 4, dark);
  m.box(0.6, 14.45, 0.6, 0.14, 0.14, 0.14, 0x3fc26a);
  m.box(-0.8, 13.75, 0.2, 0.4, 0.3, 0.4, 0xd8d4cc);
  return m;
}

/**
 * Gardner Lookout: a fire lookout's square cabin on a stone base, its glassed-in room ringed by
 * a catwalk, under a low hipped roof. Front (the door) toward -z.
 */
function lookoutCabin() {
  const m = new MeshData();
  const stone: Paint = { bottom: 0x6e6a62, top: 0x8f897e };
  const wall = 0xe4dcc8;
  const roof = 0x5a3f2c;
  // The stone base, a little wider at the foot, with its door.
  m.box(0, 1.3, 0, 5, 2.6, 5, stone, [0.96, 0.96]);
  m.box(1.2, 1.05, -2.48, 0.9, 2.1, 0.08, 0x4b3524);
  // The catwalk deck, its posts and rail.
  m.box(0, 2.7, 0, 6.4, 0.18, 6.4, 0x7a5638);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) m.cylinder([sx * 3.1, 2.8, sz * 3.1], [sx * 3.1, 3.75, sz * 3.1], 0.05, 0.05, 4, 0x6b4a30);
  for (const s of [-1, 1]) {
    m.box(0, 3.75, s * 3.12, 6.3, 0.07, 0.07, 0x6b4a30);
    m.box(s * 3.12, 3.75, 0, 0.07, 0.07, 6.3, 0x6b4a30);
  }
  // The room: a band of windows all round between corner posts, under the eaves.
  m.box(0, 3.15, 0, 4.8, 0.7, 4.8, wall);
  m.box(0, 4.15, 0, 4.7, 1.3, 4.7, glass);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 2.33, 4.15, sz * 2.33, 0.16, 1.3, 0.16, wall);
  for (const k of [-1, 0, 1]) {
    m.box(k * 0.78, 4.15, -2.36, 0.08, 1.3, 0.05, wall);
    m.box(k * 0.78, 4.15, 2.36, 0.08, 1.3, 0.05, wall);
    m.box(-2.36, 4.15, k * 0.78, 0.05, 1.3, 0.08, wall);
    m.box(2.36, 4.15, k * 0.78, 0.05, 1.3, 0.08, wall);
  }
  m.box(0, 4.88, 0, 4.9, 0.16, 4.9, wall);
  // The low hipped roof with its overhang, and the lightning rod on top.
  m.box(0, 5.3, 0, 5.9, 0.7, 5.9, roof, [0.18, 0.18]);
  m.cylinder([0, 5.6, 0], [0, 6.6, 0], 0.03, 0.02, 4, dark);
  return m;
}

/** One plank of a launch ramp: 3.2 m wide, 1 m deep, with a strip of turf-colored grip. */
function launchPlank() {
  const m = new MeshData();
  m.box(0, 0.07, 0, 3.2, 0.14, 1.0, wood);
  m.box(0, 0.145, 0, 2.6, 0.01, 0.8, 0x5d7a3f);
  return m;
}

function windsock() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.3, 0], 0.25, 0.2, 6, 0xd8d4cc);
  m.cylinder([0, 0.3, 0], [0, 5.2, 0], 0.06, 0.045, 6, 0xd8d4cc);
  m.cylinder([0, 4.95, -0.05], [0, 4.95, 0.42], 0.03, 0.03, 4, 0xd8d4cc);
  const bands = 5;
  const rings = Array.from({ length: bands + 1 }, (_, k) => {
    const z = 0.42 + k * 0.5;
    const r = 0.42 - k * 0.045;
    const y = 4.95 - k * k * 0.018;
    return Array.from({ length: 8 }, (_, i): Vec3 => {
      const a = (Math.PI * 2 * i) / 8;
      return [Math.cos(a) * r, y + Math.sin(a) * r, z];
    });
  });
  m.tube(rings, (segment) => (segment === -1 ? 0x5c3418 : segment === bands ? 0xf07a28 : segment % 2 ? white : 0xf07a28), {
    y0: 4.2,
    y1: 5.4,
  });
  return m;
}

function raceGate(paint: Color) {
  const m = new MeshData();
  const { span, rise, r } = gateArch;
  const n = 14;
  const rings: Vec3[][] = [];
  for (let k = 0; k <= n; k++) {
    const t = (Math.PI * k) / n;
    const cx = -span * Math.cos(t),
      cy = rise * Math.sin(t);
    // Tangent of the half-ellipse; the ring lies across it.
    const tx = span * Math.sin(t),
      ty = rise * Math.cos(t);
    const tl = Math.hypot(tx, ty);
    const nx = -ty / tl,
      ny = tx / tl;
    rings.push(
      Array.from({ length: 8 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / 8;
        return [cx + nx * Math.cos(a) * r, cy + ny * Math.cos(a) * r, Math.sin(a) * r];
      }),
    );
  }
  m.tube(rings, (segment) => (segment < 0 || segment >= n ? paint : segment % 2 ? white : paint), { y0: 0, y1: 6 });
  // Ballast blocks at the feet.
  for (const sign of [-1, 1]) m.box(sign * span, 0.2, 0, 1.3, 0.4, 1.3, 0x3a3d40);
  // Checkered banner hanging under the top.
  const cols = 8,
    rows = 2,
    bw = 6.4,
    bh = 0.9,
    by = 4.15;
  m.box(0, by, 0, bw, bh, 0.06, dark);
  for (const side of [-1, 1])
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        if ((i + j) % 2) continue;
        const x0 = -bw / 2 + (i * bw) / cols,
          y0 = by - bh / 2 + (j * bh) / rows;
        const z = side * 0.035;
        const quad: Vec3[] = [
          [x0, y0, z],
          [x0 + bw / cols, y0, z],
          [x0 + bw / cols, y0 + bh / rows, z],
          [x0, y0 + bh / rows, z],
        ];
        m.polygon(orientToward(quad, [0, by, side * 10]), white);
      }
  for (const sign of [-1, 1]) m.cylinder([sign * bw * 0.45, by + bh / 2, 0], [sign * bw * 0.45, rise - 0.3, 0], 0.02, 0.02, 4, dark);
  return m;
}

function fuelPump(variant: number) {
  const m = new MeshData();
  const color = variant % 2 ? 0x2f6fb3 : 0xc9362c;
  m.box(0, 0.075, 0, 1.6, 0.15, 0.9, 0xb7b3aa);
  m.box(0, 0.95, 0, 0.7, 1.6, 0.45, color);
  m.box(0, 1.8, 0, 0.76, 0.1, 0.5, shade(color, -0.2));
  m.box(0, 1.35, -0.23, 0.5, 0.4, 0.03, white);
  m.box(0, 1.4, -0.25, 0.36, 0.14, 0.02, 0x1f3a2a);
  m.box(0, 1.4, -0.255, 0.3, 0.08, 0.02, 0x7fe08a);
  m.box(0.37, 1.05, -0.05, 0.06, 0.24, 0.14, dark);
  m.cylinder([0.38, 1.0, -0.05], [0.5, 0.35, -0.12], 0.025, 0.025, 4, dark);
  m.cylinder([0.5, 0.35, -0.12], [0.42, 0.95, -0.12], 0.025, 0.025, 4, dark);
  for (const sign of [-1, 1]) m.cylinder([sign * 0.7, 0.15, -0.38], [sign * 0.7, 1.0, -0.38], 0.06, 0.06, 6, 0xf2c14e);
  return m;
}

function picnicTable() {
  const m = new MeshData();
  const plank = mix(wood, 0x8a5f38, 0.3);
  for (let i = 0; i < 4; i++) m.box(0, 0.76, -0.33 + i * 0.22, 1.9, 0.05, 0.2, wood);
  for (const sign of [-1, 1]) {
    m.box(0, 0.45, sign * 0.72, 1.9, 0.05, 0.26, wood);
    for (const x of [-0.7, 0.7]) {
      m.cylinder([x, 0, sign * 0.62], [x, 0.74, sign * 0.08], 0.04, 0.04, 4, plank);
      m.box(x, 0.4, sign * 0.5, 0.07, 0.06, 0.6, plank);
    }
  }
  for (const x of [-0.7, 0.7]) m.box(x, 0.72, 0, 0.07, 0.05, 0.85, plank);
  return m;
}

/**
 * A prop with its base at the origin and its front toward -z. `variant` picks between
 * looks where a prop has several (fuel pump color); `paint` recolors the race gate.
 */
export function propModel(kind: PropKind, variant = 0, paint?: Color): MeshData {
  if (isMilitary(kind)) return militaryModel(kind);
  if (isStable(kind)) return stableModel(kind);
  if (isMesozoic(kind)) return mesozoicModel(kind);
  switch (kind) {
    case 'streetlight':
      return streetlight();
    case 'trafficSignal':
      return trafficSignal();
    case 'barberPole':
      return barberPole();
    case 'garageSign':
      return garageSign();
    case 'reef':
      return reef(variant);
    case 'kelp':
      return kelp(variant);
    case 'wreck':
      return wreck();
    case 'clothesRack':
      return clothesRack();
    case 'stopSign':
      return stopSign();
    case 'bench':
      return bench();
    case 'hydrant':
      return hydrant();
    case 'mailbox':
      return mailbox();
    case 'trashCan':
      return trashCan();
    case 'sailboat':
      return sailboat();
    case 'hangar':
      return hangar();
    case 'controlTower':
      return controlTower();
    case 'windsock':
      return windsock();
    case 'beaconPole':
      return beaconPole();
    case 'raceGate':
      return raceGate(paint ?? 0xe8452c);
    case 'fuelPump':
      return fuelPump(variant);
    case 'picnicTable':
      return picnicTable();
    case 'lookout':
      return lookoutCabin();
    case 'launchPlank':
      return launchPlank();
    case 'cone':
      return trafficCone();
  }
}

const isMilitary = (kind: PropKind): kind is MilitaryKind => (militaryKinds as readonly string[]).includes(kind);
const isStable = (kind: PropKind): kind is StableKind => (stableKinds as readonly string[]).includes(kind);
const isMesozoic = (kind: PropKind): kind is MesozoicKind => (mesozoicKinds as readonly string[]).includes(kind);

const hangarSize = { W: 17.2, D: 12, eave: 4.5, ridge: 9, door: 15, lintel: 5.2 };

/** The race gate's arch: a half-ellipse `span` out to each side and `rise` up, a tube of radius 0.5. */
const gateArch = { span: 6, rise: 5.6, r: 0.5 };

/** Props that lie in or under the bay, on its floor. */
const underwater = new Set<PropKind>(['reef', 'kelp', 'wreck', 'sailboat']);

/**
 * The height prop `kind` stands at, at (x, z): the ground from above, except that what lies in
 * or under the bay sits on its floor, under any bridge deck and under the winter ice
 * (specs/48-seasons.md#ice), never on top of them.
 */
export function propGround(world: { waterLevel: number; ground(x: number, z: number, fromY: number): { y: number } }, kind: PropKind, x: number, z: number) {
  return world.ground(x, z, underwater.has(kind) ? world.waterLevel - 1 : 1e4).y;
}

/**
 * The solid parts of a prop, as upright circles and boxes in the model's frame (same
 * orientation as `propModel`). Anything under about 0.2 m (curbs, feet, slabs) is left out:
 * you step and drive over it. Things in or under the bay (reefs, kelp, the wreck and the
 * moored sailboats) have none.
 */
export function propColliders(kind: PropKind): Collider[] {
  if (isMilitary(kind)) return militaryColliders(kind);
  if (isStable(kind)) return stableColliders(kind);
  if (isMesozoic(kind)) return mesozoicColliders(kind);
  switch (kind) {
    case 'streetlight':
      return [{ x: 0, z: 0, radius: 0.2, height: 6 }];
    case 'stopSign':
      return [{ x: 0, z: 0, radius: 0.08, height: 2.9 }];
    case 'trafficSignal':
      return [{ x: 0, z: 0, radius: 0.15, height: 4.2 }];
    case 'barberPole':
      return [{ x: 0, z: 0, radius: 0.17, height: 1.95 }];
    case 'clothesRack':
      return [boxCollider(0, 0, 1.32, 0.55, 1.95)];
    case 'garageSign':
      return [{ x: 0, z: 0, radius: 0.1, height: 3.0 }];
    case 'bench':
      return [boxCollider(0, 0.08, 1.76, 0.56, 0.95)];
    case 'hydrant':
      return [{ x: 0, z: 0, radius: 0.2, height: 0.9 }];
    case 'mailbox':
      return [boxCollider(0, 0, 0.3, 0.52, 1.4)];
    case 'trashCan':
      return [{ x: 0, z: 0, radius: 0.33, height: 1.12 }];
    case 'fuelPump':
      return [boxCollider(0.09, 0, 0.94, 0.5, 1.85), ...[-1, 1].map((s) => ({ x: s * 0.7, z: -0.38, radius: 0.07, height: 1.0 }))];
    case 'picnicTable':
      return [boxCollider(0, 0, 1.9, 1.72, 0.8)];
    case 'beaconPole':
      return [{ x: 0, z: 0, radius: 0.16, height: 6.1, bottom: -beaconPoleDepth }];
    case 'windsock':
      // The pole, and the sock streaming out at the top.
      return [{ x: 0, z: 0, radius: 0.25, height: 5.3 }, boxCollider(0, 1.67, 0.86, 2.54, 5.4, 0, 4.2)];
    case 'lookout':
      // The stone base and the room above; the catwalk's overhang is out of reach overhead.
      return [boxCollider(0, 0, 5, 5, 6)];
    case 'launchPlank':
      return [];
    case 'cone':
      return [{ x: 0, z: 0, radius: 0.2, height: 0.7 }];
    case 'controlTower':
      return [
        boxCollider(0, 0, 6.2, 5.2, 3.35),
        boxCollider(0, 0.6, 2.6, 2.6, 11, 0, 3.2),
        { x: 0, z: 0.6, radius: 2.8, height: 13.6, bottom: 10.9 },
      ];
    case 'hangar': {
      const { W, D, eave, ridge, door, lintel } = hangarSize;
      const side = (W - door) / 2;
      return [
        // Side walls (with their ribs), the back wall, the stubs of front wall either side of
        // the door, the sliding door panels and the wall over the door.
        ...[-1, 1].map((s) => boxCollider(s * (W - 0.2), -0.05, 0.42, D * 2 + 0.5, eave)),
        // The arched roof comes down low near the side walls.
        ...[-1, 1].map((s) => boxCollider(s * (W - 1.9), -0.05, 3.8, D * 2 + 0.5, 6.4, 0, eave)),
        boxCollider(0, D, W * 2, 0.45, ridge),
        ...[-1, 1].map((s) => boxCollider(s * (door + side - 0.1), -D - 0.05, side * 2 + 0.2, 0.5, 7)),
        ...[-1, 1].map((s) => boxCollider(s * (door - 1.6), -D - 0.35, 3.2, 0.14, lintel)),
        boxCollider(0, -D - 0.05, door * 2, 0.5, ridge, 0, lintel),
      ];
    }
    case 'raceGate': {
      const { span, rise, r } = gateArch;
      const arch: Collider[] = Array.from({ length: 33 }, (_, k) => {
        const t = (Math.PI * k) / 32;
        const y = rise * Math.sin(t);
        return { x: -span * Math.cos(t), z: 0, radius: r + 0.03, height: y + r + 0.05, bottom: Math.max(0, y - r - 0.3) };
      });
      return [...arch, ...[-1, 1].map((s) => boxCollider(s * span, 0, 1.3, 1.3, 0.4)), boxCollider(0, 0, 6.4, 0.1, 4.6, 0, 3.7)];
    }
    case 'reef':
    case 'kelp':
    case 'wreck':
    case 'sailboat':
      return [];
  }
}
