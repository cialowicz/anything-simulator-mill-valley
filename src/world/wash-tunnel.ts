import { MeshData, turn, type Color } from './lowpoly';
import { pixelText, textWidth } from './pixel-font';
import { drapePolygon } from './drape';
import type { Terrain } from './map';
import { washLane, washLift, washPoint, type WashSite } from './wash-sites';

const navy = 0x123253, steel = 0x547083, white = 0xedfcff, aqua = 0x46f4e1;
export function washPavement(site: WashSite, terrain: Terrain) {
  const m = new MeshData();
  const paint = (points: number[][], color: Color, layer = 1) =>
    drapePolygon(m, terrain, washLift, points.map(([x, d]) => ({ ...washPoint(site, d, x), t: 0 })), color, color, [layer, layer]);
  function strip(x: number, d: number, w: number, l: number, color: Color, layer = 1) {
    paint([[x-w, d-l], [x+w, d-l], [x+w, d+l], [x-w, d+l]], color, layer);
  }
  strip(0, 0, 4, 18, 0x889697, 0);
  strip(0, 0, washLane.beltHalfWidth, 9.5, 0x364b5a);
  for (const sign of [-1, 1]) {
    strip(sign * 1.65, 0, 0.065, 17.8, white);
    strip(sign * 1.3, 0, 0.06, 9.5, 0xffce35, 2);
    for (let i = -9; i <= 9; i += 0.5) strip(sign * 0.82, i, 0.27, 0.085, steel, 2);
  }
  strip(0, washLane.stopLine, 1.6, 0.16, 0xffce35);
  for (const d of [-16, -13, 12, 15]) {
    strip(0, d - 0.35, 0.2, 0.65, white);
    paint([[-0.96, d + 0.3], [0.96, d + 0.3], [0, d + 1.2]], white);
  }
  return m;
}

/** The entrance faces local +z. The open sides give the chase camera a view between the arches. */
export function washTunnel(site: WashSite) {
  const m = new MeshData(), lit = new MeshData();
  const accent = site.name === 'Shineology' ? 0x008ea9 : 0x445ac7;
  for (const sign of [-1, 1]) {
    const x = sign * 2.85;
    m.box(x, 0.32, 0, 0.5, 1.12, 14, white);
    m.box(x, 0.88, 0, 0.54, 0.12, 14, accent);
    m.box(x, 3.86, 0, 0.58, 0.56, 14, navy);
    for (const z of [-6.75, -4, -1, 2, 4.5, 6.75]) {
      m.box(x, 2.23, z, 0.45, 2.8, 0.42, accent);
      lit.box(x - sign * 0.234, 2.26, z, 0.022, 2.54, 0.09, aqua);
      m.box(x, 1.44, z, 0.48, 0.1, 0.45, white);
    }
    for (const z of [6.65, -4]) {
      m.cylinder([sign * 2.49, 0.15, z], [sign * 2.49, 3.58, z], 0.075, 0.075, 8, steel);
      for (let i = 0; i < 5; i++) m.box(sign * 2.36, 0.48 + i * 0.6, z, 0.22, 0.13, 0.14, navy);
    }
    // A drying fan at each side of the exit, with a circular grille.
    m.cylinder([sign * 2.65, 1.96, -6.45], [sign * 2.22, 1.96, -6.45], 0.57, 0.49, 12, navy);
    for (let i = -3; i <= 3; i++) m.box(sign * 2.21, 1.96 + i * 0.12, -6.45, 0.045, 0.035, Math.sqrt(0.25 - (i * 0.12) ** 2) * 2, steel);
    m.box(sign * 1.94, 3.98, 0, 1.34, 0.26, 14, white);
    lit.box(sign * 1.65, 3.83, 0, 0.12, 0.045, 13.8, 0xb6faff);
    for (const z of [7.05, -6.45]) {
      m.box(sign * 2.83, 2.1, z, 0.52, 1.13, 0.19, navy);
      for (const y of [1.85, 2.36]) m.blob(sign * 2.83, y, z + 0.11, 0.2, 0.2, 0.06, 0x304356, 10);
    }
  }
  for (const z of [-6.7, -4, -1, 2, 4.5, 6.75]) {
    m.box(0, 3.74, z, 5.35, 0.29, 0.38, steel);
    lit.box(0, 3.58, z, 4.8, 0.035, 0.09, z < 0 ? aqua : 0xffa8de);
  }
  m.box(0, 4.19, 6.91, 6.6, 1.27, 0.46, accent);
  m.box(0, 4.2, 7.16, 6.36, 1.04, 0.1, navy);
  const name = site.name.toUpperCase();
  const sign = new MeshData();
  pixelText(sign, name, 0, 0, 0, Math.min(0.13, 5.17 / textWidth(name)), white, 0);
  lit.append(sign, ...turn('y', Math.PI, [0, 4.21, 7.225]));
  for (const side of [-1, 1]) {
    for (const [x, y, r] of [[2.82, 4.1, 0.22], [3.02, 4.43, 0.12], [2.71, 4.48, 0.075]]) {
      lit.blob(side * x, y, 7.24, r, r, r * 0.4, aqua, 9);
      lit.blob(side * x - r * 0.3, y + r * 0.4, 7.24 + r * 0.36, r * 0.23, r * 0.23, 0.025, white);
    }
    lit.box(0, 4.2 + side * 0.56, 7.17, 6.4, 0.045, 0.035, aqua);
  }
  return { shell: m, lit };
}

export function washBrush() {
  const m = new MeshData();
  m.cylinder([0, -1.48, 0], [0, 1.48, 0], 0.16, 0.16, 10, steel);
  const colors = [0x4522ae, 0xf542a0, 0xff87c3, white, 0x21cbd4, 0x224cad];
  for (let row = 0; row < 15; row++) {
    const y = (row - 7) * 0.174;
    for (let j = 0; j < 16; j++) {
      const strip = new MeshData();
      const radius = 0.72 + 0.065 * Math.cos(j * 5 + row);
      strip.box(0, 0, radius / 2, 0.22, 0.19, radius, colors[(row + Math.floor(j / 4)) % colors.length], [0.92, 1]);
      m.append(strip, ...turn('y', Math.PI * j / 8 + row * 0.1, [0, y, 0]));
    }
  }
  return m;
}
