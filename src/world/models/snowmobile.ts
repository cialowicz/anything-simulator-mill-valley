// Winter's snowmobile (specs/48-seasons.md#snowmobiles): a pointed hood over the engine, a
// windshield and handlebars, a long two-person seat, the rubber track under the back and two
// steering skis in front. Model frame as for every car (src/gameplay/vehicles.ts): facing −z, the
// origin on the ground under the center of gravity. Its "wheels" are the track's bogies, hidden
// under the tunnel and the ski housings.
import { MeshData, type Color } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { wheelMesh } from './vehicles';

const black = 0x1d1e22;
const grey = 0x6d7178;
const steel = 0xb8bcc2;
const seatColor = 0x26272b;
const glass = 0x9fc3d6;

export function snowmobileModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const body = new MeshData();
  const floor = spec.clearance;
  // The tunnel over the track, and the running boards along its sides.
  body.box(0, floor + 0.25, (fa + 0.55 + back) / 2, 0.56, 0.3, back - fa - 0.55, black);
  for (const s of [-1, 1]) body.box(s * 0.42, floor + 0.08, (fa + 0.4 + back - 0.3) / 2, 0.3, 0.04, back - fa - 0.7, grey);
  // The rubber track, from the tunnel down to the ground.
  body.box(0, 0.17, (fa + 0.65 + back - 0.1) / 2, 0.42, 0.3, back - fa - 0.75, black);
  // The hood: wide over the engine, tapering to a point at the nose.
  body.box(0, floor + 0.3, fa + 0.2, 0.95, 0.44, 0.9, paint, [0.8, 0.85]);
  body.box(0, floor + 0.22, nose + 0.3, 0.6, 0.3, 0.6, paint, [0.55, 0.6]);
  body.box(0, floor + 0.62, fa + 0.45, 0.62, 0.2, 0.5, paint, [0.85, 0.7]);
  // The windshield, leaning back.
  body.box(0, floor + 0.85, fa + 0.62, 0.6, 0.34, 0.04, glass, [1.1, 1]);
  // Handlebars on their riser.
  body.cylinder([0, floor + 0.7, fa + 0.75], [0, floor + 0.86, fa + 0.82], 0.03, 0.03, 6, grey);
  body.cylinder([-0.38, floor + 0.88, fa + 0.84], [0.38, floor + 0.88, fa + 0.84], 0.022, 0.022, 6, black);
  // The long seat for two, and a grab rail at its back.
  body.box(0, floor + 0.47, (fa + 0.95 + back - 0.35) / 2, 0.5, 0.16, back - fa - 1.3, seatColor, [0.92, 0.96]);
  body.box(0, floor + 0.58, back - 0.33, 0.48, 0.06, 0.08, grey);
  // A stripe down each side of the hood, and the snow flap at the back.
  for (const s of [-1, 1]) body.box(s * 0.476, floor + 0.3, fa + 0.2, 0.01, 0.08, 0.8, 0xf4f1ea);
  // A safety flag on a whip off the back, to be seen over the drifts.
  body.cylinder([0.2, floor + 0.55, back - 0.25], [0.2, spec.height - 0.02, back - 0.25], 0.01, 0.008, 5, black);
  body.box(0.29, spec.height - 0.1, back - 0.25, 0.18, 0.16, 0.01, 0xff7a1a, [0.1, 1]);
  body.box(0, floor - 0.05, back - 0.03, 0.5, 0.3, 0.02, black);
  // The skis: long, flat and turned up at the tips, on struts down from the hood.
  for (const s of [-1, 1]) {
    const x = (s * spec.track) / 2;
    body.box(x, 0.03, fa + 0.1, 0.13, 0.04, 1.0, steel);
    body.box(x, 0.1, nose + 0.05, 0.13, 0.12, 0.1, steel, [1, 0.4]);
    body.cylinder([x, 0.05, fa], [s * 0.3, floor + 0.2, fa + 0.05], 0.03, 0.03, 6, grey);
  }
  // A headlight in the hood's nose and a taillight on the flap, each with its glow at night.
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const headY = floor + 0.35,
    headZ = nose + 0.3,
    tailY = floor + 0.15,
    tailZ = back - 0.01;
  lamps.cylinder([0, headY, headZ + 0.02], [0, headY, headZ - 0.01], 0.09, 0.09, 8, 0xfff6d8);
  lampHalo(halos, 0, headY, headZ - 0.12, headTailHalos.head.radius, headTailHalos.head.color);
  lamps.cylinder([0, tailY, tailZ - 0.02], [0, tailY, tailZ + 0.006], 0.06, 0.06, 8, 0xe0221c);
  brakes.cylinder([0, tailY, tailZ + 0.006], [0, tailY, tailZ + 0.02], 0.07, 0.07, 8, 0xff3a22);
  lampHalo(halos, 0, tailY, tailZ + 0.1, headTailHalos.tail.radius, headTailHalos.tail.color);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, black, black);
  // The bogies sit inside the track and under the ski housings, with room to ride up into them.
  const mount = (x: number, z: number, steer: boolean): WheelMount => ({ position: [x, spec.wheelRadius, z], radius: spec.wheelRadius, steer, bump: 0.15 });
  const t = spec.track / 2;
  const wheels = [mount(-t, fa, true), mount(t, fa, true), mount(-t, ra, false), mount(t, ra, false)];
  return { body, wheel, wheels, lamps, halos, brakes, beam: headlightPool(frontOf(body), 0.15), seat: [0, floor + 0.55, fa + 1.15] };
}
