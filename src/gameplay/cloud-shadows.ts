// Clouds and their shadows (specs/35-graphics.md#cloud-shadows): puffy clouds high over the
// map drift with the wind, and each throws a soft shadow onto the ground below it, away from
// the sun, which slides across the hills as they go. The shader takes the nearest few.
import type { Rgb, Sky } from './sky';

export const cloudRules = {
  count: 60,
  /** Clouds gather in groups of `perGroup`, within `spread` m of the group's middle, each `size` m across. */
  perGroup: 4,
  spread: 600,
  size: [250, 700] as [number, number],
  /** How much of the wind speed the clouds drift at (they're higher up, but it looks right). */
  windShare: 0.6,
  /** How dark a shadow makes direct sunlight at noon in fair weather (0–1). */
  shade: 0.3,
  /** How many shadows the shader looks at: the nearest to the camera. */
  nearest: 16,
  /** The sun's height (its direction's y) below which shadows stretch no longer. */
  lowSun: 0.25,
  /** Margin past the map that clouds cover, m. */
  margin: 1500,
};

export interface Cloud {
  x: number;
  y: number;
  z: number;
  size: number;
}

function hash(a: number, b: number, c: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Where the clouds are, before drifting: in groups over the map and past it, 1–1.5 km up. */
export function cloudLayout(b: Bounds): Cloud[] {
  const r = cloudRules,
    m = r.margin;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return Array.from({ length: r.count }, (_, k) => {
    const g = Math.floor(k / r.perGroup);
    // The group's middle, and this cloud somewhere within its spread.
    const gx = b.minX - m + hash(g, 1, 43) * (b.maxX - b.minX + 2 * m),
      gz = b.minZ - m + hash(g, 2, 43) * (b.maxZ - b.minZ + 2 * m);
    const a = hash(k, 5, 41) * 2 * Math.PI,
      d = Math.sqrt(hash(k, 6, 41)) * r.spread;
    return {
      x: clamp(gx + Math.cos(a) * d, b.minX - m, b.maxX + m),
      z: clamp(gz + Math.sin(a) * d, b.minZ - m, b.maxZ + m),
      y: 1050 + hash(k, 3, 41) * 450,
      size: r.size[0] + hash(k, 4, 41) * (r.size[1] - r.size[0]),
    };
  });
}

/**
 * The clouds' color now, multiplying their white (they're unlit): lit by the sun by day (warm
 * as it sets), and at night a little paler than the sky, as moonlit clouds are, so they never
 * show as dark holes in it.
 */
export function cloudTint(sky: Pick<Sky, 'sunColor' | 'ambient' | 'horizon' | 'daylight'>): Rgb {
  const k = Math.max(0, Math.min(1, sky.daylight));
  return [0, 1, 2].map((i) => {
    const day = Math.min(1, 0.72 * sky.sunColor[i] + 0.45 * sky.ambient[i] + 0.12);
    const night = Math.min(1, sky.horizon[i] * 1.6 + 0.05);
    return night + (day - night) * k;
  }) as Rgb;
}

/** How far the clouds have drifted with the wind, wrapping once they've crossed the map. */
export class CloudDrift {
  x = 0;
  z = 0;
  private readonly spanX: number;
  private readonly spanZ: number;

  constructor(b: Bounds) {
    this.spanX = b.maxX - b.minX + 2 * cloudRules.margin;
    this.spanZ = b.maxZ - b.minZ + 2 * cloudRules.margin;
  }

  /** `wind` m/s blowing toward `direction` (radians from +x toward +z). */
  step(dt: number, wind: number, direction: number) {
    const v = wind * cloudRules.windShare * dt;
    const wrap = (p: number, span: number) => (p > span ? p - span : p < -span ? p + span : p);
    this.x = wrap(this.x + Math.cos(direction) * v, this.spanX);
    this.z = wrap(this.z + Math.sin(direction) * v, this.spanZ);
  }
}

/**
 * The shadows of the `n` clouds nearest `eye`, four numbers each: center x and z on the ground,
 * and half-widths along x and z. `sun` points toward the sun.
 */
export function cloudShadows(clouds: readonly Cloud[], drift: { x: number; z: number }, sun: { x: number; y: number; z: number }, eye: { x: number; z: number }, n: number) {
  const up = Math.max(cloudRules.lowSun, sun.y);
  const shadows = clouds.map((c) => {
    const x = c.x + drift.x - (sun.x / up) * c.y,
      z = c.z + drift.z - (sun.z / up) * c.y;
    return { x, z, rx: c.size * 1.2, rz: c.size * 0.75, d: Math.hypot(x - eye.x, z - eye.z) };
  });
  shadows.sort((a, b) => a.d - b.d);
  const out: number[] = [];
  for (const s of shadows.slice(0, n)) out.push(s.x, s.z, s.rx, s.rz);
  return out;
}

/** How dark the shadows are now: only by day, and not under a storm's overcast. */
export function cloudShade(sky: Pick<Sky, 'sunIntensity'>, rain: number) {
  const day = Math.max(0, Math.min(1, sky.sunIntensity));
  return cloudRules.shade * day * Math.max(0, 1 - rain * 1.5);
}
