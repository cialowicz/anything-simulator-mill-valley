// The AH-64 Apache ([military vehicles](../../../specs/39-military-vehicles.md#the-apache)): a narrow
// fuselage with a stepped tandem canopy, engine pods either side of the mast, stub wings with
// rocket pods, a long tail boom, and a chain gun in a turret under the chin.
import { MeshData, shade, turn, type Color, type Paint, type Vec3 } from '../lowpoly';
import type { PlaneSpec } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';
import { wheelMesh } from './vehicles';

const dark = 0x26292b;
const steel = 0x55595d;
const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };

/** One fuselage section: z, bottom, top and half-width; as an eight-sided ring. */
function ring([z, yb, yt, hw]: [number, number, number, number]): Vec3[] {
  const bevel = z >= -5 && z <= -1.5 ? 0.65 : 0.25;
  return [
    [-hw, yb + 0.15, z],
    [-hw, yt - bevel, z],
    [-hw * 0.6, yt, z],
    [hw * 0.6, yt, z],
    [hw, yt - bevel, z],
    [hw, yb + 0.15, z],
    [hw * 0.6, yb, z],
    [-hw * 0.6, yb, z],
  ];
}

export function apacheModel(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint: Color = spec.paint,
    trim: Color = spec.trim;
  const nose = -spec.length / 2 + 0.35,
    tail = nose + spec.length;
  const sections: [number, number, number, number][] = [
    [nose, 1.25, 1.55, 0.1],
    [nose + 0.8, 0.9, 1.9, 0.45],
    [-5.0, 0.85, 2.18, 0.6],
    [-3.0, 0.85, 2.7, 0.65],
    [-1.5, 0.9, 2.75, 0.75],
    [0.5, 0.95, 2.7, 0.75],
    [2.0, 1.18, 2.12, 0.5],
    [4.0, 1.44, 2.02, 0.3],
    [6.5, 1.68, 2.06, 0.22],
    [tail, 1.85, 2.3, 0.18],
  ];
  // The canopy: the upper sides and top of the two cockpits are glass.
  m.tube(sections.map(ring), (segment, side) => (segment >= 1 && segment <= 3 && side >= 1 && side <= 3 ? glass : side >= 6 ? shade(paint, -0.08) : paint), { y0: 0.8, y1: 2.8 });
  // The sensor turret on the nose, and the canopy's frame between the two seats.
  m.box(0, 1.25, nose + 0.35, 0.42, 0.42, 0.5, dark);
  m.box(0, 2.5, -4.0, 1.22, 0.06, 0.08, trim);
  // Engine pods either side of the mast, with their exhausts.
  for (const s of [-1, 1]) {
    m.cylinder([s * 0.95, 2.35, -1.3], [s * 0.95, 2.35, 1.5], 0.36, 0.34, 8, shade(paint, 0.04));
    m.cylinder([s * 0.95, 2.35, 1.5], [s * 1.05, 2.45, 1.9], 0.3, 0.26, 8, dark);
  }
  // The mast up to the rotor's hub.
  const hub = spec.rotor!.hub;
  m.cylinder([hub[0], 2.7, hub[2]], [hub[0], hub[1] - 0.05, hub[2]], 0.2, 0.17, 8, steel);
  // Stub wings, rocket pods under them, and their pylons.
  const pods = spec.rocketPods ?? [];
  const wingY = spec.nav!.tip[1];
  for (const s of [-1, 1]) m.box(s * 1.6, wingY, -0.6, 1.8, 0.12, 1.15, paint, [1, 0.85]);
  for (const [x, y, z] of pods) {
    m.box(x, (y + wingY) / 2, z, 0.12, wingY - y, 0.5, trim);
    m.cylinder([x, y, z - 0.95], [x, y, z + 0.95], 0.25, 0.25, 8, shade(paint, -0.12));
    m.cylinder([x, y, z - 0.97], [x, y, z - 0.95], 0.2, 0.2, 8, dark);
  }
  // The tail: the fin (up to the aircraft's full height), the stabilizer, the tail rotor's gearbox.
  m.box(0, (2.1 + spec.height) / 2, tail - 0.55, 0.16, spec.height - 2.1, 0.9, paint, [1, 0.6]);
  m.box(0, 2.05, tail - 0.6, 3.4, 0.06, 0.7, paint, [1, 0.8]);
  const tailHub = spec.rotor!.tail.hub;
  m.box(tailHub[0] / 2, tailHub[1], tailHub[2], Math.abs(tailHub[0]), 0.16, 0.2, steel);
  // Main wheels on their legs, and the tail wheel.
  const r = 0.32;
  for (const s of [-1, 1]) {
    const [gx, , gz] = spec.gear[s < 0 ? 0 : 1];
    m.cylinder([s * 0.65, 1.0, gz], [gx, r, gz], 0.07, 0.06, 6, steel);
    m.cylinder([gx - 0.1, r, gz], [gx + 0.1, r, gz], r, r, 10, dark);
  }
  const tz = spec.gear[2][2];
  m.cylinder([0, 1.75, tz], [0, 0.22, tz], 0.06, 0.05, 6, steel);
  m.cylinder([-0.07, 0.22, tz], [0.07, 0.22, tz], 0.22, 0.22, 8, dark);
  // The main rotor: four long blades round the hub; the tail rotor: four, turning about x.
  const rotor = spec.rotor!;
  const R = rotor.radius;
  const blade = new MeshData().box((0.3 + R) / 2, 0, 0, R - 0.3, 0.05, 0.52, 0x24272a);
  const main = new MeshData();
  for (let k = 0; k < rotor.blades; k++) main.append(blade, ...turn('y', (k * 2 * Math.PI) / rotor.blades));
  main.cylinder([0, -0.12, 0], [0, 0.18, 0], 0.32, 0.26, 8, steel);
  const tr = rotor.tail.radius;
  const tailBlade = new MeshData().box(0, tr / 2, 0, 0.03, tr, 0.22, 0x24272a);
  const tailRotor = new MeshData();
  for (let k = 0; k < rotor.tail.blades; k++) tailRotor.append(tailBlade, ...turn('x', (k * 2 * Math.PI) / rotor.tail.blades));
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
    rotor: { mesh: main, hub: rotor.hub },
    tailRotor: { mesh: tailRotor, hub: rotor.tail.hub },
    turret: { mesh: turret, ring: g.ring, gun: { mesh: gun, pivot: g.gun } },
  };
}
