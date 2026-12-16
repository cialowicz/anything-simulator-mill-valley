// Lagunitas Racing's long-nose sleeper and enclosed race hauler. The trailer's
// origin is its kingpin. Nothing on it shares the cab's steering or suspension.
import type { CarSpec } from '../../gameplay/vehicles';
import { hitch, tandem, tireRadius, trailerRear, trailerSpacing } from '../../physics/trailer';
import { MeshData, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import { pixelText } from '../pixel-font';
import { lampHalo } from '../building-mesh';
import { headlightPool, headTailHalos, rearLamps } from './headlight-pool';
import type { VehicleModel, WheelMount } from './types';
import { glass, wheelMesh } from './vehicles';

const chrome = 0xc7d4d7, frame = 0x20282e, steel = 0x576671;
const orange = 0xff792f, cream = 0xfff0ce, amber = 0xffba42;
const sides = [-1, 1];

function duals(z: number, y: number, spacing = 1.32): WheelMount[] {
  const wheels: WheelMount[] = [];
  for (const offset of [-spacing / 2, spacing / 2]) for (const x of [-1.14, 1.14, -0.84, 0.84]) {
    wheels.push({ position: [x, y, z + offset], radius: tireRadius, steer: false, bump: 0.16 });
  }
  return wheels;
}

function hauler(paint: Color, wheel: MeshData): VehicleModel {
  const body = new MeshData(), lamps = new MeshData(), brakes = new MeshData();
  const rear = trailerRear;
  body.box(0, 1.46, 6.85, 2.58, 2.92, 15.7, paint);
  body.box(0, 2.92, 6.85, 2.6, 0.05, 15.71, chrome);
  body.box(0, -0.18, 8.18, 1.1, 0.36, 12.9, frame);
  body.box(0, -0.72, rear - 0.12, 2.45, 0.18, 0.22, chrome);
  const title = pixelText(new MeshData(), 'LAGUNITAS', 0, 0, 0, 0.185, cream);
  for (const side of sides) {
    body.box(side * 1.19, -0.43, 6.36, 0.12, 0.86, 6.36, paint);
    // Landing gear in its raised position and mudflaps behind the rear tandem.
    body.box(side * 0.93, -0.34, 2.54, 0.16, 0.68, 0.18, steel);
    body.box(side * 0.93, -0.7, 2.54, 0.34, 0.08, 0.33, frame);
    body.box(side * 0.99, -0.48, tandem + 1.22, 0.6, 0.88, 0.055, frame);
    body.box(side * 1.26, -0.02, 6.85, 0.1, 0.13, 15.7, chrome);
    for (let z = -0.6; z < rear; z += 0.87)
      body.box(side * 1.315, -0.015, z, 0.014, 0.055, 0.36, 0xc94832);
    body.box(side * 1.295, 0.24, 6.85, 0.025, 0.28, 15.7, orange);
    body.box(side * 1.295, 0.47, 6.85, 0.025, 0.065, 15.7, cream);
    body.append(title, ([x,y,z]) => [side * (1.303 - z), 1.67 + y, 5.2 + side * x], ([x,y,z]) => [-side * z, y, side * x]);
    // The diagonal team flash repeats on the sleeper.
    for (let i = 0; i < 3; i++) {
      const z = 9.96 + i * 1.22;
      const p = (v: number, y: number): Vec3 => [side * 1.31, y, z + v + y * 0.52];
      const stripe = [p(0,0.4), p(0.72,0.4), p(0.72,2.9), p(0,2.9)];
      body.polygon(side === 1 ? stripe.reverse() : stripe, i === 1 ? cream : orange);
    }
    for (const z of [-0.97, rear - 0.02]) body.box(side * 1.29, 1.46, z, 0.045, 2.92, 0.06, chrome);
    for (let z = 0; z < rear; z += 2.4) lamps.box(side * 1.32, 0.08, z, 0.045, 0.068, 0.16, amber);
    body.box(side * 0.624, 1.44, rear + 0.015, 1.21, 2.75, 0.04, steel);
    body.box(side * 0.32, 1.43, rear + 0.065, 0.045, 2.63, 0.05, chrome);
    body.box(side * 0.48, 0.67, rear + 0.09, 0.38, 0.055, 0.05, chrome);
    for (const y of [0.3,1.3,2.4]) body.box(side * 1.14, y, rear + 0.05, 0.22, 0.07, 0.055, chrome);
    body.box(side * 0.86, -0.36, rear - 0.06, 0.13, 1.04, 0.13, frame);
    for (const x of [0.86,1.1]) {
      lamps.box(side * x, -0.16, rear, 0.18, 0.1, 0.04, rearLamps.running);
      brakes.box(side * x, -0.16, rear + 0.03, 0.18, 0.1, 0.035, rearLamps.braking);
    }
    lamps.box(side * 1.12, 2.83, rear, 0.19, 0.07, 0.05, 0xff3b20);
  }
  return { body, wheel, wheels: duals(tandem, tireRadius - hitch.y, trailerSpacing), lamps, brakes };
}

export function transporterModel(spec: CarSpec, paint: Color): VehicleModel {
  const body = new MeshData(), lamps = new MeshData();
  const halos = new MeshData(), brakes = new MeshData();
  const wheel = wheelMesh(tireRadius, spec.wheelWidth, chrome, 0x232529, 8);
  const front = hitch.z - spec.wheelbase, nose = front - spec.frontOverhang;
  const wheels: WheelMount[] = sides.map(side => ({
    position: [side * spec.track / 2, tireRadius, front], steer: true, radius: tireRadius, bump: 0.16,
  }));
  wheels.push(...duals(hitch.z, tireRadius));
  // Rounded cross sections from nose to tail. The high roof rises above the
  // driving compartment and levels off just shy of the box roof.
  const section = (z: number, low: number, high: number, width: number, bevel = 0.09): Vec3[] => [
    [-width, low, z], [-width, high - bevel, z], [bevel - width, high, z],
    [width - bevel, high, z], [width, high - bevel, z], [width, low, z],
  ];
  const trim = shade(paint, 0.14);
  body.box(0, 0.72, -0.4, 1.17, 0.46, 8.21, frame);
  body.box(0, 1.02, hitch.z, 1.34, 0.21, 1.55, steel);
  body.cylinder([0, 1.1, hitch.z], [0, hitch.y, hitch.z], 0.56, 0.58, 12, frame);
  body.box(0, 0.44, nose + 0.21, 2.48, 0.32, 0.42, trim, [1.03, 1]);
  body.box(0, 0.68, nose + 0.42, 1.52, 0.75, 0.8, paint);
  body.loft([
    section(nose + 0.03, 0.68, 1.55, 0.75),
    section(-4.44, 0.7, 1.72, 0.81),
    section(-3.31, 0.72, 2.02, 1.03),
    section(-2.87, 0.8, 2.03, 1.09),
  ], paint);
  body.box(0, 1.03, nose + 0.02, 1.33, 1, 0.08, chrome, [0.88, 1]);
  body.box(0, 1.03, nose - 0.03, 1.2, 0.87, 0.03, frame, [0.88, 1]);
  for (let i = -4; i <= 4; i++) body.box(0, 1.03 + i * 0.09, nose - 0.054, 1.09 - 0.013 * i, 0.026, 0.024, chrome);
  body.box(0, 1.12, nose - 0.08, 0.2, 0.1, 0.03, orange);

  // The windshield leans back into the fairing. Leave the driver's line
  // of sight clear through the opening, including the swept side windows.
  body.box(0, 1.56, -1.39, 2.36, 0.94, 3.6, paint);
  body.loft([section(-3.16, 2.01, 2.15, 1.12, 0.03), section(-2.9, 2.01, 2.79, 1.13),
    section(-1.89, 2.01, 2.79, 1.13)], glass);
  body.box(0, 2, -0.71, 2.38, 1.96, 2.3, paint);
  body.loft([
    section(-2.99, 2.73, 2.85, 1.14, 0.06), section(-2.69, 2.73, 3.16, 1.17, 0.16),
    section(-2.08, 2.73, 3.49, 1.18, 0.2), section(-1.28, 2.73, 3.79, 1.19, 0.24),
    section(-0.35, 2.73, 3.99, 1.2, 0.24), section(0.43, 2.73, 4.06, 1.21, 0.22),
  ], paint);
  body.box(0, 2.56, 0.46, 2.25, 2.89, 0.09, frame);
  for (let i = -2; i <= 2; i++) lamps.box(i * 0.48, 2.82, -3, 0.09, 0.055, 0.046, amber);

  for (const side of sides) {
    const panel = (x: number, points: number[][], color: Color) =>
      body.polygon(orientToward(points.map(([z, y]) => [side * x, y, z]), [side * 5, 0, 0]), color);
    // Front wheel arch, following the tread instead of covering it with a slab.
    for (let i = 0; i < 12; i++) {
      const arch = (k: number, r: number, x: number): Vec3 => {
        const a = k * Math.PI / 12;
        return [side * x, tireRadius + r * Math.sin(a), front - r * Math.cos(a)];
      };
      const a = arch(i, 0.74, 1.25), b = arch(i + 1, 0.74, 1.25);
      body.polygon(orientToward([arch(i, 0.62, 1.25), a, b, arch(i + 1, 0.62, 1.25)], [side * 5, 0, 0]), trim);
      body.polygon(orientToward([a, arch(i, 0.74, 0.67), arch(i + 1, 0.74, 0.67), b], [0, tireRadius, front]).reverse(), paint);
    }
    body.loft([section(-4.66, 0.55, 0.91, 0.22), section(-4.31, 0.5, 1.09, 0.24),
      section(-4.14, 0.5, 1.12, 0.25)].map(ring => ring.map(([x,y,z]): Vec3 => [x + side * 0.97,y,z])), paint);
    lamps.box(side * 0.97, 0.75, -4.67, 0.4, 0.15, 0.032, cream);
    lampHalo(halos, side * 0.97, 0.75, -4.75, headTailHalos.head.radius, headTailHalos.head.color);
    body.cylinder([side * 1.125, 2, -3.23], [side * 1.125, 2.8, -2.91], 0.06, 0.06, 6, paint);
    body.box(side * 1.15, 2.37, -1.94, 0.08, 0.76, 0.12, paint);
    body.box(side * 1.18, 2.07, -2.06, 0.12, 0.05, 0.24, chrome);
    body.box(side * 1.21, 2.28, -3.03, 0.25, 0.055, 0.065, steel);
    body.box(side * 1.31, 2.38, -3.04, 0.098, 0.42, 0.14, frame);
    body.box(side * 1.31, 2.38, -2.96, 0.088, 0.35, 0.025, chrome);
    body.box(side * 1.194, 2.31, -0.56, 0.026, 0.67, 0.65, frame);
    body.box(side * 1.21, 2.31, -0.56, 0.017, 0.55, 0.54, glass);
    panel(1.211, [[-1.18,3.07], [-1.12,3.24], [-0.47,3.4], [-0.28,3.4], [-0.28,3.07]], frame);
    panel(1.205, [[-3.17,1.27], [-3.17,1.5], [0.41,1.78], [0.41,1.55]], orange);
    panel(1.206, [[-3.17,1.57], [-3.17,1.63], [0.41,1.91], [0.41,1.85]], cream);
    body.box(side * 1.2, 1.63, -1.93, 0.018, 0.94, 0.028, frame);
    // Step wells, fuel fairings and the paired drive fenders.
    body.box(side * 0.94, 0.71, -2.37, 0.48, 0.72, 0.93, steel);
    for (const y of [0.41, 0.69, 0.97]) body.box(side * 1.1, y, -2.37, 0.34, 0.06, 0.91, chrome);
    body.cylinder([side * 0.87, 0.73, -1.89], [side * 0.87, 0.73, 0.96], 0.35, 0.35, 12, chrome);
    body.box(side * 1.19, 0.73, -0.47, 0.13, 0.76, 2.82, paint);
    body.box(side * 1.26, 0.42, -0.47, 0.025, 0.08, 2.82, trim);
    body.box(side * 0.97, 1.142, 2.25, 0.58, 0.08, 2.69, steel);
    body.box(side * 1.02, 0.71, 3.58, 0.52, 0.81, 0.06, frame);
    lamps.box(side, 0.9, 3.63, 0.26, 0.12, 0.04, rearLamps.running);
    brakes.box(side, 0.9, 3.66, 0.26, 0.12, 0.03, rearLamps.braking);
    lampHalo(halos, side, 0.9, 3.74, headTailHalos.tail.radius, headTailHalos.tail.color);
  }
  return { body, wheel, wheels, lamps, brakes, halos, beam: headlightPool(nose, 0.98), trailer: hauler(paint, wheel) };
}
