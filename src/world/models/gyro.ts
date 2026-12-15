import { surface, type Panel } from './flight-surfaces';
// The gyrocopter (specs/43-flight-challenges.md#the-gyrocopter): a slim, open pod with a
// windscreen and two seats one behind the other, the engine behind them driving a three-bladed
// pusher propeller, a mast up to the two-bladed rotor, and a keel tube running back under the
// propeller and up to the fin, rudder and stabilizer. Three wheels on spring legs. Model frame
// as for the airplanes: the nose along -z, the origin on the ground under the center of gravity.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, shade, turn, type Paint, type Vec3 } from '../lowpoly';
import type { VehicleModel, WheelMount } from './types';
import { wheelMesh } from './vehicles';
import { keepSnowOff } from './glass';

const steel = 0x9aa0a6;
const dark = 0x2c2f33;
const glass: Paint = { bottom: 0x2a3a48, top: 0x7d93a3 };

/** A cross-section of the pod at `z`, from `bottom` to `top`, `half` wide: a tub, widest low. */
function podRing(z: number, bottom: number, top: number, half: number): Vec3[] {
  const h = top - bottom;
  const left: Vec3[] = [
    [-0.55 * half, bottom, z],
    [-0.94 * half, bottom + 0.18 * h, z],
    [-half, bottom + 0.4 * h, z],
    [-0.88 * half, bottom + 0.8 * h, z],
    [-0.62 * half, top, z],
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

export function gyroModel(spec: PlaneSpec, panels?: Panel[]): VehicleModel & { seat: Vec3 } {
  const m = new MeshData();
  const paint = spec.paint,
    trim = spec.trim;
  const g = spec.gyro!;
  const f = gyroFrame(spec);
  const y0 = 0.3,
    y1 = spec.height;
  // The pod (specs/50-vehicle-silhouettes.md#closer-fit): a pointed nose, a tub widest low,
  // open on top from the windscreen back past both seats.
  const stations: [number, number, number, number][] = [
    [-1.98, 0.64, 0.72, 0.05],
    [-1.84, 0.57, 0.84, 0.24],
    [-1.7, 0.54, 0.93, 0.34],
    [-1.52, 0.51, 1.03, 0.44],
    [-1.28, 0.48, 1.12, 0.52],
    [-0.9, 0.47, 1.06, 0.58],
    [-0.4, 0.48, 0.98, 0.6],
    [0.1, 0.5, 1.02, 0.56],
    [0.45, 0.52, 1.1, 0.46],
    [0.66, 0.56, 1.04, 0.32],
  ];
  m.tube(
    stations.map(([z, b, t, h]) => podRing(z, b, t, h)),
    (_segment, side) => (side === 0 || side === 9 ? shade(paint, -0.12) : paint),
    { y0, y1 },
  );
  // The cockpit's dark floor, and two bucket seats, the back one higher.
  m.box(0, 0.86, -0.4, 0.8, 0.04, 1.3, dark);
  for (const [z, base, top] of [
    [-0.18, 0.88, 1.4],
    [0.3, 0.98, 1.56],
  ]) {
    m.box(0, base + 0.06, z - 0.25, 0.48, 0.12, 0.46, dark);
    m.box(0, (base + top) / 2, z, 0.5, top - base, 0.12, dark, [0.85, 1]);
    m.box(0, top + 0.05, z + 0.01, 0.26, 0.14, 0.1, dark);
  }
  // A little panel and the stick.
  m.box(0, 1.0, -1.12, 0.7, 0.12, 0.18, dark);
  m.cylinder([0, 0.86, -0.82], [0, 1.18, -0.76], 0.02, 0.02, 4, 0x1a1c1e);
  // The windscreen: a low deflector raked back over the nose, its top below the pilot's eye line
  // so the view ahead goes over it (specs/58-seat-view.md).
  const screen: Vec3[] = [
    [-0.46, 1.1, -1.3],
    [0.46, 1.1, -1.3],
    [0.35, 1.46, -1.03],
    [-0.35, 1.46, -1.03],
  ];
  // Both faces, so others see it from any side; marked as glass, so it keeps snow off and isn't
  // drawn from the seat (specs/58-seat-view.md#glass), where its thin frame shows its edge.
  const glassFrom = m.vertexCount;
  m.paintedPolygon(screen, glass, 1.1, 1.46);
  m.paintedPolygon(screen.slice().reverse(), glass, 1.1, 1.46);
  keepSnowOff(m, glassFrom, m.vertexCount);
  screen.forEach((a, i) => m.cylinder(a, screen[(i + 1) % screen.length], 0.014, 0.014, 4, dark));
  // The engine behind the seats, its cylinders out to each side, the exhaust and radiator.
  m.box(0, 1.3, 1.0, 0.44, 0.44, 0.34, { bottom: dark, top: 0x4a4f55 });
  for (const side of [-1, 1]) m.box(side * 0.27, 1.24, 0.98, 0.12, 0.22, 0.3, 0x5a5f65);
  m.box(0, 1.08, 0.86, 0.2, 0.36, 0.3, dark);
  m.cylinder([0.24, 1.08, 1.04], [0.3, 0.92, 1.14], 0.04, 0.04, 5, 0x6a6358);
  // The mast, from behind the seats up to the rotor head, and the two struts from the pod's
  // sides that brace it.
  const [hx, hy, hz] = g.hub;
  m.cylinder([hx, 0.55, hz], [hx, hy - 0.14, hz], 0.07, 0.06, 6, paint);
  for (const side of [-1, 1]) m.cylinder([side * 0.36, 0.95, hz - 0.15], [hx, hy - 0.3, hz], 0.04, 0.035, 5, paint);
  m.box(hx, hy - 0.08, hz, 0.16, 0.16, 0.22, dark);
  // The keel: a square tube back from under the pod, rising a little to the tail so it clears
  // the runway nose-up (as the physics' hull has it).
  const tail = f.tail;
  m.tube(
    [0.5, tail + 0.1].map((z, i): Vec3[] => {
      const y = i ? 0.72 : 0.46;
      return [
        [-0.05, y - 0.05, z],
        [0.05, y - 0.05, z],
        [0.05, y + 0.05, z],
        [-0.05, y + 0.05, z],
      ];
    }),
    paint,
    { y0, y1 },
  );
  // The fin, swept at its leading edge and square at the top, and a wide stabilizer across it.
  const finRing = (y: number, le: number, te: number, t: number): Vec3[] => [
    [0, y, le],
    [t / 2, y, le + (te - le) * 0.3],
    [0, y, te],
    [-t / 2, y, le + (te - le) * 0.3],
  ];
  surface(m, panels, 'rudder', 0.66, [finRing(0.66, tail - 0.6, tail + 0.14, 0.09), finRing(1.78, tail - 0.18, tail + 0.14, 0.06)], paint, { y0, y1 });
  m.tube(
    [
      [
        [-0.95, 0.86, tail - 0.4],
        [-0.95, 0.86, tail + 0.25],
        [-0.95, 0.9, tail - 0.3],
      ],
      [
        [0, 0.84, tail - 0.85],
        [0, 0.84, tail + 0.38],
        [0, 0.92, tail - 0.7],
      ],
      [
        [0.95, 0.86, tail - 0.4],
        [0.95, 0.86, tail + 0.25],
        [0.95, 0.9, tail - 0.3],
      ],
    ],
    paint,
    { y0, y1 },
  );
  // The landing gear: a spring axle out to the mains, and the nose wheel's fork.
  const [nose, left] = spec.gear;
  const r = spec.wheelRadius;
  for (const side of [-1, 1]) {
    // A flat spring leg out at the hubs' height, then the stub axle down into the wheel.
    m.box(side * (0.3 + Math.abs(left[0]) - 0.08) / 2, 0.5, left[2], Math.abs(left[0]) - 0.38, 0.06, 0.12, paint);
    m.cylinder([side * (Math.abs(left[0]) - 0.1), 0.5, left[2]], [side * (Math.abs(left[0]) - 0.1), r, left[2]], 0.035, 0.035, 5, paint);
  }
  m.cylinder([0, 0.55, nose[2] + 0.2], [0, r, nose[2]], 0.035, 0.03, 5, steel);
  // The rotor: two long, thin blades, their tips painted, about the hub.
  const blade = new MeshData().box(g.radius / 2, 0, 0, g.radius - 0.15, 0.04, 0.2, 0x3a3d40).box(g.radius - 0.2, 0.001, 0, 0.36, 0.042, 0.2, trim);
  const rotor = new MeshData();
  for (let k = 0; k < g.blades; k++) rotor.append(blade, ...turn('y', (k * 2 * Math.PI) / g.blades));
  const rotorVertices = rotor.vertexCount;
  rotor.box(0, 0.06, 0, 0.3, 0.08, 0.12, dark);
  // The pusher propeller: three blades about the hub, behind the engine.
  const propBlade = new MeshData().box(0, 0.42, 0, 0.12, 0.74, 0.03, 0x3a3d40, [0.6, 1]);
  const pitched = new MeshData().append(propBlade, ...turn('y', 0.35));
  const props = new MeshData();
  for (let k = 0; k < 3; k++) props.append(pitched, ...turn('z', (k * 2 * Math.PI) / 3));
  const propsVertices = props.vertexCount;
  props.cone([0, 0, -0.05], [0, 0, 0.22], 0.12, 8, dark);
  const wheels: WheelMount[] = spec.gear.map((p, i) => ({ position: [p[0], p[1] + r, p[2]], radius: r, steer: i === 0 }));
  return {
    body: m,
    wheel: wheelMesh(r, 0.12, 0xe6e6e2),
    wheels,
    propeller: {
      mesh: props, hub: spec.propeller!,
      sweep: { axis: 'z', bladeVertices: propsVertices, count: 3, radius: 0.79, root: 0.12, color: 0x3a3d40 },
    },
    rotor: {
      mesh: rotor, hub: g.hub,
      sweep: { axis: 'y', bladeVertices: rotorVertices, count: g.blades, radius: g.radius - 0.02, root: 0.15, color: 0x3a3d40, tip: [0.36, trim] },
    },
    seat: f.seat,
  };
}
