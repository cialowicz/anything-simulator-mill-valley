// Winter's gear racks (specs/48-seasons.md): a wooden rack with a sign, holding pairs of skates,
// snowshoes or skis, and the gear itself.
import { MeshData } from '../lowpoly';
import type { GearKind } from '../../gameplay/winter-gear';

const wood = 0x8a5a36;
const darkWood = 0x5e3c23;

/** A wooden rack about 2 m wide with a crossbar and a sign, and `kind` hanging or leaning on it. */
export function gearRackModel(kind: GearKind): MeshData {
  const m = new MeshData();
  for (const x of [-0.95, 0.95]) {
    m.box(x, 0.65, 0, 0.1, 1.3, 0.1, wood);
    m.box(x, 0.03, 0, 0.14, 0.06, 0.6, darkWood);
  }
  m.box(0, 1.25, 0, 2.0, 0.09, 0.09, wood);
  m.box(0, 0.35, -0.12, 2.0, 0.07, 0.07, wood);
  // The sign: winter blue with a white band.
  m.box(0, 1.5, 0, 0.9, 0.3, 0.04, 0x2e5c8a);
  m.box(0, 1.5, -0.025, 0.9, 0.06, 0.01, 0xf4f1ea);
  for (let i = 0; i < 4; i++) {
    const x = -0.7 + i * 0.47;
    if (kind === 'skates') {
      // A pair hanging by their laces: white boots on silver blades.
      for (const dx of [-0.07, 0.07]) {
        m.box(x + dx, 0.95, 0.06, 0.09, 0.18, 0.24, 0xf2f0ea);
        m.box(x + dx, 0.84, 0.06, 0.02, 0.03, 0.3, 0xc8ccd2);
      }
    } else if (kind === 'snowshoes') {
      // Leaning against the rack: wide aluminum frames with dark decks.
      for (const dx of [-0.09, 0.09]) m.box(x + dx, 0.6, -0.22, 0.2, 0.62, 0.04, 0x30343a);
    } else {
      // Skis standing on their tails, tips up, in bright colors.
      const paint = [0xc8362e, 0x2d6fb8, 0xe0a82a, 0x2f8f4e][i];
      for (const dx of [-0.05, 0.05]) m.box(x + dx, 0.85, -0.18, 0.07, 1.7, 0.03, paint);
    }
  }
  return m;
}

/** A decorated fir `height` m tall (specs/48-seasons.md#the-trees): tiers of green, a trunk, and a pot of snow round its foot. */
export function firModel(height: number): MeshData {
  const m = new MeshData();
  const trunk = height * 0.1;
  m.cylinder([0, 0, 0], [0, trunk + 0.3, 0], height * 0.035, height * 0.03, 8, 0x5b3a22);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const y0 = trunk + (i * (height - trunk)) / (tiers + 0.6);
    const y1 = y0 + ((height - trunk) / (tiers + 0.6)) * 1.7;
    const r = height * 0.3 * (1 - i / (tiers + 0.5));
    m.cylinder([0, y0, 0], [0, Math.min(y1, height - 0.4), 0], r, 0.02, 10, i % 2 ? 0x1f5a2e : 0x24693a);
  }
  return m;
}

/** Strings of colored bulbs spiraling up a fir from `from` to `to` m, round a cone `radius` m at its foot. */
export function spiralLights(from: number, to: number, radius: number, turns: number, colors: readonly number[], bulb = 0.16): MeshData {
  const m = new MeshData();
  const count = Math.round(turns * 28);
  for (let k = 0; k < count; k++) {
    const t = k / count;
    const y = from + (to - from) * t;
    const r = radius * (1 - t) + 0.15;
    const a = t * turns * Math.PI * 2;
    m.box(Math.cos(a) * r, y, Math.sin(a) * r, bulb, bulb, bulb, colors[k % colors.length]);
  }
  return m;
}

/** A gold star for a tree's top: two crossed pointed plates. */
export function starModel(size: number): MeshData {
  const m = new MeshData();
  m.box(0, 0, 0, size, size * 0.35, size * 0.12, 0xffd34d, [0.2, 1]);
  m.box(0, 0, 0, size * 0.35, size, size * 0.12, 0xffd34d, [1, 0.2]);
  m.box(0, 0, 0, size * 0.12, size * 0.6, size * 0.6, 0xffe680);
  return m;
}

/** A slalom flag on its pole, 1.8 m high. */
export function gateFlagModel(color: number): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 1.8, 0], 0.03, 0.025, 5, 0x2a2d31);
  m.box(0.22, 1.55, 0, 0.42, 0.42, 0.02, color);
  return m;
}
