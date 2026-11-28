// The gyrocopter (specs/43-flight-challenges.md#the-gyrocopter): a slim, open pod with a
// windscreen and two seats one behind the other, the engine behind them driving a three-bladed
// pusher propeller, a mast up to the two-bladed rotor, and a keel tube running back under the
// propeller and up to the fin, rudder and stabilizer. Three wheels on spring legs. Model frame
// as for the airplanes: the nose along -z, the origin on the ground under the center of gravity.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, turn, type Paint, type Vec3 } from '../lowpoly';
import type { VehicleModel, WheelMount } from './types';
import { wheelMesh } from './vehicles';

const steel = 0x9aa0a6;
const dark = 0x2c2f33;
const glass: Paint = { bottom: 0x1b3443, top: 0x8fb8c8 };

/** A rounded cross-section of the pod at `z`, from `bottom` to `top`, `half` wide. */
function podRing(z: number, bottom: number, top: number, half: number): Vec3[] {
  const h = top - bottom;
  const left: Vec3[] = [
    [-0.45 * half, bottom, z],
    [-0.9 * half, bottom + 0.22 * h, z],
    [-half, bottom + 0.5 * h, z],
    [-0.88 * half, bottom + 0.82 * h, z],
    [-0.4 * half, top, z],
  ];
  return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
}

/** Where the gyrocopter's parts are, for the model and the rider. */
export function gyroFrame(spec: PlaneSpec) {
  return {
    /** The front seat: your hips, sitting in the open pod. */
    seat: [0, 0.82, -0.62] as Vec3,
    tail: spec.gyro!.tail,
  };
}

export function gyroModel(spec: PlaneSpec): VehicleModel & { seat: Vec3 } {
  const m = new MeshData();
  const paint = spec.paint,
    trim = spec.trim;
  const g = spec.gyro!;
  const f = gyroFrame(spec);
  const y0 = 0.3,
    y1 = spec.height;
  // The pod: a pointed nose, deepest under the windscreen, open on top over the seats.
  const stations: [number, number, number, number][] = [
    [-1.98, 0.66, 0.76, 0.05],
    [-1.8, 0.52, 0.94, 0.28],
    [-1.35, 0.45, 1.06, 0.4],
    [-0.8, 0.43, 0.96, 0.44],
    [-0.1, 0.43, 0.94, 0.43],
    [0.45, 0.47, 1.0, 0.38],
  ];
  m.tube(
    stations.map(([z, b, t, h]) => podRing(z, b, t, h)),
    (_segment, side) => (side === 1 || side === 8 ? trim : paint),
    { y0, y1 },
  );
  // The cockpit's dark floor and seats, seen from above.
  m.box(0, 0.86, -0.55, 0.62, 0.04, 1.0, dark);
  m.box(0, 1.08, -0.18, 0.5, 0.42, 0.08, dark);
  m.box(0, 1.12, 0.32, 0.46, 0.46, 0.08, dark);
  // A little panel and the stick.
  m.box(0, 1.02, -1.18, 0.6, 0.12, 0.18, dark);
  m.cylinder([0, 0.86, -0.92], [0, 1.18, -0.86], 0.02, 0.02, 4, 0x1a1c1e);
  // The windscreen: raked back over the nose.
  const screen: Vec3[] = [
    [-0.38, 1.04, -1.3],
    [0.38, 1.04, -1.3],
    [0.3, 1.55, -0.98],
    [-0.3, 1.55, -0.98],
  ];
  // Both faces, so it shows from the seat too.
  m.paintedPolygon(screen, glass, 1.04, 1.55);
  m.paintedPolygon(screen.slice().reverse(), glass, 1.04, 1.55);
  // The engine behind the seats, its exhaust, and the radiator.
  m.box(0, 1.2, 0.78, 0.66, 0.58, 0.62, { bottom: dark, top: 0x4a4f55 });
  m.box(0, 1.5, 1.08, 0.22, 0.22, 0.12, 0x3a3d40);
  m.cylinder([0.28, 0.98, 0.9], [0.36, 0.86, 1.12], 0.04, 0.04, 5, 0x6a6358);
  // The mast, from the keel up behind the seats to the rotor head.
  const [hx, hy, hz] = g.hub;
  m.cylinder([0, 0.6, 0.42], [hx, hy - 0.12, hz + 0.05], 0.07, 0.06, 6, steel);
  m.box(hx, hy - 0.08, hz, 0.16, 0.16, 0.22, dark);
  // The keel tube: under the propeller, then rising to the tail.
  const tail = f.tail;
  m.cylinder([0, 0.45, 0.2], [0, 0.5, 1.5], 0.06, 0.06, 6, steel);
  m.cylinder([0, 0.5, 1.5], [0, 0.82, tail + 0.15], 0.06, 0.05, 6, steel);
  // The fin and rudder, and the stabilizer, from the keel's end.
  m.polygon(
    [
      [0, 0.82, tail - 0.45],
      [0, 0.82, tail + 0.25],
      [0, spec.height - 0.55, tail + 0.3],
      [0, spec.height - 0.55, tail - 0.05],
    ],
    paint,
  );
  m.polygon(
    [
      [0, spec.height - 0.55, tail - 0.05],
      [0, spec.height - 0.55, tail + 0.3],
      [0, 0.82, tail + 0.25],
      [0, 0.82, tail - 0.45],
    ],
    paint,
  );
  m.box(0, (0.82 + spec.height - 0.55) / 2, tail + 0.32, 0.05, spec.height - 0.55 - 0.82, 0.16, trim);
  m.box(0, 0.86, tail - 0.1, 1.5, 0.04, 0.42, trim);
  // The landing gear: a spring axle out to the mains, and the nose wheel's fork.
  const [nose, left] = spec.gear;
  const r = spec.wheelRadius;
  for (const side of [-1, 1]) {
    m.cylinder([side * 0.28, 0.48, left[2]], [side * Math.abs(left[0]), r + 0.02, left[2]], 0.035, 0.03, 5, steel);
    m.blob(side * Math.abs(left[0]), r + 0.06, left[2] - 0.02, 0.1, 0.16, 0.3, paint, 5);
  }
  m.cylinder([0, 0.55, nose[2] + 0.2], [0, r, nose[2]], 0.035, 0.03, 5, steel);
  // The rotor: two long, thin blades, their tips painted, about the hub.
  const blade = new MeshData().box(g.radius / 2, 0, 0, g.radius - 0.15, 0.04, 0.2, 0x3a3d40).box(g.radius - 0.2, 0.001, 0, 0.36, 0.042, 0.2, trim);
  const rotor = new MeshData();
  for (let k = 0; k < g.blades; k++) rotor.append(blade, ...turn('y', (k * 2 * Math.PI) / g.blades));
  rotor.box(0, 0.06, 0, 0.3, 0.08, 0.12, dark);
  // The pusher propeller: three blades about the hub, behind the engine.
  const propBlade = new MeshData().box(0, 0.42, 0, 0.12, 0.74, 0.03, 0x3a3d40, [0.6, 1]);
  const pitched = new MeshData().append(propBlade, ...turn('y', 0.35));
  const props = new MeshData();
  for (let k = 0; k < 3; k++) props.append(pitched, ...turn('z', (k * 2 * Math.PI) / 3));
  props.cone([0, 0, -0.05], [0, 0, 0.22], 0.12, 8, dark);
  const wheels: WheelMount[] = spec.gear.map((p, i) => ({ position: [p[0], p[1] + r, p[2]], radius: r, steer: i === 0 }));
  return {
    body: m,
    wheel: wheelMesh(r, 0.12, 0xe6e6e2),
    wheels,
    propeller: { mesh: props, hub: spec.propeller! },
    rotor: { mesh: rotor, hub: g.hub },
    seat: f.seat,
  };
}
