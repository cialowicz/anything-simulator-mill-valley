// Low-poly sea life, facing -z and centered on the body: little fish, leopard sharks, bat
// rays, harbor seals and crabs.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { SeaKind } from '../../gameplay/sealife';

const fishColors: Color[] = [0xd9c35a, 0x8fb4c9, 0xe07b4a, 0xb7c7c9];

export function seaModel(kind: SeaKind, variant = 0, close = false): MeshData {
  const m = new MeshData();
  if (kind === 'fish') {
    const c = fishColors[variant % fishColors.length];
    m.blob(0, 0, 0, 0.06, 0.09, 0.18, { bottom: shade(c, 0.25), top: c }, 5);
    m.box(0, 0, 0.2, 0.01, 0.14, 0.1, shade(c, -0.15), [1, 0.3]);
    return m;
  }
  if (kind === 'shark') {
    // A leopard shark: slim, gray-brown with dark saddle spots.
    m.blob(0, 0, 0, 0.22, 0.2, 0.85, { bottom: 0xd8d2c2, top: 0x8a7e6a }, 7);
    // Inset a dark marking in each upward-facing facet. Its depth layer holds it
    // on the skin, even where the back slopes down toward the nose and tail.
    const p = m.positions, end = p.length;
    for (let i = 0; i < end; i += 9) {
      if (m.normals[i + 1] < 0.65) continue;
      const spot: Vec3[] = [];
      for (const j of [0, 3, 6]) {
        const inset = (k: number) => (p[i + j + k] * 2 + p[i + k] + p[i + k + 3] + p[i + k + 6]) / 5;
        spot.push([inset(0), inset(1), inset(2)]);
      }
      m.polygon(spot, 0x3a332a, 1);
    }
    m.cylinder([0, 0, 0.55], [0, 0, 1], 0.11, 0.045, 6, 0x7a6e5d);
    if (close) {
      // Swept dorsal and pectorals with a long upper lobe on the tail.
      m.cylinder([0, 0.15, -0.09], [0, 0.43, 0.075], 0.11, 0.009, 5, 0x6e6353);
      for (const s of [-1, 1]) {
        m.cylinder([0, 0, 0.96], [0, s > 0 ? 0.28 : -0.16, 1.17], 0.07, 0.009, 5, 0x746852);
        m.cylinder([s * 0.14, -0.065, -0.23], [s * 0.49, -0.125, 0.06], 0.09, 0.01, 5, 0x80705c);
        m.blob(s * 0.126, 0.035, -0.56, 0.029, 0.029, 0.039, 0x1a201d, 4);
      }
      return m;
    }
    m.box(0, 0.28, -0.1, 0.03, 0.3, 0.3, 0x6e6353, [1, 0.3]);
    m.box(0, 0.05, 1.0, 0.03, 0.45, 0.35, 0x7a6e5d, [1, 0.4]);
    for (const s of [-1, 1]) m.box(s * 0.32, -0.08, -0.2, 0.35, 0.03, 0.2, 0x7a6e5d, [0.4, 1]);
    return m;
  }
  if (kind === 'ray') {
    // A bat ray: a flat diamond with a whip tail.
    const top = 0x3e3a38,
      under = 0xe9e4da;
    // Both surfaces end at the same rim, including where the tail joins it.
    const rim: Vec3[] = close ? [
      [0, 0.03, -0.5], [-0.2, 0.03, -0.42], [-0.53, 0.014, -0.22], [-0.85, 0, 0.1],
      [-0.52, 0, 0.16], [-0.23, 0, 0.29], [0, 0, 0.35], [0.23, 0, 0.29],
      [0.52, 0, 0.16], [0.85, 0, 0.1], [0.53, 0.014, -0.22], [0.2, 0.03, -0.42],
    ] : [[0, 0.03, -0.5], [-0.85, 0, 0.1], [0, 0, 0.35], [0.85, 0, 0.1]];
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length];
      m.polygon([a, b, [0, 0.08, 0]], top);
      m.polygon([b, a, [0, -0.04, 0]], under);
    });
    if (close) for (const s of [-1, 1]) {
      m.blob(s * 0.115, 0.063, -0.275, 0.041, 0.028, 0.052, 0x1e1917, 4);
    }
    m.cylinder([0, 0, 0.35], [0, 0, 1.3], 0.025, 0.006, 4, top);
    return m;
  }
  if (kind === 'seal') {
    m.blob(0, 0, 0, 0.32, 0.3, 0.75, { bottom: 0xa8a49a, top: 0x6f6c66 }, 7);
    m.blob(0, 0.08, -0.75, 0.2, 0.19, 0.22, 0x75726b, 6);
    // Set the eyes into the sloped cheek, clear of the top of the muzzle.
    for (const s of [-1, 1]) {
      if (close) m.blob(s * 0.076, 0.153, -0.888, 0.034, 0.038, 0.05, 0x141414, 5);
      else m.box(s * 0.076, 0.15, -0.89, 0.04, 0.04, 0.056, 0x141414);
    }
    for (const s of [-1, 1]) m.box(s * 0.33, -0.12, -0.25, 0.28, 0.04, 0.16, 0x5f5c56, [0.5, 1]);
    if (close) {
      m.blob(0, 0.045, -0.925, 0.133, 0.088, 0.11, 0xbcb6a8, 5);
      m.blob(0, 0.09, -1.015, 0.049, 0.035, 0.03, 0x22201e, 4);
      for (const s of [-1, 1]) m.cylinder([s * 0.04, -0.01, 0.6], [s * 0.135, -0.025, 0.95], 0.087, 0.064, 5, 0x504e49);
    } else m.box(0, -0.02, 0.85, 0.42, 0.05, 0.22, 0x5f5c56, [1.4, 1]);
    return m;
  }
  // Crab: an orange shell, claws and legs.
  m.blob(0, 0.08, 0, 0.16, 0.07, 0.12, { bottom: 0xe7a46a, top: 0xc7542e }, 6);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) m.cylinder([s * 0.13, 0.06, -0.06 + k * 0.07], [s * 0.26, 0.0, -0.08 + k * 0.08], 0.015, 0.01, 4, 0xb84a28);
    m.blob(s * 0.12, 0.08, -0.16, 0.06, 0.04, 0.06, 0xc7542e, 4);
  }
  return m;
}
