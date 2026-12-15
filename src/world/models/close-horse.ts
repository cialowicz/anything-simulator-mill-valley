import { MeshData, shade } from '../lowpoly';
import { limb, barrel } from './close-curves';
import { spine } from './dino-parts';

const sides = [-1, 1];

export function closeHorsePart(name: string, mesh: MeshData, max: boolean, hair: number, hide: number, socks: boolean) {
  const n = max ? 12 : 9;
  // The gallery study used the chestnut coat. Keep the same highlights and
  // shift the rest of the palette with the animal's own coat and mane.
  const chestnut = hide === 0x8e4a25;
  const coat = chestnut ? { bottom: 0x79391e, top: 0xa65a2b } : { bottom: shade(hide, -0.17), top: shade(hide, 0.09) };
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
    ], n, chestnut ? { bottom: 0x522918, top: 0x87411f } : { bottom: shade(hide, -0.36), top: hide });
    if (socks) for (let i = 0; i < m.vertexCount; i++) {
      if (m.positions[3 * i + 1] > y + 0.24) continue;
      m.colors[4 * i] = 244;
      m.colors[4 * i + 1] = 241;
      m.colors[4 * i + 2] = 234;
    }
    return m.append(limb([
      [y + 0.094, -0.018, 0.058, 0.068], [y + 0.062, -0.024, 0.073, 0.084],
      [y + 0.016, -0.038, 0.085, 0.11], [y, -0.038, 0.084, 0.106],
    ], n, { bottom: 0x201c19, top: 0x524137 }));
  }
  const m = new MeshData().append(mesh);
  if (name === 'head') for (const s of sides) {
    // Append after the moving ear spans. Keep the grazing point at the nose.
    m.blob(s * 0.064, -0.051, -0.042, 0.084, 0.129, 0.138, coat, max ? 10 : 7);
    m.blob(s * 0.106, 0.078, -0.118, 0.032, 0.022, 0.066, chestnut ? 0x873f20 : shade(hide, -0.08), max ? 8 : 6);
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
        [[0.164, y - drop, z + 0.042], 0.011]], 0.47, chestnut ? (i % 2 ? 0x612813 : 0x73371b) : shade(hair, i % 2 ? -0.14 : 0.05), 6);
    }
  }
  if (name === 'tail') for (const s of sides) {
    spine(m, [[[0, -0.032, 0.074], 0.051], [[s * 0.044, -0.32, 0.29], 0.071],
      [[s * 0.047, -0.59, 0.348], 0.048], [[s * 0.071, -0.801, 0.423], 0.012]],
    0.71, chestnut ? 0x582714 : shade(hair, -0.17), max ? 9 : 6);
  }
  return m;
}
