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
// The bowrider's (and the Sea Pickle's) windshield crown and side corners, and the outboard's skeg.
const bow: Vec3[] = [...pair(0.19, 1.51, -1.04), ...pair(0.78, 1.46, -0.83), [0, -0.45, 2.6]];
function cycle(grip: Vec3, front: number, rear: number, r: number, saddle: Vec3, ...details: Vec3[]): Vec3[] {
  return [...pair(...grip), [0, 0, front], [0, r * 2, front], [0, 0, rear], [0, r * 2, rear], saddle, ...details];
}
export const anchors: Partial<Record<ModelId | 'reindeer', Vec3[]>> = {
  transporter: [...pair(1.24, 0.28, -4.72), [0.99, 4.06, 0.43], ...pair(1.29, 4.12, 16.95)],
  glider: [[0, 2.23, -1.95], ...pair(4.97, 1.92, 0.95), [0, 2.58, 0.05], [0, 2.13, 2.45], ...pair(0.72, 0.95, -0.45)],
  bmx: cycle([0.36, 1.01, -0.35], -0.54, 0.44, 0.27, [0.06, 0.69, 0.18], ...pair(0.07, 0.31, 0.07)),
  roadBike: cycle([0.24, 0.79, -0.59], -0.55, 0.45, 0.34, [0.05, 1.02, 0.3], ...pair(0.07, 0.28, 0.05)),
  mountainBike: cycle([0.35, 1.02, -0.36], -0.61, 0.51, 0.36, [0.05, 0.98, 0.27], ...pair(0.07, 0.31, 0.07)),
  scooter: cycle([0.37, 1.03, -0.24], -0.72, 0.62, 0.22, [0.11, 0.84, 0.28], ...pair(0.2, 0.38, 0.02)),
  dirtBike: cycle([0.45, 1.3, -0.38], -0.79, 0.69, 0.35, [0.11, 0.94, 0.2], ...pair(0.15, 0.43, 0.08)),
  sportBike: cycle([0.34, 0.88, -0.35], -0.77, 0.68, 0.31, [0.11, 0.85, 0.22], ...pair(0.24, 0.46, 0.13)),
  cruiser: cycle([0.38, 1.08, -0.27], -0.87, 0.77, 0.325, [0.13, 0.75, 0.33], ...pair(0.14, 0.26, -0.25)),
  reindeer: [
    ...pair(0.44, 2.1, -0.26),
    ...pair(0.16, 0.02, -0.4),
    ...pair(0.16, 0.02, 0.52),
    [0.07, 1.55, -1.03],
    [0.13, 1, 0.6],
    [0.04, 1.2, -0.8],
  ],
  plane: [...pair(5.5, 2.16, -0.9), [0, 2.72, 4.6]],
  cub: [...pair(5.36, 2.86, -1), ...pair(1.05, 0.3, -3), [0, 3.3, 4]],
  beaver: [...pair(7.32, 3.46, -1.5), ...pair(1.45, 0.46, -4.35), [0, 4.25, 6]],
  spooky: hercules,
  tanker: hercules,
  gyro: [[0, 2.72, 0.8], [0, 1.5, -1], ...pair(4.18, 2.7, 0.8), [0, 1.78, 3.14]],
  md500: [[0, 2.62, -0.1], [-0.3, 1.72, 5], ...pair(0.9, 0.07, -1), ...pair(0.95, 2.3, 5.05)],
  apache: [[0, 3.75, -0.3], [-0.45, 3, 7.95], ...pair(0.4, 2.7, -3), ...pair(2.35, 1.12, -0.85)],
  f16: [...pair(4.6, 1.9, 2), [0, 4.88, 6.8], [0, 3.36, -2.4]],
  // The TS-11's wingtips' leading edges, the fin's top, the tailplane's tips and the canopy's crown.
  jet: [...pair(5.03, 1.33, -0.33), [0, 3.5, 5.15], ...pair(2.1, 2.5, 5.55), [0, 2.35, -2.2]],
  runabout: bow,
  seaPickle: bow,
  // The windshield's crown and its ends at the gunwales.
  speedboat: [...pair(0.11, 1.58, -0.83), ...pair(0.85, 1.48, 0.4)],
  // The grips' ends and the riser's top.
  jetski: [...pair(0.46, 1.04, -0.64), ...pair(0.06, 1.13, -0.72)],
  sloop: [
    [0, 10.95, -0.6],
    [0, 1.95, 2.4],
    [0, 1.3, -4.4],
  ],
  // The saloon roof's front corners and the hardtop legs' heads.
  yacht: [...pair(1.5, 3.33, -1.35), ...pair(1.0, 3.95, 3.1)],
  pickup: [...pair(0.34, 1.99, 0.705), ...pair(0.12, 1.99, 0.705), ...pair(0.19, 0.86, -1.958)],
  offroad: [
    [0, 1.48, -1.63],
    [0, 1.48, -0.88],
    [0, 1.55, 2.4],
  ],
  sleigh: [...pair(0.57, 0.67, -1.11), ...pair(0.76, 1.6, 1.53), [0, 2.2, 1.28]],
  // Ski tips, handlebar ends and the flag's top.
  snowmobile: [...pair(0.5, 0.2, -1.6), ...pair(0.42, 1.03, -0.2), [0.2, 1.73, 1.35]],
  // The blade's cutting edge at each end (it's angled, left end leading), the mirrors and the light bar's corner.
  plow: [
    [-1.24, 0.02, -5.2],
    [1.24, 0.02, -4.95],
    ...pair(1.27, 2.55, -1.96),
    [0.95, 3.04, -1.35],
  ],
  // The tractor's exhaust stack tip, roll-bar corners, and hay-wagon rear corners.
  tractor: [
    [0.42, 2.63, -3.38],
    ...pair(0.84, 2.63, -0.91),
    ...pair(1.15, 1.56, 4.27),
  ],
};
// Independent lower and upper windshield landmarks (z,y). Use only pane
// vertices near the centerline, so a roof or a pillar cannot stand in for glass. The cars
// refitted closer (spec 50) have theirs read off their sheets, in their real dimensions.
const glazing: Partial<Record<ModelId, number[]>> = {
  maluch: [-0.84, 0.92, -0.43, 1.25],
  compact: [-0.97, 0.93, -0.22, 1.28],
  hatchback: [-0.55, 1.03, -0.1, 1.38],
  sedan: [-0.43, 1.01, 0.26, 1.38],
  coupe: [-0.98, 0.93, -0.24, 1.3],
  suv: [-0.97, 1.23, -0.35, 1.67],
  pickup: [-0.63, 1.42, -0.25, 1.75],
  offroad: [-0.7, 1.4, -0.49, 1.85],
  minivan: [-1.25, 1.13, -0.4, 1.6],
  sport: [-0.88, 0.9, -0.33, 1.19],
  police: [-0.58, 1.03, 0.02, 1.38],
  wagon: [-0.6, 1.0, -0.15, 1.31],
  rs6: [-0.7, 1.04, -0.2, 1.32],
  nightcar: [-0.48, 0.87, -0.06, 1.11],
  grpb: [-0.56, 0.96, -0.04, 1.25],
  wrc: [-0.72, 0.96, -0.04, 1.3],
};
export function landmarkErrors(id: ModelId | 'reindeer', m: VehicleModel) {
  // The Formula 88 uses the grid car's exact mesh, checked in formula.test.ts.
  if (id === 'formula') return [];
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
