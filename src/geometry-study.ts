// Development gallery only. Author in the shipping joints' local frames. Never edit
// a cached source mesh (some of them are shared by several limbs).
import { assemble, type Part } from './gallery-parts';
import { specs } from './gameplay/vehicles';
import { MeshData, type Paint, type Vec3 } from './world/lowpoly';
import { animalModel } from './world/models/animals';
import { dinoModel, type DinoLeg } from './world/models/dinosaurs';
import { spine } from './world/models/dino-parts';
import { vehicleModel } from './world/models/vehicles';

export type Subject = 'rex' | 'brachio' | 'chestnut' | 'plane';
export type Level = 'current' | 'rich' | 'maximum';
type Joint = Part & { parent?: string | null };
const sides = [-1, 1];

// Longitudinal sections (z, centre height, half width, half depth). Paint bands
// directly into the upper flanks so they disappear into the belly without a lip.
function barrel(profile: number[][], n: number, coat: Paint, marking?: number) {
  const m = new MeshData();
  m.tube(profile.map(([z, y, w, h]) => Array.from({ length: n }, (_, i): Vec3 => {
    const a = i * 2 * Math.PI / n;
    return [w * Math.sin(a), y + h * Math.cos(a), z];
  })), (j, i) => {
    const height = Math.cos((i + 0.5) * 2 * Math.PI / n);
    return marking && j > 0 && j % 2 && j < profile.length - 1 && height > 0.22 + 0.29 * Math.sin(j * 2)
      ? marking : coat;
  });
  return m.smooth(48);
}

// Horizontal sections (y, centre z, x and z radii), including flat soles.
function limb(profile: number[][], n: number, paint: Paint) {
  const m = new MeshData();
  m.tube(profile.map(([y, z, w, d]) => Array.from({ length: n }, (_, i): Vec3 => {
    const a = i * 2 * Math.PI / n;
    return [w * Math.sin(a), y, z + d * Math.cos(a)];
  })), paint);
  return m.smooth(48);
}

function sauropodLeg(leg: DinoLeg, upper: boolean, max: boolean) {
  const coat = { bottom: 0x626f60, top: 0x81917b };
  const n = max ? 12 : 9;
  const [, y, z] = leg.knee;
  if (upper) return limb([
    [1.05, 0, 0.24, 0.34], [0.72, 0, 0.56, 0.73], [0.1, 0, 0.77, 0.91],
    [-0.61, z * 0.2, 0.72, 0.82], [y * 0.8, z, 0.52, 0.6], [y - 0.15, z, 0.46, 0.51],
  ], n, coat);
  const [, ankle, forward] = leg.foot;
  const floor = ankle - leg.sole.drop;
  const centre = forward + (leg.sole.heel - leg.sole.toe) / 2;
  const m = limb([
    [0.27, 0, 0.39, 0.42], [0, 0, 0.52, 0.55], [ankle * 0.4, forward, 0.48, 0.5],
    [ankle * 0.8, forward, 0.4, 0.41], [ankle, forward, 0.44, 0.43],
    [floor + 0.19, centre, 0.55, 0.55], [floor, centre, 0.52, 0.55],
  ], n, coat);
  for (const i of [-1, 0, 1]) {
    m.blob(i * 0.26, floor + 0.13, centre - (i ? 0.43 : 0.5), 0.125, 0.126, 0.11, 0xc3b89f, max ? 6 : 4);
  }
  return m;
}

function sauropod(name: string, _mesh: MeshData, max: boolean, legs: DinoLeg[]) {
  const n = max ? 16 : 12;
  const coat = { bottom: 0xbeb99b, top: 0x647f69 };
  const leg = legs.find(l => l.upper === name || l.lower === name);
  if (leg) return sauropodLeg(leg, leg.upper === name, max);
  if (name === 'body') return barrel([
    [-3.52, 1.42, 0.62, 0.77], [-3.25, 1.26, 1.11, 1.24], [-2.8, 1.1, 1.49, 1.69],
    [-2.2, 0.96, 1.68, 1.92], [-1.4, 0.76, 1.82, 2.08], [-0.52, 0.54, 1.94, 2.14],
    [0.45, 0.38, 1.93, 2.08], [1.38, 0.29, 1.8, 1.89], [2.14, 0.23, 1.56, 1.63],
    [2.73, 0.22, 1.19, 1.23], [3.14, 0.28, 0.7, 0.82],
  ], n, coat);
  if (name === 'neck1') return spine(new MeshData(), [
    [[0, -0.34, 0.46], 1.25], [[0, 0.29, -0.07], 1.06], [[0, 1.02, -0.72], 0.84],
    [[0, 1.74, -1.49], 0.67], [[0, 2.4, -2.18], 0.56], [[0, 3.12, -2.92], 0.48],
  ], 0.84, { bottom: 0x89947b, top: 0x778974 }, n).smooth();
  if (name === 'neck2') return spine(new MeshData(), [
    [[0, -0.17, 0.17], 0.49], [[0, 0.61, -0.56], 0.45], [[0, 1.36, -1.18], 0.4],
    [[0, 2.28, -1.78], 0.34], [[0, 2.79, -2.04], 0.29], [[0, 3.08, -2.27], 0.28],
  ], 0.84, { bottom: 0x778974, top: 0x7f937a }, n).smooth();
  if (name === 'tail1') return barrel([
    [-0.45, 0, 1.1, 1.09], [0.32, -0.08, 0.8, 0.91], [1.3, -0.26, 0.64, 0.75],
    [2.6, -0.53, 0.48, 0.57], [4.1, -0.78, 0.36, 0.43], [5.08, -0.91, 0.3, 0.36],
  ], n, coat);
  if (name === 'tail2') return barrel([
    [-0.12, 0, 0.31, 0.36], [1, -0.18, 0.24, 0.28], [2, -0.51, 0.18, 0.2],
    [3.4, -0.99, 0.1, 0.11], [4.5, -1.2, 0.023, 0.03],
  ], n, { bottom: 0x969e85, top: 0x87947b });
  const head = barrel([
    [-1.39, -0.12, 0.111, 0.108], [-1.25, -0.113, 0.18, 0.172], [-1, -0.065, 0.247, 0.242],
    [-0.67, 0.033, 0.311, 0.331], [-0.34, 0.094, 0.365, 0.416], [0.025, 0.063, 0.334, 0.368],
    [0.31, 0, 0.222, 0.261],
  ], n, coat);
  head.blob(0, 0.38, -0.45, 0.2, 0.18, 0.28, 0x7c8f7a, 7);
  for (const s of sides) {
    head.blob(s * 0.341, 0.15, -0.45, 0.047, 0.078, 0.088, 0x291f16, max ? 9 : 7);
    head.blob(s * 0.381, 0.176, -0.483, 0.013, 0.013, 0.013, 0xffefce, 4);
    head.cylinder([s * 0.29, 0.31, -0.28], [s * 0.3, 0.26, -0.66], 0.086, 0.048, 6, 0x61745f);
    head.blob(s * 0.177, 0.021, -1.15, 0.033, 0.037, 0.074, 0x383c31, max ? 7 : 5);
  }
  return head.blob(0, -0.25, -0.94, 0.207, 0.117, 0.44, 0xb6ad8d, max ? 10 : 7);
}

function tyrannosaur(name: string, mesh: MeshData, max: boolean, legs: DinoLeg[]) {
  const n = max ? 24 : 16;
  const coat = { bottom: 0xb8a47b, top: 0x5b5236 };
  const stripe = 0x443c28;
  const leg = legs.find(l => l.upper === name || l.lower === name);
  if (leg?.upper === name) {
    const [, y, z] = leg.knee;
    return limb([
      [0.74, 0.04, 0.14, 0.26], [0.51, 0.04, 0.38, 0.59], [0.15, 0, 0.52, 0.75],
      [-0.25, -0.09, 0.59, 0.83], [-0.64, -0.28, 0.56, 0.76], [-1.02, -0.48, 0.46, 0.6],
      [y + 0.12, z, 0.34, 0.41], [y - 0.07, z, 0.31, 0.33], [y - 0.24, z, 0.2, 0.22],
    ], n, { bottom: 0x635337, top: 0x766845 });
  }
  if (leg) {
    const [, y, z] = leg.foot;
    const lower = new MeshData().append(mesh);
    // Calf and a projecting hock above the spread toes.
    lower.append(limb([
      [0.11, 0.04, 0.32, 0.32], [-0.28, 0.27, 0.39, 0.5], [-0.53, 0.44, 0.36, 0.47],
      [-0.83, 0.62, 0.29, 0.37], [-1.02, 0.74, 0.26, 0.31], [y, z, 0.24, 0.24],
    ], n, { bottom: 0x50442f, top: 0x635337 }));
    if (max) for (const i of [-1, 0, 1]) {
      lower.blob(i * 0.235, y - 0.138, z - 0.34, 0.123, 0.125, 0.243, 0x645437, 7);
    }
    return lower;
  }
  if (name === 'body') {
    const m = barrel([
      [-2.22, 0.41, 0.47, 0.57], [-1.86, 0.31, 0.63, 0.85], [-1.65, 0.26, 0.68, 0.96],
      [-1.23, 0.18, 0.78, 1.08], [-1, 0.14, 0.83, 1.14], [-0.52, 0.09, 0.88, 1.19],
      [-0.29, 0.08, 0.87, 1.17], [0.16, 0.1, 0.81, 1.09], [0.39, 0.12, 0.76, 1.01],
      [0.84, 0.17, 0.65, 0.89], [1.04, 0.18, 0.61, 0.81], [1.45, 0.2, 0.51, 0.67],
      [1.65, 0.18, 0.47, 0.62], [1.87, 0.17, 0.43, 0.56],
    ], n, coat, stripe);
    for (const s of sides) {
      m.blob(s * 0.55, -0.16, -1.59, 0.225, 0.39, 0.34, 0x756343, max ? 10 : 7);
      spine(m, [[[s * 0.6, -0.18, -1.63], 0.19], [[s * 0.72, -0.66, -1.74], 0.15],
        [[s * 0.72, -0.93, -1.9], 0.12], [[s * 0.7, -1.02, -2.19], 0.112],
        [[s * 0.68, -1.05, -2.45], 0.072]], 0.93, 0x6d5e3f, max ? 12 : 8);
      for (const offset of [-0.06, 0.06]) {
        const x = s * 0.68 + offset;
        m.cylinder([x, -1.05, -2.41], [x, -1.1, -2.55], 0.059, 0.042, 6, 0x68583d);
        m.cone([x, -1.1, -2.55], [x, -1.23, -2.61], 0.044, 6, 0x2b261f);
      }
    }
    return m;
  }
  if (name === 'tail1') return barrel([
    [-0.23, 0, 0.55, 0.72], [0.16, 0, 0.48, 0.61], [0.32, 0, 0.46, 0.59],
    [0.71, 0, 0.42, 0.54], [0.86, 0, 0.41, 0.52], [1.26, 0.01, 0.37, 0.46],
    [1.42, 0.01, 0.35, 0.44], [1.91, 0.03, 0.3, 0.38], [2.07, 0.04, 0.28, 0.36],
    [2.48, 0.05, 0.24, 0.31], [2.6, 0.05, 0.23, 0.295], [2.86, 0.05, 0.21, 0.27],
  ], n, coat, stripe);
  const m = new MeshData();
  if (name === 'neck1') {
    spine(m, [[[0, -0.19, 0.31], 0.76], [[0, 0.13, -0.08], 0.839],
      [[0, 0.49, -0.46], 0.73], [[0, 0.73, -0.92], 0.56]], 0.81, coat, n);
    return m.smooth();
  }
  m.append(mesh);
  for (const s of sides) {
    if (name === 'head') {
      const k = max ? 10 : 7;
      m.blob(s * 0.384, 0.103, -0.24, 0.239, 0.32, 0.405, { bottom: 0x907852, top: 0x5f5237 }, k);
      m.blob(s * 0.615, 0.413, -0.745, 0.012, 0.014, 0.014, 0xffedbf, 5);
      m.blob(s * 0.396, 0.619, -0.404, 0.17, 0.205, 0.313, stripe, k);
      m.cylinder([s * 0.35, 0.427, -0.71], [s * 0.196, 0.326, -1.501], 0.113, 0.035, k, 0x726443);
      if (max) {
        for (let i = 0; i < 5; i++) {
          m.blob(s * (0.38 - i * 0.021), 0.078, -0.89 - i * 0.13, 0.04, 0.053, 0.052, 0x655436, 5);
        }
      }
    }
    if (name === 'jaw') {
      m.blob(s * 0.265, -0.139, -0.19, 0.163, 0.244, 0.36, { bottom: 0xb6a47a, top: 0x796445 }, max ? 10 : 7);
      m.cylinder([s * 0.322, -0.08, -0.43], [s * 0.162, -0.045, -1.535], 0.056, 0.041, 8, 0x733732);
    }
  }
  return m;
}

function horse(name: string, mesh: MeshData, max: boolean) {
  const n = max ? 12 : 9;
  const coat = { bottom: 0x79391e, top: 0xa65a2b };
  const hind = name.startsWith('back');
  if (name === 'body') return barrel([
    [-0.93, 0, 0.104, 0.18], [-0.79, 0.018, 0.23, 0.28], [-0.62, 0.03, 0.266, 0.358],
    [-0.38, 0.028, 0.275, 0.376], [-0.12, -0.003, 0.289, 0.36], [0.13, -0.01, 0.28, 0.339],
    [0.32, 0.022, 0.244, 0.303], [0.55, 0.052, 0.283, 0.324], [0.69, 0.043, 0.28, 0.31],
    [0.81, 0.031, 0.228, 0.27], [0.91, 0, 0.11, 0.17],
  ], n + 4, coat);
  if (name.endsWith('Upper')) return limb([
    [0.26, 0, 0.052, 0.088], [0.135, 0, 0.127, hind ? 0.234 : 0.164],
    [-0.04, 0, 0.147, hind ? 0.268 : 0.181], [-0.192, hind ? -0.034 : 0.022, 0.135, hind ? 0.216 : 0.147],
    [-0.33, hind ? -0.058 : 0.046, 0.091, 0.11], [-0.52, hind ? 0.02 : 0, 0.062, 0.07],
    [-0.626, 0, 0.07, 0.08], [-0.67, 0, 0.05, 0.051],
  ], n, coat);
  if (name.endsWith('Lower')) {
    const y = mesh.bounds().min[1];
    const m = limb([
      [0.047, 0, 0.058, 0.062], [-0.013, 0, 0.068, 0.076], [-0.136, 0, 0.049, 0.054],
      [y + 0.237, 0.014, 0.04, 0.046], [y + 0.16, 0.02, 0.06, 0.064], [y + 0.049, -0.024, 0.054, 0.056],
    ], n, { bottom: 0x522918, top: 0x87411f });
    return m.append(limb([
      [y + 0.094, -0.018, 0.058, 0.068], [y + 0.062, -0.024, 0.073, 0.084],
      [y + 0.016, -0.038, 0.085, 0.11], [y, -0.038, 0.084, 0.106],
    ], n, { bottom: 0x201c19, top: 0x524137 }));
  }
  const m = new MeshData().append(mesh);
  if (name === 'head') for (const s of sides) {
    // Append after the moving ear spans. Keep the grazing point at the nose.
    m.blob(s * 0.064, -0.051, -0.042, 0.084, 0.129, 0.138, coat, max ? 10 : 7);
    m.blob(s * 0.106, 0.078, -0.118, 0.032, 0.022, 0.066, 0x873f20, max ? 8 : 6);
    m.blob(s * 0.141, 0.055, -0.14, 0.006, 0.006, 0.006, 0xffedda, 5);
    m.cylinder([s * 0.083, -0.081, -0.515], [s * 0.065, -0.071, -0.576], 0.009, 0.006, 5, 0x331d17);
  }
  if (name === 'neck') {
    m.smooth(68);
    const locks = max ? 12 : 7;
    for (let i = 0; i < locks; i++) {
      const t = 0.17 + 0.79 * i / locks;
      const y = 0.726 * t, z = -0.311 * t;
      const drop = 0.108 + 0.042 * Math.sin(4 * i);
      spine(m, [[[0.017, y, z + 0.166], 0.063], [[0.123, y - 0.028, z + 0.121], 0.056],
        [[0.164, y - drop, z + 0.042], 0.011]], 0.47, i % 2 ? 0x612813 : 0x73371b, 6);
    }
  }
  if (name === 'tail') for (const s of sides) {
    spine(m, [[[0, -0.032, 0.074], 0.051], [[s * 0.044, -0.32, 0.29], 0.071],
      [[s * 0.047, -0.59, 0.348], 0.048], [[s * 0.071, -0.801, 0.423], 0.012]],
    0.71, 0x582714, max ? 9 : 6);
  }
  return m;
}

function aircraftBody(base: MeshData, max: boolean) {
  // Round the cowl in place, carrying the original trim with its panels.
  const m = new MeshData().append(base, ([x, y, z]) => {
    if (z > -1.65 || z < -2.95 || Math.abs(x) > 0.55) return [x, y, z];
    const flare = (-z - 1.65) / 1.3;
    return [x * (1 + 0.21 * flare), y + (y - 1.25) * 0.12 * flare, z];
  }).smooth(42);
  const paint = 0xf4f1ea, gasket = 0x425161, alloy = 0xb7bfc1;
  const n = max ? 12 : 8;
  for (const s of sides) {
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
    m.cylinder([s * 0.25, 1.599, -1.65], [s * 0.25, 2, -1.05], 0.017, 0.02, n, alloy);
    for (const [a, b] of [[-0.68, -0.02], [0.08, 0.5]]) {
      const at = (z: number, top: boolean): Vec3 => [s * (top ? 0.48 : 0.563), top ? 1.789 : 1.45, z];
      for (const top of [true, false]) m.cylinder(at(a, top), at(b, top), 0.015, 0.015, n, gasket);
      for (const z of [a, b]) m.cylinder(at(z, false), at(z, true), 0.014, 0.014, n, gasket);
    }
    for (const z of [-0.705, 0.004]) {
      m.cylinder([s * 0.566, 1.45, z], [s * 0.566, 1.202, z], 0.008, 0.008, 5, gasket);
      m.cylinder([s * 0.566, 1.202, z], [s * 0.523, 0.912, z], 0.008, 0.008, 5, gasket);
    }
    m.box(s * 0.522, 0.912, -0.35, 0.014, 0.014, 0.71, gasket);
    m.box(s * 0.571, 1.348, -0.127, 0.032, 0.036, 0.153, alloy);
    m.cylinder([s * 0.41, 0.685, 0.35], [s * 1.17, 0.207, 0.35], 0.073, 0.041, n, paint);
    if (max) {
      // Tie-down points and faired strut ends.
      for (const [x, y, z] of [[0.53, 0.92, -0.15], [2.52, 2.027, -0.61]]) {
        m.blob(s * x, y, z, 0.12, 0.073, 0.104, paint, 10);
      }
      m.cylinder([s * 2.57, 2.02, -0.62], [s * 2.57, 1.932, -0.62], 0.027, 0.02, 8, alloy);
      for (const z of [-0.605, -0.245]) m.box(s * 0.587, 1.26, z, 0.028, 0.048, 0.056, paint);
    }
  }
  m.cylinder([0, 1.601, -1.649], [0, 2, -1.05], 0.021, 0.024, n, paint);
  m.cylinder([0, 1.721, 1.19], [0, 2.1, 1.35], 0.029, 0.009, n, alloy);
  return m;
}

function aircraftWheel(max: boolean) {
  const m = new MeshData();
  const n = max ? 24 : 16;
  // Lathe the tyre shoulder, bead and inset wheel rim along the axle.
  const profile = [[-0.069, 0.068], [-0.071, 0.116], [-0.066, 0.163], [-0.046, 0.192],
    [-0.025, 0.2], [0.025, 0.2], [0.046, 0.192], [0.066, 0.163], [0.071, 0.116], [0.069, 0.068]];
  m.tube(profile.map(([x, r]) => Array.from({ length: n }, (_, i): Vec3 =>
    [x, r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)])),
  i => i <= 0 || i >= profile.length - 2 ? 0xc9ccca : 0x25272c);
  m.smooth(44);
  m.cylinder([-0.082, 0, 0], [0.082, 0, 0], 0.045, 0.045, n, 0x737e87);
  return m;
}

export function studyParts(subject: Subject, level: Level): Joint[] {
  const max = level === 'maximum';
  if (subject === 'plane') {
    const plane = vehicleModel(specs.plane);
    if (level === 'current') return assemble(plane);
    const prop = plane.propeller!;
    const spinner = barrel([
      [0.117, 0, 0.19, 0.19], [0.04, 0, 0.194, 0.194], [-0.08, 0, 0.17, 0.17],
      [-0.19, 0, 0.13, 0.13], [-0.269, 0, 0.076, 0.076], [-0.304, 0, 0.02, 0.02],
    ], max ? 24 : 16, 0xf4f1ea);
    return assemble({ ...plane, body: aircraftBody(plane.body, max), wheel: aircraftWheel(max),
      propeller: { ...prop, mesh: new MeshData().append(prop.mesh).append(spinner) } });
  }
  if (subject === 'chestnut') {
    return Object.entries(animalModel(subject).parts).map(([name, p]) => ({
      name, at: p.pivot, parent: p.parent, pitch: 0, mesh: level === 'current' ? p.mesh : horse(name, p.mesh, max),
    }));
  }
  const model = dinoModel(subject);
  const build = subject === 'rex' ? tyrannosaur : sauropod;
  return model.parts.map(({ name, pivot, parent, mesh }) => ({
    name, at: pivot, parent, pitch: 0, mesh: level === 'current' ? mesh : build(name, mesh, max, model.legs),
  }));
}
