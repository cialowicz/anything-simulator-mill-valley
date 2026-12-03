// Winter's gear racks (specs/48-seasons.md): a wooden rack with a sign, holding pairs of skates,
// snowshoes or skis, and the gear itself.
import { MeshData } from '../lowpoly';
import type { Point, Terrain } from '../map';
import { densify, ribbon } from '../road-mesh';
import type { GearKind } from '../../gameplay/winter-gear';
import { bulbGlow } from '../holiday-lights';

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

/** Each of `spiralLights`' bulbs' glow, in the same places and colors (drawn additively). */
export function spiralGlow(from: number, to: number, radius: number, turns: number, colors: readonly number[], glow = 0.5): MeshData {
  const m = new MeshData();
  const count = Math.round(turns * 28);
  for (let k = 0; k < count; k++) {
    const t = k / count;
    const y = from + (to - from) * t;
    const r = radius * (1 - t) + 0.15 + 0.05;
    const a = t * turns * Math.PI * 2;
    // Upright along the string's way round the tree, so it faces out.
    bulbGlow(m, Math.cos(a) * r, y, Math.sin(a) * r, glow, colors[k % colors.length], -Math.sin(a), Math.cos(a), true, 0.8);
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

/** Gear worn on the feet and in the hands (specs/48-seasons.md#skiing), scaled to a body `height` m tall. */
const wornScale = (height: number) => height / 1.75;

/** A ski, 1.7 m long for a 1.75 m body, its tip turned up, centered on the boot; forward is −z. */
export function skiModel(height: number, paint: number): MeshData {
  const s = wornScale(height);
  const m = new MeshData();
  const L = 1.7 * s,
    w = 0.11 * s,
    t = 0.03;
  m.box(0, t / 2, 0.06 * s, w, t, L - 0.16 * s, paint);
  // The tip, rising ahead, and a short raised tail.
  m.box(0, t / 2 + 0.03 * s, 0.06 * s - L / 2 + 0.02 * s, w * 0.95, t, 0.16 * s, paint, [1, 0.8]);
  m.box(0, t / 2 + 0.008, 0.06 * s + L / 2 - 0.12 * s, w, t, 0.1 * s, shadeOf(paint));
  // The binding round the boot.
  m.box(0, t + 0.02 * s, 0, w * 1.05, 0.04 * s, 0.3 * s, 0x2a2d31);
  return m;
}

/**
 * Gear set down on the ground with G (specs/48-seasons.md#skiing), for a 1.75 m body, forward −z:
 * a pair of skis side by side with the poles across them, or a pair of skates or snowshoes.
 */
export function gearDownModel(kind: GearKind): MeshData {
  const m = new MeshData();
  for (const x of [-0.12, 0.12]) {
    const one = kind === 'skis' ? skiModel(1.75, 0xc8362e) : kind === 'skates' ? skateModel(1.75) : snowshoeModel(1.75);
    const y = kind === 'skates' ? 0.03 : 0;
    m.append(one, ([px, py, pz]) => [px + x, py + y, pz]);
  }
  if (kind === 'skis')
    for (const z of [-0.25, 0.25]) m.cylinder([-0.6, 0.09, z], [0.6, 0.09, z + 0.08], 0.011, 0.009, 5, 0xb9bec6);
  return m;
}

/** A ski pole hanging from the hand (the grip at the origin), its basket near the bottom. */
export function skiPoleModel(height: number): MeshData {
  const s = wornScale(height);
  const m = new MeshData();
  const L = 1.2 * s;
  m.box(0, 0.02, 0, 0.04 * s, 0.14 * s, 0.04 * s, 0x1d1f22);
  m.cylinder([0, -0.05 * s, 0], [0, -L, 0], 0.011, 0.008, 5, 0xb9bec6);
  m.cylinder([0, -L + 0.1 * s, 0], [0, -L + 0.11 * s, 0], 0.05 * s, 0.05 * s, 6, 0x1d1f22);
  return m;
}

/** A skate's boot over the shoe and its blade below the sole; the sole is at y = 0. */
export function skateModel(height: number): MeshData {
  const s = wornScale(height);
  const m = new MeshData();
  m.box(0, 0.07 * s, -0.035 * s, 0.11 * s, 0.13 * s, 0.27 * s, 0xf2f0ea);
  m.box(0, 0.15 * s, -0.005 * s, 0.115 * s, 0.05 * s, 0.13 * s, 0xe4e1d8);
  m.box(0, -0.025 * s, -0.04 * s, 0.012, 0.05 * s, 0.31 * s, 0xc8ccd2);
  return m;
}

/** A snowshoe under the shoe: a wide rounded frame with a dark deck and a binding; the sole is at y = 0. */
export function snowshoeModel(height: number): MeshData {
  const s = wornScale(height);
  const m = new MeshData();
  m.box(0, 0.008, -0.02 * s, 0.24 * s, 0.016, 0.56 * s, 0x30343a, [0.7, 1]);
  m.box(0, 0.017, -0.02 * s, 0.26 * s, 0.012, 0.04, 0xb9bec6);
  m.box(0, 0.017, -0.28 * s, 0.17 * s, 0.012, 0.03, 0xb9bec6);
  m.box(0, 0.035 * s, -0.04 * s, 0.13 * s, 0.03 * s, 0.12 * s, 0x1d1f22);
  return m;
}

const shadeOf = (c: number) => {
  const r = ((c >> 16) & 255) * 0.7,
    g = ((c >> 8) & 255) * 0.7,
    b = (c & 255) * 0.7;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
};

/**
 * Winter tires as drawn on a wheel `radius` m with a tread `width` m wide (the axle along x, as
 * `wheelMesh` has it): snow tires' chunky blocks round the tread, or chains: cross links over the
 * tread joined by a chain down each side (specs/48-seasons.md#snow-tires-and-chains).
 */
export function tireDressModel(kind: 'snow' | 'chains', radius: number, width: number): MeshData {
  const m = new MeshData();
  const w = width / 2;
  if (kind === 'snow') {
    const n = 16;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      const x = (k % 2 ? 1 : -1) * w * 0.3;
      m.box(x, Math.sin(a) * (radius + 0.008), Math.cos(a) * (radius + 0.008), w * 0.75, 0.035, 0.05, 0x1a1b1d);
    }
    return m;
  }
  const steel = 0xb9bec6;
  const n = 10;
  const at = (a: number, r: number, x: number): [number, number, number] => [x, Math.sin(a) * r, Math.cos(a) * r];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2,
      b = ((k + 1) / n) * Math.PI * 2;
    // Across the tread, and along each side to the next.
    m.cylinder(at(a, radius + 0.012, -w * 1.02), at(a, radius + 0.012, w * 1.02), 0.012, 0.012, 4, steel);
    for (const x of [-w * 1.02, w * 1.02]) m.cylinder(at(a, radius * 0.9, x), at(b, radius * 0.9, x), 0.01, 0.01, 4, steel);
  }
  return m;
}

/** The groove (m): its width, two ski tracks in it this far either side of its middle, and how high it's draped. */
export const grooveRules = { width: 1.6, track: 0.22, trackWidth: 0.14, raise: 0.05 };

/** A run's groove: a packed, faintly blue-grey strip shading the snow, darker at its walls, with two ski tracks down it. */
export function grooveMesh(points: readonly Point[], terrain: Terrain) {
  const g = grooveRules;
  const mesh = new MeshData();
  if (points.length < 2) return mesh;
  const line = densify([...points], 2);
  const height = (x: number, z: number) => terrain.heightAt(x, z) + g.raise;
  // Darkening decals (white leaves the snow be): the groove, then the tracks a shade deeper.
  ribbon(mesh, line, g.width, height, 0xdfe5ee, 0, { terrain, raise: g.raise }, [6, 7]);
  for (const side of [-1, 1]) ribbon(mesh, line, g.trackWidth, height, 0xc4ccd8, side * g.track, { terrain, raise: g.raise }, [8, 9]);
  return mesh;
}

/**
 * A paper cup of cocoa (specs/48-seasons.md#people-around-them), held at its side: white with a
 * red sleeve and a brown lid. Its origin is the grip, the cup just in from the palm.
 */
export function cupModel(): MeshData {
  const m = new MeshData();
  const x = -0.035,
    z = -0.015;
  m.cylinder([x, -0.055, z], [x, 0.05, z], 0.032, 0.04, 8, 0xf4f1ea);
  m.cylinder([x, -0.02, z], [x, 0.025, z], 0.038, 0.041, 8, 0xc8362e);
  m.cylinder([x, 0.05, z], [x, 0.062, z], 0.042, 0.038, 8, 0x5a3a28);
  return m;
}

/**
 * A carol book held open (specs/48-seasons.md#people-around-them): red covers and white pages,
 * open toward the reader (+z), about 30 cm across. Its origin is the spine's middle.
 */
export function songbookModel(): MeshData {
  const m = new MeshData();
  // Opened flat: the covers behind, the pages on them, the spine down the middle.
  m.box(0, 0, 0, 0.31, 0.22, 0.008, 0x9e1f1f);
  for (const s of [-1, 1]) m.box(s * 0.075, 0, 0.008, 0.142, 0.205, 0.01, 0xf2efe4);
  m.box(0, 0, 0.006, 0.012, 0.22, 0.016, 0x7a1616);
  return m;
}
