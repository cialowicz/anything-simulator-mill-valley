import { section } from './sections';
// Winter's snowmobile (specs/48-seasons.md#snowmobiles): a pointed hood over the engine, a
// windshield and handlebars, a long two-person seat, the rubber track under the back and two
// steering skis in front. Model frame as for every car (src/gameplay/vehicles.ts): facing −z, the
// origin on the ground under the center of gravity. Its "wheels" are the track's bogies, hidden
// under the tunnel and the ski housings.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { wheelMesh } from './vehicles';

const black = 0x1d1e22;
const grey = 0x6d7178;
const steel = 0xb8bcc2;
const seatColor = 0x26272b;
const glass = 0x425c73;

/** A faceted cross-section of the hood or the side panels: narrow at the belly, full at the waist. */
function ring(z: number, bottom: number, top: number, half: number, waist = 0.45): Vec3[] {
  const h = top - bottom;
  const left: Vec3[] = [
    [-0.62 * half, bottom, z],
    [-half, bottom + waist * h, z],
    [-0.82 * half, bottom + 0.8 * h, z],
    [-0.45 * half, top, z],
  ];
  return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
}

export function snowmobileModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const body = new MeshData();
  const floor = spec.clearance;
  // Drawn to its sheet (specs/50-vehicle-silhouettes.md#closer-fit). The side panels over the
  // track, in the paint, and the running boards along them.
  body.tube(
    [ring(-0.25, 0.24, 0.62, 0.42), ring(0.7, 0.28, 0.66, 0.44), ring(1.32, 0.33, 0.7, 0.42), ring(back - 0.08, 0.36, 0.74, 0.36)],
    paint,
  );
  for (const s of [-1, 1]) body.box(s * 0.43, 0.3, 0.45, 0.24, 0.035, 1.5, grey);
  // The rubber track under them, its idlers' bulge at the front and its run up to the back.
  body.tube(
    [
      section(-0.12, 0.12, 0.34, 0.25),
      section(0.0, 0.015, 0.36, 0.25),
      section(1.25, 0.015, 0.36, 0.25),
      section(back - 0.1, 0.3, 0.42, 0.25),
    ],
    black,
  );
  for (let z = 0.05; z < 1.25; z += 0.17) body.box(0, 0.02, z, 0.52, 0.03, 0.07, 0x34363b);
  // The hood: a pointed beak, its belly pan sweeping down and back, rising to the screen.
  body.tube(
    [
      ring(nose + 0.3, 0.48, 0.58, 0.1, 0.5),
      ring(nose + 0.42, 0.37, 0.67, 0.3),
      ring(nose + 0.6, 0.26, 0.8, 0.42),
      ring(nose + 0.78, 0.19, 0.89, 0.46),
      ring(-0.55, 0.2, 0.94, 0.46),
      ring(-0.3, 0.22, 0.96, 0.43),
      ring(-0.12, 0.24, 0.8, 0.42),
    ],
    paint,
  );
  // A dark band down the hood's flanks, where its panels meet.
  for (const s of [-1, 1])
    body.polygon(
      [
        [s * 0.47, 0.5, nose + 0.78],
        [s * 0.47, 0.5, -0.4],
        [s * 0.47, 0.38, -0.4],
        [s * 0.47, 0.34, nose + 0.78],
      ],
      shade(paint, -0.45),
    );
  // The windshield, raked back from the hood, tapering to its top.
  body.tube([section(nose + 0.66, 0.84, 0.9, 0.3), section(nose + 0.98, 1.2, 1.24, 0.12)], glass);
  // Handlebars on their riser, with hand guards.
  body.cylinder([0, 0.92, -0.3], [0, 1.02, -0.22], 0.03, 0.03, 6, grey);
  body.cylinder([-0.42, 1.03, -0.2], [0.42, 1.03, -0.2], 0.022, 0.022, 6, black);
  for (const s of [-1, 1]) body.box(s * 0.38, 1.04, -0.25, 0.1, 0.08, 0.06, black);
  // The seat for two, the passenger's part raised, a backrest, and the grab rail round it.
  body.box(0, 0.7, 0.3, 0.48, 0.14, 0.8, seatColor, [0.92, 0.96]);
  body.box(0, 0.76, 0.92, 0.46, 0.2, 0.44, seatColor, [0.92, 0.9]);
  body.box(0, 0.88, 1.2, 0.4, 0.26, 0.14, seatColor, [0.9, 0.8]);
  for (const s of [-1, 1]) {
    body.cylinder([s * 0.36, 0.7, 0.75], [s * 0.38, 0.97, 1.0], 0.02, 0.02, 4, black);
    body.cylinder([s * 0.38, 0.97, 1.0], [s * 0.38, 0.97, 1.36], 0.02, 0.02, 4, black);
  }
  body.cylinder([-0.38, 0.97, 1.36], [0.38, 0.97, 1.36], 0.02, 0.02, 4, black);
  // The rear bumper and its flap.
  body.box(0, 0.58, back - 0.06, 0.6, 0.34, 0.1, paint, [0.9, 0.7]);
  body.box(0, floor - 0.05, back - 0.03, 0.46, 0.3, 0.02, black);
  // A safety flag on a whip off the back, to be seen over the drifts.
  body.cylinder([0.2, floor + 0.55, back - 0.25], [0.2, spec.height - 0.02, back - 0.25], 0.01, 0.008, 5, black);
  body.box(0.29, spec.height - 0.1, back - 0.25, 0.18, 0.16, 0.01, 0xff7a1a, [0.1, 1]);
  // The skis: long, flat, turned up at the tips, each on a spindle, a coil-over shock and an
  // A-arm in from under the hood.
  for (const s of [-1, 1]) {
    const x = (s * spec.track) / 2;
    const ski = [
      section(nose, 0.17, 0.22, 0.05),
      section(nose + 0.1, 0.08, 0.13, 0.07),
      section(nose + 0.26, 0, 0.05, 0.08),
      section(-0.55, 0, 0.05, 0.075),
      section(-0.45, 0.03, 0.06, 0.06),
    ];
    for (const ring of ski) for (const point of ring) point[0] += x;
    body.tube(ski, black);
    body.box(x, 0.12, -0.92, 0.04, 0.16, 0.16, grey);
    body.cylinder([x, 0.18, -0.92], [s * 0.3, 0.52, -0.8], 0.04, 0.035, 6, steel);
    body.cylinder([x, 0.18, -0.95], [s * 0.3, 0.26, -0.95], 0.025, 0.025, 4, black);
    body.cylinder([x, 0.18, -0.86], [s * 0.3, 0.26, -0.7], 0.025, 0.025, 4, black);
  }
  // A headlight in the hood's nose and a taillight on the flap, each with its glow at night.
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const headY = 0.66,
    headZ = nose + 0.368,
    tailY = floor + 0.15,
    tailZ = back - 0.01;
  // Rake the lens with the hood. A vertical disk at a fixed depth
  // left only the very top of the lit face visible through the paint.
  const lens = (d: number, scale: number): Vec3[] =>
    [[-0.131, -0.065], [-0.149, 0.024], [-0.092, 0.063], [0.092, 0.063], [0.149, 0.024], [0.131, -0.065]]
      .map(([x, y]) => [x * scale, headY + y * scale, headZ + y * 1.29 * scale + d]);
  body.tube([lens(0.115, 1.11), lens(0, 1.11), lens(-0.008, 1)], black, { caps: false });
  body.polygon(lens(-0.008, 1), 0xd6e0e7);
  lamps.polygon(lens(-0.016, 1), 0xfff6d8);
  lampHalo(halos, 0, headY, headZ - 0.12, headTailHalos.head.radius, headTailHalos.head.color);
  lamps.cylinder([0, tailY, tailZ - 0.02], [0, tailY, tailZ + 0.006], 0.06, 0.06, 8, rearLamps.running);
  brakes.cylinder([0, tailY, tailZ + 0.006], [0, tailY, tailZ + 0.02], 0.07, 0.07, 8, rearLamps.braking);
  lampHalo(halos, 0, tailY, tailZ + 0.1, headTailHalos.tail.radius, headTailHalos.tail.color);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, black, black);
  // The bogies sit inside the track and under the ski housings, with room to ride up into them.
  const mount = (x: number, z: number, steer: boolean): WheelMount => ({ position: [x, spec.wheelRadius, z], radius: spec.wheelRadius, steer, bump: 0.15 });
  const t = spec.track / 2;
  const wheels = [mount(-t, fa, true), mount(t, fa, true), mount(-t, ra, false), mount(t, ra, false)];
  return {
    body,
    wheel,
    wheels,
    hiddenWheels: true,
    lamps,
    halos,
    brakes,
    beam: headlightPool(frontOf(body), 0.15),
    seat: [0, floor + 0.55, fa + 1.15],
  };
}
