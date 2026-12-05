// The Humvee and the M1 Abrams tank ([military vehicles](../../../specs/39-military-vehicles.md)), and the fire engine:
// boxy low-poly hulls in the model frame of src/gameplay/vehicles.ts, each with a turret that
// turns about its ring and a gun that pivots up and down in it.
import { isLivery, parkLivery } from './liveries';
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
  // Mesozoic Mountain's rescue truck (./liveries.ts).
  const painted = isLivery(paint) ? parkLivery(body, paint, { half: W, height: spec.height, hood: -0.95, sill: 0.66, belt: 1.3 }) : body;
  return {
    body: painted,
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
  body.tube(
    [
      [
        [-1.15, 0.72, nose],
        [1.15, 0.72, nose],
        [1.15, 0.84, nose],
        [-1.15, 0.84, nose],
      ],
      [
        [-1.2, spec.clearance, nose + 0.9],
        [1.2, spec.clearance, nose + 0.9],
        [1.2, hull, nose + 0.9],
        [-1.2, hull, nose + 0.9],
      ],
    ],
    paint,
  );
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -W : 1.22,
      x1 = s < 0 ? -1.22 : W;
    // The track: a dark loop, road wheels along it, the drive sprocket behind and idler in front.
    const lowerTrack = (z: number, y: number): Vec3[] => [
      [s * 1.24, y, z],
      [s * 1.8, y, z],
      [s * 1.8, y + 0.14, z],
      [s * 1.24, y + 0.14, z],
    ];
    body.tube([lowerTrack(nose + 0.32, 0.48), lowerTrack(nose + 1, 0), lowerTrack(back - 1, 0), lowerTrack(back - 0.32, 0.48)], rubber);
    block(body, s < 0 ? -1.8 : 1.24, 0.82, nose + 0.35, s < 0 ? -1.24 : 1.8, 0.95, back - 0.3, rubber);
    // Recessed inner skirt closes the daylight gaps between road wheels.
    body.box(s * 1.29, 0.47, (nose + back) / 2, 0.08, 0.72, spec.length - 1.08, rubber);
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
  turret.tube(
    [
      [
        [-1.7, 0, -2.08],
        [1.7, 0, -2.08],
        [1.7, 0, 1.7],
        [-1.7, 0, 1.7],
      ],
      [
        [-1.42, top, -1.22],
        [1.42, top, -1.22],
        [1.42, top, 1.6],
        [-1.42, top, 1.6],
      ],
    ],
    paint,
  );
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

/**
 * The fire engine (specs/42-jobs.md#fires): a red cab-over pumper with a white stripe, chrome
 * lockers down the sides, a ladder along the roof, a red and white light bar on the cab, and a
 * brass water cannon on the roof that turns like a turret.
 */
export function fireEngineModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  // A touch inside the spec's width, so the stripe and lockers stay within it.
  const W = spec.width / 2 - 0.04;
  // Above the wheels' tops, with room for them to ride up.
  const deck = 1.45;
  const white = 0xf2f0ea,
    chrome = 0xb9bec4,
    brass = 0xc9a245;
  const cabBack = nose + 2.86;
  const shell = new MeshData();
  // The chassis rails; side skirts ahead of, between and behind the wheels; then the cab and
  // the body over the wheel wells.
  const well = spec.wheelRadius + 0.2;
  block(shell, -0.7, spec.clearance, nose + 0.2, 0.7, deck - 0.1, back - 0.2, dark);
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [nose + 0.05, fa - well],
      [fa + well, ra - well],
      [ra + well, back],
    ] as const)
      block(shell, s < 0 ? -W : 0.7, 0.55, z0, s < 0 ? -0.7 : W, deck - 0.1, z1, paint);
  // The floor over the wheels: what they ride up toward.
  block(shell, -W, deck - 0.1, nose + 0.05, W, deck, back, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The cab's face stands a little back from the bumper's middle, the truck's foremost point.
  const face = nose + 0.12;
  block(body, -W, deck, face, W, 2.96, cabBack, paint, [0.97, 0.98]);
  // The body's back corners rounded off a little, inside the truck's length.
  block(body, -W, deck, cabBack + 0.05, W, 2.6, back - 0.2, paint);
  // The white stripe along each side and across the front, and chrome lockers along the body.
  for (const s of [-1, 1]) {
    body.box(s * (W + 0.005), 1.6, (nose + back) / 2, 0.02, 0.14, spec.length - 0.3, white);
    for (let i = 0; i < 4; i++) {
      const z0 = cabBack + 0.25 + i * ((back - cabBack - 0.5) / 4);
      body.box(s * (W + 0.01), 1.95, z0 + 0.6, 0.02, 0.85, 1.05, chrome);
    }
  }
  body.box(0, 1.6, face - 0.015, 2 * W - 0.1, 0.14, 0.03, white);
  // The cab's big windshield and side windows; a grille and a chrome bumper.
  body.box(0, 2.25, face - 0.015, 2 * W - 0.3, 0.75, 0.03, glass);
  for (const s of [-1, 1]) body.box(s * (W + 0.01), 2.25, nose + 1.2, 0.05, 0.7, 1.6, glass);
  body.box(0, 1.1, face - 0.015, 1.2, 0.45, 0.03, dark);
  // A chrome bumper, its middle (the tow eye's mount) standing a little proud.
  block(body, -W + 0.2, 0.45, nose + 0.06, W - 0.2, 0.75, nose + 0.26, chrome);
  block(body, -0.4, 0.5, nose, 0.4, 0.7, nose + 0.06, dark);
  // The ladder on the roof, rails and rungs, on two racks.
  const roof = 2.6;
  for (const s of [-1, 1]) body.box(s * 0.45, roof + 0.42, (cabBack + back) / 2 + 0.6, 0.06, 0.08, back - cabBack - 1.4, chrome);
  for (let z = cabBack + 0.8; z < back - 0.2; z += 0.45) body.box(0, roof + 0.42, z, 0.9, 0.04, 0.05, chrome);
  for (const z of [cabBack + 1.2, back - 0.6]) for (const s of [-1, 1]) body.box(s * 0.45, roof + 0.2, z, 0.08, 0.4, 0.08, dark);
  // The light bar: red and white lenses that flash in turn.
  const red = new MeshData(),
    blue = new MeshData();
  body.box(0, 3.0, nose + 0.6, 1.9, 0.08, 0.32, dark);
  for (let i = 0; i < 4; i++) (i % 2 ? blue : red).box(-0.72 + i * 0.48, 3.12, nose + 0.6, 0.4, 0.16, 0.28, i % 2 ? 0xffffff : 0xff2a1c);
  const { lamps, halos, brakes } = lights(nose + 0.05, back, 0.95, 0.9, 0.9);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, chrome);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  // The water cannon: a turntable on the roof and a brass nozzle that pitches up and down.
  const t = spec.turret!;
  const turret = new MeshData();
  turret.cylinder([0, 0, 0], [0, 0.12, 0], 0.32, 0.32, 10, dark);
  turret.cylinder([0, 0.12, 0], [0, t.gun[1], 0], 0.09, 0.09, 8, chrome);
  const gun = new MeshData();
  gun.cylinder([0, 0, 0.15], [0, 0, -0.2], 0.12, 0.12, 8, brass);
  gun.cylinder([0, 0, -0.2], [0, 0, -t.barrel], 0.08, 0.045, 8, brass);
  return {
    body,
    wheel,
    wheels,
    lamps,
    brakes,
    halos,
    beacons: { red, blue },
    beam: headlightPool(frontOf(body), W * 0.75),
    turret: { mesh: turret, ring: t.ring, gun: { mesh: gun, pivot: t.gun } },
  };
}

/**
 * A city bus or a school bus (specs/06-living-town.md#buses): a long box on four wheels with a
 * band of side windows, a big windshield and a door at the front right. The city bus is white
 * with a red stripe and a lit route sign; the school bus is yellow with a short hood, black
 * rub rails and red lights at its corners that flash (with the stop arm) while it unloads.
 */
export function busModel(spec: CarSpec, paint: Color): VehicleModel {
  const school = spec.style === 'schoolBus';
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2 - 0.05;
  const deck = 1.2;
  const black = 0x1d1f21;
  const shell = new MeshData();
  const well = spec.wheelRadius + 0.2;
  block(shell, -0.7, spec.clearance, nose + 0.25, 0.7, deck - 0.1, back - 0.25, dark);
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [nose + 0.1, fa - well],
      [fa + well, ra - well],
      [ra + well, back - 0.1],
    ] as const)
      block(shell, s < 0 ? -W : 0.7, 0.45, z0, s < 0 ? -0.7 : W, deck - 0.1, z1, paint);
  block(shell, -W, deck - 0.1, nose + 0.1, W, deck, back - 0.1, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The bus's foremost point is its bumper's middle; the body's face stands a little back.
  const face = nose + 0.12;
  const hood = school ? face + 1.55 : face;
  if (school) block(body, -W + 0.15, deck, face, W - 0.15, 1.75, hood, paint, [0.9, 1]);
  block(body, -W, deck, hood, W, spec.height - 0.05, back - 0.2, paint, [0.97, 0.99]);
  // The windshield, the rear window, and the band of side windows split by pillars.
  const winLow = school ? 1.85 : 1.65,
    winHigh = spec.height - 0.45;
  body.box(0, (winLow + winHigh) / 2, hood - 0.015, 2 * W - 0.3, winHigh - winLow, 0.03, glass);
  body.box(0, (winLow + winHigh) / 2 + 0.1, back - 0.2 + 0.015, 2 * W - 0.6, winHigh - winLow - 0.2, 0.03, glass);
  const first = hood + 0.2,
    last = back - 0.8;
  const panes = Math.max(3, Math.round((last - first) / 1.2));
  const step = (last - first) / panes;
  for (const s of [-1, 1])
    for (let i = 0; i < panes; i++) {
      // The door, at the front on the right, instead of the first window there.
      if (s > 0 && i === 0) continue;
      body.box(s * (W + 0.01), (winLow + winHigh) / 2, first + step * (i + 0.5), 0.02, winHigh - winLow, step - (school ? 0.13 : 0.055), glass);
    }
  // Glazed door stands proud of the stripe and rub rails.
  body.box(W + 0.014, (winHigh + 0.84) / 2, hood + 0.75, 0.022, winHigh - 0.84, 1, glass);
  // A bumper, its middle (the tow mount) standing a little proud.
  block(body, -W + 0.2, 0.4, nose + 0.06, W - 0.2, 0.68, nose + 0.24, school ? black : 0x8a8f94);
  block(body, -0.35, 0.45, nose, 0.35, 0.65, nose + 0.06, dark);
  const red = new MeshData(),
    blue = new MeshData();
  if (school) {
    // Black rub rails along the sides; red lights at the corners up top that flash in turn.
    for (const s of [-1, 1]) for (const y of [1.45, 1.7]) body.box(s * (W + 0.01), y, (first + back - 0.5) / 2, 0.02, 0.06, back - 0.5 - first, black);
    for (const [x, z, part] of [
      [-W + 0.3, hood + 0.05, red],
      [W - 0.3, hood + 0.05, blue],
      [W - 0.3, back - 0.27, red],
      [-W + 0.3, back - 0.27, blue],
    ] as const)
      part.box(x, spec.height - 0.2, z, 0.28, 0.2, 0.06, 0xff2a1c);
    // The stop arm on the driver's side, lit with the red lights while the bus unloads.
    red.polygon(
      Array.from({ length: 8 }, (_, k): Vec3 => {
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        return [-W - 0.04, 1.75 + Math.sin(a) * 0.24, hood + 0.9 + Math.cos(a) * 0.24];
      }).reverse(),
      0xe0221c,
    );
  } else {
    // A red stripe under the windows, and the lit route sign over the windshield.
    for (const s of [-1, 1]) body.box(s * (W + 0.01), 1.55, (first + back - 0.5) / 2, 0.02, 0.18, back - 0.5 - first, 0xc8231c);
    body.box(0, spec.height - 0.25, hood - 0.015, 1.5, 0.24, 0.03, black);
    body.box(0, spec.height - 0.25, hood - 0.035, 1.2, 0.14, 0.02, 0xffb12a);
  }
  const { lamps, halos, brakes } = lights(nose + 0.12, back - 0.2, 0.9, 0.95, 1.0);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, 0x9aa0a6);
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
    brakes,
    halos,
    ...(school ? { beacons: { red, blue } } : {}),
    beam: headlightPool(frontOf(body), W * 0.75),
  };
}

/**
 * Public works' snowplow (specs/48-seasons.md#the-snowplow): a dump truck in safety orange with
 * a big angled blade on its nose, a sander behind its bed and an amber light bar on the cab.
 */
export function plowTruckModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2 - 0.04;
  const deck = 1.45;
  const steel = 0x8d9399,
    blade = 0xe2b42a,
    amber = 0xffa21c;
  const well = spec.wheelRadius + 0.2;
  const shell = new MeshData();
  // The frame and the truck's nose sit behind the blade's frame.
  const truck = nose + 1.1;
  block(shell, -0.7, spec.clearance, truck + 0.1, 0.7, deck - 0.1, back - 0.2, dark);
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [truck + 0.05, fa - well],
      [fa + well, ra - well],
      [ra + well, back],
    ] as const)
      block(shell, s < 0 ? -W : 0.7, 0.55, z0, s < 0 ? -0.7 : W, deck - 0.1, z1, paint);
  block(shell, -W, deck - 0.1, truck + 0.05, W, deck, back, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The cab, with its windshield and side windows, and a grille.
  const cabBack = truck + 2.3;
  block(body, -W, deck, truck + 0.1, W, 2.9, cabBack, paint, [0.96, 0.97]);
  body.box(0, 2.35, truck + 0.085, 2 * W - 0.3, 0.75, 0.03, glass);
  for (const s of [-1, 1]) body.box(s * (W + 0.01), 2.35, truck + 1.1, 0.05, 0.7, 1.4, glass);
  body.box(0, 1.1, truck + 0.085, 1.2, 0.45, 0.03, dark);
  // The dump bed, raised sides in grey steel, and the sander's hopper and spinner behind.
  block(body, -W, deck, cabBack + 0.15, W, 2.24, back - 0.6, steel);
  block(body, -W + 0.1, 2.24, cabBack + 0.25, W - 0.1, 2.33, back - 0.7, shade(steel, -0.2));
  block(body, -0.55, 1.0, back - 0.6, 0.55, 2.0, back - 0.05, shade(steel, -0.1), [0.7, 1]);
  body.cylinder([0, 0.75, back - 0.3], [0, 0.95, back - 0.3], 0.35, 0.35, 10, dark);
  // The blade: a broad curved plate angled across the nose, on its push frame.
  // Its middle leads; its wings sweep back to either side.
  for (let k = 0; k < 3; k++) {
    const y0 = 0.25 + k * 0.38;
    const lean = k * 0.08;
    block(body, -0.45, y0, nose + lean, 0.45, y0 + 0.4, nose + lean + 0.14, blade);
    for (const s of [-1, 1]) block(body, s < 0 ? -W : 0.45, y0, nose + 0.3 + lean, s < 0 ? -0.45 : W, y0 + 0.4, nose + 0.44 + lean, blade);
  }
  block(body, -0.5, 0.5, nose + 0.47, 0.5, 0.75, truck + 0.12, dark);
  for (const s of [-1, 1]) body.cylinder([s * (W - 0.05), 0.55, nose + 0.2], [s * (W - 0.05), 1.35, nose + 0.35], 0.03, 0.03, 6, steel);
  // The amber light bar, flashing in turn.
  const red = new MeshData(),
    blue = new MeshData();
  body.box(0, 3.0, truck + 0.6, 1.9, 0.08, 0.32, dark);
  for (let i = 0; i < 4; i++) (i % 2 ? blue : red).box(-0.72 + i * 0.48, 3.08, truck + 0.6, 0.4, 0.12, 0.28, amber);
  const { lamps, halos, brakes } = lights(truck + 0.05, back, 0.95, 0.9, 0.9);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, steel);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  return { body, wheel, wheels, lamps, brakes, halos, beacons: { red, blue }, beam: headlightPool(frontOf(body), W * 0.75) };
}
