import { section } from './sections';
// Low-poly bicycles and motorcycles built from their specs: two wheels in line, a frame of
// tubes or a bodywork shell, a saddle, and bars. Model frame as for cars: facing -z, the
// origin on the ground below the center of gravity.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';
import { frontOf, headTailHalos, headlightPool } from './headlight-pool';
import { lampHalo } from '../building-mesh';

export interface BikeModel extends VehicleModel {
  /** Where the rider's hips sit. */
  seat: Vec3;
  /** The middle of the handlebars, where the hands go. */
  bars: Vec3;
  /** Where the feet go: the cranks on a bicycle, the pegs or floor on a motorcycle. */
  feet: Vec3;
}

const black = 0x1c1d1f,
  metal = 0x8d9296,
  chrome = 0xc9cdd0,
  rubber = 0x242526;

/** A tire with spokes or a cast rim, centered on the origin with its axle along x. */
function wheel(radius: number, width: number, spokes: boolean, rim: Color) {
  const m = new MeshData();
  const w = width / 2,
    sides = 16;
  const ring = (x: number, r: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides;
      return [x, Math.sin(a) * r, Math.cos(a) * r];
    });
  const inner = spokes ? Math.max(0.73, 0.97 - width / radius) : 0.7;
  m.tube([ring(-w, radius * inner), ring(-w * 0.5, radius), ring(w * 0.5, radius), ring(w, radius * inner)], rubber, { caps: false });
  if (spokes) {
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
  let seat: Vec3, bars: Vec3, feet: Vec3;

  if (!motorcycle) {
    // A diamond frame of thin tubes, scaled to the wheel size.
    const k = r / 0.34;
    const BB: Vec3 = [0, spec.clearance, zr - wb * 0.42];
    const seatTop: Vec3 = [0, BB[1] + (style === 'bmx' ? 0.42 : 0.56) * k, BB[2] + 0.13 * k];
    const headLow: Vec3 = [0, r + 0.22 * k, zf + 0.12 * k];
    const headTop: Vec3 = [0, headLow[1] + (style === 'bmx' ? 0.12 : 0.18) * k, zf + 0.16 * k];
    const t = style === 'mountainBike' ? 0.024 : 0.018;
    tube(body, BB, headLow, t, paint);
    const join = style === 'bmx' ? 0.5 : style === 'mountainBike' ? 0.64 : 0.82;
    tube(body, headTop, [0, BB[1] + join * (seatTop[1] - BB[1]), BB[2] + join * (seatTop[2] - BB[2])], t * 0.9, paint);
    tube(body, BB, seatTop, t, paint);
    tube(body, BB, [0, R[1], R[2]], t * 0.7, paint);
    tube(body, seatTop, [0, R[1], R[2]], t * 0.6, paint);
    tube(body, headLow, headTop, t * 1.3, paint);
    // Fork: suspension legs on the mountain bike.
    tube(body, headLow, [0, F[1], F[2]], style === 'mountainBike' ? 0.028 : 0.016, style === 'mountainBike' ? black : paint);
    // Saddle on its post, cranks, and the bars on a stem.
    const saddle: Vec3 = [0, seatTop[1] + 0.1 * k, seatTop[2] + 0.02];
    tube(body, seatTop, saddle, 0.013, metal);
    body.box(saddle[0], saddle[1] + 0.02, saddle[2] - 0.03, 0.13, 0.05, 0.26, black, [0.75, 1]);
    body.cylinder([-0.06, BB[1], BB[2]], [0.06, BB[1], BB[2]], 0.05, 0.05, 8, metal);
    for (const s of [-1, 1]) body.box(s * 0.085, BB[1], BB[2], 0.02, 0.32, 0.03, black);
    for (const s of [-1, 1]) body.box(s * 0.11, BB[1] + s * 0.16, BB[2], 0.09, 0.02, 0.05, black);
    const stem: Vec3 = [0, headTop[1] + (style === 'bmx' ? 0.16 : 0.06), headTop[2] - 0.05];
    tube(body, headTop, stem, 0.015, metal);
    const half = spec.width / 2;
    tube(body, [-half, stem[1], stem[2]], [half, stem[1], stem[2]], 0.012, style === 'roadBike' ? black : metal);
    if (style === 'bmx') for (const sign of [-1, 1]) body.cylinder(headTop, [sign * half * 0.68, stem[1], stem[2]], 0.014, 0.014, 4, paint);
    if (style === 'roadBike')
      for (const sign of [-1, 1])
        body.cylinder([sign * half, stem[1] - 0.12, stem[2] - 0.08], [sign * half, stem[1] - 0.14, stem[2] + 0.04], 0.014, 0.014, 4, black);
    if (style === 'roadBike')
      for (const s of [-1, 1]) tube(body, [s * half, stem[1], stem[2]], [s * half, stem[1] - 0.12, stem[2] - 0.08], 0.012, black);
    // Grips over the bar's ends, capping them (flush caps would flicker).
    for (const s of [-1, 1]) body.cylinder([s * (half - 0.09), stem[1], stem[2]], [s * (half + 0.01), stem[1], stem[2]], 0.017, 0.017, 6, black);
    seat = [0, saddle[1] + 0.05, saddle[2]];
    bars = stem;
    feet = BB;
  } else {
    // Bodywork around a central engine, by style.
    const engine = shade(paint, -0.5);
    const tank = { bottom: shade(paint, -0.15), top: paint };
    if (style === 'scooter') {
      body.tube(
        [section(zr - 0.71, 0.22, 0.53, 0.16), section(zr - 0.24, 0.24, 0.57, 0.24, 0.18), section(zr + 0.19, 0.34, 0.49, 0.16, 0.11)],
        tank,
      );
      body.box(0, 0.24, zf + 0.55, 0.36, 0.08, 0.6, black);
      body.tube(
        [section(zf + 0.1, 0.45, 0.76, 0.13), section(zf + 0.21, 0.24, 0.94, 0.23, 0.18), section(zf + 0.3, 0.24, 0.94, 0.2, 0.16)],
        tank,
      );
      body.box(0, 0.6, zr - 0.35, 0.3, 0.12, 0.62, black, [0.9, 0.95]);
      seat = [0, 0.66, zr - 0.38];
      feet = [0, 0.3, zf + 0.6];
    } else if (style === 'cruiser') {
      body.box(0, 0.46, zr - wb * 0.5, 0.32, 0.38, 0.37, metal, [1.2, 1.6]);
      body.cylinder([0, 0.78, zf + 0.45], [0, 0.74, zr - 0.62], 0.19, 0.1, 8, tank);
      body.box(0, 0.62, zr - 0.38, 0.36, 0.1, 0.48, black, [0.95, 1]);
      body.cylinder([0.16, 0.3, zr - wb * 0.55], [0.18, 0.3, zr + 0.1], 0.045, 0.04, 6, chrome);
      body.tube([section(zr - 0.38, 0.46, 0.58, 0.14), section(zr, 0.65, 0.72, 0.14), section(zr + 0.3, 0.5, 0.58, 0.1)], paint);
      body.cylinder([0.18, 0.38, zr - wb * 0.48], [0.2, 0.38, zr + 0.05], 0.035, 0.035, 4, chrome);
      seat = [0, 0.67, zr - 0.4];
      feet = [0, 0.33, zf + 0.35];
    } else if (style === 'sportBike') {
      body.box(0, 0.5, zr - wb * 0.5, 0.34, 0.36, 0.55, engine);
      body.tube(
        [
          section(zf - 0.04, 0.71, 0.85, 0.13),
          section(zf + 0.24, 0.59, 0.99, 0.21, 0.18),
          section(zf + 0.39, 0.23, 0.92, 0.15, 0.22),
          section(zr - 0.66, 0.23, 1.03, 0.16, 0.17),
          section(zr - 0.47, 0.42, 0.9, 0.12),
        ],
        tank,
      );

      body.box(0, 0.86, zr - 0.25, 0.26, 0.1, 0.5, black, [0.8, 0.9]);
      body.tube([section(zr - 0.28, 0.7, 0.86, 0.13), section(zr + 0.23, 0.94, 1.04, 0.08)], tank);
      body.tube([section(zf + 0.03, 0.87, 0.91, 0.16), section(zf + 0.29, 1.07, 1.12, 0.11)], 0x3a5668);
      seat = [0, 0.95, zr - 0.3];
      feet = [0, 0.48, zr - 0.15];
    } else {
      // Dirt bike: tall, skinny and high-fendered.
      body.box(0, 0.55, zr - wb * 0.5, 0.28, 0.32, 0.45, engine);
      body.tube([section(zf + 0.27, 0.83, 0.98, 0.13), section(zf + 0.48, 0.61, 1.03, 0.16), section(zf + 0.88, 0.73, 0.93, 0.1)], tank);
      body.box(0, 0.93, zr - 0.35, 0.24, 0.08, 0.75, black);
      body.box(0, r * 2 + 0.06, zf + 0.05, 0.16, 0.04, 0.5, tank);
      body.tube([section(zr - 0.39, 0.68, 0.91, 0.13), section(zr + 0.37, 0.97, 1.02, 0.07)], tank);
      body.cylinder([0.13, 0.67, zr - 0.45], [0.14, 0.86, zr + 0.18], 0.05, 0.04, 4, chrome);
      body.box(0, 1.05, zf + 0.2, 0.26, 0.2, 0.03, 0xf4f1ea);
      seat = [0, 0.98, zr - 0.38];
      feet = [0, 0.48, zr - 0.6];
    }
    // Fork from the steering head down to the front axle, bars and a headlight.
    const head: Vec3 = [0, style === 'cruiser' ? 0.95 : style === 'scooter' ? 0.95 : 1.0, zf + (style === 'cruiser' ? 0.45 : 0.3)];
    for (const s of [-1, 1]) tube(body, [s * 0.08, head[1], head[2]], [s * 0.08, F[1], F[2]], 0.025, chrome);
    tube(body, [0, R[1], R[2]], [0, 0.45, zr - wb * 0.35], 0.03, metal);
    const half = spec.width / 2;
    bars = [0, head[1] + (style === 'sportBike' ? -0.02 : style === 'cruiser' ? 0.18 : 0.12), head[2] + 0.06];
    tube(body, head, bars, 0.022, metal);
    tube(body, [-half, bars[1], bars[2]], [half, bars[1], bars[2]], 0.016, black);
    body.cylinder([0, head[1] - 0.05, head[2] - 0.05], [0, head[1] - 0.05, head[2] - 0.13], 0.075, 0.09, 8, chrome);
    body.cylinder([0, head[1] - 0.05, head[2] - 0.135], [0, head[1] - 0.05, head[2] - 0.14], 0.07, 0.07, 8, 0xfff3cf);
    for (const s of [-1, 1]) body.box(s * 0.16, feet[1], feet[2], 0.12, 0.03, 0.05, black);
  }

  const spoked = !motorcycle || style === 'dirtBike';
  const rim = motorcycle ? (style === 'cruiser' ? chrome : 0x3c3f42) : 0xb8bcc0;
  // The narrow visual tread is independent of the paired physics contacts.
  const tread =
    style === 'roadBike'
      ? 0.03
      : style === 'bmx'
        ? 0.052
        : style === 'mountainBike'
          ? 0.065
          : style === 'scooter' || style === 'dirtBike'
            ? 0.12
            : 0.155;
  const tire = wheel(r, Math.min(spec.wheelWidth, tread), spoked, rim);
  const lamps = new MeshData();
  const halos = new MeshData();
  const brakes = new MeshData();
  if (motorcycle) {
    lamps.box(0, bars[1] - 0.2, zf + 0.1, 0.12, 0.08, 0.02, 0xfffbe8);
    lamps.box(0, r + 0.3, zr + 0.18, 0.12, 0.05, 0.02, 0xff2a18);
    brakes.box(0, r + 0.3, zr + 0.195, 0.14, 0.065, 0.02, 0xff3a22);
    lampHalo(halos, 0, bars[1] - 0.2, zf + 0.02, headTailHalos.head.radius * 0.8, headTailHalos.head.color);
    lampHalo(halos, 0, r + 0.3, zr + 0.26, headTailHalos.tail.radius * 0.8, headTailHalos.tail.color);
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
    seat,
    bars,
    feet,
  };
}
