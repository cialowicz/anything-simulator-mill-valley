// Webshot's car ([superheroes](../../../specs/37-superheroes.md#the-webcar)), after a
// chunky toy: a rounded red body with black web lines and big fenders over fat blue wheels, a
// blue bumper all round, his white mask eyes as headlights, a blue hood plate with a black
// spider, a big blue wing over the tail, and an open blue cockpit with one seat in the middle.
// Model frame as for every car (src/gameplay/vehicles.ts): facing -z, the origin on the ground
// under the center of gravity.
import { MeshData, decalLayer, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import { webcarSeat, type CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { wheelMesh, wheelRoom } from './vehicles';

const blue = 0x2c5fd6;
const navy = 0x1a2f7a;
const black = 0x15161a;
const white = 0xf6f6f2;

/** The cockpit's span along z, and the floor, hood and rear deck heights. */
const cockpit = { front: -0.42, back: 0.55, floor: 0.58 };
const hood = 0.9,
  deck = 0.93;
/** Half-widths: the cockpit's inner wall, its rim, and the body's widest bulge. */
const inner = 0.58,
  rimX = 0.64;

/** A quad strip `width` wide along a polyline lying on a plane, facing `out`. */
function line(m: MeshData, points: Vec3[], width: number, color: Color, out: Vec3, layer: number) {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i],
      b = points[i + 1];
    const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    // Across the line, in the plane: out × along.
    let s: Vec3 = [out[1] * d[2] - out[2] * d[1], out[2] * d[0] - out[0] * d[2], out[0] * d[1] - out[1] * d[0]];
    const l = Math.hypot(...s) || 1;
    s = [(s[0] / l) * (width / 2), (s[1] / l) * (width / 2), (s[2] / l) * (width / 2)];
    const quad: Vec3[] = [
      [a[0] - s[0], a[1] - s[1], a[2] - s[2]],
      [b[0] - s[0], b[1] - s[1], b[2] - s[2]],
      [b[0] + s[0], b[1] + s[1], b[2] + s[2]],
      [a[0] + s[0], a[1] + s[1], a[2] + s[2]],
    ];
    const c: Vec3 = [(a[0] + b[0]) / 2 + out[0], (a[1] + b[1]) / 2 + out[1], (a[2] + b[2]) / 2 + out[2]];
    m.polygon(orientToward(quad, c), color, layer);
  }
}

/** A prism standing from y0 to y1 over a convex outline in the xz plane. */
function slab(m: MeshData, outline: [number, number][], y0: number, y1: number, paint: Color) {
  m.tube(
    [outline.map(([x, z]): Vec3 => [x, y0, z]), outline.map(([x, z]): Vec3 => [x, y1, z])],
    paint,
  );
}

/** A rectangle with its corners cut off by `c`. */
function chamfered(x0: number, x1: number, z0: number, z1: number, c: number): [number, number][] {
  return [
    [x0 + c, z0],
    [x1 - c, z0],
    [x1, z0 + c],
    [x1, z1 - c],
    [x1 - c, z1],
    [x0 + c, z1],
    [x0, z1 - c],
    [x0, z0 + c],
  ];
}

/** The outline of one of Webshot's mask eyes, a unit wide: pointed toward the nose, low. */
const eyeShape: [number, number][] = [
  [-0.5, -0.3],
  [-0.1, -0.42],
  [0.3, -0.36],
  [0.5, -0.1],
  [0.5, 0.15],
  [0.3, 0.35],
  [-0.05, 0.35],
  [-0.35, 0.1],
];

/** A tire as blue as the toy's, with a dark web across each hubcap. */
function webcarWheel(spec: CarSpec) {
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, blue, 0x2448b8);
  const r = spec.wheelRadius,
    w = spec.wheelWidth / 2 + 0.012;
  for (const side of [-1, 1]) {
    const out: Vec3 = [side, 0, 0];
    const at = (a: number, k: number): Vec3 => [side * w, Math.sin(a) * r * k, Math.cos(a) * r * k];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      line(wheel, [at(a, 0.19), at(a, 0.54)], 0.022, navy, out, 0);
    }
    const ring = Array.from({ length: 7 }, (_, i) => at((i / 6) * Math.PI * 2, 0.38));
    line(wheel, ring, 0.018, navy, out, 0);
  }
  return wheel;
}

export function webCarModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const shell = new MeshData();

  // The blue bumper all round: deep at the ends, a rocker along each side between the wheels,
  // and the dark floor pan between them.
  slab(shell, chamfered(-W + 0.05, W - 0.05, nose, fa - spec.wheelRadius - 0.04, 0.3), spec.clearance + 0.01, 0.48, blue);
  slab(shell, chamfered(-W + 0.05, W - 0.05, ra + spec.wheelRadius + 0.04, back, 0.3), spec.clearance + 0.02, 0.49, blue);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -W : rimX + 0.02,
      x1 = s < 0 ? -rimX - 0.02 : W;
    slab(shell, chamfered(x0, x1, fa + 0.5, ra - 0.5, 0.05), spec.clearance + 0.02, 0.5, blue);
  }
  slab(shell, chamfered(-0.6, 0.6, nose + 0.25, back - 0.25, 0.05), spec.clearance, 0.5, navy);

  // The red body, one tube from nose to tail. Each ring runs round its cross-section: in under
  // the wheel arch, out along the fender, over its bulging shoulder, up to the cockpit's rim
  // and down into it (or across the hood or the rear deck), and the same back on the other side.
  const arch = (z: number) => {
    let y = 0.47;
    for (const a of [fa, ra]) {
      const d = z - a;
      if (Math.abs(d) < 0.52) y = Math.max(y, 0.4 + Math.sqrt(0.52 * 0.52 - d * d));
    }
    return y;
  };
  const inCockpit = (z: number) => z >= cockpit.front - 1e-6 && z <= cockpit.back + 1e-6;
  const ring = (z: number): Vec3[] => {
    const yb = arch(z);
    // The nose and tail round in: narrower and lower at the very ends.
    const end = z < 0 ? (z < nose + 0.05 ? 2 : z < nose + 0.15 ? 1 : 0) : z > back - 0.05 ? 2 : z > back - 0.15 ? 1 : 0;
    const k = [1, 0.95, 0.8][end];
    const drop = [0, 0.07, 0.18][end];
    const bulge = Math.max(0.68, yb + 0.035) - drop * 0.4,
      shoulder = Math.max(0.86, yb + 0.075) - drop * 0.8,
      edge = Math.max(0.91, yb + 0.095) - drop;
    const open = inCockpit(z);
    const middle = open ? cockpit.floor : (z < 0 ? hood : deck) - drop;
    const rim = open ? edge : Math.max(middle, edge - 0.03);
    const right: [number, number][] = [
      [0.6, 0.47],
      [0.62, yb],
      [0.93, yb],
      [W, bulge],
      [0.95, shoulder],
      [0.8, edge],
      [rimX, rim],
      [inner, middle],
    ];
    const side = right.map(([x, y]): Vec3 => [x * k, y, z]);
    return [...side, ...side.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  };
  const stations = [nose + 0.02, nose + 0.11, fa - 0.5, fa - 0.3, fa, fa + 0.3, fa + 0.5, cockpit.front - 0.08, cockpit.front, webcarSeat.behind, cockpit.back, ra - 0.48, ra - 0.3, ra, ra + 0.3, ra + 0.5, back - 0.11, back - 0.02];
  const rings = stations.map(ring);
  // Sides 5 to 9 run from one rim over the cockpit (or hood) to the other; 7 is its middle.
  shell.tube(rings, (segment, side) => {
    if (segment < 0 || segment >= rings.length - 1) return paint;
    const z0 = stations[segment],
      z1 = stations[segment + 1];
    if (side === 15) return navy;
    if ((inCockpit(z0) || inCockpit(z1)) && side >= 5 && side <= 9) return blue;
    // The hood plate.
    if (z1 <= cockpit.front - 0.08 + 1e-6 && z0 >= fa - 0.3 - 1e-6 && side === 7) return blue;
    return paint;
  });
  const body = new MeshData().append(shell);

  // The seat in the middle, its back up behind him, and the wheel before him.
  // Low raked flyscreen ahead of the driver.
  const screen = (x: number): Vec3[] => [
    [x, 0.85, -0.61],
    [x * 0.83, 1.15, -0.39],
    [x * 0.83, 1.15, -0.36],
    [x, 0.85, -0.57],
  ];
  body.tube([screen(-0.36), screen(0.36)], 0x263957);
  const seatZ = webcarSeat.behind;
  body.box(0, (cockpit.floor + webcarSeat.top) / 2, seatZ, 0.6, webcarSeat.top - cockpit.floor, 0.5, blue);
  body.box(0, webcarSeat.top + 0.19, seatZ + 0.3, 0.58, 0.44, 0.12, blue, [0.9, 1]);
  body.cylinder([0, hood - 0.04, cockpit.front - 0.02], [0, 0.98, seatZ - 0.42], 0.035, 0.035, 6, navy);
  body.cylinder([0, 0.96, seatZ - 0.41], [0, 1.01, seatZ - 0.47], 0.17, 0.17, 8, navy);

  // The black spider on the hood plate, and blue studs round it.
  const webcarZ = -0.95;
  body.blob(0, hood + 0.005, webcarZ + 0.1, 0.09, 0.035, 0.13, black);
  body.blob(0, hood + 0.005, webcarZ - 0.08, 0.06, 0.03, 0.07, black);
  const up: Vec3 = [0, 1, 0];
  const legY = hood + 0.006;
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const z = webcarZ - 0.06 + i * 0.06;
      const knee = [-0.14, -0.05, 0.05, 0.14][i],
        foot = [-0.12, -0.05, 0.08, 0.15][i];
      line(body, [
        [s * 0.05, legY, z],
        [s * 0.2, legY, z + knee],
        [s * 0.27, legY, z + knee + foot],
      ], 0.03, black, up, decalLayer(0.006));
    }
  for (const z of [fa - 0.2, fa + 0.15, fa + 0.5])
    for (const s of [-1, 1]) body.cylinder([s * 0.44, hood - 0.01, z], [s * 0.44, hood + 0.045, z], 0.06, 0.05, 6, shade(blue, 0.08));

  // The face: a blue webbed grille between the two mask eyes, which are its headlights.
  const front = nose + 0.02;
  const out: Vec3 = [0, 0, -1];
  const gy = 0.6;
  const grille: Vec3[] = [
    [-0.24, gy - 0.08, front - 0.006],
    [0.24, gy - 0.08, front - 0.006],
    [0.3, gy + 0.03, front - 0.006],
    [0.18, gy + 0.1, front - 0.006],
    [-0.18, gy + 0.1, front - 0.006],
    [-0.3, gy + 0.03, front - 0.006],
  ];
  body.polygon(orientToward(grille, [0, gy, front - 5]), blue, decalLayer(0.006));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    line(body, [[0, gy + 0.01, front - 0.012], [Math.cos(a) * 0.24, gy + 0.01 + Math.sin(a) * 0.08, front - 0.012]], 0.015, navy, out, decalLayer(0.012));
  }
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const eyeX = 0.55,
    eyeY = 0.61,
    size = 0.32;
  for (const s of [-1, 1]) {
    const outline = (k: number, z: number) => eyeShape.map(([u, v]): Vec3 => [s * (eyeX + u * size * k), eyeY + v * size * k, z]);
    body.polygon(orientToward(outline(1.25, front - 0.006), [0, eyeY, front - 5]), black, decalLayer(0.006));
    // White lenses by day, glowing by night.
    body.polygon(orientToward(outline(1, front - 0.01), [0, eyeY, front - 5]), white, decalLayer(0.01));
    lamps.polygon(orientToward(outline(1, front - 0.016), [0, eyeY, front - 5]), white);
    lampHalo(halos, s * eyeX, eyeY, front - 0.12, headTailHalos.head.radius, headTailHalos.head.color);
    // Small round taillights in the tail.
    lamps.cylinder([s * 0.55, 0.72, back - 0.02], [s * 0.55, 0.72, back + 0.006], 0.07, 0.07, 8, rearLamps.running);
    brakes.cylinder([s * 0.55, 0.72, back + 0.006], [s * 0.55, 0.72, back + 0.02], 0.08, 0.08, 8, rearLamps.braking);
    lampHalo(halos, s * 0.55, 0.72, back + 0.1, headTailHalos.tail.radius, headTailHalos.tail.color);
  }

  // Black web lines over the red: fanned out along each side between the wheels, and across
  // the rear deck from its tail.
  // Between the cockpit's ends the sides are two flat faces: from the fender's edge out to the
  // bulge, and from the bulge up to the shoulder.
  const faces = [
    [[0.93, 0.47], [W, 0.68]],
    [[W, 0.68], [0.95, 0.86]],
  ];
  const normalOf = (s: number, upper: boolean): Vec3 => {
    const [a, b] = faces[upper ? 1 : 0];
    const nx = b[1] - a[1],
      ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny);
    return [(s * nx) / l, ny / l, 0];
  };
  const bodySide = (s: number, z: number, t: number): Vec3 => {
    // t runs 0 to 1 up the lower face, then 1 to 2 up the upper one; 6 mm out from it.
    const [a, b] = faces[t <= 1 ? 0 : 1];
    const u = t <= 1 ? t : t - 1;
    const n = normalOf(s, t > 1);
    return [s * (a[0] + (b[0] - a[0]) * u) + n[0] * 0.006, a[1] + (b[1] - a[1]) * u + n[1] * 0.006, z];
  };
  const sideLine = (s: number, pts: [number, number][]) => {
    // Split where a line crosses from the lower face onto the upper one.
    const lower: [number, number][] = [],
      upper: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const [z, t] = pts[i];
      (t <= 1 ? lower : upper).push([z, t]);
      const next = pts[i + 1];
      if (next && (t - 1) * (next[1] - 1) < 0) {
        const k = (1 - t) / (next[1] - t);
        const cross: [number, number] = [z + (next[0] - z) * k, 1];
        lower.push(cross);
        upper.push(cross);
      }
    }
    for (const [part, t0] of [
      [lower, 0.5],
      [upper, 1.5],
    ] as const) {
      if (part.length < 2) continue;
      line(body, part.map(([z, t]) => bodySide(s, z, t)), 0.022, black, normalOf(s, t0 > 1), decalLayer(0.006));
    }
  };
  // A web fanning up each side from a hub low in the middle: spokes, and two threads across.
  const hubZ = (cockpit.front + cockpit.back) / 2 - 0.05,
    reach = 0.4;
  const fan = [-1, -0.5, 0, 0.5, 1];
  const thread = (k: number, f: number): [number, number] => [hubZ + k * reach * f, 0.2 + 1.75 * f];
  for (const s of [-1, 1]) {
    for (const k of fan) sideLine(s, [thread(k, 0), thread(k, 1)]);
    for (const f of [0.45, 0.8]) sideLine(s, fan.map((k) => thread(k, f)));
  }
  // And one across the rear deck, from a hub at its tail.
  const deckY = deck + 0.006;
  const hub: Vec3 = [0, deckY, ra + 0.45];
  const spoke = (x: number, f: number): Vec3 => [x * f, deckY, hub[2] + (cockpit.back + 0.2 - hub[2]) * f];
  const spread = [-0.5, -0.25, 0, 0.25, 0.5];
  for (const x of spread) line(body, [hub, spoke(x, 1)], 0.022, black, up, decalLayer(0.006));
  for (const f of [0.4, 0.75]) line(body, spread.map((x) => spoke(x, f)), 0.02, black, up, decalLayer(0.006));

  // The big blue wing over the tail, on two struts, with end plates and ribs along it.
  const wing = { x: W - 0.14, y0: 1.49, y1: spec.height, z0: back - 0.42, z1: back };
  // The wing's underside, rising from its leading edge to its trailing edge; the struts' tops
  // reach 2 cm into it.
  const under = (z: number) => wing.y0 + ((z - wing.z0) * (wing.y1 - 0.06 - wing.y0)) / (wing.z1 - wing.z0) + 0.02;
  for (const s of [-1, 1]) {
    const [a, b] = [back - 0.3, back - 0.12];
    body.tube(
      [
        [[s * 0.5, deck - 0.02, back - 0.62], [s * 0.6, deck - 0.02, back - 0.62], [s * 0.6, deck - 0.02, back - 0.36], [s * 0.5, deck - 0.02, back - 0.36]],
        [[s * 0.5, under(a), a], [s * 0.6, under(a), a], [s * 0.6, under(b), b], [s * 0.5, under(b), b]],
      ],
      blue,
    );
  }
  const profile = (x: number): Vec3[] => [
    [x, wing.y0, wing.z0],
    [x, wing.y0 + 0.05, wing.z0 - 0.01],
    [x, wing.y1, wing.z1 - 0.02],
    [x, wing.y1 - 0.06, wing.z1],
  ];
  body.tube([profile(-wing.x), profile(wing.x)], blue);
  for (const s of [-1, 1]) {
    const x = s * (wing.x + 0.02);
    body.tube(
      [
        [[x - 0.02, wing.y0 - 0.12, wing.z0 - 0.04], [x - 0.02, wing.y1 + 0.0, wing.z1 - 0.04], [x - 0.02, wing.y1 - 0.12, wing.z1 + 0.0], [x - 0.02, wing.y0 - 0.18, wing.z0 + 0.04]],
        [[x + 0.02, wing.y0 - 0.12, wing.z0 - 0.04], [x + 0.02, wing.y1 + 0.0, wing.z1 - 0.04], [x + 0.02, wing.y1 - 0.12, wing.z1 + 0.0], [x + 0.02, wing.y0 - 0.18, wing.z0 + 0.04]],
      ],
      shade(blue, -0.1),
    );
  }
  // Ribs: raised strips running back along the wing's top.
  const slope = (wing.y1 - (wing.y0 + 0.05)) / (wing.z1 - 0.02 - (wing.z0 - 0.01));
  const topAt = (z: number) => wing.y0 + 0.05 + (z - (wing.z0 - 0.01)) * slope;
  for (const x of [-0.6, -0.2, 0.2, 0.6]) {
    const za = wing.z0 + 0.04,
      zb = wing.z1 - 0.06;
    body.tube(
      [
        [[x - 0.03, topAt(za) - 0.01, za], [x + 0.03, topAt(za) - 0.01, za], [x + 0.03, topAt(za) + 0.025, za], [x - 0.03, topAt(za) + 0.025, za]],
        [[x - 0.03, topAt(zb) - 0.01, zb], [x + 0.03, topAt(zb) - 0.01, zb], [x + 0.03, topAt(zb) + 0.025, zb], [x - 0.03, topAt(zb) + 0.025, zb]],
      ],
      shade(blue, 0.1),
    );
  }

  const wheel = webcarWheel(spec);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  return {
    body,
    wheel,
    wheels,
    lamps,
    halos,
    brakes,
    beam: headlightPool(frontOf(body), eyeX),
    seat: [0, webcarSeat.top, seatZ],
  };
}
