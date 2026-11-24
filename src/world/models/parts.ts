// Garage parts bolted onto a car: twin machine guns or a rocket pod on a roof mount, a steel
// ram plate across the front bumper, and riveted armor panels along the doors.
import { MeshData } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import { mountAt, type Loadout } from '../../gameplay/garage';

const gunmetal = 0x2a2b2d;
const steel = 0x3b3f44;
const plate = 0x55595e;
const rivet = 0x8a8f94;

export function carParts(spec: CarSpec, loadout: Loadout): MeshData {
  const m = new MeshData();
  const H = spec.height,
    W = spec.width;
  const front = -spec.wheelbase / 2 - spec.cgBehind - spec.frontOverhang;
  if (loadout.weapon) {
    const { y, z } = mountAt(spec);
    // The mount's base plate on the roof.
    m.box(0, y + 0.03, z, 0.72, 0.06, 0.5, steel);
    if (loadout.weapon === 'guns') {
      m.box(0, y + 0.1, z + 0.05, 0.2, 0.1, 0.22, gunmetal);
      for (const side of [-1, 1]) {
        const x = side * 0.28;
        m.box(x, y + 0.16, z, 0.15, 0.15, 0.46, gunmetal);
        m.box(x, y + 0.27, z + 0.05, 0.05, 0.08, 0.12, gunmetal);
        m.cylinder([x, y + 0.16, z - 0.22], [x, y + 0.16, z - 0.6], 0.04, 0.035, 6, gunmetal);
        // A slotted cooling jacket around the barrel.
        m.cylinder([x, y + 0.16, z - 0.26], [x, y + 0.16, z - 0.42], 0.055, 0.055, 6, steel);
      }
    } else {
      m.box(0, y + 0.22, z, 0.56, 0.34, 0.72, 0x4f5a3a);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) m.box(-0.18 + i * 0.18, y + 0.14 + j * 0.16, z - 0.37, 0.12, 0.11, 0.03, 0x141414);
      m.box(0, y + 0.4, z, 0.58, 0.03, 0.74, 0x3e4730);
    }
  }
  if (loadout.ram) {
    // A steel wedge across the front bumper, with uprights.
    const yc = spec.wheelRadius + 0.18;
    m.box(0, yc, front - 0.12, W * 0.96, 0.5, 0.1, steel, [1, 0.6]);
    for (const x of [-W * 0.32, 0, W * 0.32]) m.box(x, yc, front - 0.18, 0.08, 0.56, 0.06, gunmetal);
    m.box(0, yc - 0.22, front - 0.2, W * 0.9, 0.06, 0.12, gunmetal);
  }
  if (loadout.armor) {
    const fa = -spec.wheelbase / 2 - spec.cgBehind,
      ra = spec.wheelbase / 2 - spec.cgBehind;
    const y0 = spec.clearance + 0.12,
      y1 = Math.min(H * 0.62, y0 + 0.6);
    const z0 = fa + spec.wheelRadius + 0.15,
      z1 = ra - spec.wheelRadius - 0.15;
    if (z1 > z0)
      for (const side of [-1, 1]) {
        const x = side * (W / 2 + 0.03);
        m.box(x, (y0 + y1) / 2, (z0 + z1) / 2, 0.05, y1 - y0, z1 - z0, plate);
        for (const z of [z0 + 0.1, z1 - 0.1]) for (const y of [y0 + 0.08, y1 - 0.08]) m.box(x + side * 0.03, y, z, 0.02, 0.05, 0.05, rivet);
      }
  }
  return m;
}
