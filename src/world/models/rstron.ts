// The RS Tron ([spec 51](../../../specs/51-rs-tron.md)), after the Audi RS Q e-tron rally-raid car's
// five-view sheet (docs/vehicle-references/audi-rs-q-e-tron-exterior.png): a low wide wedge on big
// knobby tires in open arches, a pinched cabin, a long roof scoop sloping down to the tail with a red
// fin along its spine, exposed wishbones and red coil-overs, and an angular camouflage livery. The
// cockpit follows its own reference (audi-rs-q-e-tron-cockpit.png), simplified: roll cage, a small
// wheel with colored buttons, the dash's screens, the tall lever between the bucket seats.
// Model frame as for every car (src/gameplay/vehicles.ts): facing -z, the origin on the ground
// under the center of gravity.
import { MeshData, decalLayer, orientToward, shade, turn, type Color, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { Pane } from '../../gameplay/damage';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { glass, wheelRoom } from './vehicles';

const black = 0x1c1d20;
const under = 0x26272a;
const red = 0xd8301f;
const rubber = 0x232427;
const cage = 0x74787d;
const trimDark = 0x2e3033;
const led = 0xf4f7ff;
const tailRed = 0xe0221c;
/** The cockpit's screens, lit (the test finds them by this color). */
const screen = 0x3f7fd8;

/**
 * The body's cross-sections, nose to tail: z, then seven points up the right side (x, y), from the
 * bottom's edge to the edge of the top (the hood, roof or scoop): P0 the floor's edge, P1 the sill,
 * P2 the door's widest point (or, over a wheel, the top of the tub's wall), P3 the belt (or the
 * fender's lower lip), P4 the shoulder, P5 the greenhouse's foot and P6 the roof's or scoop's edge.
 * Over each wheel the section is a T: a narrow tub under a fender as wide as the tires, so the
 * arch stays open; between them the doors come out to the sills.
 */
type Section = [number, [number, number][]];
export const sections: Section[] = [
  [-2.38, [[0.35, 0.84], [0.6, 0.84], [0.72, 0.88], [0.78, 0.95], [0.74, 1.0], [0.5, 1.0], [0.2, 1.0]]],
  [-2.24, [[0.45, 0.3], [0.8, 0.3], [0.92, 0.7], [1.0, 0.98], [0.98, 1.1], [0.7, 1.1], [0.3, 1.07]]],
  [-2.1, [[0.45, 0.3], [0.55, 0.4], [0.62, 1.04], [1.13, 1.06], [1.14, 1.18], [0.85, 1.18], [0.35, 1.12]]],
  [-1.6, [[0.42, 0.33], [0.5, 0.42], [0.6, 1.06], [1.14, 1.09], [1.15, 1.23], [0.88, 1.24], [0.35, 1.17]]],
  [-1.12, [[0.45, 0.33], [0.55, 0.4], [0.62, 1.06], [1.13, 1.12], [1.14, 1.25], [0.92, 1.29], [0.62, 1.29]]],
  [-1.02, [[0.5, 0.33], [0.98, 0.41], [1.05, 0.8], [1.03, 1.24], [0.97, 1.33], [0.9, 1.34], [0.62, 1.34]]],
  [-0.36, [[0.5, 0.33], [0.98, 0.41], [1.06, 0.8], [1.04, 1.25], [0.97, 1.34], [0.8, 1.38], [0.55, 1.68]]],
  [-0.13, [[0.5, 0.33], [0.98, 0.41], [1.06, 0.8], [1.04, 1.25], [0.97, 1.34], [0.8, 1.38], [0.55, 1.68]]],
  [-0.02, [[0.5, 0.33], [0.98, 0.41], [1.06, 0.8], [1.04, 1.25], [0.97, 1.34], [0.72, 1.4], [0.44, 1.91]]],
  [0.3, [[0.5, 0.34], [0.98, 0.41], [1.06, 0.8], [1.05, 1.25], [0.98, 1.34], [0.7, 1.4], [0.42, 1.91]]],
  [0.95, [[0.5, 0.36], [0.98, 0.42], [1.05, 0.8], [1.05, 1.24], [1.0, 1.3], [0.7, 1.38], [0.42, 1.76]]],
  [1.05, [[0.45, 0.38], [0.55, 0.45], [0.62, 1.06], [1.13, 1.11], [1.14, 1.27], [0.72, 1.38], [0.42, 1.71]]],
  [1.5, [[0.45, 0.38], [0.55, 0.45], [0.62, 1.06], [1.14, 1.11], [1.15, 1.28], [0.8, 1.33], [0.42, 1.51]]],
  [1.97, [[0.45, 0.38], [0.55, 0.45], [0.62, 1.06], [1.13, 1.12], [1.14, 1.28], [0.95, 1.29], [0.42, 1.33]]],
  [2.04, [[0.5, 0.3], [0.95, 0.3], [1.08, 0.62], [1.12, 1.0], [1.12, 1.24], [0.95, 1.27], [0.42, 1.31]]],
  [2.12, [[0.45, 0.95], [0.85, 0.95], [1.0, 1.0], [1.06, 1.1], [1.06, 1.22], [0.92, 1.26], [0.42, 1.28]]],
];
/** Where the windshield and side glass run, and where the scoop's intake faces forward. */
const windshield = [-1.12, -0.36],
  sideGlass = [-1.02, -0.13],
  intake = [-0.13, -0.02];
/** The z spans whose sections are T-shaped, over the wheels. */
const arches = [
  [-2.1, -1.12],
  [1.05, 1.97],
];

/** One ring of the shell: up the right side, then back down the left. */
function ring([z, right]: Section): Vec3[] {
  const side = right.map(([x, y]): Vec3 => [x, y, z]);
  return [...side, ...side.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
}

/** A deterministic camouflage block for a face: mostly the paint, some darker, some lighter. */
function camo(paint: Color, segment: number, side: number): Color {
  const k = (segment * 7 + (side < 7 ? side : 12 - side) * 5 + (side < 7 ? 0 : 3)) % 6;
  return k === 0 ? shade(paint, -0.38) : k === 3 ? shade(paint, 0.22) : paint;
}

/** A flat quad on the plane through a, b, c, d (as given), proud of it by `lift` toward `out`. */
function decal(m: MeshData, points: Vec3[], color: Color, out: Vec3, lift = 0.006) {
  const l = Math.hypot(...out);
  const n: Vec3 = [out[0] / l, out[1] / l, out[2] / l];
  const p = points.map(([x, y, z]): Vec3 => [x + n[0] * lift, y + n[1] * lift, z + n[2] * lift]);
  const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length, s[2] + q[2] / p.length], [0, 0, 0] as Vec3);
  m.polygon(orientToward(p, [c[0] + n[0], c[1] + n[1], c[2] + n[2]]), color, decalLayer(lift));
}

/** A tire as chunky as a desert racer's: staggered tread blocks, on a red ten-spoke rim. */
export function rstronWheel(radius: number, width: number) {
  const m = new MeshData();
  const w = width / 2;
  // 24 sides, a vertex straight down at the full radius; blocks stand out on alternate facets, staggered
  // between the tread's halves and its shoulders.
  const sides = 24;
  const ring = (x: number, r: (i: number) => number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides;
      return [x, Math.sin(a) * r(i), Math.cos(a) * r(i)];
    });
  const even = (i: number) => i % 2 === 0;
  m.tube(
    [
      ring(-w, () => radius * 0.8),
      ring(-w * 0.8, (i) => radius * (even(i) ? 0.93 : 0.97)),
      ring(-w * 0.35, (i) => radius * (even(i) ? 1 : 0.95)),
      ring(w * 0.35, (i) => radius * (even(i) ? 0.95 : 1)),
      ring(w * 0.8, (i) => radius * (even(i) ? 0.97 : 0.93)),
      ring(w, () => radius * 0.8),
    ],
    rubber,
  );
  // The rim: a dark dish, a red lip and ten red spokes on each face, and the hub.
  m.cylinder([-w - 0.006, 0, 0], [w + 0.006, 0, 0], radius * 0.66, radius * 0.66, 12, shade(red, -0.45));
  for (const sx of [-1, 1]) {
    const x = sx * (w + 0.012);
    const at = (a: number, r: number, across = 0): Vec3 => [x, (Math.sin(a) * r + Math.cos(a) * across) * radius, (Math.cos(a) * r - Math.sin(a) * across) * radius];
    const out: Vec3 = [sx * 10, 0, 0];
    for (let i = 0; i < 12; i++) {
      const a0 = (Math.PI * 2 * i) / 12,
        a1 = (Math.PI * 2 * (i + 1)) / 12;
      m.polygon(orientToward([at(a0, 0.58), at(a1, 0.58), at(a1, 0.66), at(a0, 0.66)], out), red);
    }
    for (let k = 0; k < 10; k++) {
      const a = ((k + 0.5) * Math.PI * 2) / 10;
      m.polygon(orientToward([at(a, 0.16, -0.045), at(a, 0.58, -0.035), at(a, 0.58, 0.035), at(a, 0.16, 0.045)], out), red);
    }
  }
  m.cylinder([-w - 0.02, 0, 0], [w + 0.02, 0, 0], radius * 0.16, radius * 0.16, 8, shade(red, -0.2));
  return m;
}

/**
 * Where the cockpit's parts are, for the driver at `spec.eye`: the steering wheel's hub and each
 * screen's middle (the driver's display, the center screen, and the two navigation screens).
 */
export function rstronCockpit(spec: CarSpec) {
  const [ex, ey, ez] = spec.eye;
  const wheel: Vec3 = [ex, ey - 0.28, ez - 0.46];
  // Low on the dash, so the road shows over them.
  const screens: Vec3[] = [
    [ex, 1.27, -0.9],
    [0, 1.15, -0.849],
    [-0.135, 1.27, -0.938],
    [-0.005, 1.27, -0.938],
  ];
  return { wheel, screens, screenColor: screen };
}

/** Roll cage, dash, wheel, screens, lever, seats and the co-driver's plates. */
function cockpit(m: MeshData, spec: CarSpec) {
  const [ex] = spec.eye;
  const { wheel: hub, screens } = rstronCockpit(spec);
  const tube = (a: Vec3, b: Vec3, r = 0.024) => m.cylinder(a, b, r, r, 5, cage);
  // The cage: A-pillar tubes, the roof rails and front hoop, the main hoop behind the seats and its brace.
  for (const s of [-1, 1]) {
    tube([s * 0.82, 1.27, -1.05], [s * 0.5, 1.63, -0.4]);
    tube([s * 0.5, 1.63, -0.4], [s * 0.5, 1.63, -0.05]);
    tube([s * 0.85, 0.5, -0.05], [s * 0.5, 1.63, -0.05]);
  }
  tube([-0.5, 1.63, -0.05], [0.5, 1.63, -0.05]);
  tube([-0.5, 1.63, -0.4], [0.5, 1.63, -0.4]);
  tube([-0.5, 1.63, -0.02], [0.82, 0.55, -0.02]);
  // The dash, low under the windshield.
  m.box(0, 1.13, -0.98, 1.7, 0.16, 0.24, trimDark);
  // The driver's display on the dash behind the wheel, and the twin navigation screens up by the glass.
  const panel = (x: number, y: number, z: number, w: number, h: number, frame: [number, number, number]) => {
    m.box(x, y, z - frame[2] / 2 - 0.002, frame[0], frame[1], frame[2], black);
    m.polygon(
      [
        [x - w / 2, y - h / 2, z],
        [x + w / 2, y - h / 2, z],
        [x + w / 2, y + h / 2, z],
        [x - w / 2, y + h / 2, z],
      ],
      screen,
    );
  };
  panel(screens[0][0], screens[0][1], screens[0][2], 0.2, 0.08, [0.23, 0.11, 0.05]);
  m.box(-0.07, 1.27, -0.965, 0.25, 0.09, 0.05, black);
  for (const s of screens.slice(2)) m.polygon([[s[0] - 0.05, s[1] - 0.03, s[2]], [s[0] + 0.05, s[1] - 0.03, s[2]], [s[0] + 0.05, s[1] + 0.03, s[2]], [s[0] - 0.05, s[1] + 0.03, s[2]]], screen);
  // The center console from the floor up, its big screen with colored bars, and the keypad under it.
  m.box(0, 0.86, -0.92, 0.34, 0.72, 0.14, black);
  const c = screens[1];
  m.polygon([[c[0] - 0.12, c[1] - 0.07, c[2]], [c[0] + 0.12, c[1] - 0.07, c[2]], [c[0] + 0.12, c[1] + 0.07, c[2]], [c[0] - 0.12, c[1] + 0.07, c[2]]], screen);
  for (const [y, color] of [
    [0.03, 0xb24fd6],
    [-0.03, 0xf0d23a],
  ] as const)
    m.polygon([[c[0] - 0.1, c[1] + y - 0.018, c[2] + 0.002], [c[0] + 0.1, c[1] + y - 0.018, c[2] + 0.002], [c[0] + 0.1, c[1] + y + 0.018, c[2] + 0.002], [c[0] - 0.1, c[1] + y + 0.018, c[2] + 0.002]], color, 1);
  m.polygon([[-0.08, 0.8, -0.849], [0.08, 0.8, -0.849], [0.08, 0.95, -0.849], [-0.08, 0.95, -0.849]], 0xc9b48a);
  // The tall lever between the seats.
  m.cylinder([0, 0.5, -0.55], [0, 1.1, -0.62], 0.02, 0.02, 5, black);
  m.box(0, 1.12, -0.625, 0.05, 0.06, 0.05, 0xb79a5a);
  // The steering wheel, facing the driver then tilted back, with its colored button pods.
  const wheel = new MeshData();
  const R = 0.16,
    t = 0.016;
  const rim: Vec3[] = Array.from({ length: 9 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 8;
    return [Math.cos(a) * R, Math.sin(a) * R, 0];
  });
  for (let i = 0; i < 8; i++) wheel.cylinder(rim[i], rim[i + 1], t, t, 4, black);
  wheel.box(0, -0.01, 0.01, R * 2, 0.04, 0.02, black);
  wheel.cylinder([0, 0, 0.025], [0, 0, -0.03], 0.05, 0.05, 6, black);
  for (const [x, color] of [
    [-0.1, 0x2bc6d9],
    [0.1, 0xb24fd6],
  ] as const)
    wheel.box(x, -0.01, 0.024, 0.035, 0.03, 0.01, color);
  wheel.cylinder([0, 0, -0.03], [0, -0.05, -0.22], 0.025, 0.025, 5, black);
  m.append(wheel, ...turn('x', -0.45, hub));
  // The bucket seats, black, the co-driver's with its red harness in view.
  for (const s of [-1, 1]) {
    const x = s * Math.abs(ex);
    m.box(x, 0.63, -0.15, 0.5, 0.16, 0.5, black);
    m.box(x, 1.05, 0.12, 0.52, 0.8, 0.14, black, [0.86, 1]);
    for (const dx of [-0.09, 0.09]) m.polygon([[x + dx - 0.03, 0.78, 0.048], [x + dx + 0.03, 0.78, 0.048], [x + dx + 0.03, 1.36, 0.048], [x + dx - 0.03, 1.36, 0.048]], red);
  }
  // The co-driver's two instrument plates on the right of the dash.
  for (const x of [0.33, 0.62]) m.box(x, 1.2, -0.84, 0.22, 0.3, 0.03, 0x232528);
}

/** Two wishbones and a red coil-over at the wheel centered at (x, 0.47, z). */
function corner(m: MeshData, x: number, z: number, wy: number) {
  const s = Math.sign(x),
    out = Math.abs(x) - 0.2;
  const arm = (a: Vec3, b: Vec3) => m.cylinder(a, b, 0.025, 0.025, 4, black);
  arm([s * 0.44, wy - 0.06, z - 0.26], [s * out, wy - 0.17, z]);
  arm([s * 0.44, wy - 0.06, z + 0.26], [s * out, wy - 0.17, z]);
  arm([s * 0.56, wy + 0.36, z], [s * out, wy + 0.2, z]);
  m.cylinder([s * (out - 0.04), wy - 0.1, z + 0.1], [s * 0.56, wy + 0.5, z + 0.05], 0.055, 0.05, 6, red);
}

export function rstronModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = sections[0][0],
    back = sections[sections.length - 1][0];
  const zs = sections.map(([z]) => z);
  const within = ([a, b]: number[], z0: number, z1: number) => z0 >= a - 1e-6 && z1 <= b + 1e-6;

  // The shell: one tube nose to tail. Its faces: 0–5 up the right side (P0→P1 … P5→P6), 6 the top,
  // 7–12 down the left (P6→P5 … P1→P0), 13 the floor.
  const shell = new MeshData();
  shell.tube(sections.map(ring), (segment, side) => {
    if (segment < 0 || segment >= sections.length - 1) {
      // The caps: the nose's top edge in paint, the tail panel black under its light bar.
      return segment < 0 ? paint : black;
    }
    const z0 = zs[segment],
      z1 = zs[segment + 1];
    // A face on the left mirrors the right's 12 − side (13, the floor, has no twin).
    const mirror = side > 6 ? 12 - side : side;
    if (side === 13) return under;
    // The sloping face of the nose under the hood is the grille, black; so is the tail's diffuser.
    if (segment === 0 && mirror <= 2) return black;
    if (segment === sections.length - 2 && mirror <= 2) return black;
    // Over the wheels: the tub's walls and the fenders' undersides are black.
    const arch = arches.some((a) => within(a, z0, z1));
    if (arch && mirror <= 2) return under;
    if (mirror === 0) return under;
    // Behind the glass (drawn over it below): its black frame.
    if (side === 6 && within(windshield, z0, z1)) return black;
    if (mirror === 5 && within(sideGlass, z0, z1)) return black;
    // The scoop's intake faces forward, black; the roof is black too.
    if (side === 6 && within(intake, z0, z1)) return black;
    if (side === 6 && z0 >= windshield[1] - 1e-6 && z1 <= intake[0] + 1e-6) return black;
    // The doors' fronts and the fenders' lips are black blades.
    if (mirror === 1 && (z0 === -1.12 || z1 === 2.04)) return black;
    if (mirror === 3 && arch) return black;
    return camo(paint, segment, side);
  });
  const body = new MeshData().append(shell);

  // The glass, just proud of the shell's faces it covers, each pane its own run of vertices so it
  // can break (specs/14-car-damage.md#broken-glass): the windshield, then the side windows.
  const rings = sections.map(ring);
  const segments = (span: number[]) => zs.slice(0, -1).flatMap((z0, i) => (within(span, z0, zs[i + 1]) ? [i] : []));
  const panes: Pane[] = [];
  const pane = (kind: Pane['kind'], span: number[], side: number) => {
    const start = body.vertexCount;
    for (const i of segments(span)) {
      const a = rings[i],
        b = rings[i + 1],
        n = (side + 1) % a.length;
      // Wound to face outward (the tube's own winding faces the other way round here).
      const quad = [a[n], b[n], b[side], a[side]];
      // Out along the face's normal (Newell's).
      let nx = 0,
        ny = 0,
        nz = 0;
      quad.forEach((p, k) => {
        const q = quad[(k + 1) % 4];
        nx += (p[1] - q[1]) * (p[2] + q[2]);
        ny += (p[2] - q[2]) * (p[0] + q[0]);
        nz += (p[0] - q[0]) * (p[1] + q[1]);
      });
      const l = Math.hypot(nx, ny, nz) || 1;
      body.paintedPolygon(
        quad.map(([x, y, z]): Vec3 => [x + (nx / l) * 0.004, y + (ny / l) * 0.004, z + (nz / l) * 0.004]),
        glass,
        1.2,
        1.7,
      );
    }
    for (let v = start; v < body.vertexCount; v++) body.colors[v * 4 + 3] = 255 - decalLayer(0.004);
    panes.push({ start, end: body.vertexCount, kind });
  };
  pane('windshield', windshield, 6);
  pane('window', sideGlass, 5);
  pane('window', sideGlass, 7);

  // The red fin along the scoop's spine, standing just proud of it at the roof and sinking to the tail.
  const fin: [number, number][] = [
    [-0.04, 1.9],
    [0.12, 1.95],
    [0.5, 1.94],
    [1.0, 1.75],
    [1.5, 1.53],
    [1.9, 1.36],
    [2.1, 1.3],
  ];
  const scoopTop = (z: number) => {
    for (let i = 0; i + 1 < sections.length; i++) {
      const [za, a] = sections[i],
        [zb, b] = sections[i + 1];
      if (z >= za && z <= zb) return a[6][1] + ((b[6][1] - a[6][1]) * (z - za)) / (zb - za);
    }
    return 1.3;
  };
  for (let i = 0; i + 1 < fin.length; i++) {
    const [za, ya] = fin[i],
      [zb, yb] = fin[i + 1];
    const ba = scoopTop(za) - 0.03,
      bb = scoopTop(zb) - 0.03;
    for (const s of [-1, 1]) {
      const x = s * 0.018;
      body.polygon(orientToward([[x, ba, za], [x, bb, zb], [x, yb, zb], [x, ya, za]], [s * 5, (ya + yb) / 2, (za + zb) / 2]), red);
    }
    body.polygon(orientToward([[-0.018, ya, za], [0.018, ya, za], [0.018, yb, zb], [-0.018, yb, zb]], [0, 5, (za + zb) / 2]), red);
  }

  // The roof's light pod at the top of the windshield: red, with dark lenses facing forward.
  body.box(0, 1.71, -0.36, 0.84, 0.1, 0.22, red);
  for (const x of [-0.2, 0.2]) body.polygon(orientToward([[x - 0.17, 1.675, -0.472], [x + 0.17, 1.675, -0.472], [x + 0.17, 1.745, -0.472], [x - 0.17, 1.745, -0.472]], [x, 1.71, -5]), 0x4a1512, 1);

  // The face, on the sloping panel under the nose: a red frame round the black grille, two square
  // fog lamps at its ends, and slim LED strips over it at the corners.
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const [, n0] = sections[0],
    [z1, n1] = sections[1];
  const slope = (x: number, y: number): Vec3 => [x, y, nose + ((n0[0][1] - y) / (n0[0][1] - n1[0][1])) * (z1 - nose)];
  const faceOut: Vec3 = [0, -(z1 - nose), -(n0[0][1] - n1[0][1])];
  const onFace = (m: MeshData, x0: number, x1: number, y0: number, y1: number, color: Color, lift = 0.006) =>
    decal(m, [slope(x0, y0), slope(x1, y0), slope(x1, y1), slope(x0, y1)], color, faceOut, lift);
  for (const [x0, x1, y0, y1] of [
    [-0.62, 0.62, 0.38, 0.43],
    [-0.62, 0.62, 0.66, 0.71],
    [-0.62, -0.57, 0.43, 0.66],
    [0.57, 0.62, 0.43, 0.66],
  ])
    onFace(body, x0, x1, y0, y1, red);
  for (const s of [-1, 1]) {
    onFace(body, s * 0.42, s * 0.54, 0.48, 0.6, 0x8f9499, 0.01);
    onFace(lamps, s * 0.43, s * 0.53, 0.49, 0.59, led, 0.014);
    onFace(body, s * 0.4, s * 0.8, 0.76, 0.8, led, 0.01);
    onFace(lamps, s * 0.4, s * 0.8, 0.76, 0.8, led, 0.014);
    lampHalo(halos, s * 0.62, 0.78, nose - 0.08, headTailHalos.head.radius, headTailHalos.head.color);
  }
  // A tow hook under the grille.
  onFace(body, -0.04, 0.04, 0.32, 0.37, red, 0.01);

  // The tail: a full-width red light bar across the panel, the brake lamps in it, and a red accent
  // line along the diffuser.
  const tz = back + 0.004;
  const bar = (m: MeshData, x: number, y0: number, y1: number, z: number, color: Color) =>
    m.polygon(orientToward([[-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z]], [0, (y0 + y1) / 2, z + 5]), color, 1);
  bar(body, 0.96, 1.13, 1.19, tz, tailRed);
  bar(lamps, 0.96, 1.13, 1.19, tz + 0.006, rearLamps.running.top);
  for (const s of [-1, 1]) {
    brakes.polygon(orientToward([[s * 0.55, 1.12, tz + 0.012], [s * 0.95, 1.12, tz + 0.012], [s * 0.95, 1.2, tz + 0.012], [s * 0.55, 1.2, tz + 0.012]], [0, 1.16, tz + 5]), rearLamps.braking.top);
    lampHalo(halos, s * 0.75, 1.16, back + 0.1, headTailHalos.tail.radius, headTailHalos.tail.color);
  }
  const [zd, d0] = sections[sections.length - 2],
    [, d1] = sections[sections.length - 1];
  const diffuser = (x: number, y: number): Vec3 => [x, y, zd + ((y - d0[0][1]) / (d1[0][1] - d0[0][1])) * (back - zd)];
  decal(body, [diffuser(-0.9, 0.62), diffuser(0.9, 0.62), diffuser(0.9, 0.66), diffuser(-0.9, 0.66)], red, [0, -(back - zd), d1[0][1] - d0[0][1]]);

  // Along each side: red slashes low on the door, angular camouflage blocks on it, the spare wheel in
  // its round well behind the door, and a door mirror on a stalk.
  for (const s of [-1, 1]) {
    // The door's lower face, from the sill P1 out to its widest P2.
    const lower = (y: number, z: number): Vec3 => [s * (0.98 + ((y - 0.41) / (0.8 - 0.41)) * (1.06 - 0.98)), y, z];
    const lowOut: Vec3 = [s * (0.8 - 0.41), -(1.06 - 0.98), 0];
    for (let k = 0; k < 9; k++) {
      const z = -0.85 + k * 0.11;
      decal(body, [lower(0.47, z), lower(0.47, z + 0.05), lower(0.6, z + 0.1), lower(0.6, z + 0.05)], red, lowOut);
    }
    // The door's upper face, from P2 up to the belt P3: nearly upright.
    const upper = (y: number, z: number): Vec3 => [s * (1.06 + ((y - 0.8) / (1.25 - 0.8)) * (1.04 - 1.06)), y, z];
    const upOut: Vec3 = [s * (1.25 - 0.8), 1.06 - 1.04, 0];
    for (const [pts, color] of [
      [[[0.85, -0.95], [0.85, -0.7], [1.1, -0.55], [1.2, -0.85]], shade(paint, -0.4)],
      [[[0.9, -0.45], [0.85, -0.1], [1.05, 0.05], [1.18, -0.3]], shade(paint, 0.25)],
      [[[0.95, 0.1], [0.82, 0.35], [1.0, 0.5], [1.15, 0.2]], shade(paint, -0.4)],
    ] as [[number, number][], Color][])
      decal(body, pts.map(([y, z]) => upper(y, z)), color, upOut);
    body.cylinder([s * 0.99, 0.82, 0.55], [s * 1.1, 0.82, 0.55], 0.36, 0.36, 12, rubber);
    body.cylinder([s * 1.1, 0.82, 0.55], [s * 1.112, 0.82, 0.55], 0.25, 0.25, 12, shade(paint, -0.15));
    // The mirror: a stalk from the A-pillar's foot and a black housing.
    body.cylinder([s * 0.84, 1.36, -0.95], [s * 0.9, 1.44, -0.95], 0.02, 0.02, 4, black);
    body.box(s * 0.93, 1.47, -0.95, 0.1, 0.11, 0.08, black);
  }

  // Suspension in the open arches, and the cockpit.
  for (const z of [fa, ra]) for (const s of [-1, 1]) corner(body, s * (spec.track / 2), z, spec.wheelRadius);
  cockpit(body, spec);

  const wheel = rstronWheel(spec.wheelRadius, spec.wheelWidth);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  return { body, wheel, wheels, lamps, halos, brakes, panes, beam: headlightPool(frontOf(body), 0.6) };
}
