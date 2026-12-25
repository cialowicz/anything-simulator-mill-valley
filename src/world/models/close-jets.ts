// The detailed jets (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): the F-16 and the
// TS-11 Iskra, on the plain models' stations, wings, gear pivots and flaps.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { Airframe, endCap, finRib, finSkin, hull, mouth, nozzle, pod, rings, shell, shrunk, strut, tip, tire, wingRib, wingSkin, type Rib, type WingPlan } from './close-air';
import { glassy, lerp, pad, patch, pipe, rect, seam, signText, turned, type P2, type Skin } from './close-skin';
import { rocketPod } from './close-copters';
import { surface, type Panel } from './flight-surfaces';
import type { VehicleModel } from './types';

const oleo = 0xd9dde0,
  legPaint = 0xcfd3d2,
  cabin = 0x2b2f32;

/** A canopy standing on a fuselage: glass from its first rib to `glazed`, painted behind, with frames and a rail along its sill. */
function canopy(f: Airframe, ribs: Rib[], sill: number, glazed: number, frames: number[], paint: Color, frame: Color) {
  const h = hull(ribs, { around: 18, every: 0.22 });
  const [front, back] = [ribs[0].z, ribs[ribs.length - 1].z];
  const above = (a: number, b: number): P2[] => [...h.line([[a, sill], [b, sill]], 0.22), [b, h.crown], [a, h.crown]];
  patch(f.trim, h, above(front, glazed), glassy, { layer: 1 });
  if (back > glazed) patch(f.skin, h, above(glazed, back), paint);
  for (const z of frames) {
    seam(f.trim, h, [h.on(z, sill), [z, h.crown]], 0.055, frame, { off: 0.008, layer: 1 });
    // Seen from the seat, too.
    pipe(f.trim, h.ring(z, -0.012).filter((p) => p[1] >= sill), 0.02, frame, { sides: 5, caps: false });
  }
  seam(f.trim, h, h.line([[front + 0.02, sill + 0.02], [glazed, sill + 0.02]], 0.22), 0.05, frame, { off: 0.008, layer: 1 });
  return h;
}

/** Folding legs in place of the plain ones: same pivots, axes and angles. */
const legs = (plain: VehicleModel, meshes: MeshData[]): VehicleModel['gear'] => plain.gear!.map((g, i) => ({ ...g, mesh: meshes[i] }));

/** An oleo leg from the pivot down to a fork or axle: a painted cylinder, a bright piston and its links. */
function oleoLeg(m: MeshData, a: Vec3, b: Vec3, r: number, back: number) {
  const mid: Vec3 = [lerp(a[0], b[0], 0.56), lerp(a[1], b[1], 0.56), lerp(a[2], b[2], 0.56)];
  pipe(m, [a, mid], r, legPaint, { sides: 12 });
  pipe(m, [[lerp(a[0], b[0], 0.52), lerp(a[1], b[1], 0.52), a[2]], mid], r * 1.22, shade(legPaint, -0.12), { sides: 12 });
  pipe(m, [mid, b], r * 0.62, oleo, { sides: 10 });
  const elbow: Vec3 = [lerp(mid[0], b[0], 0.45), lerp(mid[1], b[1], 0.45), b[2] + back];
  pipe(m, [mid, elbow, b], r * 0.26, shade(legPaint, -0.2), { sides: 6 });
}

/** A gear door hanging by a leg: a thin rounded plate, painted outside. */
const door = (m: MeshData, x: number, y0: number, y1: number, z0: number, z1: number, paint: Color) => pad(m, [x - 0.012, y0, z0], [x + 0.012, y1, z1], 0.01, paint);

/** Lines across a wing's top and underside: spars and ribs. */
function wingLines(m: MeshData, plan: WingPlan, spans: number[], spars: number[], line: Color, wide = 0.012) {
  const nodes = [0.01, 0.05, 0.14, 0.3, 0.5, 0.66];
  for (const side of [1, -1] as const) {
    const skin = wingSkin(plan, side, [spans[0]]);
    for (const x of spans) for (let i = 2; i < nodes.length; i++) seam(m, skin, [[x, nodes[i - 1]], [x, nodes[i]]], wide, line, { off: 0.003 });
    for (const f of spars) seam(m, skin, [[spans[0], f], [spans[spans.length - 1], f]], wide / 2, line, { off: 0.003 });
  }
}

/** A pair of ejection seats' worth of seat at z: a bucket, back and headrest. */
function seat(m: MeshData, y: number, z: number) {
  pad(m, [-0.21, y - 0.32, z - 0.02], [0.21, y + 0.34, z + 0.08], 0.03, 0x2c2d2f);
  pad(m, [-0.13, y + 0.3, z - 0.07], [0.13, y + 0.47, z + 0.06], 0.03, 0x4a4338);
}

function falcon(spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel {
  const f = new Airframe();
  const { paint, trim: dark } = spec,
    pale = shade(paint, 0.06),
    radome = 0x7d858a,
    line = shade(paint, -0.25),
    bounds = { y0: 0.9, y1: 3.2 };
  const nose = -spec.length / 2 + 0.1;
  const h = hull(
    [
      { z: nose, y0: 2.0, y1: 2.08, w: 0.035, top: 2, bottom: 2 },
      { z: nose + 0.25, y0: 1.93, y1: 2.17, w: 0.14, top: 2, bottom: 2 },
      { z: nose + 0.7, y0: 1.84, y1: 2.28, w: 0.265, top: 2, bottom: 2 },
      { z: -5.8, y0: 1.72, y1: 2.45, w: 0.45, top: 2.1, bottom: 2.1 },
      { z: -4.6, y0: 1.56, y1: 2.6, w: 0.58, top: 2.2, bottom: 2.4 },
      { z: -3.4, y0: 1.5, y1: 2.66, w: 0.67, top: 2.2, bottom: 2.6 },
      { z: -2.0, y0: 1.48, y1: 2.78, w: 0.8, top: 2, bottom: 2.8 },
      { z: 0, y0: 1.48, y1: 2.9, w: 0.9, top: 1.9, bottom: 2.8 },
      { z: 2.5, y0: 1.5, y1: 2.88, w: 0.87, top: 1.9, bottom: 2.6 },
      { z: 5, y0: 1.52, y1: 2.72, w: 0.74, top: 2, bottom: 2.3 },
      { z: 6.5, y0: 1.5, y1: 2.54, w: 0.53, top: 2, bottom: 2 },
    ],
    { around: 18, every: 0.45 },
  );
  const join = nose + 1.65;
  shell(f.skin, h, radome, [], nose, join);
  shell(f.skin, h, (p) => (p[1] < 1.8 ? pale : paint), [], join);
  endCap(f.skin, h, nose, -1, radome);
  endCap(f.skin, h, 6.5, 1, 0x2b2d2f);
  // The anti-glare panel, the pitot, the slime lights and the panel lines.
  patch(f.trim, h, [[join + 0.05, h.crown], h.over(join + 0.05, 0.17), h.over(-4.9, 0.24), h.over(-4.3, 0.3), [-4.3, h.crown]], 0x33383b, { off: 0.003, layer: 1 });
  turned(f.one, [0, 2.04, nose + 0.03], [0, 0, -1], [[0, 0.036], [0.04, 0.02], [0.075, 0.018], [0.13, 0.006]], 0x9aa0a4, { sides: 8 });
  rings(f.trim, h, [join, -4.7, [-1.1, 1.55, 2.5], [0.9, 1.55, 2.8], [2.6, 1.55, 2.8], 4.2, 5.7], line, 0.014);
  for (const [z0, z1, y] of [[-5.3, -4.8, 2.12], [3.1, 3.7, 2.3]]) patch(f.trim, h, [h.on(z0, y), h.on(z1, y), h.on(z1, y + 0.07), h.on(z0, y + 0.07)], 0xb9bf9a, { off: 0.006, layer: 2 });
  seam(f.trim, h, h.line([[-4.4, 1.85], [-3.7, 1.85], [-3.7, 2.2], [-4.4, 2.2]], 0.4), 0.01, line, { closed: true });
  seam(f.trim, h, h.line([[-0.8, 2.3], [0.5, 2.34], [0.5, 2.62], [-0.8, 2.56]], 0.4), 0.01, line, { closed: true });

  // The chin intake: a wide smile of a mouth with a splitter, running back along the belly.
  const ih = pod(
    f.one,
    [
      { z: -4.3, y0: 0.94, y1: 1.56, w: 0.58, top: 5, bottom: 2.6, mid: 0.72 },
      { z: -3.0, y0: 0.94, y1: 1.66, w: 0.6, top: 5, bottom: 2.8, mid: 0.7 },
      { z: 0.5, y0: 1.02, y1: 1.7, w: 0.62, top: 4, bottom: 3, mid: 0.6 },
      { z: 3.3, y0: 1.12, y1: 1.72, w: 0.56, top: 3, bottom: 2.6 },
      { z: 5.2, y0: 1.42, y1: 1.72, w: 0.36, top: 2.4, bottom: 2.4 },
    ],
    0,
    (p) => (p[2] < -4 ? shade(dark, 0.08) : pale),
    { around: 14, every: 0.6, caps: null, more: (m, g) => rings(m, g, [-3.6, -1.9, 0.0, 2.1], line, 0.014) },
  );
  mouth(f.one, ih, 0, -4.3, -1, { lip: 0.05, deep: 0.5, color: shade(dark, 0.08) });
  pad(f.one, [-0.02, 0.98, -4.2], [0.02, 1.5, -3.85], 0.012, dark);
  // Ventral fins, and the strakes aft that carry the tailplanes, with the speed brakes at their ends.
  strut(f.trim, [0.42, 1.52, 4.1], [0.56, 0.96, 4.45], [1.3, 0.75], [0.05, 0.03], dark, 8);
  pod(f.trim, [{ z: 2.6, y0: 1.86, y1: 2.04, w: 0.16 }, { z: 4.4, y0: 1.82, y1: 2.04, w: 0.22 }, { z: 6.6, y0: 1.84, y1: 2.02, w: 0.16 }, { z: 7.1, y0: 1.9, y1: 1.96, w: 0.13 }], 0.72, paint, { around: 6, every: 0.9 });

  // The canopy: one bubble, a bow behind the pilot's head, and the fairing down to the spine.
  canopy(
    f,
    [
      { z: -4.5, y0: 2.42, y1: 2.58, w: 0.12, top: 2, bottom: 2 },
      { z: -4.15, y0: 2.24, y1: 2.86, w: 0.33, top: 2, bottom: 2 },
      { z: -3.75, y0: 2.1, y1: 3.12, w: 0.43, top: 2, bottom: 2 },
      { z: -3.1, y0: 2.0, y1: 3.33, w: 0.49, top: 2.1, bottom: 2 },
      { z: -2.4, y0: 2.0, y1: 3.31, w: 0.48, top: 2.1, bottom: 2 },
      { z: -1.6, y0: 2.0, y1: 3.09, w: 0.42, top: 2, bottom: 2 },
      { z: -0.7, y0: 2.1, y1: 2.87, w: 0.32, top: 2, bottom: 2 },
      { z: 0.2, y0: 2.2, y1: 2.78, w: 0.24, top: 2, bottom: 2 },
    ],
    2.54,
    -1.15,
    [-2.2, -1.15],
    paint,
    0x565d62,
  );
  // What shows below the glass from the seat.
  patch(f.trim, h, [[-4.2, h.crown], h.over(-4.2, 0.28), h.over(-3.6, 0.38), h.over(-1.4, 0.36), [-1.4, h.crown]], cabin, { off: 0.004, layer: 1 });
  seat(f.one, spec.eye[1] - 0.42, spec.eye[2] + 0.24);

  // Strakes blending into the cropped delta, its missiles on their rails.
  const strake: WingPlan = (x) => ({ le: -4.3 + 3.1 * (Math.max(0, Math.abs(x) - 0.45) / 0.95) ** 0.75, te: 0.2, y: 2.03, t: 0.09 });
  f.foils.tube([-1.4, -1.15, -0.85, -0.6, 0.6, 0.85, 1.15, 1.4].map((x) => wingRib(x, strake(x).le, 0.2, 2.03, 0.09)), paint, bounds);
  const tipX = 4.6;
  const wing: WingPlan = (x) => {
    const t = Math.max(0, (Math.abs(x) - 0.9) / (tipX - 0.9));
    return { le: -1.0 + 3.0 * t, te: 3.0 + 0.2 * t, y: spec.wingHeight - 0.04 * t, t: 0.2 - 0.12 * t };
  };
  const at = (x: number) => {
    const w = wing(x);
    return wingRib(x, w.le, w.te, w.y, w.t);
  };
  surface(f.foils, panels, 'aileron', 3.41, [-tipX, -2.7, -0.9, 0.9, 2.7, tipX].map(at), (_, side) => (side <= 6 ? pale : paint), bounds);
  wingLines(f.trim, wing, [1.5, 2.5, 3.4], [0.14, 0.62], line, 0.014);
  for (const [x, y, z] of spec.fighter!.rails) {
    const s = Math.sign(x);
    pad(f.one, [Math.min(s * 4.58, s * 4.87), y - 0.045, 1.75], [Math.max(s * 4.58, s * 4.87), y + 0.035, 3.25], 0.02, dark);
    turned(f.one, [x, y, z], [0, 0, 1], [[0, 0, 0x202325], [0.02, 0.03, 0x202325], [0.09, 0.062, 0x3a3c3e], [0.12, 0.065], [0.7, 0.065], [0.7, 0.066, 0xb98a3a], [0.76, 0.066, 0xb98a3a], [0.76, 0.065], [2.9, 0.065], [2.9, 0.045, 0x2a2c2e], [2.86, 0, 0x2a2c2e]], 0xe4e6e2, { sides: 12 });
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2,
        out = (r: number, dz: number): Vec3 => [x + Math.cos(a) * r, y + Math.sin(a) * r, z + dz];
      strut(f.one, out(0.05, 0.48), out(0.2, 0.55), [0.2, 0.07], [0.014, 0.008], 0xcfd2cf, 4);
      strut(f.one, out(0.05, 2.68), out(0.24, 2.76), [0.4, 0.26], [0.014, 0.008], 0xcfd2cf, 4);
    }
  }
  const stab = (x: number) => {
    const t = Math.abs(x) / 2.75;
    return wingRib(x, 5.5 + 1.3 * t, 7.4 + 0.05 * t, 1.92, 0.1 - 0.05 * t);
  };
  surface(f.foils, panels, 'stabilator', 0.7, [-2.75, -0.7, 0.7, 2.75].map(stab), paint, bounds);
  // The fin on its long base, with the fairing at its foot, a dark cap and the unit's letters.
  const finAt = (y: number) => {
    const rows = [[2.6, 3.2, 7.2, 0.24], [3.0, 4.1, 7.22, 0.19], [3.6, 4.65, 7.25, 0.16], [spec.height - 0.15, 6.1, 7.3, 0.1], [spec.height, 6.2, 7.3, 0.08]];
    const i = Math.max(1, rows.findIndex((q, k) => k > 0 && q[0] >= y - 1e-9)),
      [a, b] = [rows[i - 1], rows[i]],
      t = (y - a[0]) / (b[0] - a[0]);
    return { le: lerp(a[1], b[1], t), te: lerp(a[2], b[2], t), t: lerp(a[3], b[3], t) };
  };
  const fin = (y: number) => {
    const q = finAt(y);
    return finRib(y, q.le, q.te, q.t);
  };
  surface(f.foils, panels, 'rudder', 3.6, [2.6, 3.0, 3.6, 4.2, spec.height - 0.15, spec.height].map(fin), (i) => (i === 4 ? dark : paint), { y0: 0.9, y1: 5 });
  pod(f.one, [{ z: 5.6, y0: 2.72, y1: 2.9, w: 0.13 }, { z: 6.6, y0: 2.66, y1: 3.02, w: 0.17 }, { z: 7.2, y0: 2.7, y1: 2.98, w: 0.16 }, { z: 7.38, y0: 2.76, y1: 2.92, w: 0.1 }], 0, paint, { around: 6, every: 0.8 });
  const side = finSkin(finAt);
  for (const [m, run] of [[f.one, -1], [f.left, 1]] as const) {
    signText(m, side, 'MV', run, 6.0, 3.85, 0.055, 0x3c4347, 0.006);
    signText(m, side, '84', run, 6.28, 3.6, 0.028, 0x3c4347, 0.006);
  }
  for (const y of [3.25, 4.45]) seam(f.trim, side, [[finAt(y).le + 0.1, y], [lerp(finAt(y).le, finAt(y).te, 0.7), y]], 0.014, line, { off: 0.004 });
  // The gun's port and its blast trough, antennas, and the round nozzle of overlapping petals.
  const [gx, gy, gz] = spec.fighter!.gun;
  pod(f.one, [{ z: gz - 0.1, y0: gy - 0.05, y1: gy + 0.05, w: 0.05 }, { z: gz + 0.3, y0: gy - 0.09, y1: gy + 0.09, w: 0.09 }, { z: gz + 1.4, y0: gy - 0.08, y1: gy + 0.08, w: 0.07 }], gx, shade(paint, -0.08), { around: 6, every: 0.8 });
  turned(f.one, [gx, gy, gz - 0.07], [0, 0, -1], [[0, 0.045], [0.05, 0.04], [0.05, 0.026, 0x111213], [0.02, 0, 0x111213]], 0x2c2f31, { sides: 10 });
  strut(f.one, [0, 1.7, -5.3], [0, 1.52, -5.22], [0.2, 0.12], [0.025, 0.015], dark, 6);
  strut(f.one, [0, 2.86, 1.9], [0, 3.06, 1.98], [0.24, 0.13], [0.025, 0.015], dark, 6);
  nozzle(f.one, 2.0, 6.4, 7.42, 0.52, 0.44, 0x55585a, 16);

  // Gear: a forked nose leg, and mains splayed out of the belly.
  const r = spec.wheelRadius,
    mg = spec.gear[2];
  const front = new MeshData(),
    axle = r - 1.0;
  oleoLeg(front, [0, 0.05, 0], [0, axle + 0.3, 0], 0.062, 0.14);
  for (const s of [-1, 1]) pipe(front, [[0, axle + 0.36, 0], [s * 0.14, axle + 0.33, 0], [s * 0.145, axle, 0]], 0.026, legPaint, { sides: 8 });
  pipe(front, [[-0.15, axle, 0], [0.15, axle, 0]], 0.03, oleo, { sides: 8 });
  turned(front, [0, -0.2, -0.07], [0, 0, -1], [[0, 0.055], [0.05, 0.06], [0.055, 0, 0xf4f2dc]], legPaint, { sides: 12 });
  door(front, 0.2, -0.45, 0.02, 0.05, 0.6, pale);
  const main = (s: number) => {
    const leg = new MeshData(),
      out = Math.abs(mg[0]) * 0.4,
      down = r - 1.45;
    oleoLeg(leg, [0, 0.04, 0], [s * (out - 0.13), down + 0.05, 0], 0.07, 0.12);
    pipe(leg, [[s * (out - 0.14), down, 0], [s * out, down, 0]], 0.045, oleo, { sides: 8 });
    pipe(leg, [[-s * 0.1, -0.1, -0.45], [s * (out * 0.55), down * 0.55, 0]], 0.03, legPaint, { sides: 8 });
    turned(leg, [s * (out - 0.13), down, 0], [s, 0, 0], [[0, 0], [0, 0.13], [0.04, 0.13], [0.04, 0]], 0x74797c, { sides: 14 });
    door(leg, s * 0.02, -0.85, -0.05, -0.38, 0.38, pale);
    return leg;
  };
  return { ...plain, body: f.body(), wheel: tire(r, 0.2, 0xd6d9d4), gear: legs(plain, [front, main(-1), main(1)]) };
}

function iskra(spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel {
  const f = new Airframe();
  const { paint, trim: red } = spec,
    belly = shade(paint, -0.08),
    line = shade(paint, -0.28),
    bounds = { y0: 0.4, y1: 3.5 };
  // The pod back to the nozzle, and the slim boom over it to the fin.
  const h = hull(
    [
      { z: -5.02, y0: 1.18, y1: 1.33, w: 0.07, top: 2, bottom: 2 },
      { z: -4.93, y0: 1.07, y1: 1.45, w: 0.19, top: 2, bottom: 2 },
      { z: -4.7, y0: 0.96, y1: 1.58, w: 0.32, top: 2, bottom: 2 },
      { z: -4.3, y0: 0.85, y1: 1.73, w: 0.47, top: 2.1, bottom: 2.2 },
      { z: -3.3, y0: 0.74, y1: 1.92, w: 0.64, top: 2.4, bottom: 2.5 },
      { z: -1.4, y0: 0.7, y1: 1.98, w: 0.73, top: 2.5, bottom: 2.7 },
      { z: 0.8, y0: 0.77, y1: 2.0, w: 0.73, top: 2.4, bottom: 2.6 },
      { z: 1.8, y0: 0.86, y1: 1.97, w: 0.62, top: 2.2, bottom: 2.3 },
      { z: 2.45, y0: 0.88, y1: 1.7, w: 0.4, top: 2, bottom: 2 },
    ],
    { around: 18, every: 0.4 },
  );
  const boom = hull(
    [
      { z: 0.4, y0: 1.2, y1: 1.98, w: 0.5, top: 2.3, bottom: 2.3 },
      { z: 1.8, y0: 1.3, y1: 1.99, w: 0.5, top: 2.3, bottom: 2 },
      { z: 2.7, y0: 1.5, y1: 1.99, w: 0.36, top: 2.3, bottom: 2 },
      { z: 3.6, y0: 1.62, y1: 1.99, w: 0.28, top: 2.3, bottom: 2.1 },
      { z: 4.6, y0: 1.71, y1: 2.0, w: 0.2, top: 2.2, bottom: 2.2 },
      { z: 5.92, y0: 1.8, y1: 1.98, w: 0.07, top: 2, bottom: 2 },
    ],
    { around: 12, every: 0.45 },
  );
  shell(f.skin, h, (p) => (p[1] < 0.95 ? belly : paint));
  shell(f.skin, boom, paint);
  endCap(f.skin, h, -5.02, -1, paint);
  endCap(f.skin, h, 2.45, 1, shade(paint, -0.15));
  endCap(f.skin, boom, 5.92, 1, paint);
  rings(f.trim, h, [-4.3, -3.55, [-1.5, 0.75, 1.9], 0.1, 1.35], line);
  rings(f.trim, boom, [2.75, 3.7, 4.6], line);
  seam(f.trim, h, h.line([[-3.0, 0.9], [-2.0, 0.88], [-2.0, 1.16], [-3.0, 1.18]], 0.4), 0.009, line, { closed: true });
  seam(f.trim, h, h.line([[-4.2, 1.35], [-3.6, 1.38]], 0.4), 0.009, line);
  for (const [m, run] of [[f.one, -1], [f.left, 1]] as const) signText(m, h, '1214', run, -3.42, h.on(-3.42, 1.35)[1] - 0.12, 0.06, red, 0.006);

  // The long canopy: a windshield, two hoods, and the clear end before the spine.
  const c = (z: number, w: number, high: number): Rib => ({ z, y0: 1.6, y1: 1.88 + 0.47 * high, w: 0.51 * w, mid: 0.45, top: 2.1, bottom: 2 });
  canopy(f, [c(-3.6, 0.3, 0.02), c(-3.15, 0.8, 0.56), c(-2.75, 0.95, 0.88), c(-2.2, 1, 1), c(-1.2, 1, 0.98), c(-0.5, 0.93, 0.85), c(0.05, 0.82, 0.64), c(0.7, 0.6, 0.32), c(1.4, 0.4, 0.12)], 1.86, 0.05, [-2.85, -1.56, -0.4, 0.05], paint, shade(paint, -0.12));
  patch(f.trim, h, [[-3.2, h.crown], h.over(-3.2, 0.32), h.over(-2.6, 0.42), h.over(-0.6, 0.42), h.over(-0.1, 0.34), [-0.1, h.crown]], cabin, { off: 0.004, layer: 1 });
  for (const [i, z] of [-2.1, -1.2].entries()) seat(f.one, 1.77 + 0.03 * i, z);
  pad(f.one, [-0.3, 1.76, -1.9], [0.3, 1.98, -1.8], 0.03, cabin);

  // The straight wing, its walkways and lines; the intakes in its roots.
  const half = spec.wingspan / 2;
  const wing: WingPlan = (x) => {
    const t = Math.max(0, (Math.abs(x) - 1.45) / (half - 1.45));
    return { le: -0.95 + 0.62 * t, te: 1.85 - 0.97 * t, y: spec.wingHeight - 0.03 + 0.16 * t, t: 0.32 - 0.2 * t };
  };
  const at = (x: number) => {
    const w = wing(x);
    return wingRib(x, w.le, w.te, w.y, w.t);
  };
  const end = half - 0.12;
  surface(f.foils, panels, 'aileron', 3.15, [-end, -3.2, -1.45, -0.6, 0.6, 1.45, 3.2, end].map(at), (_, side) => (side <= 6 ? belly : paint), bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(at(s * lerp(end, half, k)), Math.sqrt(1 - (k * 0.92) ** 2), 0.45), paint, bounds);
  wingLines(f.trim, wing, [1.55, 2.4, 3.15, 4.1], [0.14, 0.5], line, 0.01);
  const duct = pod(
    f.trim,
    [
      { z: -1.12, y0: 0.97, y1: 1.36, w: 0.29, top: 4, bottom: 4 },
      { z: -0.6, y0: 0.95, y1: 1.38, w: 0.33, top: 4, bottom: 4 },
      { z: 0.3, y0: 0.98, y1: 1.34, w: 0.34, top: 3, bottom: 3 },
      { z: 1.6, y0: 1.02, y1: 1.24, w: 0.22, top: 2.2, bottom: 2.2 },
      { z: 2.1, y0: 1.08, y1: 1.18, w: 0.1, top: 2.2, bottom: 2.2 },
    ],
    1.02,
    paint,
    { around: 12, caps: null },
  );
  mouth(f.trim, duct, 1.02, -1.12, -1, { lip: 0.04, deep: 0.6, color: paint });
  nozzle(f.one, spec.exhausts![0][1], 2.3, 2.62, 0.33, 0.29, 0x6a6c6e, 10);
  // The Apache's rocket pods under the wings, about half the size, and the cannon low on the right of the nose.
  for (const at of spec.rocketPods!.filter((p) => p[0] > 0)) rocketPod(f.trim, at, spec.wingHeight - 0.02, shade(paint, -0.12), shade(paint, -0.2), 0.55);
  const [gx, gy, gz] = spec.cannon!;
  pod(f.one, [{ z: gz + 0.42, y0: gy - 0.05, y1: gy + 0.05, w: 0.05 }, { z: gz + 0.7, y0: gy - 0.09, y1: gy + 0.09, w: 0.09 }, { z: gz + 1.7, y0: gy - 0.08, y1: gy + 0.08, w: 0.07 }], gx, shade(paint, -0.1), { around: 8, every: 0.5 });
  turned(f.one, [gx, gy, gz + 0.45], [0, 0, -1], [[0, 0.03], [0.32, 0.028], [0.32, 0.036], [0.45, 0.036], [0.45, 0.018, 0x0c0d0e], [0.4, 0, 0x0c0d0e]], 0x26292b, { sides: 10 });

  // The fin on its fillet, the tailplane through it, and the checkerboards.
  const finAt = (y: number) => {
    const rows = [[1.9, 3.4, 5.92, 0.18], [2.12, 3.98, 5.91, 0.17], [2.5, 4.4, 5.88, 0.15], [spec.height, 5.15, 5.8, 0.07]];
    const i = Math.max(1, rows.findIndex((q, k) => k > 0 && q[0] >= y - 1e-9)),
      [a, b] = [rows[i - 1], rows[i]],
      t = (y - a[0]) / (b[0] - a[0]);
    return { le: lerp(a[1], b[1], t), te: lerp(a[2], b[2], t), t: lerp(a[3], b[3], t) };
  };
  const fin = (y: number) => {
    const q = finAt(y);
    return finRib(y, q.le, q.te, q.t);
  };
  const cap = spec.height - 0.08;
  surface(f.foils, panels, 'rudder', 2.5, [1.9, 2.12, 2.5, 3.0, cap].map(fin), paint, bounds);
  tip(f.foils, (k) => shrunk(fin(lerp(cap, spec.height, k)), Math.sqrt(1 - (k * 0.9) ** 2), 0.6), paint, bounds);
  const stab = (x: number) => {
    const t = Math.abs(x) / 2.1;
    return wingRib(x, 4.95 + 0.6 * t, 6.05 + 0.12 * t, 2.5, 0.09 - 0.04 * t);
  };
  surface(f.foils, panels, 'elevator', 0.19, [-2.02, 0, 2.02].map(stab), (_, side) => (side <= 6 ? belly : paint), bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(stab(s * lerp(2.02, 2.1, k)), Math.sqrt(1 - (k * 0.9) ** 2), 0.55), paint, bounds);
  const side = finSkin(finAt);
  // White is top left as you look at it, so the two sides aren't mirror images.
  const checker = (skin: Skin, u: number, v: number, size: number) => {
    for (const [m, run] of [[f.one, -1], [f.left, 1]] as const)
      for (const i of [0, 1])
        for (const j of [0, 1]) {
          const a = u + run * (i - 1) * size,
            b = a + run * size;
          patch(m, skin, rect(Math.min(a, b), v + (j - 1) * size, Math.max(a, b), v + j * size), (i === 0) === (j === 1) ? 0xf4f4f2 : red, { off: 0.007, layer: 3 });
        }
  };
  checker(side, 5.33, 3.0, 0.16);
  checker(h, 1.55, h.on(1.55, 1.6)[1], 0.15);
  for (const y of [2.72, 3.25]) seam(f.trim, side, [[finAt(y).le + 0.05, y], [lerp(finAt(y).le, finAt(y).te, 0.7), y]], 0.01, line, { off: 0.004 });
  // The pitot, a blade antenna and the belly's.
  pipe(f.one, [[0, 1.02, -4.6], [0, 0.98, -4.72], [0, 0.98, -5.0]], 0.013, 0x9aa0a4, { sides: 6 });
  strut(f.one, [0, 1.96, 2.2], [0, 2.18, 2.3], [0.2, 0.1], [0.022, 0.014], paint, 6);
  strut(f.one, [0, 0.74, -0.9], [0, 0.56, -0.84], [0.18, 0.1], [0.022, 0.014], paint, 6);

  // Gear: the nose leg's fork, and the mains out in the wing.
  const r = spec.wheelRadius;
  const front = new MeshData(),
    axle = r - 1.0;
  oleoLeg(front, [0, 0.04, 0], [0, axle + 0.26, 0], 0.05, 0.12);
  for (const s of [-1, 1]) pipe(front, [[0, axle + 0.3, 0], [s * 0.115, axle + 0.27, 0], [s * 0.12, axle, 0]], 0.022, legPaint, { sides: 8 });
  pipe(front, [[-0.125, axle, 0], [0.125, axle, 0]], 0.026, oleo, { sides: 8 });
  door(front, 0.15, -0.5, -0.12, -0.12, 0.24, paint);
  const main = (s: number) => {
    const leg = new MeshData(),
      down = r - (spec.wingHeight - 0.08);
    oleoLeg(leg, [-s * 0.15, -0.02, 0], [-s * 0.15, down + 0.02, 0], 0.055, 0.11);
    pipe(leg, [[-s * 0.16, down, 0], [0, down, 0]], 0.035, oleo, { sides: 8 });
    turned(leg, [-s * 0.13, down, 0], [s, 0, 0], [[0, 0], [0, 0.11], [0.04, 0.11], [0.04, 0]], 0x74797c, { sides: 14 });
    door(leg, -s * 0.25, 0.4 - (spec.wingHeight - 0.08), -0.08, -0.3, 0.3, belly);
    return leg;
  };
  return { ...plain, body: f.body(), wheel: tire(r, 0.16, 0x4f7a45), gear: legs(plain, [front, main(-1), main(1)]) };
}

export const jets = { f16: falcon, iskra };
