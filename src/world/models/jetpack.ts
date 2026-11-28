// The jet pack (specs/43-flight-challenges.md#the-jet-pack) and its rack. The pack is modeled
// in the wearer's chest frame: the origin at the waist, up the spine, the back toward +z; the
// nozzles' mouths are at `jetpackNozzles`. Standing alone, its nozzles' mouths rest on y = 0
// once lifted by `jetpackStand`.
import { MeshData, type Vec3 } from '../lowpoly';

const silver = { bottom: 0x9ea4aa, top: 0xe4e8ec };
const band = 0xc8342a;
const dark = 0x2c2f33;

/** Where each nozzle's mouth is, in the chest frame. */
export const jetpackNozzles: Vec3[] = [
  [-0.12, -0.04, 0.24],
  [0.12, -0.04, 0.24],
];
/** Lift the pack this much to stand it on its nozzles. */
export const jetpackStand = 0.04;

export function jetpackModel(): MeshData {
  const m = new MeshData();
  // The back plate and the two tanks on it.
  m.box(0, 0.32, 0.16, 0.34, 0.46, 0.05, dark);
  for (const x of [-0.12, 0.12]) {
    m.cylinder([x, 0.1, 0.24], [x, 0.56, 0.24], 0.085, 0.085, 10, silver);
    m.blob(x, 0.56, 0.24, 0.085, 0.05, 0.085, silver, 5);
    m.cylinder([x, 0.42, 0.24], [x, 0.46, 0.24], 0.088, 0.088, 10, band);
    // The nozzle under each tank.
    m.cone([x, 0.1, 0.24], [x, -0.04, 0.24], 0.06, 8, dark, false);
  }
  // Straps over the shoulders, and the arms out to the grips at the hips.
  for (const x of [-0.13, 0.13]) {
    m.box(x, 0.5, 0.06, 0.05, 0.03, 0.2, dark);
    m.cylinder([x * 1.6, 0.18, 0.2], [x * 2.1, 0.08, -0.12], 0.018, 0.018, 5, silver);
    m.box(x * 2.1, 0.06, -0.14, 0.05, 0.08, 0.05, band);
  }
  return m;
}

/** The rack: two legs and a crossbar, 1.4 m tall, that the pack hangs from by its straps. */
export function jetpackRackModel(): MeshData {
  const m = new MeshData();
  for (const x of [-0.45, 0.45]) {
    m.cylinder([x, 0, 0], [x, 1.4, 0], 0.035, 0.035, 6, 0x5a6066);
    m.box(x, 0.02, 0, 0.12, 0.04, 0.5, 0x5a6066);
  }
  m.cylinder([-0.45, 1.35, 0], [0.45, 1.35, 0], 0.03, 0.03, 6, 0x5a6066);
  // A little sign: red with a white band.
  m.box(0, 0.7, -0.02, 0.5, 0.22, 0.03, band);
  m.box(0, 0.7, -0.04, 0.5, 0.05, 0.01, 0xf4f1ea);
  return m;
}
