// The Humvee and the M1 Abrams tank ([military vehicles](../../../specs/39-military-vehicles.md)), and the fire engine:
// boxy low-poly hulls in the model frame of src/gameplay/vehicles.ts, each with a turret that
// turns about its ring and a gun that pivots up and down in it.
import { isLivery, parkLivery } from './liveries';
import { MeshData, orientToward, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import type { VehicleModel, WheelMount } from './types';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { lampHalo } from '../building-mesh';
import { wheelMesh, wheelRoom } from './vehicles';

const dark = 0x2b2d2f;
const steel = 0x55595d;
const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };
const rubber = 0x1f2022;
const head = 0xfff4d6;

/** A box from (x0, y0, z0) to (x1, y1, z1). */
function block(m: MeshData, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint, top?: [number, number]) {
  return m.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, paint, top);
}

/** Head- and taillights as lamps that glow at night, with halos around them, and brake lamps. */
function lights(nose: number, tailZ: number, x: number, y: number, ty: number, tx = x) {
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  for (const s of [-1, 1]) {
    lamps.box(s * x, y, nose - 0.02, 0.22, 0.16, 0.04, head);
    lamps.box(s * tx, ty, tailZ + 0.02, 0.16, 0.12, 0.04, rearLamps.running);
    brakes.box(s * tx, ty, tailZ + 0.045, 0.18, 0.14, 0.02, rearLamps.braking);
    lampHalo(halos, s * x, y, nose - 0.12, headTailHalos.head.radius, headTailHalos.head.color);
    lampHalo(halos, s * tx, ty, tailZ + 0.12, headTailHalos.tail.radius, headTailHalos.tail.color);
  }
  return { lamps, halos, brakes };
}

/**
 * The Humvee, drawn from its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a wide hood
 * sloping down to a black grille between the headlights, a cab whose sides lean in to the roof
 * and whose back slopes down to a cargo deck, black bumpers, big wheels, and a gun ring on the
 * roof with a low shield.
 */
export function humveeModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const deck = 1.15; // the fenders' undersides, over the wheels
  const black = 0x1d1f21;
  // Along the sheet: the windshield's foot 1.25 m ahead of the middle, the roof back to 1 m behind
  // it, the cab's back sloping down to the cargo deck by 1.33 m.
  const screen = -1.25,
    roofBack = 1.0,
    deckFront = 1.33,
    roof = spec.height;
  const shell = new MeshData();
  // The chassis between the wheels, and the doors and rockers between the axles.
  block(shell, -0.66, spec.clearance, nose + 0.15, 0.66, deck, back - 0.1, shade(paint, -0.18));
  for (const s of [-1, 1]) block(shell, s < 0 ? -W : 0.66, 0.62, fa + 0.56, s < 0 ? -0.66 : W, deck, ra - 0.56, shade(paint, -0.08));
  // The hood and fenders, sloping down from the windshield to the nose, and the cargo deck, all
  // over the wheel wells.
  const across = (z: number, y: number, w: number): Vec3[] => [
    [-w, deck, z],
    [w, deck, z],
    [w, y - 0.05, z],
    [w - 0.05, y, z],
    [-w + 0.05, y, z],
    [-w, y - 0.05, z],
  ];
  shell.tube([across(nose + 0.08, 1.2, W - 0.04), across(-1.95, 1.35, W), across(screen, 1.41, W)], paint);
  shell.tube([across(deckFront, 1.41, W), across(back - 0.15, 1.41, W), across(back - 0.03, 1.34, W - 0.02)], paint);
  block(shell, -W, deck, screen, W, 1.41, deckFront, paint);
  const body = new MeshData().append(shell);
  // The cab: its sides lean in toward the roof; the windshield stands nearly upright; its back
  // slopes down to the deck.
  const cab = (z: number, y: number, top: number): Vec3[] => [
    [-1.08, 1.36, z],
    [1.08, 1.36, z],
    [0.93, top, z + y],
    [-0.93, top, z + y],
  ];
  body.tube([cab(screen, 0.17, roof), cab(roofBack, 0, roof)], paint);
  body.tube(
    [
      [
        [-1.08, 1.36, roofBack],
        [1.08, 1.36, roofBack],
        [0.93, roof, roofBack],
        [-0.93, roof, roofBack],
      ],
      [
        [-1.1, 1.36, deckFront],
        [1.1, 1.36, deckFront],
        [1.02, 1.62, deckFront - 0.12],
        [-1.02, 1.62, deckFront - 0.12],
      ],
    ],
    paint,
  );
  // The windshield in two panes; the side windows.
  for (const s of [-1, 1]) {
    body.tube(
      [
        [
          [s * 0.06, 1.43, screen + 0.025],
          [s * 0.88, 1.43, screen + 0.025],
          [s * 0.84, 1.79, screen + 0.145],
          [s * 0.06, 1.79, screen + 0.145],
        ],
        [
          [s * 0.06, 1.43, screen + 0.005],
          [s * 0.88, 1.43, screen + 0.005],
          [s * 0.84, 1.79, screen + 0.125],
          [s * 0.06, 1.79, screen + 0.125],
        ],
      ],
      glass,
    );
    for (const [z0, z1] of [
      [-0.73, -0.13],
      [0.24, 0.84],
    ] as const)
      body.tube(
        [
          [
            [s * 1.045, 1.37, z0],
            [s * 1.045, 1.37, z1],
            [s * 0.985, 1.71, z1],
            [s * 0.985, 1.71, z0],
          ],
          [
            [s * 1.07, 1.37, z0],
            [s * 1.07, 1.37, z1],
            [s * 1.01, 1.71, z1],
            [s * 1.01, 1.71, z0],
          ],
        ],
        glass,
      );
  }
  // The face: a black grille between the headlights over a black band; the brush guard and bumper; the rear bumper and the black under the tailgate; the mirrors.
  block(body, -1.02, 0.55, nose + 0.03, 1.02, 0.8, nose + 0.08, black);
  block(body, -0.36, 0.8, nose + 0.03, 0.36, 1.12, nose + 0.08, black);
  for (let i = -3; i <= 3; i++) body.box(i * 0.09, 0.96, nose + 0.02, 0.03, 0.28, 0.02, 0x3b3d3f);
  block(body, -1.08, 0.4, nose, 1.08, 0.66, nose + 0.2, black);
  block(body, -1.08, 0.5, back - 0.19, 1.08, 0.8, back, black);
  block(body, -1.0, 0.8, back - 0.05, 1.0, 1.0, back - 0.015, shade(paint, -0.1));
  for (const s of [-1, 1]) {
    // Kept within the spec's width.
    body.box(s * 1.145, 1.58, screen + 0.2, 0.05, 0.22, 0.14, black);
    body.box(s * 1.09, 1.48, screen + 0.2, 0.1, 0.03, 0.03, black);
  }
  const { lamps, halos, brakes } = lights(nose + 0.03, back - 0.01, 0.55, 0.95, 1.0, 0.88);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, 0x4f5636);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  // The gun ring and its armored shield, and the machine gun on its pintle.
  const t = spec.turret!;
  const turret = new MeshData();
  turret.cylinder([0, 0, 0], [0, 0.1, 0], 0.5, 0.5, 10, dark);
  block(turret, -0.45, 0.1, -0.55, 0.45, 0.47, -0.45, paint);
  for (const s of [-1, 1]) block(turret, s < 0 ? -0.5 : 0.4, 0.1, -0.5, s < 0 ? -0.4 : 0.5, 0.42, 0.2, paint);
  turret.cylinder([0, 0.1, -0.15], [0, t.gun[1] - 0.03, -0.15], 0.05, 0.05, 6, steel);
  const gun = new MeshData();
  gun.box(0, 0, 0.12, 0.12, 0.14, 0.42, dark);
  gun.box(0.11, -0.06, 0.1, 0.1, 0.14, 0.16, 0x4f5636);
  gun.box(0, -0.1, 0.3, 0.06, 0.12, 0.12, dark);
  gun.cylinder([0, 0.02, -0.08], [0, 0.02, -t.barrel], 0.025, 0.022, 6, rubber);
  gun.box(0, -0.06, -0.55, 0.05, 0.08, 0.05, dark);
  // Mesozoic Mountain's rescue truck (./liveries.ts).
  const painted = isLivery(paint) ? parkLivery(body, paint, { half: W, height: spec.height, hood: screen, sill: 0.66, belt: 1.37 }) : body;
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

/** A prism: the side `profile` [z, y] extruded across from x0 to x1. */
function prism(m: MeshData, profile: [number, number][], x0: number, x1: number, paint: Paint) {
  m.tube([profile.map(([z, y]): Vec3 => [x0, y, z]), profile.map(([z, y]): Vec3 => [x1, y, z])], paint);
}

/** A wheel across x from x0 to x1 about (y, z): a capped octagonal drum. */
function drum(m: MeshData, x0: number, x1: number, y: number, z: number, r: number, paint: Paint) {
  const rim = (x: number) => Array.from({ length: 8 }, (_, k): Vec3 => [x, y + r * Math.sin(((k + 0.5) * Math.PI) / 4), z + r * Math.cos(((k + 0.5) * Math.PI) / 4)]);
  m.tube([rim(x0), rim(x1)], paint);
}

/**
 * The M1 Abrams, drawn from its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a hull whose
 * upper glacis slopes down to a raised nose and whose deck rises a little toward the back, skirts
 * over the upper track, seven road wheels; a long, flat turret wedged at the front, its bustle
 * overhanging the engine deck, two hatches, the sights, a whip antenna and the long gun.
 */
export function tankModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const body = new MeshData();
  const lower = shade(paint, -0.12);
  // The hull over the tracks: the upper glacis from the raised nose up to the deck, the deck
  // rising toward the back and rounding down to the tail; the sponsons out to the fenders' edges.
  // The outer strips stop short of the ends, so the hull's corners stay inside its colliders.
  for (const s of [-1, 1])
    prism(
      body,
      [
        [nose + 0.35, 1.0],
        [back - 0.35, 1.0],
        [back - 0.35, 1.45],
        [nose + 0.6, 1.45],
        [nose + 0.35, 1.33],
      ],
      s * 1.68,
      s * W,
      paint,
    );
  const deckLine = (z0: number, z1: number): [number, number][] =>
    (
      [
        [nose, 1.0],
        [back, 1.0],
        [back, 1.62],
        [back - 0.12, 1.72],
        [back - 0.95, 1.78],
        [back - 1.95, 1.68],
        [nose + 1.35, 1.6],
        [nose, 1.3],
      ] as [number, number][]
    ).map(([z, y]) => [Math.min(z1, Math.max(z0, z)), y]);
  prism(body, deckLine(nose, back), -1.4, 1.4, paint);
  for (const s of [-1, 1]) prism(body, deckLine(nose + 0.15, back - 0.15), s * 1.4, s * 1.68, paint);
  // Between the tracks: the lower glacis back to the belly, and the tail.
  prism(
    body,
    [
      [nose, 1.0],
      [nose + 0.6, spec.clearance],
      [back - 0.4, spec.clearance],
      [back, 0.9],
      [back, 1.0],
    ],
    -1.2,
    1.2,
    paint,
  );
  for (const s of [-1, 1]) {
    // The track: a dark loop, road wheels along it, the drive sprocket behind and idler in front.
    const lowerTrack = (z: number, y: number): Vec3[] => [
      [s * 1.24, y, z],
      [s * 1.76, y, z],
      [s * 1.76, y + 0.14, z],
      [s * 1.24, y + 0.14, z],
    ];
    body.tube([lowerTrack(nose + 0.32, 0.48), lowerTrack(nose + 1, 0), lowerTrack(back - 1.1, 0), lowerTrack(back - 0.5, 0.6)], rubber);
    block(body, s < 0 ? -1.76 : 1.24, 0.82, nose + 0.35, s < 0 ? -1.24 : 1.76, 0.96, back - 0.45, rubber);
    // Recessed inner skirt closes the daylight gaps between road wheels.
    body.box(s * 1.29, 0.47, (nose + back) / 2, 0.08, 0.72, spec.length - 1.08, rubber);
    for (let i = 0; i < 7; i++) {
      const z = nose + 0.98 + (i * (spec.length - 2.25)) / 6;
      drum(body, s * 1.27, s * 1.74, 0.38, z, 0.31, shade(paint, -0.06));
    }
    // Set a little inside the road wheels' faces, so the two never lie flush.
    drum(body, s * 1.3, s * 1.72, 0.78, back - 0.65, 0.32, dark);
    drum(body, s * 1.3, s * 1.72, 0.55, nose + 0.45, 0.28, dark);
    // The skirt over the upper track, its front edge raked back, its tail lifted.
    prism(
      body,
      [
        [nose + 0.35, 1.0],
        [nose + 0.55, 0.64],
        [back - 1.05, 0.66],
        [back - 0.45, 0.96],
        [back - 0.45, 1.0],
      ],
      s * (W - 0.06),
      s * W,
      lower,
    );
  }
  // Engine deck grilles, and the louvred grille across the tail.
  for (let i = 0; i < 4; i++) body.box(0, 1.79 - i * 0.02, back - 0.55 - i * 0.45, 1.8, 0.02, 0.3, dark);
  for (let i = 0; i < 4; i++) body.box(0, 1.2 + i * 0.09, back + 0.006, 2.0, 0.035, 0.012, shade(paint, -0.2));
  const { lamps, halos, brakes } = lights(nose + 0.04, back, 1.45, 1.36, 1.36);
  // The turret, wedged at the front, long and flat, its bustle overhanging the deck behind, the
  // two hatches, the gunner's sight and the commander's viewer, and the whip antenna.
  const t = spec.turret!;
  const turret = new MeshData();
  const top = spec.height - t.ring[1];
  const at = (z: number) => z - t.ring[2];
  const ring = (z: number, y0: number, y1: number, h: number): Vec3[] => [
    [-h, y0, at(z)],
    [h, y0, at(z)],
    [h, y1 - 0.2, at(z)],
    [h - 0.25, y1, at(z)],
    [-h + 0.25, y1, at(z)],
    [-h, y1 - 0.2, at(z)],
  ];
  turret.tube([ring(-2.35, 0.08, 0.66, 1.15), ring(-1.0, 0.08, top - 0.04, 1.45), ring(2.0, 0.08, top, 1.45), ring(2.75, 0.36, top, 1.35)], paint);
  // The commander's cupola, its hatch open (specs/58-seat-view.md#where-the-eye-sits): the dark
  // opening, the lid folded back on its hinge, and vision blocks round the rim.
  turret.cylinder([0.55, top - 0.02, at(0.25)], [0.55, top + 0.32, at(0.25)], 0.36, 0.33, 8, shade(paint, -0.06));
  turret.cylinder([0.55, top + 0.32, at(0.25)], [0.55, top + 0.326, at(0.25)], 0.25, 0.25, 8, dark);
  {
    // Folded back 55° from upright, toward the roof behind.
    const lean = (35 * Math.PI) / 180;
    const c: Vec3 = [0.55, top + 0.33 - 0.27 * Math.sin(lean), at(0.25) + 0.33 + 0.27 * Math.cos(lean)];
    const n: Vec3 = [0, Math.cos(lean) * 0.03, Math.sin(lean) * 0.03];
    turret.cylinder([c[0], c[1] - n[1], c[2] - n[2]], [c[0], c[1] + n[1], c[2] + n[2]], 0.27, 0.27, 8, shade(paint, -0.1));
  }
  turret.box(0.55, top + 0.35, at(0.25) + 0.31, 0.2, 0.06, 0.06, dark);
  for (const a of [-1.1, -0.4, 0.4, 1.1]) turret.box(0.55 + Math.sin(a) * 0.31, top + 0.28, at(0.25) - Math.cos(a) * 0.31, 0.1, 0.06, 0.06, dark);
  turret.cylinder([-0.55, top - 0.02, at(0.4)], [-0.55, top + 0.12, at(0.4)], 0.33, 0.33, 8, shade(paint, -0.1));
  turret.box(-0.75, top + 0.07, at(-1.0), 0.32, 0.16, 0.4, dark);
  turret.box(0.75, top + 0.1, at(-0.75), 0.28, 0.22, 0.28, shade(paint, -0.15));
  turret.box(0.75, top + 0.1, at(-0.9), 0.2, 0.12, 0.02, glass);
  turret.box(-0.78, top + 0.38, at(2.0), 0.03, 0.8, 0.03, dark);
  // The gun: its mantlet at the pivot on the turret's face, the long barrel and its bore evacuator.
  const gun = new MeshData();
  gun.box(0, 0, 0.1, 0.95, 0.58, 0.5, shade(paint, -0.05));
  gun.cylinder([0, 0, -0.15], [0, 0, -t.barrel], 0.13, 0.1, 10, shade(paint, -0.1));
  gun.cylinder([0, 0, -t.barrel * 0.42], [0, 0, -t.barrel * 0.6], 0.19, 0.19, 10, shade(paint, -0.12));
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

/** A flat pane on the side plane x, facing out, from y0 to y1 and z0 to z1. */
function pane(m: MeshData, x: number, y0: number, y1: number, z0: number, z1: number, paint: Paint) {
  const points: Vec3[] = [
    [x, y0, z0],
    [x, y0, z1],
    [x, y1, z1],
    [x, y1, z0],
  ];
  m.paintedPolygon(orientToward(points, [Math.sign(x) * 10, (y0 + y1) / 2, (z0 + z1) / 2]), paint, y0, y1);
}

/** A flat face across x from x0 to x1 and y from y0 to y1 at `z`, turned toward `toward` (−1 ahead, 1 behind). */
function facing(m: MeshData, x0: number, x1: number, y0: number, y1: number, z: number, toward: number, paint: Paint) {
  const points: Vec3[] = [
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
  ];
  m.paintedPolygon(orientToward(points, [(x0 + x1) / 2, (y0 + y1) / 2, z + toward * 10]), paint, y0, y1);
}

/** A thin panel over the outline `points`, `out` thick toward where it faces. */
function slab(m: MeshData, points: Vec3[], out: Vec3, paint: Paint) {
  m.tube([points, points.map(([x, y, z]): Vec3 => [x + out[0], y + out[1], z + out[2]])], paint);
}

/** A window's frame: a thin rim between the outline `outer` and the glass's `inner` (the same corners, inset), `out` thick. */
function rim(m: MeshData, outer: Vec3[], inner: Vec3[], out: Vec3, paint: Paint) {
  outer.forEach((a, i) => {
    const j = (i + 1) % outer.length;
    slab(m, [a, outer[j], inner[j], inner[i]], out, paint);
  });
}

/** Aluminium roller shutters. Thin faces give the slats a shadow line
 * without paying for the hidden backs of dozens of individual boxes. */
function shutter(m: MeshData, x: number, bottom: number, top: number, a: number, b: number, chrome: Color) {
  pane(m, x, bottom, top, a, b, chrome);
  const out = x + Math.sign(x) * 0.008;
  for (let i = 1; i < 6; i++) {
    const y = bottom + i * (top - bottom) / 6;
    pane(m, out, y, y + 0.021, a, b, 0x737e88);
  }
  const z = (a + b) / 2;
  pane(m, out, bottom + 0.045, bottom + 0.097, z - 0.17, z + 0.17, dark);
}

function tailCluster(m: MeshData, x: number, y: number, z: number) {
  facing(m, x - 0.14, x + 0.14, y - 0.25, y + 0.24, z + 0.009, 1, dark);
  for (const [dy, color] of [[-0.155, 0xd8e0e4], [0, 0xb62a28], [0.155, 0xf59624]]) {
    facing(m, x - 0.108, x + 0.108, y + dy - 0.063, y + dy + 0.063, z + 0.019, 1, color);
  }
}

/**
 * The fire engine (specs/42-jobs.md#fires), drawn from its sheet
 * (specs/50-vehicle-silhouettes.md#closer-fit): a red cab-forward pumper, its crew cab's
 * windshield raked back over a black grille and a chrome bumper; a white stripe down each side;
 * behind the cab the pump panel, then silver roll-up lockers; a ladder along the roof, a red and
 * white light bar on the cab, and a brass water cannon over the pump panel that turns like a turret.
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
    brass = 0xc9a245,
    black = 0x1d1f21;
  // Along the sheet: the cab's face 0.25 m behind the bumper, its windshield raked 0.42 m back
  // from 1.7 m to the roof; the cab's back 3.3 m behind its face; the body to 0.2 m short of the
  // rear step.
  const face = nose + 0.27,
    rake = 0.42,
    cabRoof = 2.62,
    cabBack = face + 3.3,
    end = back - 0.2,
    top = 2.52;
  const faceAt = (y: number) => face + (Math.max(0, y - 1.7) / (cabRoof - 1.7)) * rake;
  const shell = new MeshData();
  // The chassis rails; side skirts ahead of, between and behind the wheels; the floor over them.
  const well = spec.wheelRadius + 0.2;
  block(shell, -0.7, 0.44, nose + 0.2, 0.7, deck - 0.1, end - 0.1, dark);
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [face, fa - well],
      [fa + well, ra - well],
      [ra + well, end],
    ] as const)
      block(shell, s < 0 ? -W : 0.7, 0.56, z0, s < 0 ? -0.7 : W, deck - 0.1, z1, paint);
  block(shell, -W, deck - 0.1, face, W, deck, end, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The cab: its lower face upright, the windshield raked back, the roof's edges chamfered.
  const section = (z: (y: number) => number): Vec3[] => [
    [-W, deck, z(deck)],
    [W, deck, z(deck)],
    [W, 1.7, z(1.7)],
    [W, cabRoof - 0.08, z(cabRoof - 0.08)],
    [W - 0.08, cabRoof, z(cabRoof)],
    [-W + 0.08, cabRoof, z(cabRoof)],
    [-W, cabRoof - 0.08, z(cabRoof - 0.08)],
    [-W, 1.7, z(1.7)],
  ];
  body.tube([section(faceAt), section(() => cabBack)], paint);
  // The body behind, square, a little lower than the cab.
  block(body, -W, deck, cabBack, W, top, end, paint);
  // The white stripe along each side and across the face.
  for (const s of [-1, 1]) pane(body, s * (W + 0.006), 1.035, 1.205, face + 0.005, end - 0.005, white);
  body.box(0, 1.12, face - 0.012, 2 * W, 0.17, 0.02, white);
  // The windshield in a black frame, split down the middle, and the glass wrapping round its
  // corners; the crew cab's two side windows.
  const shield = (x: number, y0: number, y1: number): Vec3[] => [
    [-x, y0, faceAt(y0)],
    [x, y0, faceAt(y0)],
    [x, y1, faceAt(y1)],
    [-x, y1, faceAt(y1)],
  ];
  const ahead: Vec3 = [0, rake * 0.02, -(cabRoof - 1.7) * 0.02];
  // The frame is a rim round the glass, not a panel behind it, so the view from the seat is
  // clear once the glass isn't drawn there (specs/58-seat-view.md#glass).
  rim(body, shield(1.14, 1.75, 2.58), shield(1.1, 1.79, 2.54), ahead, black);
  slab(body, shield(1.1, 1.79, 2.54).map(([x, y, z]): Vec3 => [x, y, z - 0.012]), ahead, glass);
  slab(
    body,
    shield(0.035, 1.79, 2.54).map(([x, y, z]): Vec3 => [x, y, z - 0.024]),
    ahead,
    black,
  );
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [
      [face + 1.01, face + 1.74],
      [face + 2.21, face + 3.06],
    ] as const)
      pane(body, s * (W + 0.01), 1.805, 2.335, z0, z1, glass);
    // The wrap round the windshield's corner.
    slab(
      body,
      [
        [s * W, 1.76, faceAt(1.76) + 0.1],
        [s * W, 1.76, face + 0.58],
        [s * W, 2.4, face + 0.58],
        [s * W, 2.4, faceAt(2.4) + 0.1],
      ],
      [s * 0.02, 0, 0],
      glass,
    );
    // Mirrors on arms by the windshield's corners.
    for (const y of [1.8, 2.4]) body.box(s * (W + 0.04), y, face + 0.12, 0.08, 0.03, 0.03, black);
    body.box(s * (W + 0.07), 2.09, face + 0.1, 0.06, 0.74, 0.16, chrome);
  }
  // The black grille, chrome bars across it; a chrome bumper standing out ahead of the face,
  // the dark tow mount in its middle, and the black valance under it.
  body.box(0, 1.19, face - 0.015, 0.8, 0.58, 0.03, black);
  for (const y of [0.98, 1.12, 1.26, 1.4]) body.box(0, y, face - 0.03, 0.76, 0.04, 0.02, chrome);
  block(body, -W, 0.45, nose + 0.02, W, 0.78, face, chrome);
  block(body, -0.3, 0.5, nose, 0.3, 0.7, nose + 0.02, dark);
  block(body, -W + 0.1, 0.33, nose + 0.1, W - 0.1, 0.45, face + 0.2, black);
  // Behind the cab, the pump panel: a silver face with dark gauges; then three silver roll-up
  // lockers down each side, the middle one over the rear wheels.
  for (const s of [-1, 1]) {
    pane(body, s * (W + 0.008), 0.85, 2.35, cabBack + 0.07, cabBack + 1.37, chrome);
    for (const [y, z] of [[2.05, -0.25], [2.05, 0.15], [1.65, -0.05], [1.3, 0.25]] as const) pane(body, s * (W + 0.02), y - 0.08, y + 0.08, cabBack + 0.64 + z, cabBack + 0.8 + z, dark);
    for (const [z0, z1, y0] of [
      [cabBack + 1.6, cabBack + 2.75, 0.62],
      [cabBack + 2.8, cabBack + 4.3, 1.3],
      [cabBack + 4.4, end - 0.18, 0.62],
    ] as const)
      shutter(body, s * (W + 0.01), y0, 2.34, z0, z1, chrome);
    tailCluster(body, s * 0.86, 1.2, end);
    // Handholds on the rear locker posts.
    body.cylinder([s * 0.657, 1, end + 0.05], [s * 0.657, 2.07, end + 0.05], 0.027, 0.027, 5, chrome);
    for (const y of [1, 2.07]) body.box(s * 0.657, y, end + 0.026, 0.06, 0.05, 0.073, chrome);
  }
  for (const y of [1.04, 1.27, 1.5, 1.73, 1.96])
    facing(body, -0.54, 0.54, y, y + 0.024, end + 0.03, 1, 0x737e88);
  // The faces under the floor, behind the bumper and over the step.
  block(body, -W, 0.78, face, W, deck - 0.12, face + 0.05, paint);
  block(body, -W, 0.8, end - 0.05, W, deck - 0.12, end, paint);
  // The back: a roll-up door between two tall lockers, and the step under it.
  body.box(0, 1.42, end + 0.01, 1.1, 1.56, 0.02, chrome);
  block(body, -W, 0.62, end, W, 0.8, back - 0.02, chrome);
  block(body, -W + 0.1, 0.3, end - 0.2, W - 0.1, 0.45, back - 0.05, black);
  // The ladder on the roof, rails and rungs, on two racks.
  for (const s of [-1, 1]) body.box(s * 0.45, top + 0.28, (cabBack + end) / 2 + 0.15, 0.06, 0.07, end - cabBack - 0.3, chrome);
  for (let z = cabBack + 0.4; z < end - 0.1; z += 0.55) body.box(0, top + 0.28, z, 0.9, 0.04, 0.05, chrome);
  for (const z of [cabBack + 0.9, end - 0.6]) for (const s of [-1, 1]) body.box(s * 0.45, top + 0.12, z, 0.08, 0.24, 0.08, dark);
  // The light bar on the cab: red and white lenses that flash in turn.
  const red = new MeshData(),
    blue = new MeshData();
  // Each lens sits over a housing of its own colour, which shows while it's dark.
  body.box(0, cabRoof + 0.03, face + 1.05, 2.0, 0.06, 0.5, dark);
  for (let i = 0; i < 4; i++) {
    const [x, color] = [-0.75 + i * 0.5, i % 2 ? 0xffffff : 0xff2a1c];
    (i % 2 ? blue : red).box(x, cabRoof + 0.17, face + 1.05, 0.46, 0.22, 0.44, color);
    body.box(x, cabRoof + 0.165, face + 1.05, 0.44, 0.2, 0.42, shade(color, -0.25));
  }
  // Red beacons on the body's back corners.
  for (const s of [-1, 1]) {
    body.box(s * 0.85, top + 0.03, end - 0.25, 0.46, 0.06, 0.36, dark);
    red.box(s * 0.85, top + 0.17, end - 0.25, 0.42, 0.22, 0.32, 0xff2a1c);
    body.box(s * 0.85, top + 0.165, end - 0.25, 0.4, 0.2, 0.3, shade(0xff2a1c, -0.25));
  }
  const { lamps, halos, brakes } = lights(face, end, 0.86, 1.22, 1.2);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, chrome);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  // The water cannon: its riser from the pump panel, a turntable and a brass nozzle that pitches
  // up and down.
  const t = spec.turret!;
  body.cylinder([0, top, t.ring[2]], [0, t.ring[1], t.ring[2]], 0.09, 0.09, 8, chrome);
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
 * The wildland engine (specs/42-jobs.md#wildfires): a red Type 3 engine, a four-door crew cab on
 * a high-riding four-wheel-drive chassis, its hood ahead of a raked windshield and a black brush
 * guard over the grille; behind the cab a squared compartment body with silver doors down its
 * sides, a white stripe along it all, a hose reel across the back, a red and white light bar on
 * the cab, and the brass water cannon on top of the body's front.
 */
export function wildlandModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2 - 0.04;
  const deck = 1.35;
  const white = 0xf2f0ea,
    chrome = 0xb9bec4,
    brass = 0xc9a245,
    black = 0x1d1f21;
  // The grille's face, the cowl where the windshield starts, the cab's back, the body's end.
  const face = nose + 0.18,
    cowl = fa + 1.0,
    rake = 0.45,
    cabRoof = 2.55,
    cabBack = cowl + 2.45,
    end = back - 0.12,
    top = 2.25,
    hood = 1.85;
  const shell = new MeshData();
  const well = spec.wheelRadius + 0.22;
  block(shell, -0.65, 0.5, nose + 0.2, 0.65, deck - 0.1, end - 0.1, dark);
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [face, fa - well],
      [fa + well, ra - well],
      [ra + well, end],
    ] as const)
      block(shell, s < 0 ? -W : 0.65, 0.62, z0, s < 0 ? -0.65 : W, deck - 0.1, z1, paint);
  block(shell, -W, deck - 0.1, face, W, deck, end, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The hood, a little narrower than the cab, sloping down to the grille.
  body.tube(
    [
      [
        [-W + 0.08, deck, face],
        [W - 0.08, deck, face],
        [W - 0.08, hood - 0.08, face],
        [-W + 0.08, hood - 0.08, face],
      ],
      [
        [-W + 0.04, deck, cowl],
        [W - 0.04, deck, cowl],
        [W - 0.04, hood, cowl],
        [-W + 0.04, hood, cowl],
      ],
    ],
    paint,
  );
  // The cab: the windshield raked back from the cowl, the roof's edges chamfered.
  const faceAt = (y: number) => cowl + (Math.max(0, y - hood) / (cabRoof - hood)) * rake;
  const section = (z: (y: number) => number): Vec3[] => [
    [-W, deck, z(deck)],
    [W, deck, z(deck)],
    [W, hood, z(hood)],
    [W, cabRoof - 0.08, z(cabRoof - 0.08)],
    [W - 0.08, cabRoof, z(cabRoof)],
    [-W + 0.08, cabRoof, z(cabRoof)],
    [-W, cabRoof - 0.08, z(cabRoof - 0.08)],
    [-W, hood, z(hood)],
  ];
  body.tube([section(faceAt), section(() => cabBack)], paint);
  // The compartment body behind, squared off and lower than the cab.
  block(body, -W, deck, cabBack + 0.1, W, top, end, paint);
  // The white stripe along each side, and across the grille's top.
  for (const s of [-1, 1]) pane(body, s * (W + 0.006), 1.42, 1.56, face + 0.05, end - 0.005, white);
  body.box(0, hood - 0.2, face - 0.012, 2 * W - 0.2, 0.1, 0.02, white);
  // The windshield in a black rim, split down the middle; two windows down each side of the cab.
  const shield = (x: number, y0: number, y1: number): Vec3[] => [
    [-x, y0, faceAt(y0)],
    [x, y0, faceAt(y0)],
    [x, y1, faceAt(y1)],
    [-x, y1, faceAt(y1)],
  ];
  const ahead: Vec3 = [0, rake * 0.02, -(cabRoof - hood) * 0.02];
  rim(body, shield(1.1, hood + 0.03, cabRoof - 0.06), shield(1.06, hood + 0.07, cabRoof - 0.1), ahead, black);
  slab(body, shield(1.06, hood + 0.07, cabRoof - 0.1).map(([x, y, z]): Vec3 => [x, y, z - 0.012]), ahead, glass);
  slab(body, shield(0.03, hood + 0.07, cabRoof - 0.1).map(([x, y, z]): Vec3 => [x, y, z - 0.024]), ahead, black);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [
      [cowl + rake + 0.08, cowl + 1.15],
      [cowl + 1.3, cabBack - 0.15],
    ] as const)
      pane(body, s * (W + 0.01), hood + 0.06, cabRoof - 0.12, z0, z1, glass);
    // Mirrors on arms by the windshield's corners.
    body.box(s * (W + 0.025), hood + 0.05, cowl + 0.1, 0.05, 0.03, 0.03, black);
    body.box(s * (W + 0.05), hood + 0.32, cowl + 0.08, 0.05, 0.5, 0.14, chrome);
    // Silver compartment doors down the body: over the rear wheel (which stands right behind the
    // cab) and behind it.
    for (const [z0, z1, y0] of [
      [ra - well + 0.05, ra + well - 0.05, deck + 0.05],
      [ra + well + 0.05, end - 0.1, 0.66],
    ] as const)
      shutter(body, s * (W + 0.01), y0, top - 0.08, z0, z1, chrome);
    tailCluster(body, s * 0.84, 1.1, end);
  }
  // The grille, black, with a brush guard of black bars standing out ahead of it; the bumper.
  body.box(0, (deck + hood) / 2, face - 0.015, 1.2, hood - deck - 0.25, 0.03, black);
  for (const y of [deck + 0.05, (deck + hood) / 2, hood - 0.12]) body.box(0, y, nose + 0.06, 2 * W - 0.3, 0.06, 0.06, black);
  for (const x of [-0.75, -0.25, 0.25, 0.75]) body.box(x, (deck + hood) / 2 - 0.05, nose + 0.06, 0.06, hood - deck + 0.1, 0.06, black);
  for (const s of [-1, 1]) block(body, s < 0 ? -0.8 : 0.74, (deck + hood) / 2 - 0.05, nose + 0.06, s < 0 ? -0.74 : 0.8, (deck + hood) / 2, face, black);
  block(body, -W, 0.62, nose, W, 0.9, face, black);
  // The faces under the floor ahead and behind; a step at the back.
  block(body, -W, 0.9, face, W, deck - 0.12, face + 0.05, paint);
  block(body, -W, 0.8, end - 0.05, W, deck - 0.12, end, paint);
  block(body, -W + 0.1, 0.42, end - 0.25, W - 0.1, 0.56, back - 0.03, chrome);
  // The back: a roll-up door, and the hose reel across the top with its red hose wound on.
  body.box(0, (deck + top) / 2, end + 0.01, 1.4, top - deck - 0.2, 0.02, chrome);
  body.cylinder([-0.7, top + 0.32, end - 0.45], [0.7, top + 0.32, end - 0.45], 0.32, 0.32, 10, black);
  body.cylinder([-0.6, top + 0.32, end - 0.45], [0.6, top + 0.32, end - 0.45], 0.36, 0.36, 10, 0xa8231c);
  for (const s of [-1, 1]) block(body, s * 0.72 - 0.03, top, end - 0.55, s * 0.72 + 0.03, top + 0.32, end - 0.35, chrome);
  // The light bar on the cab: red and white lenses that flash in turn.
  const red = new MeshData(),
    blue = new MeshData();
  const barZ = cowl + rake + 0.6;
  body.box(0, cabRoof + 0.03, barZ, 1.9, 0.06, 0.4, dark);
  for (let i = 0; i < 4; i++) {
    const [x, color] = [-0.72 + i * 0.48, i % 2 ? 0xffffff : 0xff2a1c];
    (i % 2 ? blue : red).box(x, cabRoof + 0.15, barZ, 0.44, 0.2, 0.36, color);
    body.box(x, cabRoof + 0.145, barZ, 0.42, 0.18, 0.34, shade(color, -0.25));
  }
  // Red beacons on the body's back corners.
  for (const s of [-1, 1]) {
    body.box(s * 0.95, top + 0.03, end - 0.12, 0.3, 0.06, 0.2, dark);
    red.box(s * 0.95, top + 0.13, end - 0.12, 0.26, 0.16, 0.18, 0xff2a1c);
    body.box(s * 0.95, top + 0.125, end - 0.12, 0.24, 0.14, 0.16, shade(0xff2a1c, -0.25));
  }
  const { lamps, halos, brakes } = lights(face, end, 0.82, hood - 0.3, 1.1);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, steel);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    return { position, radius: spec.wheelRadius, steer, bump: wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  // The water cannon: a riser from the body's top, a turntable and a brass nozzle.
  const t = spec.turret!;
  body.cylinder([0, top, t.ring[2]], [0, t.ring[1], t.ring[2]], 0.08, 0.08, 8, chrome);
  const turret = new MeshData();
  turret.cylinder([0, 0, 0], [0, 0.1, 0], 0.28, 0.28, 10, dark);
  turret.cylinder([0, 0.1, 0], [0, t.gun[1], 0], 0.08, 0.08, 8, chrome);
  const gun = new MeshData();
  gun.cylinder([0, 0, 0.14], [0, 0, -0.18], 0.11, 0.11, 8, brass);
  gun.cylinder([0, 0, -0.18], [0, 0, -t.barrel], 0.07, 0.04, 8, brass);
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
 * A city bus or a school bus (specs/06-living-town.md#buses), drawn from their sheets
 * (specs/50-vehicle-silhouettes.md#closer-fit): a long body with its roof's edges rounded off,
 * a band of side windows split by pillars, a big windshield and a door at the front right.
 * The city bus is white, a black band round its windows over a red stripe, an air conditioner
 * on its roof and a lit route sign; the school bus is yellow with a short hood, black rub rails,
 * and red and amber lights at its roof's corners that flash (with the stop arm) while it unloads.
 * Positions along the body are read off the sheets as fractions of its length.
 */
export function busModel(spec: CarSpec, paint: Color): VehicleModel {
  const school = spec.style === 'schoolBus';
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const at = (u: number) => nose + u * spec.length;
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
      block(shell, s < 0 ? -W : 0.7, school ? 0.5 : 0.4, z0, s < 0 ? -0.7 : W, deck - 0.1, z1, paint);
  block(shell, -W, deck - 0.1, nose + 0.1, W, deck, back - 0.1, shade(paint, -0.15));
  const body = new MeshData().append(shell);
  // The body over the deck: sections with the roof's edges rounded, a lower cap at either end.
  // The school bus's roof is one arc across, its middle 0.43 m over its edges; the city bus's is
  // flat, its edges rounded.
  const roof = school ? spec.height : spec.height - 0.23;
  const section = (z: number, top: number, w: number, r: number): Vec3[] => {
    const left: Vec3[] = [[-w, deck, z]];
    if (school) for (const t of [1, 0.75, 0.5, 0.25]) left.push([-w * t, top - 0.31 * (w * t) ** 2, z]);
    else {
      left.push([-w, top - r, z]);
      for (const t of [0.35, 0.7]) left.push([-w + r * (1 - Math.cos((t * Math.PI) / 2)), top - r + r * Math.sin((t * Math.PI) / 2), z]);
      left.push([-w + r, top, z]);
    }
    return [...left, ...left.map(([x, y, zz]): Vec3 => [-x, y, zz]).reverse()];
  };
  const front = school ? at(0.135) : at(0.012);
  const rear = back - 0.08;
  const r = 0.28;
  body.tube(
    [
      section(front, roof - (school ? 0.12 : 0.04), W, r * 0.65),
      section(front + 0.2, roof, W, r),
      section(rear - 0.2, roof, W, r),
      section(rear, roof - (school ? 0.1 : 0.03), W, r * 0.65),
    ],
    paint,
  );
  // The faces below the deck, behind the bumpers.
  block(body, -W, school ? 0.5 : 0.4, front, W, deck - 0.12, front + 0.3, paint);
  block(body, -W, school ? 0.5 : 0.4, rear - 0.3, W, deck - 0.12, rear, paint);
  if (school) {
    // The hood, a little narrower than the body, and the fenders over the front wheels.
    const hood = 1.9;
    body.tube(
      [
        [[-0.93, 0.75, nose + 0.08], [0.93, 0.75, nose + 0.08], [0.93, hood - 0.3, nose + 0.08], [0.75, hood - 0.08, nose + 0.2], [-0.75, hood - 0.08, nose + 0.2], [-0.93, hood - 0.3, nose + 0.08]],
        [[-0.93, 0.75, front], [0.93, 0.75, front], [0.93, hood - 0.12, front], [0.75, hood, front], [-0.75, hood, front], [-0.93, hood - 0.12, front]],
      ],
      paint,
    );
    for (const s of [-1, 1]) {
      body.tube(
        [
          [[s * 0.93, 0.72, nose + 0.12], [s * (W + 0.006), 0.72, nose + 0.12], [s * (W + 0.006), 1.25, nose + 0.18], [s * 0.93, 1.3, nose + 0.18]],
          [[s * 0.93, 0.72, fa + 0.6], [s * (W + 0.006), 0.72, fa + 0.6], [s * (W + 0.006), 1.3, fa + 0.6], [s * 0.93, 1.3, fa + 0.6]],
        ],
        paint,
      );
      // Headlights on the fenders' faces.
      body.box(s * 1.0, 1.08, nose + 0.11, 0.26, 0.16, 0.03, 0xf3efe2);
    }
    // The grille: a black face with bright bars.
    body.box(0, 1.2, nose + 0.07, 0.9, 0.5, 0.03, black);
    for (const y of [1.04, 1.14, 1.24, 1.34]) body.box(0, y, nose + 0.05, 0.84, 0.025, 0.02, 0x9aa0a6);
  }
  // The glass: the windshield, the rear window(s), and the band of side windows split by pillars,
  // at their places on the sheets as fractions of the length; the school bus's slide open, a bar
  // across each one's middle.
  const [winLow, winHigh] = school ? [1.95, 2.66] : [1.7, 2.46];
  if (school) {
    body.box(0, 2.23, front - 0.012, 1.86, 0.56, 0.03, glass);
    body.box(0, 2.23, front - 0.026, 0.07, 0.62, 0.02, black);
    // The emergency door's window between two others.
    for (const [x, w] of [[-0.79, 0.44], [0, 0.65], [0.79, 0.44]] as const) body.box(x, 2.22, rear + 0.012, w, 0.57, 0.03, glass);
  } else {
    // Black bands over and under the windshield: faces turned out, so they don't stand in the
    // view from the seat (specs/58-seat-view.md#glass).
    facing(body, -(W - 0.03), W - 0.03, 2.49, 2.63, front - 0.025, -1, black);
    facing(body, -(W - 0.03), W - 0.03, 1.25, 1.33, front - 0.025, -1, black);
    body.box(0, 1.9, front - 0.012, 2 * W - 0.1, 1.15, 0.03, glass);
    body.box(0, 1.9, front - 0.026, 0.05, 1.13, 0.02, black);
    body.box(0, 2.13, rear + 0.01, 2 * W - 0.12, 1.0, 0.03, black);
    body.box(0, 2.13, rear + 0.02, 2 * W - 0.22, 0.92, 0.03, glass);
  }
  const panes: [number, number][] = school
    ? [[0.207, 0.265], [0.297, 0.36], [0.38, 0.438], [0.455, 0.515], [0.532, 0.59], [0.608, 0.665], [0.682, 0.74], [0.757, 0.818], [0.833, 0.892], [0.91, 0.965]]
    : [[0.055, 0.095], [0.1, 0.14], [0.163, 0.282], [0.3, 0.41], [0.427, 0.535], [0.552, 0.667], [0.685, 0.8], [0.82, 0.932]];
  for (const s of [-1, 1]) {
    // A black band round the city bus's windows; the school bus's sit in the paint under a black line.
    if (!school) pane(body, s * (W + 0.018), 1.48, 2.62, at(0.02), at(0.985), black);
    else body.box(s * (W + 0.008), 2.68, (at(0.2) + at(0.97)) / 2, 0.02, 0.04, at(0.97) - at(0.2), black);
    for (const [i, [u0, u1]] of panes.entries()) {
      // The door, at the front on the right, instead of the windows there.
      if (s > 0 && u0 < (school ? 0.27 : 0.15)) continue;
      const low = !school && i === 0 ? 1.5 : winLow;
      const z = (at(u0) + at(u1)) / 2,
        len = at(u1) - at(u0);
      if (school && i > 0) for (const [y0, y1] of [[winLow, 2.29], [2.34, winHigh]]) pane(body, s * (W + 0.02), y0, y1, z - len / 2, z + len / 2, glass);
      else pane(body, s * (W + 0.02), low, winHigh, z - len / 2, z + len / 2, glass);
    }
  }
  // Glazed door stands proud of the stripe and rub rails.
  const door = school ? front + 0.55 : nose + 0.95;
  // The city bus's, near the nose, stays thin so the body's colliders still cover it.
  body.box(school ? W + 0.03 : W + 0.016, (winHigh + 0.84) / 2, door, school ? 0.022 : 0.008, winHigh - 0.84, 1, glass);
  // Folding door leaves have dark edges, a kick plate and a lower
  // sight window. Keep the seals ahead of both glass and side stripes.
  const jamb = W + (school ? 0.049 : 0.029);
  for (const dz of [-0.48, 0, 0.48]) pane(body, jamb, 0.84, winHigh, door + dz - 0.028, door + dz + 0.028, black);
  for (const y of [0.84, 1.42, winHigh - 0.055]) pane(body, jamb + 0.006, y, y + 0.055, door - 0.5, door + 0.5, black);
  if (school) {
    for (const side of [-1, 1]) {
      const x = side * 0.4;
      facing(body, x - 0.016, x + 0.016, 0.8, 2.63, rear + 0.018, 1, black);
      tailCluster(body, side, 1.15, rear + 0.016);
    }
    facing(body, -0.4, 0.4, 0.8, 0.83, rear + 0.019, 1, black);
    facing(body, 0.13, 0.34, 1.75, 1.82, rear + 0.017, 1, black);
  }
  // The city's lower skirt starts at nose + 0.1, ahead of the glass.
  const lampFace = nose + 0.1;
  // A bumper, its middle (the tow mount) standing a little proud.
  const [bumperLow, bumperHigh] = school ? [0.46, 0.78] : [0.36, 0.56];
  block(body, -W - 0.02, bumperLow, nose + 0.04, W + 0.02, bumperHigh, front + 0.05, black);
  block(body, -0.35, bumperLow + 0.05, nose, 0.35, bumperHigh - 0.05, nose + 0.04, dark);
  block(body, -W - 0.02, school ? 0.48 : 0.36, back - 0.14, W + 0.02, school ? 0.78 : 0.5, back - 0.02, black);
  const red = new MeshData(),
    blue = new MeshData();
  if (school) {
    // Black rub rails along the sides and across the back; red lights at the corners up top
    // that flash in turn, the SCHOOL BUS sign between them.
    for (const s of [-1, 1]) {
      for (const [y, h] of [[1.81, 0.08], [1.385, 0.09], [0.955, 0.12], [0.52, 0.05]] as const) pane(body, s * (W + 0.012), y - h / 2, y + h / 2, front + 0.2, rear, black);
      // Round the back corners, the middle rail only.
      body.box(s * (W - 0.33), 1.3, rear + 0.012, 0.68, 0.11, 0.02, black);
    }
    for (const [x, z, part] of [
      [-0.63, front - 0.02, red],
      [0.63, front - 0.02, blue],
      [0.63, rear + 0.02, red],
      [-0.63, rear + 0.02, blue],
    ] as const) {
      body.box(x, roof - 0.27, z, 0.46, 0.3, 0.04, black);
      part.box(x + (x < 0 ? -0.1 : 0.1), roof - 0.27, z + (z < 0 ? -0.02 : 0.02), 0.2, 0.2, 0.04, 0xff2a1c);
      body.box(x + (x < 0 ? 0.1 : -0.1), roof - 0.27, z + (z < 0 ? -0.02 : 0.02), 0.18, 0.18, 0.04, 0xffb12a);
    }
    for (const z of [front - 0.02, rear + 0.02]) body.box(0, roof - 0.27, z, 0.6, 0.18, 0.03, black);
    // Big mirrors on loops by the front corners, kept within the spec's width.
    for (const s of [-1, 1]) {
      body.box(s * (W + 0.07), 2.18, front - 0.12, 0.06, 0.7, 0.12, black);
      body.box(s * (W + 0.02), 1.83, front - 0.12, 0.04, 0.05, 0.05, black);
      body.box(s * (W + 0.02), 2.52, front - 0.12, 0.04, 0.05, 0.05, black);
    }
    // The stop arm on the driver's side, lit with the red lights while the bus unloads.
    red.polygon(
      Array.from({ length: 8 }, (_, k): Vec3 => {
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        return [-W - 0.04, 1.58 + Math.sin(a) * 0.2, at(0.235) + Math.cos(a) * 0.2];
      }).reverse(),
      0xe0221c,
    );
  } else {
    // The red stripe under the windows, round the back too; the lit route sign over the
    // windshield; the air conditioner on the roof.
    // The stripe is paint. Only its outward face is visible.
    for (const s of [-1, 1]) pane(body, s * (W + 0.014), 1.27, 1.4, front + 0.025, rear - 0.025, 0xc8231c);
    body.box(0, 1.465, rear + 0.012, 2 * W, 0.09, 0.02, 0xc8231c);
    body.box(0, 2.77, front - 0.012, 1.9, 0.28, 0.03, black);
    body.box(0, 2.76, front - 0.03, 1.6, 0.16, 0.02, 0xffb12a);
    body.tube(
      [
        [[-0.62, roof - 0.02, at(0.42)], [0.62, roof - 0.02, at(0.42)], [0.5, spec.height, at(0.435)], [-0.5, spec.height, at(0.435)]],
        [[-0.62, roof - 0.02, at(0.67)], [0.62, roof - 0.02, at(0.67)], [0.5, spec.height, at(0.655)], [-0.5, spec.height, at(0.655)]],
      ],
      shade(paint, -0.04),
    );
    // The roof grilles need only their visible top faces. Use the saved
    // triangles for a louvered access panel and daytime lenses at the rear.
    for (let i = 0; i < 3; i++) {
      const z = at(0.5 + i * 0.03), y = spec.height + 0.01;
      body.polygon([[-0.3, y, z - 0.06], [-0.3, y, z + 0.06], [0.3, y, z + 0.06], [0.3, y, z - 0.06]], dark);
    }
    facing(body, -0.7, 0.7, 0.66, 1.07, rear + 0.011, 1, 0x59626a);
    for (const y of [0.7, 0.8, 0.9, 1.0])
      facing(body, -0.66, 0.66, y, y + 0.04, rear + 0.019, 1, { bottom: 0x646c72, top: 0xbcc4ca });
    for (const sign of [-1, 1]) {
      const x = sign * (W - 0.24);
      facing(body, x - 0.14, x + 0.14, 0.73, 1.1, rear + 0.012, 1, black);
      facing(body, x - 0.115, x + 0.115, 0.98, 1.1, rear + 0.025, 1, { bottom: 0xc53234, top: 0xfa5136 });
      facing(body, x - 0.115, x + 0.115, 0.86, 0.95, rear + 0.025, 1, 0xffad37);
      facing(body, x - 0.115, x + 0.115, 0.76, 0.83, rear + 0.025, 1, 0xdbe1e4);
    }
    // Mirrors on arms out from the windshield's top corners.
    for (const s of [-1, 1]) {
      body.box(s * (W + 0.04), 2.5, front - 0.06, 0.08, 0.03, 0.03, black);
      body.box(s * (W + 0.08), 2.3, front - 0.07, 0.06, 0.42, 0.14, black);
    }
    // Black lamp housings low on the face, either side.
    for (const s of [-1, 1]) {
      const x = s * (W - 0.24);
      body.box(x, 0.76, lampFace - 0.012, 0.44, 0.24, 0.03, black);
      facing(body, x - 0.12, x + 0.12, 0.68, 0.84, lampFace - 0.032, -1, 0xe6ebea);
      facing(body, x + s * 0.14, x + s * 0.2, 0.68, 0.84, lampFace - 0.032, -1, 0xf8a132);
    }
  }
  const { lamps, halos, brakes } = school ? lights(nose + 0.11, rear, 1.0, 1.08, 1.15) : lights(lampFace, rear, W - 0.24, 0.76, 1.05);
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
 * Public works' snowplow (specs/48-seasons.md#the-snowplow): a conventional dump truck in safety
 * orange, drawn to its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a long hood and grille
 * ahead of a day cab with mirrors and an amber light bar, a grey ribbed dump body with a cab
 * shield, a sander's hopper and spinner behind, and a curved yellow blade angled across the nose
 * on its push frame, wider than the truck.
 */
export function plowTruckModel(spec: CarSpec, paint: Color): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2 - 0.04;
  const r = spec.wheelRadius;
  const steel = 0x8d9399,
    blade = 0xe2b42a,
    amber = 0xffa21c,
    chrome = 0xb9bec2;
  const bumper = fa - 0.95,
    cowl = fa + 0.9,
    cabBack = cowl + 1.95,
    bed = cabBack + 0.2,
    bedEnd = back - 0.95;
  const shell = new MeshData();
  // The chassis: two black rails from the bumper back under the sander, and the bumper.
  block(shell, -0.55, 0.62, bumper + 0.1, 0.55, 0.98, back - 0.4, dark);
  block(shell, -1.2, 0.52, bumper - 0.02, 1.2, 0.92, bumper + 0.18, dark);
  // The front fenders over the wheels, and the steps and fuel tanks under the cab.
  for (const s of [-1, 1]) {
    block(shell, s < 0 ? -W : 0.74, r + 0.8, bumper + 0.15, s < 0 ? -0.74 : W, r + 0.92, fa + 0.75, paint, [0.98, 0.9]);
    block(shell, s < 0 ? -W : 0.74, r + 0.3, bumper + 0.15, s < 0 ? -0.74 : W, r + 0.8, fa - r - 0.08, paint);
    block(shell, s < 0 ? -W + 0.04 : 0.78, 0.55, cowl + 0.15, s < 0 ? -0.78 : W - 0.04, 0.65, cowl + 0.65, dark);
    shell.cylinder([s * 0.95, 0.78, cowl + 0.75], [s * 0.95, 0.78, cabBack - 0.05], 0.27, 0.27, 8, steel);
    // Black fenders over the rear wheels, tucked under the bed, and the mud flaps behind them.
    block(shell, s < 0 ? -W - 0.03 : 0.6, 1.36, ra - r - 0.15, s < 0 ? -0.6 : W + 0.03, 1.44, ra + r + 0.13, dark);
    block(shell, s < 0 ? -W + 0.02 : 0.62, 0.3, ra + r + 0.11, s < 0 ? -0.62 : W - 0.02, 1.34, ra + r + 0.15, dark);
  }
  const body = new MeshData().append(shell);
  // The hood, narrowing a little to the grille, and the grille with its chrome bars.
  block(body, -0.72, 0.95, bumper + 0.12, 0.72, 2.06, cowl, paint, [0.94, 0.96]);
  block(body, -0.55, 1.04, bumper + 0.06, 0.55, 1.9, bumper + 0.12, dark);
  for (let k = 0; k < 4; k++) block(body, -0.52, 1.18 + k * 0.18, bumper + 0.03, 0.52, 1.23 + k * 0.18, bumper + 0.07, chrome);
  // The day cab, its windshield split down the middle, the door windows and the back light.
  block(body, -1.12, 1.0, cowl, 1.12, 2.98, cabBack, paint, [0.96, 0.95]);
  for (const s of [-1, 1]) {
    block(body, s < 0 ? -1.0 : 0.04, 2.15, cowl - 0.02, s < 0 ? -0.04 : 1.0, 2.82, cowl + 0.01, glass);
    block(body, s * 1.12 - 0.015, 2.1, cowl + 0.25, s * 1.12 + 0.015, 2.78, cowl + 1.35, glass);
    // The mirrors on their arms, out past the fenders.
    body.cylinder([s * 1.1, 2.3, cowl + 0.3], [s * 1.18, 2.3, cowl + 0.1], 0.025, 0.025, 4, dark);
    block(body, s < 0 ? -1.27 : 1.15, 1.95, cowl + 0.04, s < 0 ? -1.15 : 1.27, 2.55, cowl + 0.16, dark);
  }
  block(body, -0.6, 2.25, cabBack - 0.01, 0.6, 2.7, cabBack + 0.01, glass);
  // Sun visor, clearance lights, step treads and recessed cab handles.
  block(body, -1.055, 2.851, cowl - 0.16, 1.055, 2.94, cowl + 0.15, paint, [0.97, 0.94]);
  for (const x of [-0.89, -0.21, 0, 0.21, 0.89])
    body.box(x, 2.914, cowl - 0.164, 0.104, 0.061, 0.041, amber);
  for (const s of [-1, 1]) {
    body.box(s * 1.113, 1.84, cowl + 1.27, 0.07, 0.086, 0.21, dark);
    for (const y of [0.65, 0.86])
      body.box(s * 1.115, y, cowl + 0.97, 0.28, 0.062, 1.17, chrome);
  }
  // The exhaust stack up the cab's back corner.
  body.cylinder([0.92, 1.1, cabBack + 0.1], [0.92, 3.05, cabBack + 0.1], 0.07, 0.07, 6, chrome);
  // The dump body: grey steel on a dark subframe, ribbed down its sides, a reflective strip,
  // the cab shield over the cab's back and the tailgate.
  block(body, -0.78, 0.98, bed, 0.78, 1.35, bedEnd, dark);
  // Open on top: the floor, two sides with a rail, the front wall rising into the shield.
  block(body, -W, 1.35, bed, W, 1.5, bedEnd, steel);
  block(body, -W + 0.12, 1.5, bed + 0.14, W - 0.12, 1.52, bedEnd - 0.04, shade(steel, -0.3));
  for (const s of [-1, 1]) {
    block(body, s < 0 ? -W : W - 0.1, 1.5, bed, s < 0 ? -W + 0.1 : W, 2.58, bedEnd, steel);
    block(body, s < 0 ? -W - 0.03 : W - 0.12, 2.54, bed, s < 0 ? -W + 0.12 : W + 0.03, 2.66, bedEnd + 0.1, shade(steel, -0.12));
  }
  block(body, -W, 1.5, bed, W, 2.64, bed + 0.12, steel);
  block(body, -W, 2.66, bed - 0.15, W, 2.95, bed + 0.45, steel, [1, 0.6]);
  for (const s of [-1, 1]) {
    for (let z = bed + 0.35; z < bedEnd - 0.1; z += 0.58) block(body, s < 0 ? -W - 0.04 : W - 0.02, 1.38, z, s < 0 ? -W + 0.02 : W + 0.04, 2.52, z + 0.08, shade(steel, -0.1));
    for (let k = 0; k < 8; k++) {
      const z0 = bed + 0.2 + (k * (bedEnd - bed - 0.4)) / 8;
      block(body, s < 0 ? -W - 0.055 : W - 0.01, 1.62, z0, s < 0 ? -W + 0.01 : W + 0.055, 1.74, z0 + (bedEnd - bed - 0.4) / 8, k % 2 ? 0xe9e6dc : 0xc8241c);
    }
  }
  block(body, -W + 0.01, 1.37, bedEnd - 0.02, W - 0.01, 2.6, bedEnd + 0.06, shade(steel, -0.08));
  // The sander behind: a V hopper on its stand, the chute and the spinner under it, over the
  // rear bumper bar, and its side rails out to the bumper's ends.
  block(body, -W + 0.05, 0.62, back - 0.32, W - 0.05, 0.8, back - 0.18, dark);
  for (const s of [-1, 1]) block(body, s < 0 ? -W + 0.02 : W - 0.1, 0.8, bedEnd + 0.1, s < 0 ? -W + 0.1 : W - 0.02, 1.36, back - 0.32, dark);
  block(body, -0.55, 1.0, bedEnd + 0.08, 0.55, 1.35, back - 0.1, dark);
  body.box(0, 1.75, back - 0.45, 0.5, 0.6, 0.6, steel, [1.9, 1.3]);
  block(body, -0.5, 2.05, back - 0.84, 0.5, 2.1, back - 0.06, shade(steel, -0.15));
  body.cylinder([0, 1.45, back - 0.45], [0, 0.95, back - 0.45], 0.12, 0.1, 6, dark);
  body.cylinder([0, 0.82, back - 0.45], [0, 0.9, back - 0.45], 0.38, 0.38, 10, dark);
  // The blade: a curved moldboard, its cutting edge forward and its top rolled over, angled
  // across the nose with its left end leading, wider than the truck, on a push frame and lift
  // ram from the bumper.
  // Held to the truck's width, which is what it collides with.
  const half = W + 0.04,
    lean = 0.1;
  const profile: [number, number][] = [
    [0, 0.12],
    [-0.12, 0.3],
    [-0.22, 0.55],
    [-0.24, 0.85],
    [-0.16, 1.1],
    [-0.02, 1.25],
  ];
  const lead = nose + lean * half + 0.24;
  const ring = (x: number): Vec3[] => {
    const z0 = lead + lean * x;
    const front = profile.map(([f, y]): Vec3 => [x, y, z0 - f - 0.24]);
    const rear = profile.map(([f, y]): Vec3 => [x, y, z0 - f - 0.24 + 0.07]).reverse();
    return [...front, ...rear];
  };
  body.tube([ring(-half), ring(half)], blade);
  // Its cutting edge, and a marker rod up from each end.
  for (const [x0, x1] of [[-half + 0.01, half - 0.01]]) {
    const z0 = lead + lean * x0 - 0.24,
      z1 = lead + lean * x1 - 0.24;
    body.tube(
      [
        [
          [x0, 0.02, z0],
          [x0, 0.14, z0],
          [x0, 0.14, z0 + 0.06],
          [x0, 0.02, z0 + 0.06],
        ],
        [
          [x1, 0.02, z1],
          [x1, 0.14, z1],
          [x1, 0.14, z1 + 0.06],
          [x1, 0.02, z1 + 0.06],
        ],
      ],
      dark,
    );
  }
  for (const s of [-1, 1]) body.cylinder([s * (half - 0.08), 1.0, lead + lean * s * (half - 0.08) + 0.05], [s * (half - 0.08), 1.75, lead + lean * s * (half - 0.08) + 0.05], 0.02, 0.02, 4, dark);
  const frameFront = lead + 0.04;
  block(body, -0.5, 0.42, frameFront, 0.5, 0.62, bumper, dark);
  for (const s of [-1, 1]) {
    body.cylinder([s * 0.42, 0.55, bumper - 0.1], [s * 0.42, 1.45, bumper - 0.2], 0.06, 0.06, 6, dark);
    body.cylinder([s * 0.42, 0.55, frameFront + 0.1], [s * 0.8, 0.55, lead + lean * s * 0.8 + 0.12], 0.05, 0.05, 6, dark);
    // The outer push arms, from the bumper's ends back to the blade's.
    body.cylinder([s * 1.08, 0.6, bumper], [s * 1.08, 0.5, lead + lean * s * 1.08 + 0.1], 0.05, 0.05, 6, dark);
  }
  block(body, -0.5, 1.38, bumper - 0.26, 0.5, 1.5, bumper - 0.14, dark);
  body.cylinder([0, 1.42, bumper - 0.2], [0, 0.7, frameFront + 0.3], 0.07, 0.06, 6, steel);
  // The amber light bar on the cab, flashing in turn.
  const red = new MeshData(),
    blue = new MeshData();
  block(body, -0.95, 2.98, cowl + 0.35, 0.95, 3.04, cowl + 0.65, dark);
  for (let i = 0; i < 4; i++) (i % 2 ? blue : red).box(-0.72 + i * 0.48, 3.095, cowl + 0.5, 0.4, 0.11, 0.26, amber);
  const { lamps, halos, brakes } = lights(bumper + 0.12, bedEnd + 0.08, 0.98, 1.25, 1.1);
  // The headlights sit in the fenders' fronts, beside the grille.
  for (const s of [-1, 1]) block(body, s < 0 ? -W : 0.74, 1.1, bumper + 0.13, s < 0 ? -0.74 : W, 1.42, bumper + 0.15, dark);
  const wheel = wheelMesh(r, spec.wheelWidth, steel);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, r, z];
    return { position, radius: r, steer, bump: wheelRoom(shell, position, r, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  return { body, wheel, wheels, lamps, brakes, halos, beacons: { red, blue }, beam: headlightPool(frontOf(body), W * 0.75) };
}

/**
 * Bolinas farm tractor towing a flatbed hay-wagon (specs/52-autumn.md#the-bolinas-pumpkin-patch):
 * an open-cab vintage tractor up front with a tall exhaust stack, steering wheel and roll bar,
 * hitched to a plank hay-wagon deck with golden hay bales and room for giant pumpkins.
 */
export function tractorModel(spec: CarSpec, paint = spec.paint): VehicleModel {
  const fa = -spec.wheelbase / 2 - spec.cgBehind,
    ra = spec.wheelbase / 2 - spec.cgBehind;
  const nose = fa - spec.frontOverhang,
    back = nose + spec.length;
  const W = spec.width / 2;
  const r = spec.wheelRadius;
  const dark = 0x26282a;
  const trim = shade(paint, -0.2);
  const yellow = 0xdfb238;
  const hay = 0xd6b052;
  const hayDark = 0xb48c38;
  const wood = 0x8b623b;
  const woodDark = 0x674627;

  const shell = new MeshData();
  // Tractor engine hood and nose (narrow enough to clear steered front tires at full lock).
  const hoodFront = nose + 0.12;
  const hoodBack = -1.75;
  block(shell, -0.46, 0.72, hoodFront, 0.46, 1.56, hoodBack, paint);
  // Full-width front counterweight / brush-guard frame (matches collider nose corners, ahead of front wheels).
  block(shell, -1.08, 0.5, nose, 1.08, 0.96, nose + 0.56, dark);
  // Front tractor mudguards over the front wheels (gives ~0.14 m bump travel, covers side width).
  for (const s of [-1, 1]) block(shell, s < 0 ? -1.12 : 0.72, 1.14, fa - 0.56, s < 0 ? -0.72 : 1.12, 1.24, fa + 0.56, trim);
  // Chassis spine under the tractor (down to spec.clearance + 0.02).
  block(shell, -0.38, 0.38, hoodFront + 0.1, 0.38, 0.715, -0.75, dark);
  // Rear fenders, side running boards & open cab floorboard around the driver seat (behind front axle).
  block(shell, -1.04, 0.73, -2.02, 1.04, 0.92, -0.82, trim);
  for (const s of [-1, 1]) block(shell, s < 0 ? -1.1 : 0.58, 0.925, -1.96, s < 0 ? -0.58 : 1.1, 1.48, -0.82, paint);
  // Hitch A-frame tongue and safety rails linking tractor to hay-wagon.
  block(shell, -0.68, 0.54, -0.84, 0.68, 0.68, 0.17, dark);
  for (const s of [-1, 1]) block(shell, s * 1.0 - 0.05, 0.76, -0.815, s * 1.0 + 0.05, 0.9, 0.145, dark);
  // Wooden flatbed hay-wagon deck (clears rear wheel diameter 1.00 m + bump room).
  const deckFront = 0.15;
  const deckBack = back - 0.02;
  const deckBot = 1.12;
  const deckTop = 1.26;
  block(shell, -W, deckBot, deckFront, W, deckTop, deckBack, wood);
  block(shell, -0.58, 0.48, deckFront + 0.25, 0.58, deckBot - 0.005, deckBack - 0.35, dark);

  const body = new MeshData().append(shell);
  // Radiator grille at nose.
  block(body, -0.4, 0.98, hoodFront - 0.035, 0.4, 1.48, hoodFront - 0.005, dark);
  // The light draw used to hang in the air outside the narrow hood.
  // Carry the lenses on projecting pods attached to each cheek.
  for (const side of [-1, 1]) {
    const x = side * 0.58;
    body.box(side * 0.56, 1.24, hoodFront + 0.082, 0.32, 0.231, 0.21, paint, [0.91, 0.98]);
    facing(body, x - 0.11, x + 0.11, 1.16, 1.32, hoodFront - 0.031, -1, 0xfff5df);
    pane(body, side * 0.468, 1.39, 1.47, hoodFront + 0.055, hoodBack - 0.06, yellow);
    for (let k = 0; k < 5; k++) {
      const z = hoodFront + 0.4 + 0.104 * k;
      pane(body, side * 0.467, 1.04, 1.31, z, z + 0.048, dark);
    }
  }
  for (let k = -4; k <= 4; k++)
    facing(body, k * 0.08 - 0.014, k * 0.08 + 0.014, 0.99, 1.47, hoodFront - 0.043, -1, trim);
  // Vertical exhaust stack on the right of the hood.
  body.cylinder([0.42, 1.565, hoodFront + 0.75], [0.42, 2.52, hoodFront + 0.75], 0.055, 0.055, 8, dark);
  body.cylinder([0.42, 2.52, hoodFront + 0.75], [0.48, 2.63, hoodFront + 0.75], 0.055, 0.065, 8, dark);
  // Steering column, wheel and driver seat.
  body.cylinder([0, 1.25, hoodBack + 0.02], [0, 1.66, hoodBack + 0.35], 0.04, 0.04, 6, dark);
  body.cylinder([0, 1.66, hoodBack + 0.35], [0, 1.72, hoodBack + 0.38], 0.24, 0.24, 10, dark);
  block(body, -0.28, 1.15, -1.32, 0.28, 1.32, -0.94, dark);
  block(body, -0.26, 1.325, -1.04, 0.26, 1.72, -0.92, dark);
  // Roll-over bar behind the driver seat.
  for (const s of [-1, 1]) block(body, s * 0.78 - 0.05, 1.485, -0.96, s * 0.78 + 0.05, 2.52, -0.86, dark);
  block(body, -0.84, 2.525, -0.97, 0.84, 2.63, -0.85, dark);
  // Flatbed low side slats and headboard (offset slightly from deckTop to avoid z-fighting).
  block(body, -W, deckTop + 0.005, deckFront, W, deckTop + 0.44, deckFront + 0.08, woodDark);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -W : W - 0.07;
    const x1 = s < 0 ? -W + 0.07 : W;
    block(body, x0, deckTop + 0.005, deckFront + 0.085, x1, deckTop + 0.3, deckBack, woodDark);
  }
  // Golden hay bales stacked at the front & back corners of the wagon, leaving the center clear for pumpkins.
  block(body, -0.96, deckTop + 0.006, deckFront + 0.14, 0.96, deckTop + 0.52, deckFront + 0.68, hay);
  block(body, -0.98, deckTop + 0.22, deckFront + 0.12, 0.98, deckTop + 0.28, deckFront + 0.7, hayDark);
  block(body, -0.96, deckTop + 0.006, deckBack - 0.66, -0.22, deckTop + 0.46, deckBack - 0.14, hay);
  block(body, 0.22, deckTop + 0.006, deckBack - 0.66, 0.96, deckTop + 0.46, deckBack - 0.14, hay);

  const { lamps, halos, brakes } = lights(hoodFront - 0.02, deckBack + 0.03, 0.58, 1.24, 1.18);
  const wheel = wheelMesh(r, spec.wheelWidth, yellow);
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, r, z];
    return { position, radius: r, steer, bump: wheelRoom(shell, position, r, spec.wheelWidth, steer ? spec.steer : 0) };
  };
  const wheels = [mount(-spec.track / 2, fa, true), mount(spec.track / 2, fa, true), mount(-spec.track / 2, ra, false), mount(spec.track / 2, ra, false)];
  return { body, wheel, wheels, lamps, brakes, halos, beam: headlightPool(frontOf(body), 0.72) };
}
