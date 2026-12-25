// The AH-64 Apache ([military vehicles](../../../specs/39-military-vehicles.md#the-apache)), fitted
// to its sheet ([closer fit](../../../specs/50-vehicle-silhouettes.md#closer-fit)): a narrow,
// faceted fuselage under a stepped tandem canopy, avionics cheeks along its sides, engine nacelles
// out on either side of the mast with round intakes and boxed exhausts, stub wings with a Hellfire
// rack and a rocket pod each, a deep tail boom, a swept fin with the stabilator at its foot, and a
// chain gun in a turret under the chin.
import { MeshData, shade, turn, type Color, type Vec3 } from '../lowpoly';
import type { PlaneSpec } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';
import { glass, wheelMesh } from './vehicles';

const dark = 0x26292b;
const steel = 0x55595d;


/** A rocket pod hung under a wing whose height is `wingY`, `k` times the Apache's size. */
export function rocketPod(m: MeshData, [x, y, z]: Vec3, wingY: number, pylon: Color, tint: Color, k = 1) {
  m.box(x, (y + wingY) / 2, z, 0.1 * k, wingY - y, 0.5, pylon);
  m.cylinder([x, y, z - 0.85 * k], [x, y, z + 0.85 * k], 0.3 * k, 0.3 * k, 8, tint);
  m.cylinder([x, y, z - 0.87 * k], [x, y, z - 0.85 * k], 0.25 * k, 0.25 * k, 8, dark);
}

/** A fuselage station: z, bottom, sill (where the sides start to lean in), top; half-widths at the bottom, the sill and the top. */
type Station = [z: number, bottom: number, sill: number, top: number, wb: number, ws: number, wt: number];

/** An eight-sided section: a flat keel, flared lower sides, upright sides to the sill, sloped shoulders to a narrow top. */
function ring([z, yb, ys, yt, wb, ws, wt]: Station): Vec3[] {
  const yl = yb + (ys - yb) * 0.3;
  return [
    [-wb, yb, z],
    [wb, yb, z],
    [ws, yl, z],
    [ws, ys, z],
    [wt, yt, z],
    [-wt, yt, z],
    [-ws, ys, z],
    [-ws, yl, z],
  ];
}

/** A box tapered along z: its two end sections, as rectangles. */
function slab(z0: number, z1: number, x0: number, x1: number, [b0, t0]: [number, number], [b1, t1]: [number, number]): Vec3[][] {
  return [
    [
      [x0, b0, z0],
      [x1, b0, z0],
      [x1, t0, z0],
      [x0, t0, z0],
    ],
    [
      [x0, b1, z1],
      [x1, b1, z1],
      [x1, t1, z1],
      [x0, t1, z1],
    ],
  ];
}

export function apacheModel(spec: PlaneSpec, rich = false): VehicleModel {
  const m = new MeshData();
  const paint: Color = spec.paint,
    trim: Color = spec.trim;
  const nose = -spec.length / 2 + 0.35,
    tail = nose + spec.length;
  const y0 = 0.5,
    y1 = 3;
  // The fuselage, nose to the fin's root: the front canopy, a step up to the pilot's, the
  // hump over the engines and mast, then the boom tapering back.
  const stations: Station[] = [
    [nose + 0.45, 1.0, 1.55, 1.7, 0.16, 0.26, 0.16],
    [nose + 0.9, 0.78, 1.62, 1.76, 0.28, 0.42, 0.28],
    [-5.75, 0.72, 1.82, 2.02, 0.3, 0.46, 0.32],
    [-5.0, 0.66, 1.9, 2.38, 0.32, 0.48, 0.3],
    [-4.15, 0.64, 1.95, 2.63, 0.32, 0.48, 0.28],
    [-3.7, 0.66, 2.0, 2.66, 0.33, 0.48, 0.28],
    [-3.3, 0.64, 2.15, 2.86, 0.34, 0.5, 0.3],
    [-2.45, 0.58, 2.2, 2.9, 0.38, 0.6, 0.36],
    [-1.9, 0.55, 2.1, 2.98, 0.4, 0.66, 0.5],
    [-1.0, 0.56, 2.1, 2.8, 0.4, 0.66, 0.5],
    [0.1, 0.62, 2.0, 2.52, 0.38, 0.58, 0.4],
    [0.95, 0.62, 1.7, 1.98, 0.32, 0.42, 0.28],
    [2.1, 0.67, 1.56, 1.76, 0.26, 0.34, 0.2],
    [4.2, 0.75, 1.44, 1.6, 0.2, 0.26, 0.14],
    [6.3, 0.82, 1.4, 1.56, 0.15, 0.19, 0.1],
  ];
  // Glass: the upper sides and roof of each cockpit; the step between them and the roof's
  // spine over the front seat are frame.
  const canopy = (segment: number, side: number) => (segment >= 2 && segment <= 3) || segment === 6 ? side >= 3 && side <= 5 : segment === 4 && (side === 3 || side === 5);
  const shell = stations.map(ring);
  m.tube(shell, (segment, side) => (canopy(segment, side) ? glass : side === 0 ? shade(paint, -0.1) : side >= 6 || side <= 2 ? shade(paint, -0.04) : paint), { y0, y1 });
  // Canopy frames: the windscreen's top bar and the post between the seats.
  m.box(0, 2.6, -4.15, 0.52, 0.05, 0.08, trim);
  m.box(0, 2.82, -3.3, 0.56, 0.06, 0.08, trim);
  if (rich) {
    // Follow each stepped canopy edge, leaving the centre of the view open.
    for (const [sill, crown] of [[3, 4], [6, 5]]) {
      for (const i of [2, 3, 4, 6]) {
        for (const edge of [sill, crown])
          m.cylinder(shell[i][edge], shell[i+1][edge], 0.034, 0.034, 4, trim);
      }
      for (const i of [2, 4, 5, 6, 7])
        m.cylinder(shell[i][sill], shell[i][crown], 0.042, 0.042, 4, trim);
    }
    for (const i of [4, 6, 7]) m.cylinder(shell[i][4], shell[i][5], 0.036, 0.036, 4, trim);
  }
  // The nose: the sight turret's drum, its two side pods and the night sensor on top.
  m.cylinder([0, 1.25, nose + 0.3], [0, 1.25, nose + 0.6], 0.42, 0.42, 8, shade(paint, -0.06));
  m.cylinder([0, 1.25, nose], [0, 1.25, nose + 0.3], 0.3, 0.42, 8, dark);
  for (const s of [-1, 1]) m.box(s * 0.44, 1.25, nose + 0.38, 0.18, 0.42, 0.46, shade(paint, -0.08));
  m.box(0, 1.72, nose + 0.6, 0.26, 0.2, 0.34, shade(paint, -0.06));
  // The avionics cheeks along the lower sides, from behind the nose back to the wings.
  for (const s of [-1, 1]) {
    const rect = (z: number, x0: number, x1: number, b: number, t: number): Vec3[] => [
      [s * x0, b, z],
      [s * x1, b, z],
      [s * x1, t, z],
      [s * x0, t, z],
    ];
    m.tube([rect(-5.7, 0.4, 0.62, 1.0, 1.24), rect(-4.9, 0.4, 0.96, 0.84, 1.4), rect(-0.4, 0.4, 0.98, 0.8, 1.46)], (_, side) => (side === 0 ? shade(paint, -0.1) : paint), { y0, y1 });
  }
  // The engine nacelles out either side of the mast: a round intake, a faceted pod, a pylon in to
  // the fuselage, and the boxed exhaust behind.
  for (const s of [-1, 1]) {
    const x = s * 1.0,
      y = 2.25;
    const pod = (z: number, r: number): Vec3[] => Array.from({ length: 8 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 4 + Math.PI / 8), y + r * Math.sin((i * Math.PI) / 4 + Math.PI / 8), z]);
    m.tube([pod(-2.35, 0.3), pod(-2.15, 0.38), pod(-0.1, 0.39), pod(0.25, 0.34)], shade(paint, 0.04), { y0, y1 });
    m.cylinder([x, y, -2.36], [x, y, -2.3], 0.24, 0.24, 8, dark);
    m.cylinder([x, y, -2.38], [x, y, -2.32], 0.08, 0.08, 6, steel);
    m.box(s * 0.72, 2.12, -0.95, 0.5, 0.56, 2.2, paint, [0.9, 0.95]);
    m.box(s * 1.0, 2.25, 0.6, 0.66, 0.62, 0.7, shade(paint, -0.04));
    m.box(s * 1.0, 2.25, 0.97, 0.5, 0.46, 0.06, dark);
  }
  // The mast up to the rotor's hub, out of its fairing.
  const hub = spec.rotor!.hub;
  // At the hub the tapered roof is only 2.62 m high. Sink the foot
  // below it even on the distant mesh so the rotor never floats.
  m.cylinder([hub[0], 2.46, hub[2]], [hub[0], hub[1] - 0.05, hub[2]], 0.22, 0.18, 8, steel);
  if (rich) {
    m.tube([slab(-1.42, -0.74, -0.4, 0.4, [2.55, 2.88], [2.47, 3.08])[0],
      ...slab(-0.74, 0.02, -0.44, 0.44, [2.47, 3.08], [2.36, 3.02]),
      slab(0.02, 0.68, -0.28, 0.28, [2.36, 3.02], [1.97, 2.35])[1]], paint);
    m.cylinder([0, 3, hub[2]], [0, 3.26, hub[2]], 0.36, 0.25, 8, trim);
    for (const side of [-1, 1]) {
      for (const y of [2.11, 2.25, 2.39]) m.box(side, y, 1.012, 0.49, 0.045, 0.048, steel);
      m.cylinder([side, 2.25, -2.29], [side, 2.25, -2.35], 0.345, 0.3, 8, trim);
    }
  }
  // Stub wings with their tip fairings: on each, a Hellfire rack inboard and a rocket pod out.
  const pods = spec.rocketPods ?? [];
  const wingY = spec.nav!.tip[1];
  const wingZ = spec.nav!.tip[2];
  for (const s of [-1, 1]) {
    m.tube(
      slab(wingZ - 0.62, wingZ + 0.62, s * 0.4, s * (spec.nav!.tip[0] - 0.05), [wingY - 0.11, wingY + 0.1], [wingY - 0.08, wingY + 0.08]).map((ring) => ring.map(([x, y, z]): Vec3 => [x, y, z + (Math.abs(x) > 1 ? (Math.abs(x) - 1) * 0.08 : 0)])),
      paint,
      { y0, y1 },
    );
    m.box(s * spec.nav!.tip[0], wingY, wingZ + 0.05, 0.12, 0.24, 1.05, shade(paint, -0.06));
    // The Hellfire rack: a pylon, a rail, four missiles in two rows.
    const hx = s * 1.6;
    m.box(hx, wingY - 0.2, wingZ, 0.1, 0.3, 0.5, trim);
    m.box(hx, wingY - 0.36, wingZ, 0.5, 0.06, 1.3, trim);
    for (const dx of [-0.14, 0.14])
      for (const y of [wingY - 0.5, wingY - 0.76]) {
        m.cylinder([hx + dx, y, wingZ - 0.75], [hx + dx, y, wingZ + 0.75], 0.11, 0.11, 6, shade(paint, -0.15));
        m.cone([hx + dx, y, wingZ - 0.75], [hx + dx, y, wingZ - 0.95], 0.11, 6, dark, false);
      }
  }
  for (const [x, y, z] of pods) {
    rocketPod(m, [x, y, z], wingY, trim, shade(paint, -0.12));
  }
  // The tail: a swept fin from below the boom's end up past the tail rotor, the stabilator at
  // its foot, the tail rotor's gearbox at its top, and the tail wheel under it all.
  const tailHub = spec.rotor!.tail.hub;
  const fin = (y: number, le: number, te: number, t: number): Vec3[] => [
    [0, y, le],
    [t / 2, y, le + (te - le) * 0.3],
    [t / 3, y, te],
    [-t / 3, y, te],
    [-t / 2, y, le + (te - le) * 0.3],
  ];
  m.tube([fin(1.05, 5.8, tail - 0.6, 0.24), fin(1.6, 5.9, tail - 0.5, 0.24), fin(tailHub[1] + 0.4, tailHub[2] - 0.85, tail + 0.05, 0.14)], paint, { y0, y1 });
  m.tube(slab(tail - 1.15, tail - 0.4, -1.45, 1.45, [1.21, 1.29], [1.22, 1.28]), paint, { y0, y1 });
  m.box(tailHub[0] / 2, tailHub[1], tailHub[2], Math.abs(tailHub[0]), 0.18, 0.24, steel);
  // Main wheels on trailing legs from the cheeks, and the tail wheel on its fork.
  const r = 0.32;
  for (const s of [-1, 1]) {
    const [gx, , gz] = spec.gear[s < 0 ? 0 : 1];
    const wx = gx - s * 0.2;
    m.cylinder([s * 0.78, 0.86, gz - 0.55], [wx, r, gz], 0.08, 0.06, 6, steel);
    m.cylinder([s * 0.6, 0.82, gz - 0.1], [wx, r + 0.1, gz], 0.04, 0.04, 5, steel);
    m.cylinder([wx - 0.11, r, gz], [wx + 0.11, r, gz], r, r, 10, dark);
  }
  const tz = spec.gear[2][2];
  m.cylinder([0, 1.0, tz - 0.25], [0, 0.22, tz], 0.06, 0.05, 6, steel);
  m.cylinder([-0.07, 0.22, tz], [0.07, 0.22, tz], 0.22, 0.22, 8, dark);
  // The main rotor: four long blades round the hub; the tail rotor: four, turning about x.
  const rotor = spec.rotor!;
  const R = rotor.radius;
  const blade = new MeshData().box((0.3 + R) / 2, 0, 0, R - 0.3, 0.05, 0.52, 0x24272a);
  const main = new MeshData();
  for (let k = 0; k < rotor.blades; k++) main.append(blade, ...turn('y', (k * 2 * Math.PI) / rotor.blades));
  const mainVertices = main.vertexCount;
  main.cylinder([0, -0.12, 0], [0, 0.18, 0], 0.32, 0.26, 8, steel);
  const tr = rotor.tail.radius;
  const tailBlade = new MeshData().box(0, tr / 2, 0, 0.03, tr, 0.22, 0x24272a);
  const tailRotor = new MeshData();
  // At rest its blades stand as an X, as on the real one.
  for (let k = 0; k < rotor.tail.blades; k++) tailRotor.append(tailBlade, ...turn('x', ((k + 0.5) * 2 * Math.PI) / rotor.tail.blades));
  const tailRotorVertices = tailRotor.vertexCount;
  tailRotor.cylinder([-0.05, 0, 0], [0.06, 0, 0], 0.1, 0.1, 6, steel);
  // The chin turret's mount, and the chain gun in it.
  const g = spec.gun!;
  const turret = new MeshData();
  turret.cylinder([0, -0.12, 0], [0, 0.08, 0], 0.26, 0.3, 8, dark);
  const gun = new MeshData();
  gun.box(0, 0, 0.05, 0.22, 0.2, 0.5, dark);
  gun.cylinder([0, 0, -0.2], [0, 0, -g.barrel], 0.05, 0.045, 8, steel);
  gun.cylinder([0, 0, -(g.barrel - 0.12)], [0, 0, -g.barrel], 0.07, 0.07, 8, dark);
  return {
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, steel),
    wheels: [],
    rotor: {
      mesh: main, hub: rotor.hub,
      sweep: { axis: 'y', bladeVertices: mainVertices, count: rotor.blades, radius: R, root: 0.3, color: 0x24272a },
    },
    tailRotor: {
      mesh: tailRotor, hub: rotor.tail.hub,
      sweep: { axis: 'x', bladeVertices: tailRotorVertices, count: rotor.tail.blades, radius: tr, root: 0.1, color: 0x24272a, phase: Math.PI / rotor.tail.blades },
    },
    turret: { mesh: turret, ring: g.ring, gun: { mesh: gun, pivot: g.gun } },
  };
}
