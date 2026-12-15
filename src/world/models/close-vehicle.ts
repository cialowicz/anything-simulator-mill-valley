import { MeshData, type Vec3 } from '../lowpoly';
import type { VehicleModel } from './types';
import { barrel } from './close-curves';

function aircraftBody(base: MeshData, max: boolean) {
  // Round the cowl in place, carrying the original trim with its panels.
  const m = new MeshData().append(base, ([x, y, z]) => {
    if (z > -1.65 || z < -2.95 || Math.abs(x) > 0.55) return [x, y, z];
    const flare = (-z - 1.65) / 1.3;
    return [x * (1 + 0.21 * flare), y + (y - 1.25) * 0.12 * flare, z];
  }).smooth(42);
  const paint = 0xf4f1ea, gasket = 0x373c43, alloy = 0xb7bfc1;
  const n = max ? 12 : 8;
  for (const s of [-1, 1]) {
    // Recessed air intakes, cowling louvres and step.
    m.blob(s * 0.234, 1.274, -2.95, 0.076, 0.056, 0.016, gasket, n);
    m.blob(s * 0.234, 1.275, -2.961, 0.062, 0.044, 0.012, 0x1d2532, n);
    for (let i = 0; i < (max ? 6 : 4); i++) {
      const z = -1.86 - i * 0.071;
      m.cylinder([s * (0.567 + 0.006 * i), 1.139, z], [s * (0.548 + 0.006 * i), 1.03, z - 0.03], 0.013, 0.009, 5, gasket);
    }
    m.cylinder([s * 0.393, 0.73, -0.57], [s * 0.74, 0.5, -0.57], 0.028, 0.024, n, alloy);
    m.box(s * 0.754, 0.503, -0.57, 0.136, 0.032, 0.267, gasket);
    // Follow the canted windscreen pillars and the rake of the door glass.
    m.cylinder([s * 0.467, 1.453, -1.65], [s * 0.476, 1.793, -1.05], 0.033, 0.034, n, paint);
    m.cylinder([s * 0.467, 1.453, -1.65], [s * 0.25, 1.599, -1.65], 0.013, 0.014, n, gasket);
    for (const [a, b] of [[-0.68, -0.02], [0.08, 0.5]]) {
      const at = (z: number, top: boolean): Vec3 => [s * (top ? 0.48 : 0.563), top ? 1.789 : 1.45, z];
      for (const top of [true, false]) m.cylinder(at(a, top), at(b, top), 0.015, 0.015, 6, gasket);
      for (const z of [a, b]) m.cylinder(at(z, false), at(z, true), 0.014, 0.014, 6, gasket);
    }
    for (const z of [-0.705, 0.004]) {
      m.cylinder([s * 0.566, 1.45, z], [s * 0.566, 1.202, z], 0.008, 0.008, 5, gasket);
      m.cylinder([s * 0.566, 1.202, z], [s * 0.523, 0.912, z], 0.008, 0.008, 5, gasket);
    }
    m.box(s * 0.522, 0.912, -0.35, 0.014, 0.014, 0.71, gasket);
    m.box(s * 0.571, 1.348, -0.127, 0.032, 0.036, 0.153, alloy);
    m.cylinder([s * 0.41, 0.685, 0.35], [s * 1.17, 0.207, 0.35], 0.073, 0.041, n, paint);
    // Rear screen gasket follows the narrowing cabin roof.
    m.cylinder([s * 0.252, 1.986, 0.5], [s * 0.216, 1.726, 1.1], 0.017, 0.014, 5, gasket);
    m.cylinder([s * 0.216, 1.726, 1.1], [0, 1.726, 1.1], 0.014, 0.014, 5, gasket);
    if (max) {
      // Tie-down points and faired strut ends.
      for (const [x, y, z] of [[0.53, 0.92, -0.15], [2.52, 2.027, -0.61]]) {
        m.blob(s * x, y, z, 0.12, 0.073, 0.104, paint, 10);
      }
      m.cylinder([s * 2.57, 2.02, -0.62], [s * 2.57, 1.932, -0.62], 0.027, 0.02, 8, alloy);
      for (const z of [-0.605, -0.245]) m.box(s * 0.587, 1.26, z, 0.028, 0.048, 0.056, paint);
    } else {
      m.blob(s * 2.55, 2.036, -0.62, 0.111, 0.067, 0.127, paint, 6);
    }
  }
  m.cylinder([0, 1.601, -1.649], [0, 2, -1.05], 0.015, 0.016, n, paint);
  m.cylinder([0, 1.721, 1.19], [0, 2.1, 1.35], 0.029, 0.009, n, alloy);
  return m;
}

// Keep the original wheel and the exact blade range used by the blur shader.
export function closeCessna(plane: VehicleModel, max = false): VehicleModel {
  const prop = plane.propeller!;
  const spinner = barrel([
    [0.117, 0, 0.19, 0.19], [0.04, 0, 0.194, 0.194], [-0.08, 0, 0.17, 0.17],
    [-0.19, 0, 0.13, 0.13], [-0.269, 0, 0.076, 0.076], [-0.304, 0, 0.02, 0.02],
  ], max ? 24 : 16, 0xf4f1ea);
  return { ...plane, body: aircraftBody(plane.body, max),
    propeller: { ...prop, mesh: new MeshData().append(prop.mesh).append(spinner) } };
}
