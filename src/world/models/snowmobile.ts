import { section } from './sections';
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
const glass = 0x425c73;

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
  body.tube(
    [
      section(fa + 0.6, 0.14, 0.34, 0.21),
      section(fa + 0.84, 0.015, 0.44, 0.21),
      section(back - 0.27, 0.015, 0.44, 0.21),
      section(back - 0.1, 0.15, 0.39, 0.21),
    ],
    black,
  );
  // Sweep the hood up from the pointed nose to the foot of the screen.
  body.tube(
    [
      section(nose + 0.06, 0.42, 0.52, 0.17),
      section(fa, 0.36, 0.81, 0.36, 0.46),
      section(fa + 0.37, 0.4, 1, 0.44, 0.34),
      section(fa + 0.93, 0.38, 0.78, 0.34, 0.24),
    ],
    paint,
  );
  body.tube([section(fa + 0.3, 0.92, 0.99, 0.34), section(fa + 0.64, 1.28, 1.33, 0.26)], glass);
  // Handlebars on their riser.
  body.cylinder([0, floor + 0.7, fa + 0.75], [0, floor + 0.86, fa + 0.82], 0.03, 0.03, 6, grey);
  body.cylinder([-0.38, floor + 0.88, fa + 0.84], [0.38, floor + 0.88, fa + 0.84], 0.022, 0.022, 6, black);
  // The long seat for two, and a grab rail at its back.
  body.box(0, floor + 0.47, (fa + 0.95 + back - 0.35) / 2, 0.5, 0.16, back - fa - 1.3, seatColor, [0.92, 0.96]);
  body.tube(
    [section(back - 0.85, 0.76, 0.85, 0.24), section(back - 0.37, 0.72, 0.98, 0.22), section(back - 0.21, 0.7, 0.9, 0.17)],
    seatColor,
  );

  // A safety flag on a whip off the back, to be seen over the drifts.
  body.cylinder([0.2, floor + 0.55, back - 0.25], [0.2, spec.height - 0.02, back - 0.25], 0.01, 0.008, 5, black);
  body.box(0.29, spec.height - 0.1, back - 0.25, 0.18, 0.16, 0.01, 0xff7a1a, [0.1, 1]);
  body.box(0, floor - 0.05, back - 0.03, 0.5, 0.3, 0.02, black);
  // The skis: long, flat and turned up at the tips, on struts down from the hood.
  for (const s of [-1, 1]) {
    const x = (s * spec.track) / 2;
    const ski = [section(nose, 0.14, 0.2, 0.055), section(nose + 0.18, 0, 0.05, 0.083), section(fa + 0.7, 0, 0.05, 0.078)];
    for (const ring of ski) for (const point of ring) point[0] += x;
    body.tube(ski, steel);
    body.cylinder([x, 0.05, fa], [s * 0.3, floor + 0.2, fa + 0.05], 0.03, 0.03, 6, grey);
  }
  // A headlight in the hood's nose and a taillight on the flap, each with its glow at night.
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const headY = floor + 0.35,
    headZ = nose + 0.15,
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
