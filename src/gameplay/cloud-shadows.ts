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
  /**
   * The clouds that come in as the cover thickens (specs/35-graphics.md#cloud-cover), each at
   * its own cover between `appear`: more puffy ones in groups, then broad flat ones on a jittered
   * grid over the map, closing the gaps.
   */
  scattered: { count: 120, perGroup: 4, spread: 900, size: [500, 1100] as [number, number], appear: [0.15, 0.5] as [number, number] },
  deck: { count: 170, size: [1300, 1900] as [number, number], height: [1000, 1250] as [number, number], appear: [0.5, 0.95] as [number, number] },
};

export interface Cloud {
  x: number;
  y: number;
  z: number;
  size: number;
  /** The cover (0–1) from which it shows: 0 for fair weather's, always there. */
  appear: number;
  /** One of the broad, flat clouds of a thick sky. */
  flat?: boolean;
}

function hash(a: number, b: number, c: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** A rising lobe to one side of the base. Keep the mass over its existing shadow. */
export function cloudProfile(index: number, flat: boolean) {
  return {
    rise: flat ? 0.12 + 0.06 * hash(index, 2, 73) : 0.24 + 0.18 * hash(index, 2, 73),
    offset: 0.42 * (hash(index, 3, 73) - 0.5),
  };
}

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/**
 * Where the clouds are, before drifting: fair weather's 60 in groups over the map and past it,
 * 1–1.5 km up, then those that come in as the cover thickens.
 */
export function cloudLayout(b: Bounds): Cloud[] {
  const r = cloudRules,
    m = r.margin;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const fair = Array.from({ length: r.count }, (_, k): Cloud => {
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
      appear: 0,
    };
  });
  const sc = r.scattered;
  const scattered = Array.from({ length: sc.count }, (_, k): Cloud => {
    const g = Math.floor(k / sc.perGroup);
    const gx = b.minX - m + hash(g, 1, 47) * (b.maxX - b.minX + 2 * m),
      gz = b.minZ - m + hash(g, 2, 47) * (b.maxZ - b.minZ + 2 * m);
    const a = hash(k, 5, 47) * 2 * Math.PI,
      d = Math.sqrt(hash(k, 6, 47)) * sc.spread;
    return {
      x: clamp(gx + Math.cos(a) * d, b.minX - m, b.maxX + m),
      z: clamp(gz + Math.sin(a) * d, b.minZ - m, b.maxZ + m),
      y: 1050 + hash(k, 3, 47) * 450,
      size: sc.size[0] + hash(k, 4, 47) * (sc.size[1] - sc.size[0]),
      appear: sc.appear[0] + hash(k, 7, 47) * (sc.appear[1] - sc.appear[0]),
    };
  });
  // The deck's grid: as near square cells as fit `count` over the map and its margin.
  const dk = r.deck;
  const w = b.maxX - b.minX + 2 * m,
    h = b.maxZ - b.minZ + 2 * m;
  const cols = Math.max(1, Math.round(Math.sqrt((dk.count * w) / h)));
  const rows = Math.ceil(dk.count / cols);
  const deck = Array.from({ length: dk.count }, (_, k): Cloud => {
    const i = k % cols,
      j = Math.floor(k / cols);
    return {
      x: b.minX - m + ((i + 0.2 + 0.6 * hash(k, 1, 53)) * w) / cols,
      z: b.minZ - m + ((j + 0.2 + 0.6 * hash(k, 2, 53)) * h) / rows,
      y: dk.height[0] + hash(k, 3, 53) * (dk.height[1] - dk.height[0]),
      size: dk.size[0] + hash(k, 4, 53) * (dk.size[1] - dk.size[0]),
      appear: dk.appear[0] + hash(k, 7, 53) * (dk.appear[1] - dk.appear[0]),
      flat: true,
    };
  });
  return [...fair, ...scattered, ...deck];
}

/** The clouds that show at `cover` (0–1). */
export function cloudsShowing<T extends Pick<Cloud, 'appear'>>(clouds: readonly T[], cover: number): T[] {
  return clouds.filter((c) => c.appear <= cover);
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
export function cloudShadows(
  clouds: readonly Pick<Cloud, 'x' | 'y' | 'z' | 'size'>[],
  drift: { x: number; z: number },
  sun: { x: number; y: number; z: number },
  eye: { x: number; z: number },
  n: number,
  out: number[] = [],
  distances: number[] = [],
) {
  const up = Math.max(cloudRules.lowSun, sun.y);
  const sx = sun.x / up, sz = sun.z / up;
  // Keep just the shader's small sorted prefix. Comparing squared distances
  // and inserting after equal entries preserves the layout's tie order.
  let count = 0;
  for (const c of clouds) {
    const x = c.x + drift.x - sx * c.y, z = c.z + drift.z - sz * c.y;
    const d = (x - eye.x) ** 2 + (z - eye.z) ** 2;
    if (count === n && (!n || d >= distances[n - 1])) continue;
    let i = Math.min(count, n - 1);
    while (i > 0 && d < distances[i - 1]) {
      distances[i] = distances[i - 1];
      for (let j = 0; j < 4; j++) out[4 * i + j] = out[4 * i + j - 4];
      i--;
    }
    distances[i] = d;
    out[4 * i] = x;
    out[4 * i + 1] = z;
    out[4 * i + 2] = c.size * 1.2;
    out[4 * i + 3] = c.size * 0.75;
    if (count < n) count++;
  }
  out.length = 4 * count;
  return out;
}

/** How dark the shadows are now: only by day, and not under a storm's overcast. */
export function cloudShade(sky: Pick<Sky, 'sunIntensity'>, rain: number) {
  const day = Math.max(0, Math.min(1, sky.sunIntensity));
  return cloudRules.shade * day * Math.max(0, 1 - rain * 1.5);
}
