// The Humvee and the M1 Abrams tank ([military vehicles](../../../specs/39-military-vehicles.md)):
// boxy low-poly hulls in the model frame of src/gameplay/vehicles.ts, each with a turret that
// turns about its ring and a gun that pivots up and down in it.
import { MeshData, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { wheelMesh, wheelRoom } from './vehicles';

const dark = 0x2b2d2f;
const steel = 0x55595d;
const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };
const rubber = 0x1f2022;
const head = 0xfff4d6,
  tail = 0xe0221c;

/** A box from (x0, y0, z0) to (x1, y1, z1). */
function block(m: MeshData, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint, top?: [number, number]) {
  return m.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, paint, top);
}

/** Head- and taillights as lamps that glow at night, with halos around them, and brake lamps. */
function lights(nose: number, tailZ: number, x: number, y: number, ty: number) {
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  for (const s of [-1, 1]) {
    lamps.box(s * x, y, nose - 0.02, 0.22, 0.16, 0.04, head);
    lamps.box(s * x, ty, tailZ + 0.02, 0.16, 0.12, 0.04, tail);
    brakes.box(s * x, ty, tailZ + 0.045, 0.18, 0.14, 0.02, 0xff3a22);
    lampHalo(halos, s * x, y, nose - 0.12, headTailHalos.head.radius, headTailHalos.head.color);
    lampHalo(halos, s * x, ty, tailZ + 0.12, headTailHalos.tail.radius, headTailHalos.tail.color);
  }
  return { lamps, halos, brakes };
}

/** The Humvee: a wide, low cab and hood over big wheels, a cargo deck behind, and a gun ring on the roof. */
export function humveeModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const deck = 1.15; // the fenders' undersides, over the wheels
  const shell = new MeshData();
  // The chassis between the wheels, and the doors and rockers between the axles.
  block(shell, -0.66, spec.clearance, nose + 0.15, 0.66, deck, back - 0.1, shade(paint, -0.18));
  for (const s of [-1, 1]) block(shell, s < 0 ? -W : 0.66, 0.62, fa + 0.56, s < 0 ? -0.66 : W, deck, ra - 0.56, shade(paint, -0.08));
  // The hood and fenders, the cab, and the cargo deck, all over the wheel wells.
  block(shell, -W, deck, nose + 0.08, W, 1.32, -0.95, paint, [0.94, 1]);
  block(shell, -W, deck, -0.95, W, 1.3, back, paint);
  const body = new MeshData().append(shell);
  block(body, -1.03, 1.3, -0.95, 1.03, spec.height, 1.0, paint, [0.96, 0.97]);
  block(body, -W + 0.06, 1.3, 1.0, W - 0.06, 1.5, back - 0.02, shade(paint, -0.05));
  // Windshield, side and back windows.
  body.box(0, 1.6, -0.97, 1.7, 0.42, 0.05, glass);
  for (const s of [-1, 1]) {
    body.box(s * 1.04, 1.6, -0.45, 0.05, 0.4, 0.8, glass);
    body.box(s * 1.04, 1.6, 0.45, 0.05, 0.4, 0.8, glass);
  }
  body.box(0, 1.62, 1.02, 1.5, 0.32, 0.05, glass);
  // Grille, brush guard and bumper, the spare-tire carrier, mirrors.
  body.box(0, 0.9, nose + 0.06, 1.1, 0.42, 0.08, dark);
  for (let i = -3; i <= 3; i++) body.box(i * 0.15, 0.9, nose + 0.02, 0.04, 0.38, 0.03, 0x3b3d3f);
  block(body, -1.05, 0.5, nose, 1.05, 0.72, nose + 0.16, steel);
  block(body, -1.05, 0.5, back - 0.14, 1.05, 0.7, back, steel);
  for (const s of [-1, 1]) body.box(s * 1.1, 1.55, -0.85, 0.04, 0.18, 0.12, dark);
  const { lamps, halos, brakes } = lights(nose + 0.08, back, 0.8, 1.05, 1.0);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, 0x4f5636);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  // The gun ring and its armored shield, and the machine gun on its pintle.
  const t = spec.turret!;
  const turret = new MeshData();
  turret.cylinder([0, 0, 0], [0, 0.1, 0], 0.62, 0.62, 10, dark);
  block(turret, -0.55, 0.1, -0.62, 0.55, 0.62, -0.52, paint);
  for (const s of [-1, 1]) block(turret, s < 0 ? -0.62 : 0.52, 0.1, -0.55, s < 0 ? -0.52 : 0.62, 0.55, 0.15, paint);
  turret.cylinder([0, 0.1, -0.15], [0, t.gun[1] - 0.03, -0.15], 0.05, 0.05, 6, steel);
  const gun = new MeshData();
  gun.box(0, 0, 0.12, 0.12, 0.14, 0.42, dark);
  gun.box(0.11, -0.06, 0.1, 0.1, 0.14, 0.16, 0x4f5636);
  gun.box(0, -0.1, 0.3, 0.06, 0.12, 0.12, dark);
  gun.cylinder([0, 0.02, -0.08], [0, 0.02, -t.barrel], 0.025, 0.022, 6, rubber);
  gun.box(0, -0.06, -0.55, 0.05, 0.08, 0.05, dark);
  return {
    body,
    wheel,
    wheels,
    lamps,
    brakes,
    halos,
    beam: headlightPool(frontOf(body), W * 0.7),
    turret: { mesh: turret, ring: t.ring, gun: { mesh: gun, pivot: t.gun } },
  };
}

/** The tank: a low hull over two tracks, road wheels along them, and a wide turret with the long gun. */
export function tankModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const hull = 1.55;
  const body = new MeshData();
  const lower = shade(paint, -0.12);
  // The hull between the tracks, its sloped glacis at the front.
  block(body, -1.2, spec.clearance, nose + 0.9, 1.2, hull, back, paint);
  block(body, -1.2, 0.75, nose, 1.2, hull, nose + 0.9, paint, [1, 0.35]);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -W : 1.22,
      x1 = s < 0 ? -1.22 : W;
    // The track: a dark loop, road wheels along it, the drive sprocket behind and idler in front.
    block(body, s < 0 ? -1.8 : 1.24, 0, nose + 0.45, s < 0 ? -1.24 : 1.8, 0.16, back - 0.4, rubber);
    block(body, s < 0 ? -1.8 : 1.24, 0.82, nose + 0.35, s < 0 ? -1.24 : 1.8, 0.95, back - 0.3, rubber);
    for (let i = 0; i < 7; i++) {
      const z = nose + 1.0 + (i * (spec.length - 2.0)) / 6;
      body.cylinder([s * 1.26, 0.4, z], [s * 1.78, 0.4, z], 0.36, 0.36, 8, steel);
    }
    // Set a little inside the road wheels' faces, so the two never lie flush.
    body.cylinder([s * 1.3, 0.6, back - 0.7], [s * 1.74, 0.6, back - 0.7], 0.33, 0.33, 8, dark);
    body.cylinder([s * 1.3, 0.6, nose + 0.7], [s * 1.74, 0.6, nose + 0.7], 0.3, 0.3, 8, dark);
    // The side skirt over the upper track, and the fender above it, stopping short of the
    // track's rounded ends.
    block(body, s < 0 ? -W : W - 0.05, 0.5, nose + 0.7, s < 0 ? -W + 0.05 : W, 1.0, back - 0.6, lower);
    block(body, x0, 1.0, nose + 0.7, x1, hull, back - 0.6, paint);
  }
  // Engine deck grilles and the exhaust at the back.
  for (let i = 0; i < 4; i++) body.box(0, hull + 0.01, back - 0.6 - i * 0.45, 1.8, 0.02, 0.3, dark);
  body.box(0, 1.15, back + 0.01, 1.0, 0.3, 0.02, dark);
  const { lamps, halos, brakes } = lights(nose + 0.55, back, 1.45, 1.3, 1.3);
  // The turret, sloped at the front and sides, a bustle rack behind, hatches and a sight.
  const t = spec.turret!;
  const turret = new MeshData();
  const top = spec.height - t.ring[1];
  block(turret, -1.7, 0, -1.45, 1.7, top, 1.7, paint, [0.86, 0.88]);
  block(turret, -1.45, 0, 1.7, 1.45, top * 0.8, 2.6, shade(paint, -0.08), [1, 0.8]);
  for (let i = 0; i < 4; i++) turret.box(0, top * 0.55, 2.62 + i * 0.001, 2.8 - i * 0.3, 0.05, 0.05, dark);
  turret.cylinder([0.65, top, 0.3], [0.65, top + 0.12, 0.3], 0.38, 0.38, 8, shade(paint, -0.1));
  turret.cylinder([-0.6, top, 0.4], [-0.6, top + 0.08, 0.4], 0.32, 0.32, 8, shade(paint, -0.1));
  turret.box(-1.0, top + 0.18, -0.9, 0.38, 0.32, 0.5, shade(paint, -0.15));
  turret.box(-1.0, top + 0.2, -1.16, 0.32, 0.2, 0.03, glass);
  turret.box(0.65, top + 0.32, 0.25, 0.08, 0.25, 0.6, dark);
  // The gun: its mantlet at the pivot, the long barrel and its fume extractor.
  const gun = new MeshData();
  gun.box(0, 0, 0.1, 0.95, 0.62, 0.5, shade(paint, -0.05));
  gun.cylinder([0, 0, -0.15], [0, 0, -t.barrel], 0.13, 0.1, 10, shade(paint, -0.1));
  gun.cylinder([0, 0, -2.2], [0, 0, -2.9], 0.19, 0.19, 10, shade(paint, -0.12));
  gun.cylinder([0, 0, -(t.barrel - 0.1)], [0, 0, -t.barrel], 0.12, 0.12, 10, dark);
  return {
    body,
    wheel: wheelMesh(spec.wheelRadius, spec.wheelWidth, steel),
    // Its road wheels are part of the hull's tracks.
    wheels: [],
    lamps,
    brakes,
    halos,
    beam: headlightPool(frontOf(body), 1.6),
    turret: { mesh: turret, ring: t.ring, gun: { mesh: gun, pivot: t.gun } },
  };
}
