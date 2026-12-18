import { MeshData, type Vec3 } from '../lowpoly';
import { formulaPaints as paints, specs } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';

const car = specs.formula;

const carbon = 0x191c23,
  rubber = 0x24252c,
  alloy = 0x858a94,
  black = 0x0c0d12;
function foil(m: MeshData, x: number, y: number, z: number, w: number, h: number, d: number, c: number, pitch: number) {
  const cos = Math.cos(pitch),
    sin = Math.sin(pitch);
  const tilt = ([a, b, k]: Vec3): Vec3 => [a, b * cos - k * sin, b * sin + k * cos];
  m.append(
    new MeshData().box(0, 0, 0, w, h, d, c),
    (p) => {
      const [a, b, k] = tilt(p);
      return [x + a, y + b, z + k];
    },
    tilt,
  );
}
const numerals = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
// Seven strokes per digit. The two endplates have opposite reading directions.
function digits(m: MeshData, n: number, ink: number, side: number, outline = false) {
  const label = String(n);
  [...label].forEach((digit, j) => {
    const shift = (j - (label.length - 1) / 2) * 1.38;
    [
      [0, 1],
      [0.5, 0.5],
      [0.5, -0.5],
      [0, -1],
      [-0.5, -0.5],
      [-0.5, 0.5],
      [0, 0],
    ].forEach(([u, v], i) => {
      if (numerals[+digit][i] === '0') return;
      const x = (shift + u) * 0.085,
        y = v * 0.092,
        w = u ? 0.022 : 0.101,
        h = u ? 0.107 : 0.024;
      if (side) {
        m.box(side * 0.559, 0.815 + y, 1.907 - side * x, 0.007, h, w, ink);
        if (outline) m.box(side * 0.564, 0.815 + y, 1.907 - side * x, 0.005, h - 0.012, w - 0.012, carbon);
      } else {
        const z = -2.046 - y * 1.45;
        foil(m, -x, 0.208 + (z + 2.53) * 0.278, z, w, 0.009, h * 1.5, ink, -0.271);
        if (outline) foil(m, -x, 0.214 + (z + 2.53) * 0.278, z, w - 0.012, 0.006, (h - 0.012) * 1.5, paints[3].body, -0.271);
      }
    });
  });
}

const front = -car.wheelbase / 2 - car.cgBehind,
  rear = front + car.wheelbase;
export const formulaMounts = [front, rear].flatMap((z) => [-1, 1].map((s) => ({ x: (s * car.track) / 2, y: 0.33, z, width: z < 0 ? 0.303 : 0.43 })));

export const formulaRim = (id: number) => id === 1 ? paints[id].body : id === 5 ? paints[id].trim : carbon;

export const exhaustTip = { x: 0.264, y: 0.367, z: 1.753 };

// Identical on every car, including the suspension and roll hoop.
export function formulaChassis(seat = false) {
  const m = new MeshData();
  const rod = (a: Vec3, b: Vec3, r = 0.014, c = carbon) => m.cylinder(a, b, r, r, 6, c);
  // The tub sits behind the narrow nose, above a flat floor and rear diffuser.
  m.box(0, 0.105, 0.02, 1.47, 0.048, 1.94, carbon);
  m.box(0, 0.592, -0.32, 0.45, 0.046, 0.72, black);
  if (!seat) m.blob(0, 0.754, -0.304, 0.162, 0.073, 0.129, 0x182636, 8);
  m.blob(0, 0.592, -0.714, 0.249, 0.1, 0.15, carbon, 7);
  m.box(0, 0.62, -0.604, 0.27, 0.042, 0.012, 0x424856);
  for (let i = -3; i <= 3; i++) m.box(i * 0.026, 0.636, -0.593, 0.017, 0.011, 0.01, i < 1 ? 0x87f460 : 0xff5730);
  rod([-0.12, 0.693, 0.08], [-0.045, 0.992, 0.1], 0.021);
  rod([-0.045, 0.992, 0.1], [0.045, 0.992, 0.1], 0.021);
  rod([0.045, 0.992, 0.1], [0.12, 0.693, 0.08], 0.021);
  // Gearbox, light, exhausts and free standing multi-element wing.
  m.box(0, 0.282, 1.491, 0.279, 0.303, 0.58, 0x36373b);
  m.box(0, 0.34, 1.79, 0.087, 0.058, 0.025, 0xff2116);
  foil(m, 0, 0.148, 1.35, 1.02, 0.046, 0.91, carbon, -0.105);
  m.box(0, 0.654, 1.711, 0.07, 0.595, 0.116, carbon);
  for (const side of [-1, 1]) {
    const x = (n: number) => side * n;
    for (const z of [front, rear]) {
      for (const y of [0.22, 0.414]) {
        for (const dz of [-0.265, 0.29]) rod([x(0.14), y, z + dz], [x(0.815), y - 0.031, z]);
      }
      rod([x(0.177), 0.447, z + 0.052], [x(0.736), 0.179, z]);
      if (z > 0) rod([0, 0.33, z], [x(0.837), 0.33, z], 0.035);
    }
    rod([x(0.135), 0.286, 1.22], [x(0.26), 0.363, 1.722], 0.047, alloy);
    rod([x(0.26), 0.363, 1.722], [x(exhaustTip.x), exhaustTip.y, exhaustTip.z], 0.037, black);
    m.box(x(0.397), 0.132, 1.39, 0.015, 0.157, 0.826, carbon);
    rod([x(0.265), 0.54, -0.648], [x(0.39), 0.702, -1.112]);
    m.box(x(0.39), 0.708, -1.072, 0.107, 0.053, 0.005, alloy);
    m.box(x(0.5), 0.306, -0.815, 0.366, 0.287, 0.021, black);
    m.box(x(0.5), 0.436, -0.829, 0.367, 0.016, 0.027, carbon);
  }
  return m;
}

export function formulaPanels(id: number, number = paints[id].number, seat = false, body = paints[id].body) {
  const { trim, ink } = paints[id],
    m = new MeshData();
  const wing = id === 0 || id === 1 ? body : carbon;
  function shell(a: number[], b: number[], color: number) {
    m.loft(
      [a, b].map(([z, w, lo, hi]): Vec3[] => [
        [-w, lo, z],
        [-w, hi - 0.038, z],
        [-w * 0.76, hi, z],
        [w * 0.76, hi, z],
        [w, hi - 0.038, z],
        [w, lo, z],
      ]),
      color,
    );
  }
  shell([-2.53, 0.066, 0.105, 0.2], [-1.72, 0.205, 0.145, 0.425], id === 4 ? 0xffcc1a : body);
  shell([-1.72, 0.205, 0.145, 0.425], [-0.73, 0.32, 0.11, 0.61], body);
  shell([-0.73, 0.32, 0.11, 0.61], [0.18, 0.34, 0.12, 0.53], body);
  shell([0.18, 0.34, 0.12, 0.53], [1.27, 0.16, 0.14, 0.35], id === 0 ? trim : body);
  const cover = id === 2 ? trim : body;
  shell([0.035, 0.237, 0.48, 0.801], [0.45, 0.246, 0.4, 0.74], cover);
  shell([0.45, 0.246, 0.4, 0.74], [1.36, 0.115, 0.26, 0.39], cover);
  if (!seat) {
    const helmet = id === 0 ? 0xffd32c : id === 2 ? 0x253156 : trim;
    m.blob(0, 0.746, -0.228, 0.171, 0.189, 0.184, helmet, 8);
    m.cylinder([0, 0.79, -0.228], [0, 0.822, -0.228], 0.174, 0.166, 14, id === 0 ? 0x00835a : body);
  }
  for (const [z, y, w] of [
    [1.77, 0.842, 0.27],
    [1.955, 0.966, 0.146],
    [1.859, 0.585, 0.129],
  ])
    foil(m, 0, y, z, 1.095, 0.04, w, id === 1 ? body : carbon, -0.24);
  foil(m, 0, 0.135, -2.308, 2.015, 0.043, 0.362, wing, -0.104);
  for (const side of [-1, 1]) {
    const x = (n: number) => side * n;
    m.box(x(0.55), 0.821, 1.852, 0.015, 0.482, 0.416, id === 0 ? trim : id === 1 ? body : carbon);
    m.box(x(1.005), 0.17, -2.298, 0.024, 0.191, 0.41, wing);
    foil(m, x(0.59), 0.195, -2.174, 0.807, 0.028, 0.14, wing, -0.29);
    if (id === 3 || id === 5) foil(m, x(0.863), 0.161, -2.337, 0.081, 0.012, 0.28, trim, -0.104);
    m.box(x(0.39), 0.708, -1.112, 0.125, 0.071, 0.074, id === 0 ? trim : body);
    const pod = id === 4 ? trim : id === 2 ? 0xed2a23 : body;
    const tail = id === 0 ? trim : id === 2 ? 0x1056b7 : pod;
    // Diagonal paint boundary is part of the sidepod geometry.
    const podRing = (z: number, w: number, h: number, slant: number): Vec3[] =>
      [
        [0.265, 0.128, z],
        [0.265, h, z + slant],
        [w - 0.045, h, z + slant],
        [w, h - 0.044, z + slant],
        [w, 0.128, z],
      ].map(([a, b, c]): Vec3 => [x(a), b, c]);
    const rings = [
      podRing(-0.812, 0.752, 0.49, 0),
      podRing(id === 2 ? 0.455 : 0.175, 0.752, 0.49, id === 2 ? -0.37 : 0.323),
      podRing(0.712, 0.725, 0.463, 0),
      podRing(1.16, 0.39, 0.365, 0),
    ];
    if (side < 0) for (const ring of rings) ring.reverse();
    for (let i = 0; i < 3; i++) m.loft(rings.slice(i, i + 2), i ? tail : pod);
    if (id === 0) {
      const pts: Vec3[] = [
        [0, 0.385, -1.9],
        [x(0.151), 0.438, -1.686],
        [x(0.205), 0.548, -1.11],
        [0, 0.508, -1.326],
      ];
      m.polygon(side < 0 ? pts : pts.reverse(), trim);
    }
    if (id === 5) {
      const stripe = (a: Vec3, b: Vec3, r: number) => m.cylinder(a, b, r, r, 6, trim);
      stripe([x(0.057), 0.206, -2.51], [x(0.15), 0.431, -1.72], 0.01);
      stripe([x(0.15), 0.431, -1.72], [x(0.24), 0.614, -0.735], 0.01);
      stripe([x(0.749), 0.454, -0.808], [x(0.749), 0.454, 0.672], 0.012);
    }
    digits(m, number, id === 0 ? body : ink, side, id === 3);
  }
  digits(m, number, ink, 0, id === 3);
  return m;
}

export function formulaWheel(rim: number) {
  const wheel = new MeshData();
  const disc = (x0: number, x1: number, r: number, r2: number, c: number) => wheel.cylinder([x0, 0, 0], [x1, 0, 0], r, r2, 18, c);
  disc(-0.43, 0.43, 0.33, 0.33, rubber);
  for (const s of [-1, 1]) {
    disc(0.43 * s, 0.5 * s, 0.33, 0.305, rubber);
    disc(0.5 * s, 0.512 * s, 0.211, 0.196, alloy);
    disc(0.512 * s, 0.517 * s, 0.19, 0.19, rim);
    disc(0.517 * s, 0.55 * s, 0.055, 0.048, alloy);
    disc(0.55 * s, 0.555 * s, 0.027, 0.027, black);
  }
  return wheel;
}

export function formulaModel(id: number, number = paints[id].number, seat = false) {
  const body = formulaChassis(seat);
  body.append(formulaPanels(id, number, seat));
  return { body, wheel: formulaWheel(formulaRim(id)), wheels: formulaMounts };
}

/** The race car in the normal vehicle rig, with the first livery and optional garage paint. */
export function formulaCarModel(paint: number): VehicleModel {
  const body = formulaChassis();
  body.append(formulaPanels(0, paints[0].number, false, paint));
  return {
    body,
    wheel: formulaWheel(formulaRim(0)),
    wheels: formulaMounts.map(({ x, y, z, width }) => ({
      position: [x, y, z], radius: car.wheelRadius, steer: z < 0, widthScale: width,
    })),
  };
}
