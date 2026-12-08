// Surface detail (specs/35-graphics.md#surface-detail): fine patterns the shader works into the
// painted colors of the ground, the roads and the buildings close by on High and Ultra, from
// each spot's place in the world. No pictures: every pattern is value noise or stripes. The
// noise is worked out once, into a small texture made in code (`detailNoiseTexels`), so the
// GPU reads it in one filtered lookup per layer instead of working it out for every pixel. The
// functions here are the shader's recipe in TypeScript, for the tests, reading the same texels
// the same way; `surfaceDetailGLSL` writes the same recipe, with the same numbers, for the GPU.
import type { QualityLevel } from '../settings';

/** Surface detail shows on High and Ultra only. */
export const detailOn = (level: QualityLevel) => level === 'high' || level === 'ultra';

export const detailRules = {
  /** A pattern fades out as a pixel grows from this share of its finest step to that share. */
  fadeFrom: 0.25,
  fadeTo: 0.5,
  /** Every noise repeats after this many of its cells: the noise texture holds that many across. */
  wrap: 128,
  /** The noise texture's texels to a cell, and so its size: 512 × 512, one byte each. */
  perCell: 4,
  ground: { broad: 9, mid: 2.7, mottle: 0.2, tint: 0.08, grain: 0.35, grainAmp: 0.08 },
  asphalt: {
    /** Grit 2.5 cm across and stones 8 cm across. */
    grit: 0.025,
    gritAmp: 0.06,
    speckle: 0.08,
    speckleAmp: 0.05,
    wear: 12,
    wearAmp: 0.12,
    patch: 4,
    patchFrom: 0.72,
    patchTo: 0.82,
    patchDark: 0.12,
    /** The share of the noise over a patch's threshold, on average: darkening patches lighten the rest by as much. */
    patchShare: 0.111,
    /** Fully asphalt up to this saturation, none from that. */
    grayFrom: 0.12,
    grayTo: 0.22,
  },
  paint: { layer: 13, wear: 0.15, wearFrom: 0.62, wearTo: 0.76, wearDark: 0.18, wearShare: 0.205 },
  siding: { board: 0.2, line: 0.12, lineDark: 0.22, boardAmp: 0.025 },
  stucco: { grain: 0.08, grainAmp: 0.05, stain: 3, stainAmp: 0.08 },
  shingle: { course: 0.33, tab: 0.9, line: 0.12, gap: 0.03, lineDark: 0.22, tabAmp: 0.06 },
  gravel: { grain: 0.1, amp: 0.07 },
  /** Faces count as walls under this |normal y|, roofs over `roof` and flat roofs over `flat`. */
  wallY: 0.2,
  roofY: 0.3,
  flatY: 0.97,
};

/** Which recipe a material uses. */
export type DetailKind = 'ground' | 'road' | 'siding' | 'stucco';
/** What the walls of a building are made of. */
export const wallKind = (type: string): 'siding' | 'stucco' => (type === 'house' || type === 'shed' || type === 'garage' || type === 'houseboat' ? 'siding' : 'stucco');

const fract = (x: number) => x - Math.floor(x);
const mod = (x: number, m: number) => x - m * Math.floor(x / m);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A hash of a lattice point, 0–1, repeating every `wrap` cells (Dave Hoskins' hash without sine). */
export function detailHash(i: number, j: number) {
  const x = mod(i, detailRules.wrap),
    y = mod(j, detailRules.wrap);
  let a = fract(x * 0.1031),
    b = fract(y * 0.1031),
    c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

/** Smooth value noise, 0–1, over cells 1 unit across, worked out from the hash: what the texture holds. */
export function latticeNoise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const fx = fract(x),
    fy = fract(y);
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const a = detailHash(i, j),
    b = detailHash(i + 1, j),
    c = detailHash(i, j + 1),
    d = detailHash(i + 1, j + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** The noise texture's side, in texels. */
export const detailNoiseSize = detailRules.wrap * detailRules.perCell;
let texels: Uint8Array | undefined;
/**
 * The noise texture: the smooth noise at each texel's center, one byte each, row by row. It
 * tiles seamlessly, since the hash repeats every `wrap` cells, the texture's width.
 */
export function detailNoiseTexels() {
  if (!texels) {
    const n = detailNoiseSize,
      k = detailRules.perCell;
    texels = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) texels[j * n + i] = Math.round(255 * latticeNoise((i + 0.5) / k, (j + 0.5) / k));
  }
  return texels;
}

/**
 * The noise, 0–1, over cells 1 unit across, as the GPU reads it from the texture (bilinear,
 * wrapping). `seed` picks an unrelated pattern by starting somewhere else in it.
 */
export function detailNoise(x: number, y: number, seed = 0) {
  const t = detailNoiseTexels(),
    n = detailNoiseSize;
  const tx = (x + seed * 37) * detailRules.perCell - 0.5,
    ty = (y + seed * 59) * detailRules.perCell - 0.5;
  const i = Math.floor(tx),
    j = Math.floor(ty);
  const fx = tx - i,
    fy = ty - j;
  const i0 = mod(i, n),
    i1 = mod(i + 1, n),
    j0 = mod(j, n) * n,
    j1 = mod(j + 1, n) * n;
  const top = t[j0 + i0] + (t[j0 + i1] - t[j0 + i0]) * fx,
    bottom = t[j1 + i0] + (t[j1 + i1] - t[j1 + i0]) * fx;
  return (top + (bottom - top) * fy) / 255;
}

/** How much of a pattern whose finest step is `cell` m shows where a pixel covers `footprint` m. */
export const detailFade = (cell: number, footprint: number) => 1 - smoothstep(detailRules.fadeFrom * cell, detailRules.fadeTo * cell, footprint);

type Rgb = [number, number, number];

/** The ground's detail at (x, z): a multiplier for each of red, green and blue. */
export function groundDetail(x: number, z: number, footprint: number): Rgb {
  const g = detailRules.ground;
  const broad = (detailNoise(x / g.broad, z / g.broad, 1) - 0.5) * detailFade(g.broad, footprint);
  const mid = (detailNoise(x / g.mid, z / g.mid, 2) - 0.5) * detailFade(g.mid, footprint);
  // −0.5 to 0.5: lighter and greener up, darker and more golden down.
  const m = 0.6 * broad + 0.4 * mid;
  const grain = (detailNoise(x / g.grain, z / g.grain, 3) - 0.5) * 2 * g.grainAmp * detailFade(g.grain, footprint);
  const k = 1 + 2 * g.mottle * m + grain;
  const t = 2 * g.tint * m;
  return [k * (1 - t), k * (1 + 0.3 * t), k];
}

/** Asphalt's detail at (x, z), as one multiplier. */
export function asphaltDetail(x: number, z: number, footprint: number) {
  const a = detailRules.asphalt;
  const grit = (detailNoise(x / a.grit, z / a.grit, 11) - 0.5) * 2 * a.gritAmp * detailFade(a.grit, footprint);
  const speckle = (detailNoise(x / a.speckle, z / a.speckle, 4) - 0.5) * 2 * a.speckleAmp * detailFade(a.speckle, footprint);
  const wear = (detailNoise(x / a.wear, z / a.wear, 5) - 0.5) * 2 * a.wearAmp * detailFade(a.wear, footprint);
  const patch = -a.patchDark * (smoothstep(a.patchFrom, a.patchTo, detailNoise(x / a.patch, z / a.patch, 6)) - a.patchShare) * detailFade(a.patch, footprint);
  return 1 + grit + speckle + wear + patch;
}

/** Worn road paint's detail at (x, z), as one multiplier. */
export function paintDetail(x: number, z: number, footprint: number) {
  const p = detailRules.paint;
  const worn = smoothstep(p.wearFrom, p.wearTo, detailNoise(x / p.wear, z / p.wear, 7));
  return 1 - p.wearDark * (worn - p.wearShare) * detailFade(p.wear, footprint);
}

/** Saturation (0 gray, 1 pure color) of a color with channels 0–1, as painted (sRGB). */
export function saturation([r, g, b]: Rgb) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b);
  return hi > 0 ? (hi - lo) / hi : 0;
}

/** How much asphalt detail a road-surface color gets: full on gray, none on color. */
export const asphaltShare = (color: Rgb) => 1 - smoothstep(detailRules.asphalt.grayFrom, detailRules.asphalt.grayTo, saturation(color));
/** Blue-leaning colors: a pool's water, a creek. */
const watery = ([r, g, b]: Rgb) => b > r && b >= g;
/** How much of the ground's detail a road-surface color gets: earth and grass (any color that isn't gray or watery). */
export const earthShare = (color: Rgb) => (watery(color) ? 0 : 1 - asphaltShare(color));

/**
 * The roads' detail at (x, z) for a painted `color` (sRGB 0–1) at depth `layer`: paint above
 * the road (layer 13 and up), asphalt on gray, the ground's on dirt and park grass, none on water.
 */
export function roadDetail(x: number, z: number, color: Rgb, layer: number, footprint: number): Rgb {
  if (layer >= detailRules.paint.layer) {
    const k = paintDetail(x, z, footprint);
    return [k, k, k];
  }
  const a = asphaltShare(color),
    e = earthShare(color);
  const k = 1 + a * (asphaltDetail(x, z, footprint) - 1);
  const g = groundDetail(x, z, footprint);
  return [k + e * (g[0] - 1), k + e * (g[1] - 1), k + e * (g[2] - 1)];
}

/** The horizontal direction along a face with normal `n` (x, z), for patterns across walls and roofs. */
function across(n: [number, number, number]) {
  const l = Math.hypot(n[0], n[2]);
  return l > 1e-6 ? [-n[2] / l, n[0] / l] : [1, 0];
}

/** Lap siding at height y (m), as one multiplier. */
export function sidingDetail(y: number, footprint: number) {
  const s = detailRules.siding;
  const v = y / s.board;
  const line = fract(v) > 1 - s.line ? 1 : 0;
  const board = (detailHash(Math.floor(v), 11) - 0.5) * 2 * s.boardAmp;
  return 1 + (-s.lineDark * (line - s.line) + board) * detailFade(s.board, footprint);
}

/** Stucco at `u` m across the wall and `y` m up, as one multiplier. */
export function stuccoDetail(u: number, y: number, footprint: number) {
  const s = detailRules.stucco;
  const grain = (detailNoise(u / s.grain, y / s.grain, 8) - 0.5) * 2 * s.grainAmp * detailFade(s.grain, footprint);
  const stain = (detailNoise(u / s.stain, y / s.stain, 9) - 0.5) * 2 * s.stainAmp * detailFade(s.stain, footprint);
  return 1 + grain + stain;
}

/** The course and tab a point on a pitched roof lies in, and where in them (0–1). */
export function shingleAt(p: [number, number, number], n: [number, number, number]) {
  const s = detailRules.shingle;
  const rise = Math.sqrt(Math.max(1e-6, 1 - n[1] * n[1]));
  // Along the slope: a course 33 cm along it rises 33 cm × sin(pitch).
  const v = p[1] / rise / s.course;
  const [ax, az] = across(n);
  const row = Math.floor(v);
  const u = (p[0] * ax + p[2] * az) / s.tab + 0.5 * mod(row, 2);
  return { row, tab: Math.floor(u), up: fract(v), along: fract(u) };
}

/** Shingles at `p` on a roof with normal `n`, as one multiplier. */
export function shingleDetail(p: [number, number, number], n: [number, number, number], footprint: number) {
  const s = detailRules.shingle;
  const at = shingleAt(p, n);
  const dark = at.up < s.line || at.along < s.gap ? 1 : 0;
  const share = s.line + s.gap - s.line * s.gap;
  const tab = (detailHash(at.row, at.tab + 101) - 0.5) * 2 * s.tabAmp;
  return 1 + (-s.lineDark * (dark - share) + tab) * detailFade(s.course, footprint);
}

/** Gravel on a flat roof at (x, z), as one multiplier. */
export function gravelDetail(x: number, z: number, footprint: number) {
  const g = detailRules.gravel;
  return 1 + (detailNoise(x / g.grain, z / g.grain, 10) - 0.5) * 2 * g.amp * detailFade(g.grain, footprint);
}

/**
 * A building's detail at `p` on a face with normal `n` at depth `layer`, as one multiplier:
 * only the wall and roof themselves (layer 0) get it.
 */
export function buildingDetail(kind: 'siding' | 'stucco', p: [number, number, number], n: [number, number, number], layer: number, footprint: number) {
  if (layer > 0) return 1;
  const r = detailRules;
  if (Math.abs(n[1]) < r.wallY) {
    if (kind === 'siding') return sidingDetail(p[1], footprint);
    const [ax, az] = across(n);
    return stuccoDetail(p[0] * ax + p[2] * az, p[1], footprint);
  }
  if (n[1] > r.flatY) return gravelDetail(p[0], p[2], footprint);
  if (n[1] > r.roofY) return shingleDetail(p, n, footprint);
  return 1;
}

/**
 * The snow's look (specs/48-seasons.md#how-it-looks): thin snow is patchy with ragged edges
 * and grainy, deep snow smooth with soft drifts, as it is outdoors.
 */
export const snowLook = {
  /** The patches' noise: cells about 3.2 m and 0.6 m across (as before). */
  broad: 0.31,
  fine: 1.7,
  /** Snow under this depth (cm) is thin: it lies in patches. */
  thin: 10,
  /** A finer noise, 17 cm across, roughens the patches' edges, fully on bare ground and gone at `thin`. */
  raggedCell: 0.17,
  ragged: 0.4,
  /** Grain 9 cm across and clumps 60 cm across on thin snow, fading out from `smoothFrom` to `smoothTo` cm. */
  grain: 0.09,
  grainAmp: 0.09,
  clump: 0.6,
  clumpAmp: 0.06,
  smoothFrom: 3,
  smoothTo: 20,
  /** Soft drifts 7 m across on deep snow, fading in from `driftFrom` to `driftTo` cm. */
  drift: 7,
  driftAmp: 0.025,
  driftFrom: 10,
  driftTo: 40,
};

/** The noise thin snow at `depth` cm is cut into patches by at (x, z): the shader's `snowPatchNoise`. */
export function snowPatchNoise(x: number, z: number, depth: number, footprint: number) {
  const k = snowLook;
  const n = detailNoise(x * k.broad, z * k.broad, 13) * 0.65 + detailNoise(x * k.fine, z * k.fine, 13) * 0.35;
  const ragged = 1 - Math.min(1, Math.max(0, depth / k.thin));
  return n + (k.ragged / 2) * ragged * (detailNoise(x / k.raggedCell, z / k.raggedCell, 14) - 0.5) * 2 * detailFade(k.raggedCell, footprint);
}

/** The multiplier on snow's white at (x, z) where it lies `depth` cm deep, with surface detail on: the shader's `snowTexture`. */
export function snowTexture(x: number, z: number, depth: number, footprint: number) {
  const k = snowLook;
  const signed = (cell: number, seed: number) => (detailNoise(x / cell, z / cell, seed) - 0.5) * 2 * detailFade(cell, footprint);
  const rough = 1 - smoothstep(k.smoothFrom, k.smoothTo, depth);
  const deep = smoothstep(k.driftFrom, k.driftTo, depth);
  return 1 + rough * (k.grainAmp * signed(k.grain, 15) + k.clumpAmp * signed(k.clump, 16)) + deep * k.driftAmp * signed(k.drift, 17);
}

const f = (v: number) => v.toFixed(6);

/**
 * GLSL for the shared noise, `float sdNoise(vec2 p, float seed)`: one filtered lookup in the
 * noise texture (`uDetailNoise`, bound at every level). The surface detail and the snow both
 * read it; a shader includes it once, before either.
 */
export function detailNoiseGLSL() {
  const r = detailRules;
  return `
uniform vec4 uDetail;
uniform sampler2D uDetailNoise;
// One filtered lookup in the noise texture, which holds ${r.wrap} cells across.
float sdNoise(vec2 p, float seed) {
  return texture2D(uDetailNoise, (p + seed * vec2(37.0, 59.0)) / ${r.wrap.toFixed(1)}).r;
}
float sdFade(float cell, float fp) {
  return 1.0 - smoothstep(${f(r.fadeFrom)} * cell, ${f(r.fadeTo)} * cell, fp);
}
// A noise signed -1 to 1, faded by its cell.
float sdSigned(vec2 p, float cell, float seed, float fp) {
  return (sdNoise(p / cell, seed) - 0.5) * 2.0 * sdFade(cell, fp);
}
`;
}

/**
 * GLSL for the snow's look (specs/48-seasons.md#how-it-looks), after `detailNoiseGLSL`:
 * `snowPatchNoise(p, depth, fp)`, the noise thin snow's patches are cut by, and
 * `snowTexture(p, depth, fp)`, the multiplier on the snow's white.
 */
export function snowLookGLSL() {
  const k = snowLook;
  return `
float snowPatchNoise(vec2 p, float depth, float fp) {
  float n = sdNoise(p * ${f(k.broad)}, 13.0) * 0.65 + sdNoise(p * ${f(k.fine)}, 13.0) * 0.35;
  float ragged = 1.0 - clamp(depth / ${f(k.thin)}, 0.0, 1.0);
  return n + ${f(k.ragged / 2)} * ragged * sdSigned(p, ${f(k.raggedCell)}, 14.0, fp);
}
float snowTexture(vec2 p, float depth, float fp) {
  if (uDetail.x < 0.5) return 1.0;
  float rough = 1.0 - smoothstep(${f(k.smoothFrom)}, ${f(k.smoothTo)}, depth);
  float deep = smoothstep(${f(k.driftFrom)}, ${f(k.driftTo)}, depth);
  return 1.0 + rough * (${f(k.grainAmp)} * sdSigned(p, ${f(k.grain)}, 15.0, fp) + ${f(k.clumpAmp)} * sdSigned(p, ${f(k.clump)}, 16.0, fp))
    + deep * ${f(k.driftAmp)} * sdSigned(p, ${f(k.drift)}, 17.0, fp);
}
`;
}

/** GLSL for the hash and fades every recipe shares. */
function commonGLSL() {
  const r = detailRules;
  return `
float sdHash(vec2 p) {
  p = mod(p, ${f(r.wrap)});
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;
}

function groundGLSL() {
  const g = detailRules.ground;
  return `
vec3 sdGround(vec2 p, float fp) {
  float m = 0.3 * sdSigned(p, ${f(g.broad)}, 1.0, fp) + 0.2 * sdSigned(p, ${f(g.mid)}, 2.0, fp);
  float k = 1.0 + ${f(2 * g.mottle)} * m + ${f(g.grainAmp)} * sdSigned(p, ${f(g.grain)}, 3.0, fp);
  float t = ${f(2 * g.tint)} * m;
  return k * vec3(1.0 - t, 1.0 + 0.3 * t, 1.0);
}
`;
}

function roadGLSL() {
  const a = detailRules.asphalt,
    p = detailRules.paint;
  return `
float sdAsphalt(vec2 q, float fp) {
  float seal = smoothstep(${f(a.patchFrom)}, ${f(a.patchTo)}, sdNoise(q / ${f(a.patch)}, 6.0)) - ${f(a.patchShare)};
  return 1.0 + ${f(a.gritAmp)} * sdSigned(q, ${f(a.grit)}, 11.0, fp) + ${f(a.speckleAmp)} * sdSigned(q, ${f(a.speckle)}, 4.0, fp) + ${f(a.wearAmp)} * sdSigned(q, ${f(a.wear)}, 5.0, fp)
    - ${f(a.patchDark)} * seal * sdFade(${f(a.patch)}, fp);
}
float sdPaint(vec2 q, float fp) {
  float worn = smoothstep(${f(p.wearFrom)}, ${f(p.wearTo)}, sdNoise(q / ${f(p.wear)}, 7.0));
  return 1.0 - ${f(p.wearDark)} * (worn - ${f(p.wearShare)}) * sdFade(${f(p.wear)}, fp);
}
`;
}

function buildingGLSL(kind: 'siding' | 'stucco') {
  const r = detailRules,
    s = r.siding,
    st = r.stucco,
    sh = r.shingle,
    g = r.gravel;
  const wall =
    kind === 'siding'
      ? `float v = p.y / ${f(s.board)};
    float line = step(${f(1 - s.line)}, fract(v));
    float board = (sdHash(vec2(floor(v), 11.0)) - 0.5) * ${f(2 * s.boardAmp)};
    return 1.0 + (-${f(s.lineDark)} * (line - ${f(s.line)}) + board) * sdFade(${f(s.board)}, fp);`
      : `vec2 q = vec2(dot(p.xz, a), p.y);
    return 1.0 + ${f(st.grainAmp)} * sdSigned(q, ${f(st.grain)}, 8.0, fp) + ${f(st.stainAmp)} * sdSigned(q, ${f(st.stain)}, 9.0, fp);`;
  return `
float sdBuilding(vec3 p, vec3 n, float fp) {
  float h = length(n.xz);
  vec2 a = h > 1e-6 ? vec2(-n.z, n.x) / h : vec2(1.0, 0.0);
  if (abs(n.y) < ${f(r.wallY)}) {
    ${wall}
  }
  if (n.y > ${f(r.flatY)}) return 1.0 + ${f(g.amp)} * sdSigned(p.xz, ${f(g.grain)}, 10.0, fp);
  if (n.y > ${f(r.roofY)}) {
    float v = p.y / sqrt(max(1e-6, 1.0 - n.y * n.y)) / ${f(sh.course)};
    float row = floor(v);
    float u = dot(p.xz, a) / ${f(sh.tab)} + 0.5 * mod(row, 2.0);
    float dark = max(step(fract(v), ${f(sh.line)}), step(fract(u), ${f(sh.gap)}));
    float tab = (sdHash(vec2(row, floor(u) + 101.0)) - 0.5) * ${f(2 * sh.tabAmp)};
    return 1.0 + (-${f(sh.lineDark)} * (dark - ${f(sh.line + sh.gap - sh.line * sh.gap)}) + tab) * sdFade(${f(sh.course)}, fp);
  }
  return 1.0;
}
`;
}

/**
 * GLSL defining `vec3 surfaceDetail(vec3 albedo)` for the albedo step of the lit shader (see
 * `snowAlbedoPS`): the albedo with `kind`'s detail worked in, or as it was where `uDetail.x` is
 * 0 (Low and Medium) or outside the main pass. Needs `detailNoiseGLSL` before it, `vPositionW`,
 * `vNormalW` and, for the roads and buildings, the vertex color (its alpha is the depth layer).
 */
export function surfaceDetailGLSL(kind: DetailKind) {
  const r = detailRules;
  const body = {
    ground: `return albedo * sdGround(vPositionW.xz, fp);`,
    road: `#ifdef STD_DIFFUSE_VERTEX
  vec4 vc = vVertexColor;
  #else
  vec4 vc = vec4(1.0);
  #endif
  float layer = (1.0 - vc.a) * 255.0;
  if (layer > ${f(r.paint.layer - 0.5)}) return albedo * sdPaint(vPositionW.xz, fp);
  // As painted (sRGB, roughly), for how gray or earthy it is.
  vec3 c = sqrt(saturate(vc.rgb));
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  float sat = hi > 0.0 ? (hi - lo) / hi : 0.0;
  float asphalt = 1.0 - smoothstep(${f(r.asphalt.grayFrom)}, ${f(r.asphalt.grayTo)}, sat);
  float earth = (c.b > c.r && c.b >= c.g) ? 0.0 : 1.0 - asphalt;
  if (asphalt < 0.001 && earth < 0.001) return albedo;
  vec3 k = vec3(1.0 + asphalt * (sdAsphalt(vPositionW.xz, fp) - 1.0));
  if (earth > 0.001) k += earth * (sdGround(vPositionW.xz, fp) - 1.0);
  return albedo * k;`,
    siding: '',
    stucco: '',
  }[kind];
  const building = `#ifdef STD_DIFFUSE_VERTEX
  if (vVertexColor.a < ${f(1 - 0.5 / 255)}) return albedo;
  #endif
  return albedo * sdBuilding(vPositionW, normalize(vNormalW), fp);`;
  return `${commonGLSL()}${kind === 'ground' || kind === 'road' ? groundGLSL() : ''}${kind === 'road' ? roadGLSL() : ''}${kind === 'siding' || kind === 'stucco' ? buildingGLSL(kind) : ''}
vec3 surfaceDetail(vec3 albedo) {
#ifdef FORWARD_PASS
  if (uDetail.x < 0.5) return albedo;
  vec3 w = fwidth(vPositionW);
  float fp = max(w.x, max(w.y, w.z));
  ${body || building}
#else
  return albedo;
#endif
}
`;
}

/**
 * [Rock faces](specs/35-graphics.md#rock-faces): ground steeper than 50° is bare rock, at every
 * level, judged in the terrain's shader from each triangle's own slope. Angles in degrees,
 * lengths in meters, the color as painted (sRGB).
 */
export const rockRules = {
  /** Rock fades in from `from`° to `to`°, the edge moved by up to `jitter`° by a noise `jitterCell` m across. */
  from: 50,
  to: 57,
  /** ...where the smooth normal from its corners leans from `whole`° to `wholeTo`° or more. */
  whole: 47,
  wholeTo: 53,
  jitter: 3,
  jitterCell: 8,
  color: 0x8c8a85,
  /** The share of the ground's own color the rock keeps. */
  keep: 0.2,
  /** Layers this thick, wobbling up and down by up to `lift` of a layer over `wobble` m. */
  strata: 1.7,
  wobble: 9,
  lift: 0.8,
  /** A darker seam along the foot of each layer, this share of it, this much darker. */
  line: 0.14,
  lineDark: 0.22,
  /** Each layer a little lighter or darker. */
  layerAmp: 0.07,
  /** Stains running down the face, and blotches across it. */
  streak: 2.5,
  streakAmp: 0.12,
  blotch: 6,
  blotchAmp: 0.1,
  /** A grain close by, on High and Ultra. */
  grain: 0.3,
  grainAmp: 0.08,
};

/**
 * How much of a triangle whose normal's height is `ny` (its cosine of slope) is rock, at (x, z),
 * where the smooth normal from its corners has height `smoothNy`: a lone steep triangle on a
 * gentle hillside, whose corners average with the ground round it, stays as it's painted.
 */
export function rockShare(ny: number, x: number, z: number, smoothNy = ny) {
  const k = rockRules;
  const deg = (v: number) => (Math.acos(Math.min(1, Math.max(0, v))) * 180) / Math.PI;
  const j = (detailNoise(x / k.jitterCell, z / k.jitterCell, 20) - 0.5) * 2 * k.jitter;
  return smoothstep(k.from + j, k.to + j, deg(ny)) * smoothstep(k.whole, k.wholeTo, deg(smoothNy));
}

/** Rock's color, as painted, over ground painted `painted`. */
export function rockColor(painted: Rgb): Rgb {
  const g = [(rockRules.color >> 16) & 255, (rockRules.color >> 8) & 255, rockRules.color & 255].map((v) => v / 255);
  return [0, 1, 2].map((i) => g[i] + (painted[i] - g[i]) * rockRules.keep) as Rgb;
}

/** Which layer of rock (x, y, z) is in, and how far up it (0–1). */
function rockLayer([x, y, z]: [number, number, number]) {
  const k = rockRules;
  const v = y / k.strata + k.lift * (detailNoise(x / k.wobble, z / k.wobble, 21) - 0.5) * 2;
  return { layer: Math.floor(v), up: fract(v) };
}

/** Whether (x, y, z) is on the darker seam at the foot of a layer. */
export const rockSeam = (p: [number, number, number]) => rockLayer(p).up < rockRules.line;

/**
 * Rock's texture at `p` on a face with (smooth) normal `n`, as one multiplier: its layers (and,
 * with `seams`, their seams), stains, blotches and, with `grain` (High and Ultra), its grain.
 */
export function rockDetail(p: [number, number, number], n: [number, number, number], footprint: number, grain: boolean, seams = true) {
  const k = rockRules;
  const [x, y, z] = p;
  const { layer, up } = rockLayer(p);
  const fade = detailFade(k.strata, footprint);
  let m = 1 + (detailHash(layer, 23) - 0.5) * 2 * k.layerAmp * fade;
  if (seams) m -= k.lineDark * ((up < k.line ? 1 : 0) - k.line) * fade;
  m += (detailNoise(x / k.streak, z / k.streak, 22) - 0.5) * 2 * k.streakAmp * detailFade(k.streak, footprint);
  // The blotches and grain on the faces' own planes: east-west faces across x, the others across z.
  const wx = Math.abs(n[0]),
    wz = Math.abs(n[2]),
    sum = Math.max(1e-6, wx + wz);
  const planar = (cell: number, seed: number) => ((detailNoise(z / cell, y / cell, seed) * wx + detailNoise(x / cell, y / cell, seed + 1) * wz) / sum - 0.5) * 2 * detailFade(cell, footprint);
  m += k.blotchAmp * planar(k.blotch, 24);
  if (grain) m += k.grainAmp * planar(k.grain, 26);
  return m;
}

/**
 * GLSL defining `vec3 rockFace(vec3 albedo)` for the terrain's albedo step, after
 * `detailNoiseGLSL`: the albedo turned to rock as steep as its triangle is, at every level
 * (only the grain waits for `uDetail.x`). Needs `vPositionW` and `vNormalW`.
 */
export function rockGLSL() {
  const k = rockRules;
  const lin = [(k.color >> 16) & 255, (k.color >> 8) & 255, k.color & 255].map((v) => f(Math.pow(v / 255, 2.2))).join(', ');
  return `
float rkHash(vec2 p) {
  p = mod(p, ${f(detailRules.wrap)});
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rkPlanar(vec3 p, vec2 w, float cell, float seed, float fp) {
  float a = sdNoise(p.zy / cell, seed), b = sdNoise(p.xy / cell, seed + 1.0);
  return ((a * w.x + b * w.y) / max(1e-6, w.x + w.y) - 0.5) * 2.0 * sdFade(cell, fp);
}
vec3 rockFace(vec3 albedo) {
#ifdef FORWARD_PASS
  // The triangle's own slope, not the smooth one from its corners.
  vec3 fn = cross(dFdx(vPositionW), dFdy(vPositionW));
  float fl = length(fn);
  if (fl < 1e-8) return albedo;
  vec3 p = vPositionW;
  float deg = degrees(acos(clamp(abs(fn.y) / fl, 0.0, 1.0)));
  float j = (sdNoise(p.xz / ${f(k.jitterCell)}, 20.0) - 0.5) * ${f(2 * k.jitter)};
  vec3 n = normalize(vNormalW);
  // ...and only where the ground is steep as a whole, so no lone steep triangle shows.
  float whole = degrees(acos(clamp(abs(n.y), 0.0, 1.0)));
  float share = smoothstep(${f(k.from)} + j, ${f(k.to)} + j, deg) * smoothstep(${f(k.whole)}, ${f(k.wholeTo)}, whole);
  if (share <= 0.0) return albedo;
  vec3 fw = fwidth(p);
  float fp = max(fw.x, max(fw.y, fw.z));
  float v = p.y / ${f(k.strata)} + ${f(k.lift)} * (sdNoise(p.xz / ${f(k.wobble)}, 21.0) - 0.5) * 2.0;
  float fade = sdFade(${f(k.strata)}, fp);
  float m = 1.0 + (rkHash(vec2(floor(v), 23.0)) - 0.5) * ${f(2 * k.layerAmp)} * fade;
  m -= ${f(k.lineDark)} * (step(fract(v), ${f(k.line)}) - ${f(k.line)}) * fade;
  m += ${f(k.streakAmp)} * sdSigned(p.xz, ${f(k.streak)}, 22.0, fp);
  vec2 w = abs(n.xz);
  m += ${f(k.blotchAmp)} * rkPlanar(p, w, ${f(k.blotch)}, 24.0, fp);
  if (uDetail.x > 0.5) m += ${f(k.grainAmp)} * rkPlanar(p, w, ${f(k.grain)}, 26.0, fp);
  vec3 rock = mix(vec3(${lin}), albedo, ${f(k.keep)}) * m;
  return mix(albedo, rock, share);
#else
  return albedo;
#endif
}
`;
}
