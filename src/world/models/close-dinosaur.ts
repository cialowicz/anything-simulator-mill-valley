import { MeshData } from '../lowpoly';
import { barrel, limb } from './close-curves';
import { spine, type DinoModel, type DinoLeg } from './dino-parts';

const sides = [-1, 1];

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

export function closeDinosaur(base: DinoModel, max = false): DinoModel {
  if (base.species !== 'rex' && base.species !== 'brachio') return base;
  const build = base.species === 'rex' ? tyrannosaur : sauropod;
  const parts = base.parts.map(p => ({ ...p, mesh: build(p.name, p.mesh, max, base.legs) }));
  return { ...base, parts };
}
