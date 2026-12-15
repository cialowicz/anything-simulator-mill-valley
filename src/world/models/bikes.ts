import { section } from './sections';
// Low-poly bicycles and motorcycles built from their specs: two wheels in line, a frame of
// tubes or a bodywork shell, a saddle, and bars. Model frame as for cars: facing -z, the
// origin on the ground below the center of gravity.
import { MeshData, orientToward, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { lampHalo } from '../building-mesh';

/** Rigid parts of the bicycle frame, in skin order. */
export const bikeBones = ['Frame', 'Saddle', 'Seat tube', 'Cranks', 'Left pedal', 'Right pedal'] as const;

export interface BikeModel extends VehicleModel {
  style: CarSpec['style'];
  /** Top of the right foot support. On a bicycle this is relative to a centered crank. */
  support: Vec3;
  crank?: { radius: number; start: number; bones: number[]; post: number };
  /** Where the rider's hips sit. */
  seat: Vec3;
  /** The middle of the handlebars. */
  bars: Vec3;
  /** The right grip's outer end, where the rider's view looks down over it (specs/58-seat-view.md#where-the-eye-sits). */
  grip: Vec3;
  /** Center of the right palm on the bar. Mirror across x for the left. */
  hand: Vec3;
  /** Where the feet go: the cranks on a bicycle, the pegs or floor on a motorcycle. */
  feet: Vec3;
}

const black = 0x1c1d1f,
  metal = 0x8d9296,
  chrome = 0xc9cdd0,
  rubber = 0x242526;

/**
 * A tire with spokes or a cast rim, centered on the origin with its axle along x. Given a
 * `tire` depth, a bicycle's: a tire that deep around a beveled rim band, spokes from the band to the hub.
 */
function wheel(radius: number, width: number, spokes: boolean, rim: Color, tire?: number, cast = false) {
  const m = new MeshData();
  const w = width / 2,
    sides = 16;
  const ring = (x: number, r: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides;
      return [x, Math.sin(a) * r, Math.cos(a) * r];
    });
  const inner = tire !== undefined ? 1 - tire / radius : spokes ? Math.max(0.73, 0.97 - width / radius) : 0.7;
  m.tube([ring(-w, radius * inner), ring(-w * 0.5, radius), ring(w * 0.5, radius), ring(w, radius * inner)], rubber, { caps: false });
  if (cast || tire !== undefined) {
    // Join the tire edges to a narrower, inward-facing rim bed. The old
    // double-sided plates ended short of the rubber on both sides.
    const out = radius * inner;
    const band = out - Math.min(0.03, radius * 0.1);
    const x = w * 0.6;
    m.loft([ring(w, out), ring(x, band), ring(-x, band), ring(-w, out)], rim, false);
    if (cast) {
      // Five swept spokes, open at the ends buried in the hub and rim.
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5;
        const spoke = (r: number, half: number, sweep: number): Vec3[] =>
          [[-x, -half], [x, -half], [x, half], [-x, half]].map(([axle, offset]) => [
            axle, Math.sin(a) * r + Math.cos(a) * (sweep + offset), Math.cos(a) * r - Math.sin(a) * (sweep + offset),
          ]);
        m.tube([spoke(0.07 * radius, 0.022, 0), spoke(band + 0.004, 0.013, 0.038)], 0x7a8893, { caps: false });
      }
      m.cylinder([-w - 0.02, 0, 0], [w + 0.02, 0, 0], radius * 0.14, radius * 0.14, 6, metal);
      return m;
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 8;
      const y = Math.sin(a) * band,
        z = Math.cos(a) * band;
      m.cylinder([(i % 2 ? 1 : -1) * x * 0.5, -y, -z], [(i % 2 ? -1 : 1) * x * 0.5, y, z], 0.0035, 0.0035, 3, metal);
    }
  } else if (spokes) {
    // Wind the inner rim towards the hub. Neither ring has a disk across it.
    m.loft([ring(-w, radius * inner), ring(w, radius * inner)], rim, false);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 6;
      const y = Math.sin(a) * radius * inner,
        z = Math.cos(a) * radius * inner;
      m.cylinder([0, -y, -z], [0, y, z], 0.005, 0.005, 3, metal);
    }
  } else m.cylinder([-w, 0, 0], [w, 0, 0], radius * inner, radius * inner, 16, rim);
  m.cylinder([-w - 0.02, 0, 0], [w + 0.02, 0, 0], radius * 0.12, radius * 0.12, 8, shade(rim, -0.3));
  return m;
}

const tube = (m: MeshData, a: Vec3, b: Vec3, r: number, color: Color) => m.cylinder(a, b, r, r, 6, color);

/** A point on a bicycle's side: z measured back from the front axle, and height. */
type ZY = [z: number, y: number];

/**
 * A bicycle's frame, read off its reference sheet ([spec 50](../../../specs/50-vehicle-silhouettes.md#closer-fit)):
 * the joints of the tubes, the saddle and bars, in meters from the front axle back and up.
 */
interface Frame {
  headTop: ZY;
  headLow: ZY;
  bb: ZY;
  /** The seat tube's top, where the seat post comes out. */
  seatTop: ZY;
  /** Where the top tube meets the seat tube, and the seat stays leave it. */
  topBack: ZY;
  stays: ZY;
  /** Radii: top, down, seat tube, stays, head tube. */
  tubes: [number, number, number, number, number];
  post: ZY;
  /** The saddle's nose and tail tops, its half-width at the tail, and its depth. */
  saddle: [nose: ZY, tail: ZY, half: number, depth: number];
  /** The bars' clamp on the stem. */
  stem: ZY;
  bars: 'drop' | 'riser' | 'bmx';
  /** Half the bars' width, grip ends. */
  barHalf: number;
  fork: 'rigid' | 'suspension';
  /** The fork legs' distance from the centerline at the axle, their radius, and their spread at the crown (a share of that). */
  forkLegs: [number, number, number];
  /** How far the front pedal sits below the bottom bracket (the back one as far above). */
  pedalDrop: number;
  crank: number;
  ring: number;
  /** The pedals' outer ends from the centerline. */
  pedals: number;
}

const frames: Record<'bmx' | 'roadBike' | 'mountainBike', Frame> = {
  // A freestyle BMX: a short low frame on fat 20" tires, a pivotal saddle, tall bars with a crossbar.
  bmx: {
    headTop: [0.15, 0.71],
    headLow: [0.115, 0.6],
    bb: [0.61, 0.307],
    seatTop: [0.7, 0.57],
    topBack: [0.68, 0.545],
    stays: [0.68, 0.53],
    tubes: [0.024, 0.026, 0.022, 0.016, 0.03],
    post: [0.72, 0.62],
    saddle: [[0.58, 0.72], [0.84, 0.67], 0.085, 0.08],
    stem: [0.1, 0.78],
    bars: 'bmx',
    barHalf: 0.36,
    fork: 'rigid',
    forkLegs: [0.085, 0.022, 1],
    pedalDrop: 0.035,
    crank: 0.165,
    ring: 0.065,
    pedals: 0.25,
  },
  // A road bike: a level top tube, a long seat post, drop bars on a short stem, thin 700c tires.
  roadBike: {
    headTop: [0.235, 0.83],
    headLow: [0.165, 0.69],
    bb: [0.597, 0.284],
    seatTop: [0.762, 0.8],
    topBack: [0.758, 0.79],
    stays: [0.758, 0.78],
    tubes: [0.024, 0.03, 0.022, 0.012, 0.028],
    post: [0.83, 0.99],
    saddle: [[0.684, 1.008], [0.978, 1.033], 0.07, 0.038],
    stem: [0.13, 0.89],
    bars: 'drop',
    barHalf: 0.21,
    fork: 'rigid',
    forkLegs: [0.068, 0.018, 0.7],
    pedalDrop: 0.01,
    crank: 0.17,
    ring: 0.1,
    pedals: 0.15,
  },
  // A hardtail: a steeply sloping top tube, a suspension fork, a flat-topped saddle, wide riser bars.
  mountainBike: {
    headTop: [0.27, 0.93],
    headLow: [0.228, 0.82],
    bb: [0.684, 0.308],
    seatTop: [0.82, 0.71],
    topBack: [0.79, 0.635],
    stays: [0.795, 0.625],
    tubes: [0.026, 0.033, 0.024, 0.014, 0.032],
    post: [0.877, 0.9],
    saddle: [[0.72, 0.975], [1.01, 0.975], 0.075, 0.05],
    stem: [0.222, 0.995],
    bars: 'riser',
    barHalf: 0.35,
    fork: 'suspension',
    forkLegs: [0.085, 0.022, 1],
    pedalDrop: 0.03,
    crank: 0.17,
    ring: 0.075,
    pedals: 0.18,
  },
};

/** A bicycle after its frame: tubes, fork, drivetrain, saddle and bars ([spec 50](../../../specs/50-vehicle-silhouettes.md#closer-fit)). */
function bicycle(body: MeshData, spec: CarSpec, paint: Color, zf: number, zr: number) {
  const g = frames[spec.style as keyof typeof frames];
  const at = ([z, y]: ZY, x = 0): Vec3 => [x, y, zf + z];
  const r = spec.wheelRadius;
  const front: ZY = [0, r],
    rear: ZY = [zr - zf, r];
  const [rt, rd, rs, rst, rh] = g.tubes;
  // Main triangle.
  const lerp = (a: ZY, b: ZY, t: number): ZY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  tube(body, at(lerp(g.headLow, g.headTop, 0.8)), at(g.topBack), rt, paint);
  tube(body, at(lerp(g.headLow, g.headTop, 0.25)), at(g.bb), rd, paint);
  tube(body, at(g.bb), at(g.seatTop), rs, paint);
  body.cylinder(at([g.headLow[0] - 0.006, g.headLow[1] - 0.01]), at([g.headTop[0] + 0.004, g.headTop[1] + 0.01]), rh, rh, 8, paint);
  // Stays to the rear axle, a pair either side of the wheel.
  for (const s of [-1, 1]) {
    tube(body, at(g.bb, s * 0.03), at(rear, s * 0.06), rst * 1.15, paint);
    tube(body, at(g.stays, s * 0.015), at(rear, s * 0.06), rst, paint);
  }
  const frameEnd = body.vertexCount;
  // Fork: legs from the crown to the axle; a suspension fork has silver stanchions into black lowers.
  const [legX, legR, spread] = g.forkLegs;
  const crown = lerp(g.headLow, front, 0.06);
  body.box(0, crown[1], zf + crown[0], legX * 2 + legR * 2, 0.035, 0.05, g.fork === 'suspension' ? black : paint);
  if (g.fork === 'suspension') {
    const knee = lerp(crown, front, 0.3);
    for (const s of [-1, 1]) {
      tube(body, at(crown, s * legX), at(knee, s * legX), legR * 0.7, chrome);
      tube(body, at(knee, s * legX), at(front, s * legX), legR, black);
    }
    body.box(0, knee[1] + 0.02, zf + knee[0] - 0.03, legX * 2, 0.03, 0.03, black);
  } else for (const s of [-1, 1]) body.cylinder(at(crown, s * legX * spread), at(front, s * legX), legR * 1.2, legR * 0.8, 6, paint);
  // Seat post and saddle: narrow at the nose, wide at the tail.
  const postStart = body.vertexCount;
  tube(body, at(g.seatTop), at(g.post), 0.015, black);
  const saddleStart = body.vertexCount;
  const [nose, tail, half, depth] = g.saddle;
  const mid = lerp(nose, tail, 0.55);
  body.tube(
    [
      section(zf + nose[0], nose[1] - depth * 0.7, nose[1], half * 0.3, half * 0.25),
      section(zf + mid[0], mid[1] - depth, mid[1], half * 0.7, half * 0.65),
      section(zf + tail[0], tail[1] - depth, tail[1], half, half * 0.9),
    ],
    black,
  );
  const saddleEnd = body.vertexCount;
  // Stem and bars.
  const head = at(g.headTop);
  tube(body, [0, head[1] + 0.015, head[2]], at(g.stem), 0.018, black);
  const [sz, sy] = g.stem,
    w = g.barHalf;
  let grip: Vec3, hand: Vec3;
  if (g.bars === 'drop') {
    // Ride on the flat tops just inside the bends.
    hand = at(g.stem, w - 0.06);
    grip = at([sz - 0.15, sy + 0.04], w);
    body.cylinder(at(g.stem, -w + 0.01), at(g.stem, w - 0.01), 0.013, 0.013, 6, black);
    for (const s of [-1, 1]) {
      const path: Vec3[] = [
        at(g.stem, s * (w - 0.01)),
        at([sz - 0.09, sy + 0.015], s * w),
        at([sz - 0.17, sy + 0.035], s * w),
        at([sz - 0.2, sy - 0.03], s * (w + 0.01)),
        at([sz - 0.17, sy - 0.11], s * (w + 0.02)),
        at([sz - 0.08, sy - 0.13], s * (w + 0.025)),
      ];
      for (let i = 1; i < path.length; i++) body.cylinder(path[i - 1], path[i], 0.014, 0.014, 6, black);
      // The lever's hood and blade.
      body.cylinder(at([sz - 0.15, sy + 0.04], s * w), at([sz - 0.2, sy + 0.05], s * w), 0.02, 0.016, 6, black);
      body.cylinder(at([sz - 0.19, sy + 0.03], s * w), at([sz - 0.22, sy - 0.1], s * w), 0.009, 0.007, 4, metal);
    }
  } else if (g.bars === 'riser') {
    hand = at([sz + 0.0375, sy + 0.03], w - 0.065);
    grip = at([sz + 0.04, sy + 0.03], w);
    const rise: ZY = [sz + 0.02, sy + 0.025];
    for (const s of [-1, 1]) {
      body.cylinder(at(g.stem), at(rise, s * 0.16), 0.012, 0.012, 6, black);
      body.cylinder(at(rise, s * 0.16), at([sz + 0.035, sy + 0.03], s * (w - 0.13)), 0.012, 0.012, 6, black);
      body.cylinder(at([sz + 0.035, sy + 0.03], s * (w - 0.13)), at([sz + 0.04, sy + 0.03], s * w), 0.017, 0.017, 6, rubber);
      body.cylinder(at([sz + 0.01, sy + 0.03], s * (w - 0.15)), at([sz - 0.05, sy + 0.02], s * (w - 0.08)), 0.007, 0.007, 4, metal);
    }
  } else {
    // BMX: two uprights from the clamp, a crossbar, and the grips swept out at the top.
    const top: ZY = [sz + 0.08, sy + 0.215];
    hand = at(top, w - 0.055);
    grip = at(top, w);
    body.box(0, sy, zf + sz, 0.08, 0.05, 0.11, black);
    for (const s of [-1, 1]) {
      body.cylinder(at(g.stem, s * 0.04), at(top, s * 0.2), 0.014, 0.014, 6, paint);
      body.cylinder(at(top, s * 0.2), at(top, s * (w - 0.1)), 0.014, 0.014, 6, paint);
      body.cylinder(at(top, s * (w - 0.11)), at(top, s * w), 0.021, 0.021, 6, rubber);
    }
    body.cylinder(at(lerp(g.stem, top, 0.72), -0.165), at(lerp(g.stem, top, 0.72), 0.165), 0.011, 0.011, 6, paint);
  }
  // Drivetrain on the right (+x): the ring, a crank forward and one back, pedals, the chain.
  const bb = at(g.bb);
  body.cylinder([-0.06, bb[1], bb[2]], [0.06, bb[1], bb[2]], 0.025, 0.025, 6, metal);
  const crankStart = body.vertexCount;
  const silver = spec.style === 'bmx' ? black : chrome;
  body.cylinder([0.04, bb[1], bb[2]], [0.047, bb[1], bb[2]], g.ring, g.ring, 12, silver);
  const bones = new Array<number>(body.vertexCount).fill(0);
  // Lower the saddle for shorter legs. On a small frame the junction of the
  // seat tube, top tube and rear stays can move down with it.
  for (let i = 0; i < frameEnd; i++) {
    const [, y, z] = body.positions.slice(i * 3, i * 3 + 3);
    if (z > zf + g.seatTop[0] - 0.07 && y > g.stays[1] - 0.06) bones[i] = 2;
  }
  for (let i = postStart; i < saddleStart; i++) bones[i] = body.positions[i * 3 + 1] > (g.post[1] + g.seatTop[1]) / 2 ? 1 : 2;
  bones.fill(1, saddleStart, saddleEnd);
  bones.fill(3, crankStart);
  for (const s of [-1, 1]) {
    const toe = zf + g.bb[0] - s * Math.sqrt(g.crank ** 2 - g.pedalDrop ** 2),
      low = bb[1] - s * g.pedalDrop;
    body.cylinder([s * 0.06, bb[1], bb[2]], [s * (g.pedals - 0.085), low, toe], 0.012, 0.012, 4, black);
    while (bones.length < body.vertexCount) bones.push(3);
    body.box(s * (g.pedals - 0.045), low, toe, 0.09, 0.025, 0.07, black);
    while (bones.length < body.vertexCount) bones.push(s < 0 ? 4 : 5);
  }
  const cog = at(rear, 0.045);
  body.cylinder([0.035, cog[1], cog[2]], [0.06, cog[1], cog[2]], spec.style === 'bmx' ? 0.03 : 0.045, spec.style === 'bmx' ? 0.03 : 0.045, 8, silver);
  for (const s of [-1, 1]) body.cylinder([0.056, bb[1] + s * g.ring, bb[2]], [0.056, cog[1] + s * 0.045, cog[2]], 0.004, 0.004, 3, black);
  if (spec.style !== 'bmx') body.box(0.055, cog[1] - 0.12, cog[2] + 0.015, 0.025, 0.12, 0.05, black);
  while (bones.length < body.vertexCount) bones.push(0);
  return {
    seat: [0, tail[1] + 0.02, zf + lerp(nose, tail, 0.7)[0]] as Vec3, bars: at(g.stem), hand, grip, feet: bb,
    support: [g.pedals - 0.045, bb[1] + 0.0125, bb[2]] as Vec3,
    crank: { radius: g.crank, start: Math.asin(g.pedalDrop / g.crank), bones, post: g.post[1] - g.seatTop[1] },
  };
}

/** A solid cut from a side outline (z from the front axle, y), `half` wide either side, its edges beveled in. */
function slab(m: MeshData, outline: ZY[], zf: number, half: number | ((z: number, y: number) => number), paint: Paint, bevel = 0.02) {
  const h = typeof half === 'number' ? () => half : half;
  const cz = outline.reduce((t, p) => t + p[0], 0) / outline.length,
    cy = outline.reduce((t, p) => t + p[1], 0) / outline.length;
  const ring = (side: number, d: number) =>
    outline.map(([z, y]): Vec3 => {
      const l = Math.hypot(z - cz, y - cy) || 1;
      return [side * h(z, y) - side * (d > 0 ? bevel * 0.6 : 0), y - ((y - cy) / l) * d, zf + z - ((z - cz) / l) * d];
    });
  m.tube([ring(-1, bevel), ring(-0.82, 0), ring(0.82, 0), ring(1, bevel)], paint);
}

/** A curved band around a wheel (a fender): `inner` to `outer` radius about `hub`, from angle `a0` to `a1` (radians, 0 ahead, π/2 up). */
function band(m: MeshData, hub: ZY, zf: number, inner: number, outer: number, a0: number, a1: number, half: number, paint: Paint, steps = 8) {
  const rings: Vec3[][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const at = (r: number, x: number): Vec3 => [x, hub[1] + Math.sin(a) * r, zf + hub[0] - Math.cos(a) * r];
    rings.push([at(inner, -half * 0.8), at(inner, half * 0.8), at(outer, half), at(outer + 0.012, 0), at(outer, -half)]);
  }
  m.tube(rings, paint);
}

/** Twin swept lenses. Use one shape in the painted and illuminated meshes. */
function sportLenses(m: MeshData, zf: number, lit: boolean) {
  for (const side of [-1, 1]) {
    const edge = (d: number, scale: number): Vec3[] =>
      [[0.026, 0.735, -0.163], [0.108, 0.748, -0.157], [0.145, 0.835, -0.082], [0.044, 0.781, -0.135]].map(
        ([x, y, z]) => [side * (0.083 + scale * (x - 0.083)), 0.777 + scale * (y - 0.777), zf + z - d]);
    if (!lit) m.tube([edge(-0.052, 1.25), edge(0.004, 1.25), edge(0.008, 1)], black, { caps: false });
    m.polygon(orientToward(edge(lit ? 0.014 : 0.008, 1), [0, 1, zf - 1]), lit ? 0xfffbe8 : 0xe5f0f5);
  }
}

/**
 * A motorcycle's bodywork after its sheet ([spec 50](../../../specs/50-vehicle-silhouettes.md#closer-fit)):
 * side outlines measured in meters from the front axle back and up, cut as beveled slabs.
 */
function motorcycleBody(body: MeshData, spec: CarSpec, paint: Color, zf: number, zr: number) {
  const r = spec.wheelRadius,
    wb = zr - zf;
  const at = ([z, y]: ZY, x = 0): Vec3 => [x, y, zf + z];
  const coat = { bottom: shade(paint, -0.2), top: paint };
  const dark = 0x2b2d31,
    gold = 0xb08a4e;
  // Follow the castings with thin fins rather than whole stacked boxes.
  const fins = (width: number, start: ZY, end: ZY, length: number, color: Color) => {
    for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
      const z = start[0] + k * (end[0] - start[0]) / 4;
      const y = start[1] + k * (end[1] - start[1]) / 4;
      const p = (dz: number, dy: number) => at([z + dz, y + dy], side * width);
      body.polygon(orientToward([p(0, 0), p(length, 0), p(length, 0.014), p(0, 0.014)], [side, y, zf + z]), color);
    }
  };
  const fork = (top: ZY, x: number, upper: number, lower: number, uColor: Color, lColor: Color, split = 0.45) => {
    const knee: ZY = [top[0] * split, r + (top[1] - r) * split];
    for (const s of [-1, 1]) {
      tube(body, at(top, s * x), at(knee, s * x), upper, uColor);
      tube(body, at(knee, s * x), at([0, r], s * x), lower, lColor);
    }
  };
  const swingarm = (pivot: ZY, x: number, color: Color, depth = 0.07) => {
    for (const s of [-1, 1]) body.cylinder(at(pivot, s * x * 0.8), at([wb, r], s * x), depth / 2, depth / 2.6, 4, color);
  };
  // Spend the sport bike budget on the twin lamps. Its clip-ons
  // and mirror stalks are only a few pixels wide even in chase view.
  const sides = spec.style === 'sportBike' ? 4 : 6;
  const bar = (clamp: ZY, grip: ZY, half: number, color: Paint, grips: Color = rubber) => {
    for (const s of [-1, 1]) {
      body.cylinder(at(clamp, s * 0.06), at(grip, s * (half - 0.12)), 0.014, 0.014, sides, color);
      body.cylinder(at(grip, s * (half - 0.13)), at([grip[0] + 0.02, grip[1]], s * half), 0.02, 0.02, sides, grips);
    }
    return { bars: at(grip), grip: at([grip[0] + 0.02, grip[1]], half), hand: at([grip[0] + 0.01, grip[1]], half - 0.065) };
  };
  const mirrors = (base: ZY, head: ZY, x0: number, x1: number, color: Color, glass = 0x6a7480) => {
    for (const s of [-1, 1]) {
      body.cylinder(at(base, s * x0), at(head, s * x1), 0.007, 0.007, sides, color);
      body.box(s * x1, head[1] + 0.03, zf + head[0], 0.1, 0.065, 0.025, glass);
    }
  };
  const pegs = (p: ZY, x: number) => {
    for (const s of [-1, 1]) body.box(s * x, p[1], zf + p[0], 0.11, 0.025, 0.04, black);
  };
  const style = spec.style;
  if (style === 'dirtBike') {
    // A motocross bike: a beak of a fender, a number plate over the lamp, radiator shrouds, a
    // long flat seat running back to a tail that sweeps up, the silencer high on the right.
    fork([0.41, 1.21], 0.075, 0.027, 0.033, gold, dark, 0.5);
    for (const s of [-1, 1]) body.cylinder(at([0.06, 0.45], s * 0.08), at([0.22, 0.74], s * 0.08), 0.042, 0.036, 4, paint);
    for (const y of [1.21, 1.03]) body.box(0, y, zf + (y > 1.1 ? 0.41 : 0.33), 0.2, 0.04, 0.07, dark);
    const handles = bar([0.41, 1.23], [0.5, 1.27], 0.41, black);
    // The guards wrap around the bar ends, leaving the grips clear.
    for (const s of [-1, 1]) {
      body.box(s * 0.36, 1.27, zf + 0.425, 0.17, 0.06, 0.03, paint);
      body.box(s * 0.424, 1.27, zf + 0.485, 0.042, 0.04, 0.1, paint);
    }
    slab(body, [[0.25, 0.96], [0.31, 0.95], [0.46, 1.23], [0.42, 1.27]], zf, 0.11, coat, 0.01);
    slab(body, [[-0.38, 0.84], [-0.1, 0.92], [0.1, 0.95], [0.33, 0.99], [0.35, 0.94], [0.1, 0.875], [-0.1, 0.85], [-0.37, 0.815]], zf, 0.075, coat, 0.01);
    slab(body, [[0.31, 0.93], [0.6, 1.03], [0.68, 0.95], [0.62, 0.8], [0.46, 0.65], [0.32, 0.8]], zf, (z) => 0.2 - (z - 0.3) * 0.1, coat, 0.025);
    slab(body, [[0.6, 1.05], [0.64, 1.035], [1.42, 1.0], [1.45, 0.97], [1.0, 0.93], [0.64, 0.95]], zf, 0.12, black, 0.015);
    slab(body, [[0.95, 0.93], [1.55, 0.97], [1.5, 0.87], [1.25, 0.74], [1.07, 0.6], [1.0, 0.6], [0.92, 0.8]], zf, (z) => 0.15 - Math.max(0, z - 1.2) * 0.12, coat, 0.02);
    slab(body, [[1.3, 0.965], [1.76, 1.025], [1.75, 1.0], [1.4, 0.91], [1.3, 0.9]], zf, (z) => 0.12 - (z - 1.3) * 0.12, coat, 0.01);
    slab(body, [[0.56, 0.78], [0.86, 0.78], [0.94, 0.55], [0.9, 0.42], [0.75, 0.34], [0.55, 0.37], [0.52, 0.55]], zf, 0.13, { bottom: dark, top: 0x55595e }, 0.025);
    for (const [a, b] of [[[0.33, 1.0], [0.6, 0.4]], [[0.6, 0.95], [0.98, 0.62]], [[0.98, 0.62], [0.95, 0.45]]] as [ZY, ZY][])
      for (const s of [-1, 1]) tube(body, at(a, s * 0.06), at(b, s * 0.09), 0.018, dark);
    swingarm([0.94, 0.47], 0.08, chrome, 0.08);
    body.cylinder(at([0.99, 0.62]), at([1.02, 0.47]), 0.035, 0.035, 6, paint);
    body.cylinder(at([1.22, 0.69], 0.14), at([1.62, 0.93], 0.14), 0.06, 0.05, 8, chrome);
    // Join the shrouds to the tail over the exposed frame triangle.
    slab(body, [[0.58, 0.98], [0.99, 0.95], [1.02, 0.79], [0.74, 0.71], [0.55, 0.8]], zf, 0.114, coat);
    for (const side of [-1, 1]) {
      body.cylinder(at([0.72, 0.51], side * 0.118), at([0.72, 0.51], side * 0.154), 0.113, 0.094, 9, metal);
      body.cylinder(at([0.72, 0.51], side * 0.153), at([0.72, 0.51], side * 0.162), 0.053, 0.053, 6, dark);
      tube(body, at([0.53, 0.78], side * 0.126), at([0.87, 0.37], side * 0.14), 0.023, chrome);
    }
    fins(0.124, [0.58, 0.636], [0.6, 0.731], 0.21, metal);
    // Carry the lens on the end of the upswept rear mudguard.
    body.box(0, 0.99, zf + 1.736, 0.124, 0.05, 0.055, 0xc33228);
    pegs([0.89, 0.44], 0.2);
    return { seat: at([1.0, 1.0]), ...handles, feet: at([0.89, 0.44]), support: at([0.89, 0.4525], 0.233), lights: { head: at([0.25, 1.1]), tail: at([1.768, 0.99]) } };
  }
  if (style === 'sportBike') {
    // A sport bike: a nose fairing with twin lamps under a smoked screen, a fat tank, a stepped
    // seat and a short pointed tail, clip-on bars and mirrors on the fairing.
    fork([0.25, 0.88], 0.09, 0.025, 0.035, gold, dark, 0.55);
    slab(body, [[-0.155, 0.72], [-0.1, 0.8], [0.07, 0.95], [0.22, 0.9], [0.26, 0.78], [0.17, 0.62], [0.04, 0.6], [-0.12, 0.66]], zf, (z, y) => 0.13 + Math.max(0, z) * 0.45 + (y - 0.6) * 0.25, coat, 0.03);
    slab(body, [[0.12, 0.62], [0.26, 0.8], [0.45, 0.83], [0.6, 0.7], [0.56, 0.5], [0.45, 0.36], [0.32, 0.14], [0.3, 0.55]], zf, (_, y) => 0.15 + Math.max(0, y - 0.3) * 0.17, coat, 0.03);
    slab(body, [[0.31, 0.135], [0.75, 0.13], [1.12, 0.18], [1.1, 0.25], [0.8, 0.3], [0.45, 0.36]], zf, 0.12, dark, 0.02);
    slab(body, [[-0.02, 0.86], [0.19, 1.15], [0.27, 1.07], [0.12, 0.9]], zf, (z) => 0.06 + z * 0.3, 0x2c3138, 0.008);
    slab(body, [[0.38, 0.92], [0.46, 0.975], [0.63, 1.015], [0.86, 1.0], [0.94, 0.88], [0.9, 0.79], [0.6, 0.72], [0.42, 0.77]], zf, (z) => 0.19 - Math.max(0, z - 0.7) * 0.25, coat, 0.04);
    slab(body, [[0.88, 0.83], [1.0, 0.85], [1.15, 0.875], [1.27, 0.935], [1.3, 0.9], [1.1, 0.8], [0.9, 0.78]], zf, 0.13, black, 0.02);
    slab(body, [[1.08, 0.86], [1.3, 1.0], [1.67, 1.035], [1.66, 1.0], [1.4, 0.89], [1.15, 0.78]], zf, (z) => 0.12 - (z - 1.08) * 0.13, coat, 0.02);
    slab(body, [[1.5, 0.97], [1.6, 0.97], [1.76, 0.66], [1.7, 0.64]], zf, 0.05, black, 0.01);
    slab(body, [[0.24, 0.86], [0.42, 0.88], [1.0, 0.62], [1.02, 0.45], [0.9, 0.42], [0.3, 0.72]], zf, 0.11, dark, 0.02);
    slab(body, [[0.9, 0.8], [1.4, 0.9], [1.5, 0.8], [1.3, 0.62], [1.02, 0.52]], zf, 0.09, dark, 0.02);
    slab(body, [[-0.17, 0.58], [0.0, 0.635], [0.12, 0.62], [0.08, 0.58], [-0.12, 0.55]], zf, 0.07, coat, 0.01);
    slab(body, [[0.57, 0.6], [0.9, 0.6], [0.96, 0.4], [0.85, 0.2], [0.6, 0.2], [0.55, 0.4]], zf, 0.15, { bottom: dark, top: 0x3b3e43 }, 0.03);
    sportLenses(body, zf, false);
    for (const side of [-1, 1]) {
      // The intake follows the taper of the side fairing.
      const vent = (z: number, y: number): Vec3 => at([z, y], side * (0.141 + (y - 0.3) * 0.17));
      body.polygon(orientToward([vent(0.303, 0.697), vent(0.527, 0.697), vent(0.455, 0.505), vent(0.37, 0.582)],
        [side, 0.6, zf + 0.4]), dark);
      // Two stamped faces lie on the flat engine case. The cylinders
      // underneath would be completely enclosed by the casting.
      const cover = (r: number, x: number, color: Color) => {
        const points = Array.from({ length: 8 }, (_, i) => at(
          [0.735 + r * Math.cos(i * Math.PI / 4), 0.421 + r * Math.sin(i * Math.PI / 4)], side * x));
        body.polygon(orientToward(points, [side, 0.421, zf + 0.735]), color);
      };
      cover(0.103, 0.138, metal);
      cover(0.072, 0.142, dark);
    }
    // Fit the red daylight lens under the tip of the tail, behind
    // the existing illuminated face and clear of the license bracket.
    body.polygon([at([1.666, 0.978], -0.06), at([1.666, 0.978], 0.06), at([1.666, 1.02], 0.046), at([1.666, 1.02], -0.046)], 0xd63331);
    swingarm([0.96, 0.5], 0.1, dark, 0.09);
    body.cylinder(at([1.05, 0.33], 0.12), at([1.35, 0.4], 0.14), 0.06, 0.05, 6, dark);
    const handles = bar([0.28, 0.9], [0.42, 0.88], 0.34, black);
    mirrors([0.12, 0.92], [0.1, 1.0], 0.22, 0.36, black, dark);
    pegs([0.92, 0.45], 0.18);
    return { seat: at([1.02, 0.88]), ...handles, feet: at([0.92, 0.45]), support: at([0.92, 0.4625], 0.221), lights: { head: at([-0.1, 0.77]), tail: at([1.66, 1.0]) } };
  }
  if (style === 'scooter') {
    // A step-through scooter: a domed fender, a leg shield up into the headset with its round
    // lamp, a flat floor with a mat, a bulbous cowl under a long seat.
    slab(body, [[-0.19, 0.43], [-0.1, 0.55], [0.02, 0.6], [0.14, 0.59], [0.23, 0.29], [0.18, 0.28], [0.08, 0.5], [-0.05, 0.5], [-0.15, 0.4]], zf, (_, y) => 0.06 + (y - 0.28) * 0.18, coat, 0.03);
    slab(body, [[0.11, 0.62], [0.23, 0.96], [0.31, 0.93], [0.37, 0.51], [0.42, 0.37], [0.35, 0.3], [0.23, 0.3], [0.16, 0.4]], zf, (_, y) => (y > 0.85 ? 0.22 - (y - 0.85) * 0.8 : 0.22), coat, 0.03);
    slab(body, [[0.22, 0.99], [0.25, 1.13], [0.31, 1.18], [0.45, 1.12], [0.47, 1.02], [0.4, 0.95], [0.28, 0.93]], zf, (_, y) => 0.1 + Math.max(0, 0.07 - Math.abs(y - 1.04)) * 1.6, coat, 0.03);
    body.cylinder(at([0.25, 1.075]), at([0.205, 1.075]), 0.085, 0.08, 10, chrome);
    body.cylinder(at([0.207, 1.075]), at([0.2, 1.075]), 0.07, 0.07, 10, 0xfff3cf);
    slab(body, [[0.35, 0.3], [0.42, 0.37], [0.76, 0.38], [0.8, 0.3], [0.75, 0.25], [0.4, 0.25]], zf, 0.14, coat, 0.02);
    body.box(0, 0.385, zf + 0.6, 0.2, 0.012, 0.32, black);
    slab(body, [[0.74, 0.38], [0.73, 0.67], [1.0, 0.7], [1.47, 0.68], [1.6, 0.55], [1.58, 0.38], [1.45, 0.31], [0.9, 0.3]], zf, (_, y) => 0.19 + Math.min(0.05, (0.62 - Math.abs(y - 0.5)) * 0.1), coat, 0.05);
    slab(body, [[0.71, 0.73], [0.72, 0.81], [1.0, 0.84], [1.4, 0.88], [1.43, 0.8], [1.38, 0.72], [0.9, 0.7]], zf, 0.14, black, 0.025);
    // Close the air gap below the saddle and carry the grab rail
    // back around the pillion. Vents sit on the flat of the cowl.
    slab(body, [[0.79, 0.635], [0.8, 0.762], [1.36, 0.771], [1.46, 0.629]], zf, 0.15, coat);
    fins(0.216, [1.19, 0.444], [1.125, 0.575], 0.235, dark);
    for (const side of [-1, 1]) {
      const mount = at([1.324, 0.681], side * 0.162), tip = at([1.514, 0.839], side * 0.153);
      tube(body, mount, tip, 0.019, chrome);
      tube(body, tip, at([1.58, 0.839], side * 0.123), 0.019, chrome);
    }
    tube(body, at([1.58, 0.839], -0.123), at([1.58, 0.839], 0.123), 0.019, chrome);
    body.box(0, 0.556, zf + 1.571, 0.201, 0.103, 0.061, 0xbc3027);
    body.box(0.06, 0.24, zf + 1.3, 0.12, 0.17, 0.42, metal);
    tube(body, at([0.24, 0.92], -0.05), at([0.02, r], -0.05), 0.022, metal);
    const handles = bar([0.42, 1.03], [0.47, 1.03], 0.37, coat);
    mirrors([0.42, 1.1], [0.53, 1.25], 0.2, 0.36, chrome, 0x6a7480);
    return { seat: at([0.86, 0.88]), ...handles, feet: at([0.6, 0.39]), support: at([0.55, 0.391], 0.09), lights: { head: at([0.19, 1.075]), tail: at([1.6, 0.56]) } };
  }
  // A cruiser: deep fenders round both wheels, a raked chrome fork and a lamp bucket, a teardrop
  // tank, a low stepped seat, a V-twin with its pipes swept back along the right.
  const hub: ZY = [0, r],
    back: ZY = [wb, r],
    // Chrome on a black bike, toned as the sheet shows it: mostly reflected dark.
    polished = 0x8c9196;
  band(body, hub, zf, r + 0.035, r + 0.075, 0.4, Math.PI + 0.25, 0.085, coat, 10);
  band(body, back, zf, r + 0.04, r + 0.08, 0.75, Math.PI - 0.3, 0.13, coat);
  slab(body, [[1.33, 0.74], [1.6, 0.74], [1.55, 0.52], [1.33, 0.55]], zf, 0.13, coat, 0.02);
  fork([0.42, 1.0], 0.1, 0.026, 0.026, polished, polished, 0.5);
  body.cylinder(at([0.33, 0.95]), at([0.2, 0.95]), 0.085, 0.09, 10, chrome);
  body.cylinder(at([0.202, 0.95]), at([0.195, 0.95]), 0.075, 0.075, 10, 0xfff3cf);
  slab(body, [[0.49, 0.96], [0.55, 1.0], [0.75, 0.975], [1.01, 0.8], [0.98, 0.76], [0.6, 0.82], [0.5, 0.88]], zf, (z) => 0.19 - Math.max(0, z - 0.75) * 0.2, coat, 0.04);
  slab(body, [[0.98, 0.8], [1.05, 0.76], [1.2, 0.75], [1.33, 0.8], [1.4, 0.89], [1.73, 0.89], [1.75, 0.84], [1.6, 0.78], [1.25, 0.68], [1.0, 0.7]], zf, 0.16, black, 0.03);
  slab(body, [[1.0, 0.72], [1.3, 0.7], [1.15, 0.5], [1.0, 0.55]], zf, 0.12, coat, 0.02);
  slab(body, [[0.6, 0.45], [1.0, 0.45], [1.05, 0.3], [0.9, 0.23], [0.62, 0.24]], zf, 0.13, { bottom: 0x6c7075, top: 0xa9aeb2 }, 0.03);
  // The V-twin's finned cylinders, as wide as the real heads.
  slab(body, [[0.64, 0.42], [0.5, 0.7], [0.55, 0.75], [0.7, 0.75], [0.78, 0.45]], zf, 0.15, { bottom: 0x3c3f43, top: 0x6a6e73 }, 0.03);
  slab(body, [[0.8, 0.45], [0.86, 0.75], [1.01, 0.75], [1.04, 0.7], [0.92, 0.42]], zf, 0.15, { bottom: 0x3c3f43, top: 0x6a6e73 }, 0.03);
  tube(body, at([0.42, 1.0]), at([0.48, 0.25]), 0.025, black);
  for (const [path, x] of [
    [[[0.56, 0.5], [0.62, 0.22], [1.75, 0.22]], 0.12],
    [[[0.98, 0.5], [1.0, 0.36], [1.75, 0.36]], 0.14],
  ] as [ZY[], number][])
    for (let i = 1; i < path.length; i++) body.cylinder(at(path[i - 1], x), at(path[i], x), 0.045, 0.045, 6, polished);
  for (const s of [-1, 1]) body.box(s * 0.22, 0.3, zf + 0.62, 0.14, 0.025, 0.28, black);
  // Carry the teardrop tank on a continuous spine over the twin.
  tube(body, at([0.42, 0.93]), at([1.11, 0.68]), 0.047, black);
  tube(body, at([0.47, 0.28]), at([1.15, 0.35]), 0.037, black);
  tube(body, at([1.15, 0.35]), at([1.23, 0.67]), 0.031, black);
  fins(0.137, [0.623, 0.528], [0.554, 0.701], 0.126, chrome);
  fins(0.137, [0.845, 0.528], [0.882, 0.701], 0.106, chrome);
  for (const side of [-1, 1])
    body.cylinder(at([0.798, 0.365], side * 0.109), at([0.798, 0.365], side * 0.143), 0.113, 0.095, 8, polished);
  // Pull-back bars: up out of the clamp, then back and out to the grips.
  for (const s of [-1, 1]) {
    body.cylinder(at([0.42, 1.03], s * 0.05), at([0.48, 1.13], s * 0.12), 0.014, 0.014, 6, polished);
    body.cylinder(at([0.48, 1.13], s * 0.12), at([0.58, 1.1], s * 0.25), 0.014, 0.014, 6, polished);
    body.cylinder(at([0.58, 1.1], s * 0.25), at([0.62, 1.08], s * 0.37), 0.02, 0.02, 6, rubber);
  }
  mirrors([0.55, 1.1], [0.62, 1.25], 0.22, 0.33, polished, 0x3a3f45);
  for (const s of [-1, 1]) {
    body.cylinder(at([0.27, 0.87], s * 0.15), at([0.23, 0.87], s * 0.17), 0.025, 0.025, 6, 0xf08a1c);
    body.cylinder(at([1.88, 0.63], s * 0.13), at([1.92, 0.63], s * 0.15), 0.025, 0.025, 6, 0xf08a1c);
  }
  return { seat: at([1.15, 0.76]), bars: at([0.6, 1.12]), grip: at([0.62, 1.08], 0.37), hand: at([0.6, 1.09], 0.31), feet: at([0.62, 0.3]), support: at([0.62, 0.3125], 0.245), lights: { head: at([0.19, 0.95]), tail: at([1.98, 0.68]) } };
}

export function bikeModel(spec: CarSpec, paint: Color = spec.paint): BikeModel {
  const r = spec.wheelRadius,
    wb = spec.wheelbase;
  const zf = -wb / 2 - spec.cgBehind,
    zr = wb / 2 - spec.cgBehind;
  const F: Vec3 = [0, r, zf],
    R: Vec3 = [0, r, zr];
  const body = new MeshData();
  const motorcycle = spec.bike === 'motorcycle';
  const style = spec.style;
  const frame = motorcycle ? motorcycleBody(body, spec, paint, zf, zr) : bicycle(body, spec, paint, zf, zr);
  const lights = 'lights' in frame ? frame.lights : undefined;

  const spoked = !motorcycle || style === 'dirtBike';
  const rim = motorcycle ? (style === 'cruiser' ? 0x7a7f85 : style === 'scooter' ? 0x9aa0a4 : 0x2c2e31) : 0xb8bcc0;
  // The narrow visual tread is independent of the paired physics contacts.
  const tread =
    style === 'roadBike'
      ? 0.032
      : style === 'bmx'
        ? 0.07
        : style === 'mountainBike'
          ? 0.075
          : style === 'scooter' || style === 'dirtBike'
            ? 0.12
            : 0.155;
  // Bicycle tires stand this deep off their rims.
  const depth = motorcycle ? undefined : style === 'roadBike' ? 0.026 : style === 'bmx' ? 0.058 : 0.062;
  const tire = wheel(r, Math.min(spec.wheelWidth, tread), spoked, motorcycle ? rim : style === 'bmx' ? 0x3c3f42 : 0xc2c6ca, depth, style === 'sportBike');
  const lamps = new MeshData();
  const halos = new MeshData();
  const brakes = new MeshData();
  if (lights) {
    const [hx, hy, hz] = lights.head,
      [, ty, tz] = lights.tail;
    if (style === 'sportBike') sportLenses(lamps, zf, true);
    else lamps.box(hx, hy, hz + 0.01, 0.12, 0.08, 0.02, 0xfffbe8);
    lamps.box(0, ty, tz, 0.12, 0.05, 0.02, rearLamps.running);
    brakes.box(0, ty, tz + 0.015, 0.14, 0.065, 0.02, rearLamps.braking);
    lampHalo(halos, 0, hy, hz - 0.08, headTailHalos.head.radius * 0.8, headTailHalos.head.color);
    lampHalo(halos, 0, ty, tz + 0.08, headTailHalos.tail.radius * 0.8, headTailHalos.tail.color);
  }
  return {
    body,
    wheel: tire,
    wheels: [
      { position: F, radius: r, steer: true },
      { position: R, radius: r, steer: false },
    ],
    lamps,
    halos,
    brakes,
    beam: motorcycle ? headlightPool(frontOf(body), 0.15) : undefined,
    style,
    ...frame,
  };
}
