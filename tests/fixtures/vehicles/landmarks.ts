import frames from './frames.json';
import { assemble, vertices } from './project';
import type { ModelId } from '../../../src/gameplay/vehicles';
import type { VehicleModel } from '../../../src/world/models/types';
import type { Vec3 } from '../../../src/world/lowpoly';

// Local-space landmarks fitted to physical contact and attachment points.
// A pair samples both sides so a missing wing or handlebar is observable.
const pair = (x: number, y: number, z: number): Vec3[] => [
  [-x, y, z],
  [x, y, z],
];
const hercules: Vec3[] = [...pair(20, 5.8, -2), [0, 11.6, 13.5], ...pair(2, 3.5, 6.4)];
const bow: Vec3[] = [...pair(0.16, 1.55, 0), ...pair(1, 1.55, 0), [0, -0.45, 2.6]];
function cycle(grip: Vec3, front: number, rear: number, r: number, saddle: Vec3, ...details: Vec3[]): Vec3[] {
  return [...pair(...grip), [0, 0, front], [0, r * 2, front], [0, 0, rear], [0, r * 2, rear], saddle, ...details];
}
export const anchors: Partial<Record<ModelId | 'reindeer', Vec3[]>> = {
  glider: [[0, 2.23, -1.95], ...pair(4.97, 1.92, 0.95), [0, 2.58, 0.05], [0, 2.13, 2.45], ...pair(0.72, 0.95, -0.45)],
  bmx: cycle([0.31, 0.68, -0.47], -0.54, 0.44, 0.26, [0.05, 0.72, 0.22], [0, 0.44, 0.08]),
  roadBike: cycle([0.31, 0.8, -0.44], -0.55, 0.45, 0.34, [0.05, 1, 0.29], ...pair(0.31, 0.66, -0.41)),
  mountainBike: cycle([0.31, 0.84, -0.49], -0.61, 0.51, 0.36, [0.05, 1.07, 0.3], [0, 0.71, 0.13]),
  scooter: cycle([0.4, 1.07, -0.34], -0.7, 0.6, 0.27, [0.14, 0.66, 0.53], ...pair(0.22, 0.25, -0.49)),
  dirtBike: cycle([0.4, 1.12, -0.42], -0.78, 0.68, 0.37, [0.12, 0.97, 0.7], [0.08, 0.79, -0.98]),
  sportBike: cycle([0.4, 0.98, -0.39], -0.75, 0.65, 0.31, [0.1, 0.91, 0.62], ...pair(0.11, 1.1, -0.46)),
  cruiser: cycle([0.4, 1.13, -0.37], -0.88, 0.78, 0.33, [0.17, 0.67, 0.61], ...pair(0.13, 0.71, 0.78)),
  reindeer: [
    ...pair(0.3, 2.08, -0.9),
    ...pair(0.13, 0.02, -0.45),
    ...pair(0.13, 0.02, 0.45),
    [0.07, 1.55, -1.03],
    [0.13, 1, 0.63],
    [0.04, 1.19, -0.71],
  ],
  plane: [...pair(5.5, 2.16, -0.9), [0, 2.72, 4.6]],
  cub: [...pair(5.36, 2.86, -1), ...pair(1.05, 0.3, -3), [0, 3.3, 4]],
  beaver: [...pair(7.32, 3.46, -1.5), ...pair(1.45, 0.46, -4.35), [0, 4.25, 6]],
  cargo: hercules,
  spooky: hercules,
  gyro: [[0, 2.72, 0.05], [0, 1.5, -1], ...pair(4.18, 2.7, 0.05)],
  md500: [[0, 2.62, -0.1], [-0.3, 1.72, 5], ...pair(0.9, 0.07, -1)],
  apache: [[0, 3.75, -0.3], [-0.45, 3, 7.95], ...pair(0.4, 2.7, -3)],
  f16: [...pair(4.6, 1.9, 2), [0, 4.88, 6.8], [0, 3.1, -4.5]],
  jet: [...pair(5.2, 1, -1), [0, 2.7, 4.4], [0, 2.3, -1.5]],
  runabout: bow,
  seaPickle: bow,
  speedboat: [...pair(0.55, 1.6, 0.17), ...pair(1.18, 1.52, 0.6)],
  jetski: [...pair(0.42, 1.12, -0.4), ...pair(0.19, 1.14, -0.67)],
  sloop: [
    [0, 10.95, -0.6],
    [0, 1.95, 2.4],
    [0, 1.3, -4.4],
  ],
  yacht: [...pair(1.35, 3.1, -2.4), ...pair(1.6, 3.22, 3)],
  pickup: [...pair(0.42, 1.99, 1.04), ...pair(0.14, 1.99, 1.04), ...pair(0.19, 0.76, -2.38)],
  offroad: [
    [0, 1.36, -1.74],
    [0, 1.36, -0.9],
    [0, 1.42, 2.17],
  ],
  sleigh: [...pair(0.8, 0.58, -1.14), ...pair(0.76, 1.6, 1.53), [0, 2.2, 1.38]],
};
// Independent lower and upper windshield landmarks (z,y). Use only pane
// vertices near the centerline, so a roof or a pillar cannot stand in for glass.
const glazing: Partial<Record<ModelId, number[]>> = {
  maluch: [-0.84, 0.92, -0.43, 1.25],
  compact: [-0.6, 1.04, -0.14, 1.33],
  hatchback: [-0.55, 1.03, -0.1, 1.38],
  sedan: [-0.43, 1.06, 0.12, 1.37],
  coupe: [-0.79, 0.94, -0.28, 1.25],
  suv: [-0.89, 1.3, -0.28, 1.68],
  pickup: [-0.66, 1.38, -0.25, 1.8],
  offroad: [-0.62, 1.25, -0.44, 1.75],
  minivan: [-1, 1.26, -0.04, 1.66],
  sport: [-0.78, 0.9, -0.25, 1.17],
  police: [-0.56, 1.06, 0.08, 1.4],
  wagon: [-0.59, 1.09, -0.2, 1.42],
  rs6: [-0.81, 1.05, -0.1, 1.41],
  nightcar: [-0.48, 0.87, -0.06, 1.11],
};
export function landmarkErrors(id: ModelId | 'reindeer', m: VehicleModel) {
  const [lo, hi] = frames[id];
  const err = (a: Vec3, b: Vec3) => Math.max(...a.map((x, i) => Math.abs(x - b[i]) / (hi[i] - lo[i])));
  const parts = assemble(m);
  const pts =
    id === 'reindeer'
      ? parts
          .filter((p) => p.name === 'deer')
          .slice(0, 5)
          .flatMap(vertices)
          .map((p) => p.map((x, i) => x - m.team!.deer[0][i]) as Vec3)
      : parts.filter((p) => p.name !== 'effect' && p.name !== 'deer').flatMap(vertices);
  // Midpoints capture the center of a hoof or tread, including its flat sole.
  if (id === 'reindeer')
    for (let i = 0, n = pts.length; i < n; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = pts[i + j],
          b = pts[i + ((j + 1) % 3)];
        pts.push(a.map((x, k) => (x + b[k]) / 2) as Vec3);
      }
  const errors = (anchors[id] ?? []).map((a) => Math.min(...pts.map((b) => err(a, b))));
  const glass = id === 'reindeer' ? undefined : glazing[id];
  if (glass) {
    const wind = m.panes!.filter((p) => p.kind === 'windshield').flatMap((p) => pts.slice(p.start, p.end));
    for (const i of [0, 2]) errors.push(Math.min(...wind.map((p) => err([0, glass[i + 1], glass[i]], p))));
  }
  return errors;
}
