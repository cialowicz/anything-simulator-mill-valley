// The textures the still scenery wears on Medium, High and Ultra (specs/35-graphics.md#surface-detail):
// painted in code, no image files, and which one goes where. Each is a multiplier on a surface's
// painted color, averaging 1, so paint keeps its color from afar. The shader's side is in
// `surface-detail.ts`, from the same numbers.

/** The textures, in their order in the sheet. */
export const textureNames = ['grass', 'sand', 'asphalt', 'concrete', 'siding', 'stucco', 'shingle', 'gravel', 'leaf', 'needle', 'bark', 'plank', 'rock'] as const;
export type SurfaceTexture = (typeof textureNames)[number];
/** Texels across each. */
export const textureSize = 256;

/** How each is laid: meters a tile covers, how strongly it shows (0–1), and its rows of boards or shingles. */
export const surfaceTextures: Record<SurfaceTexture, { meters: number; strength: number; rows: number }> = {
  grass: { meters: 2.2, strength: 0.8, rows: 1 },
  sand: { meters: 2.2, strength: 0.8, rows: 1 },
  asphalt: { meters: 3, strength: 1, rows: 1 },
  concrete: { meters: 3, strength: 1, rows: 1 },
  siding: { meters: 1.6, strength: 0.9, rows: 8 },
  stucco: { meters: 3, strength: 0.9, rows: 1 },
  shingle: { meters: 2.64, strength: 1, rows: 8 },
  gravel: { meters: 2, strength: 0.9, rows: 1 },
  leaf: { meters: 2.4, strength: 0.9, rows: 1 },
  needle: { meters: 2, strength: 0.9, rows: 1 },
  bark: { meters: 1.4, strength: 1, rows: 1 },
  plank: { meters: 1.2, strength: 0.9, rows: 8 },
  rock: { meters: 3, strength: 0.9, rows: 1 },
};

/** Where one texture gives way to another, by color as painted (channels 0–1). */
export const textureRules = {
  /** Ground that isn't green is grass over this saturation (golden hills), sand under it; the edge wanders by `ragged` over `raggedCell` m. */
  grassFrom: 0.355,
  ragged: 0.05,
  raggedCell: 0.7,
  /** Blue-gray ground less colorful than this is the bay's floor: sand. */
  floor: 0.4,
  /** Paving under this saturation is asphalt, or concrete from this brightness. */
  gray: 0.18,
  pale: 0.62,
  /** Faces of a road's mesh that lean more than this (|normal y|) stand: railings and piers. */
  standing: 0.5,
  /** Brown wood: its saturation, its brightest, and how far green lies from blue up to red. */
  wood: { from: 0.2, to: 0.7, bright: 0.8, low: 0.3, high: 0.75 },
  /** Bare concrete and stone: warm grays under this saturation, between these brightnesses. */
  stone: { gray: 0.16, from: 0.4, to: 0.8 },
  /** Leaves are greener than they are red by this much; the rest of a tree is bark. */
  leafy: 1.025,
  /** Building faces, by |normal y|: walls under `wall`, pitched roofs over `roof`, flat ones over `flat`. */
  wall: 0.2,
  roof: 0.3,
  flat: 0.97,
  /** Flat faces brighter than this are trim, such as windowsills, not roofs. */
  sill: 0.8,
};

type Rgb = [number, number, number];
type V3 = [number, number, number];
const spread = ([r, g, b]: Rgb) => {
  const hi = Math.max(r, g, b);
  return hi > 0 ? (hi - Math.min(r, g, b)) / hi : 0;
};

/** The terrain's texture where it's painted `c`. */
export function groundTexture(c: Rgb): SurfaceTexture {
  if (c[2] > c[0] && spread(c) < textureRules.floor) return 'sand';
  return c[1] >= c[0] || spread(c) > textureRules.grassFrom ? 'grass' : 'sand';
}

/** Planks on browns, concrete on warm grays, nothing on the rest (paint, metal, glass 128 layers up). */
export function propTexture(c: Rgb, layer: number): SurfaceTexture | null {
  const { wood, stone } = textureRules;
  const [r, g, b] = c;
  const sat = spread(c),
    hi = Math.max(r, g, b);
  if (layer >= 128 || !(r >= g && g >= b)) return null;
  const hue = (g - b) / Math.max(1e-4, r - b);
  if (sat >= wood.from && sat <= wood.to && hi < wood.bright && hue > wood.low && hue < wood.high) return 'plank';
  return sat < stone.gray && hi > stone.from && hi < stone.to ? 'concrete' : null;
}

/** The roads' texture where painted `c` at depth `layer`, on a face whose normal's height is `ny`. */
export function roadTexture(c: Rgb, layer: number, ny: number): SurfaceTexture | null {
  if (layer >= 13) return null;
  if (Math.abs(ny) < textureRules.standing) return propTexture(c, layer);
  if (spread(c) < textureRules.gray) return Math.max(...c) > textureRules.pale ? 'concrete' : 'asphalt';
  if (c[2] > c[0]) return null;
  return c[1] > c[0] ? 'grass' : 'sand';
}

/** A building's texture where it's painted `c`, on a face whose normal's height is `ny`, at depth `layer`: only the wall and roof themselves (layer 0). */
export function buildingTexture(walls: 'siding' | 'stucco', ny: number, layer: number, c: Rgb): SurfaceTexture | null {
  if (layer > 0) return null;
  if (Math.abs(ny) < textureRules.wall) return walls;
  if (ny > textureRules.flat) return Math.max(...c) < textureRules.sill ? 'gravel' : null;
  return ny > textureRules.roof ? 'shingle' : null;
}

/** A tree's texture where it's painted `c`. */
export const treeTexture = (c: Rgb, redwood: boolean): SurfaceTexture => (c[1] > c[0] * textureRules.leafy ? (redwood ? 'needle' : 'leaf') : 'bark');

/** The horizontal direction along a face with normal `n` (x, z). */
function across(n: V3): [number, number] {
  const l = Math.hypot(n[0], n[2]);
  return l > 1e-6 ? [-n[2] / l, n[0] / l] : [1, 0];
}
/** Where in its texture a spot on a wall lies: along the wall, and down it. */
export function wallUV(p: V3, n: V3, texture: SurfaceTexture): [number, number] {
  const [ax, az] = across(n),
    m = surfaceTextures[texture].meters;
  return [(p[0] * ax + p[2] * az) / m, -p[1] / m];
}
/** Where in the shingles a spot on a pitched roof lies: across it, and down its slope. */
export function roofUV(p: V3, n: V3): [number, number] {
  const [ax, az] = across(n),
    m = surfaceTextures.shingle.meters;
  return [(p[0] * ax + p[2] * az) / m, -p[1] / Math.max(1e-3, Math.hypot(n[0], n[2])) / m];
}

// ——— Painting them ———

const N = textureSize;
type Px = Float32Array;
type Random = () => number;

function random(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise, 0–1, `cx` × `cy` cells to the tile, wrapping at its edges. */
function tilingNoise(r: Random, cx: number, cy = cx) {
  const g = Float32Array.from({ length: cx * cy }, r);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const wrap = (i: number, c: number) => ((i % c) + c) % c;
  return (x: number, y: number) => {
    const u = (x / N) * cx,
      v = (y / N) * cy;
    const i = Math.floor(u),
      j = Math.floor(v);
    const a = smooth(u - i),
      b = smooth(v - j);
    const i0 = wrap(i, cx),
      i1 = wrap(i + 1, cx),
      j0 = wrap(j, cy) * cx,
      j1 = wrap(j + 1, cy) * cx;
    return (g[j0 + i0] * (1 - a) + g[j0 + i1] * a) * (1 - b) + (g[j1 + i0] * (1 - a) + g[j1 + i1] * a) * b;
  };
}

/** Blends a color over one texel, wrapping at the edges. */
function dab(p: Px, x: number, y: number, r: number, g: number, b: number, a = 1) {
  const i = ((Math.floor(y) & (N - 1)) * N + (Math.floor(x) & (N - 1))) * 3;
  p[i] += (r - p[i]) * a;
  p[i + 1] += (g - p[i + 1]) * a;
  p[i + 2] += (b - p[i + 2]) * a;
}

/** Every texel from a shade, tinted warmer (+) or cooler (−). */
function shaded(shade: (x: number, y: number) => number, tint: (x: number, y: number) => number = () => 0): Px {
  const p = new Float32Array(N * N * 3);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const s = shade(x, y),
        t = tint(x, y),
        i = (y * N + x) * 3;
      p[i] = s * (1 + t);
      p[i + 1] = s;
      p[i + 2] = s * (1 - t);
    }
  return p;
}

function grass() {
  const r = random(1),
    p = new Float32Array(N * N * 3).fill(0.62),
    n = tilingNoise(r, 6);
  for (let i = 0; i < 5200; i++) {
    const x = r() * N,
      y = r() * N,
      h = 7 + r() * 15,
      lean = (r() - 0.5) * 0.7,
      l = 0.62 + 0.75 * r(),
      warm = r() < 0.16 ? 0.26 : 0;
    for (let t = 0; t < h; t++) {
      const b = l * (0.6 + (0.55 * t) / h);
      dab(p, x + lean * t, y - t, b * (1 + warm), b * (1 + warm * 0.4), b * (0.86 - warm), 0.85);
    }
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) p[(y * N + x) * 3 + c] *= 0.86 + 0.28 * n(x, y);
  return p;
}

/** Overlapping leaves, or a redwood's thin needles, the later ones lighter. */
function leaves(needle: boolean) {
  const r = random(needle ? 8 : 2),
    p = new Float32Array(N * N * 3).fill(0.45),
    count = needle ? 2600 : 1500;
  for (let i = 0; i < count; i++) {
    const x = r() * N,
      y = r() * N,
      angle = needle ? Math.PI / 2 + (r() - 0.5) * 1.5 : r() * Math.PI * 2,
      long = (needle ? 9 : 8) * (0.7 + 0.6 * r()),
      wide = needle ? 1.3 : long * 0.46;
    const l = 0.45 + (0.75 * i) / count + 0.3 * r(),
      warm = (r() - 0.4) * 0.3,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let v = -long; v <= long; v += 0.75)
      for (let u = -wide; u <= wide; u += 0.75) {
        const e = (u / wide) ** 2 + (v / long) ** 2;
        if (e > 1) continue;
        const s = l * (!needle && Math.abs(u) < 0.6 ? 1.18 : 1) * (u > 0 ? 1.06 : 0.92) * (1 - 0.25 * e);
        dab(p, x + u * cos - v * sin, y + u * sin + v * cos, s * (1 + warm), s * (1 + warm * 0.25), s * (0.92 - warm));
      }
  }
  return p;
}

/** Fine cracks wandering over a slab. */
function crack(p: Px, r: Random, count: number, steps: number, dark: number) {
  for (let c = 0; c < count; c++) {
    let x = r() * N,
      y = r() * N,
      a = r() * Math.PI * 2;
    for (let t = 0; t < steps; t++) {
      dab(p, x, y, dark, dark, dark * 1.03, 0.8);
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a);
      y += Math.sin(a);
    }
  }
}

function asphalt() {
  const r = random(4),
    n = tilingNoise(r, 8);
  const p = shaded((x, y) => 0.88 + 0.24 * n(x, y) + (r() - 0.5) * 0.26);
  for (let i = 0; i < 1500; i++) {
    const s = 1.15 + 0.7 * r();
    dab(p, r() * N, r() * N, s, s, s * 0.97);
  }
  crack(p, r, 4, 150, 0.6);
  return p;
}

function concrete() {
  const r = random(10),
    n = tilingNoise(r, 5),
    m = tilingNoise(r, 40);
  const p = shaded((x, y) => 0.9 + 0.13 * n(x, y) + 0.2 * (m(x, y) - 0.5) + (r() - 0.5) * 0.14);
  for (let i = 0; i < 260; i++) dab(p, r() * N, r() * N, 0.72, 0.72, 0.73);
  crack(p, r, 2, 130, 0.72);
  return p;
}

function sand() {
  const r = random(11),
    n = tilingNoise(r, 7),
    m = tilingNoise(r, 6, 26);
  const p = shaded((x, y) => 0.86 + 0.18 * n(x, y) + 0.16 * (m(x, y) - 0.5) + (r() - 0.5) * 0.2);
  // Pebbles, each lit above and dark below.
  for (let i = 0; i < 230; i++) {
    const x = r() * N,
      y = r() * N,
      s = 0.95 + 0.45 * r(),
      size = 1 + Math.floor(r() * 2.6);
    for (let v = -size; v <= size; v++) for (let u = -size; u <= size; u++) if (u * u + v * v <= size * size) dab(p, x + u, y + v, s * (1 - (0.16 * v) / size), s * (1 - (0.17 * v) / size), s * (0.97 - (0.18 * v) / size));
    for (let u = -size; u <= size; u++) dab(p, x + u, y + size + 1, 0.6, 0.6, 0.62, 0.7);
  }
  return p;
}

function siding() {
  const r = random(5),
    n = tilingNoise(r, 4, 32),
    rows = surfaceTextures.siding.rows,
    h = N / rows;
  return shaded((x, y) => {
    const board = Math.floor(y / h),
      t = (y % h) / h;
    let s = (0.95 + (0.1 * ((board * 7919) % 13)) / 13) * (0.95 + 0.1 * t) + 0.09 * (n(x, y) - 0.5) + (r() - 0.5) * 0.035;
    // Its shadow on the board below, a lit upper edge, and one joint a board.
    if (t > 0.9) s *= 0.6;
    else if (t < 0.08) s *= 1.09;
    return Math.abs(x - ((board * 97 + 31) % N)) < 0.8 ? s * 0.7 : s;
  });
}

function stucco() {
  const r = random(6),
    n = tilingNoise(r, 5),
    m = tilingNoise(r, 48);
  return shaded((x, y) => 0.92 + 0.14 * n(x, y) + 0.28 * (m(x, y) - 0.5) + (r() - 0.5) * 0.09);
}

function shingle() {
  const r = random(7),
    rows = surfaceTextures.shingle.rows,
    tabs = 8,
    h = N / rows,
    w = N / tabs;
  const tone = Array.from({ length: rows * tabs }, () => 0.78 + 0.44 * r()),
    hue = Array.from({ length: rows * tabs }, () => (r() - 0.5) * 0.12);
  // Each course staggered by half a tab.
  const along = (x: number, y: number) => (x + (Math.floor(y / h) % 2) * (w / 2)) % N;
  const at = (x: number, y: number) => Math.floor(y / h) * tabs + Math.floor(along(x, y) / w);
  return shaded(
    (x, y) => {
      const t = (y % h) / h;
      let s = tone[at(x, y)] * (1.08 - 0.2 * t) + (r() - 0.5) * 0.16;
      if (t > 0.88) s *= 0.55;
      return along(x, y) % w < 2 ? s * 0.6 : s;
    },
    (x, y) => hue[at(x, y)],
  );
}

function gravel() {
  const r = random(12),
    p = shaded(() => 0.62);
  for (let i = 0; i < 5200; i++) {
    const x = r() * N,
      y = r() * N,
      s = 0.7 + 0.7 * r(),
      warm = (r() - 0.5) * 0.08,
      size = 1.2 + r() * 1.6;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (u * u + v * v <= size * size) dab(p, x + u, y + v, s * (1 + warm) * (1 - 0.07 * v), s * (1 - 0.07 * v), s * (1 - warm) * (1 - 0.07 * v));
  }
  return p;
}

/** Ridges running up the tile, splitting and joining. */
function bark() {
  const r = random(3),
    wander = tilingNoise(r, 5),
    fine = tilingNoise(r, 12, 3),
    split = tilingNoise(r, 24, 9);
  return shaded(
    (x, y) => {
      const ridge = Math.abs(Math.sin(((x + wander(x, y) * 26) / N) * Math.PI * 14 + 2.2 * fine(x, y)));
      return 0.55 + 0.62 * Math.pow(ridge, 0.6) + 0.3 * (split(x, y) - 0.5);
    },
    () => 0.025,
  );
}

/** Boards along the tile, their grain with them. */
function plank() {
  const r = random(13),
    rows = surfaceTextures.plank.rows,
    h = N / rows,
    grain = tilingNoise(r, 3, 64),
    broad = tilingNoise(r, 2, 24);
  const tone = Array.from({ length: rows }, () => 0.86 + 0.28 * r());
  return shaded(
    (x, y) => {
      const board = Math.floor(y / h),
        t = y % h;
      const s = tone[board] * (0.86 + 0.18 * grain(x, y) + 0.12 * broad(x, y)) + (r() - 0.5) * 0.05;
      if (t < 1.6) return s * 0.5;
      return Math.abs(x - ((board * 113 + 47) % N)) < 1 ? s * 0.55 : s;
    },
    (_x, y) => (tone[Math.floor(y / h)] - 1) * 0.12,
  );
}

function rock() {
  const r = random(14),
    a = tilingNoise(r, 5, 7),
    b = tilingNoise(r, 11, 16),
    c = tilingNoise(r, 34, 44);
  // Facets: the steps between levels of a broad noise, with dark clefts where it folds.
  return shaded((x, y) => {
    const v = a(x, y) * 0.6 + b(x, y) * 0.4,
      step = (v * 7) % 1,
      cleft = Math.min(1, Math.abs(b(x, y) - 0.5) * 14);
    return 0.72 + 0.22 * step + 0.2 * cleft + 0.2 * (c(x, y) - 0.5) + (r() - 0.5) * 0.08;
  });
}

/** Averages over a square `2 * reach + 1` texels across, wrapping: a running sum along rows, then columns. Into the second of `spare`. */
function blurred(p: Px, reach: number, spare: readonly [Px, Px]): Px {
  const once = (from: Px, to: Px, along: number, over: number) => {
    const wide = 2 * reach + 1;
    for (let line = 0; line < N; line++)
      for (let c = 0; c < 3; c++) {
        const at = (k: number) => (line * over + (k & (N - 1)) * along) * 3 + c;
        let sum = 0;
        for (let k = -reach; k <= reach; k++) sum += from[at(k)];
        for (let k = 0; k < N; k++) {
          to[at(k)] = sum / wide;
          sum += from[at(k + reach + 1)] - from[at(k - reach)];
        }
      }
    return to;
  };
  return once(once(p, spare[0], 1, N), spare[1], N, 1);
}

/** Takes the broad light and dark patches out, leaving the fine detail: otherwise a field shows the tile's repeats. */
function even(p: Px, spare: readonly [Px, Px]) {
  // Twice: what the first pass leaves, the second takes.
  for (let turn = 0; turn < 2; turn++) {
    const broad = blurred(blurred(p, 16, spare), 16, spare);
    for (let i = 0; i < p.length; i++) p[i] /= Math.max(0.05, broad[i]);
  }
  return p;
}

/** The painted multipliers as texels: 127.5 is 1, and each channel averages it. */
function texels(p: Px) {
  const out = new Uint8Array(N * N * 4).fill(255);
  for (let c = 0; c < 3; c++) {
    // Clipping the brightest shifts the average a little, so it's settled over a few turns.
    let k = 1;
    for (let turn = 0; turn < 4; turn++) {
      let sum = 0;
      for (let i = c; i < p.length; i += 3) sum += Math.min(2, p[i] * k);
      k /= sum / (N * N);
    }
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.round(Math.min(2, p[i * 3 + c] * k) * 127.5);
  }
  return out;
}

const painters: Record<SurfaceTexture, () => Px> = {
  grass,
  sand,
  asphalt,
  concrete,
  siding,
  stucco,
  shingle,
  gravel,
  leaf: () => leaves(false),
  needle: () => leaves(true),
  bark,
  plank,
  rock,
};

/** Laid by the board or shingle, whose tones are meant to differ, or up a trunk; the rest are evened out. */
const patterned = new Set<SurfaceTexture>(['siding', 'shingle', 'plank', 'bark']);

/** Paints every texture (RGBA, one array a layer, in `textureNames` order). */
export function textureLayers() {
  // Reused from one to the next: fresh ones each time came to 57 MB of scratch while loading.
  const spare = [new Float32Array(N * N * 3), new Float32Array(N * N * 3)] as const;
  return textureNames.map((name) => texels(patterned.has(name) ? painters[name]() : even(painters[name](), spare)));
}
