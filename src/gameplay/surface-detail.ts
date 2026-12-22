// Surface detail (specs/35-graphics.md#surface-detail): what the shader works into the painted
// colors of the still scenery on Medium, High and Ultra, from each spot's place in the world. Two parts:
// a texture made in code (`surface-textures.ts`), looked up once a spot, and broad patterns much
// bigger than a tile (blotches, wear, stains) that hide its repeats. Those come from value noise,
// worked out once into a small texture (`detailNoiseTexels`), so the GPU reads it in one filtered
// lookup per layer. The functions here are the shader's recipe in TypeScript, for the tests,
// reading the same texels the same way; `surfaceDetailGLSL` writes it, with the same numbers,
// for the GPU.
import { qualityLevels, type QualityLevel } from '../settings';
import { type SurfaceTexture, surfaceTextures, textureNames, textureRules } from './surface-textures';

/** What the shaders draw better than flat paint (specs/35-graphics.md#up-close-by-level). */
export interface Detail {
  /** The still scenery's textures. */
  textures: boolean;
  /** Vehicles' shiny paint and dark, reflecting glass. */
  shine: boolean;
  /** The sky mirrored in the water. */
  water: boolean;
  /** The rooms behind the shops' display glass. */
  shops: boolean;
  /** See-through smoke, spray and clouds: about as dear as all the rest together. */
  soft: boolean;
}

/** What a graphics level's shaders draw, unless the address forces all of it on or off (`?detail=`). */
export function detailFor(level: QualityLevel, forced: boolean | null = null): Detail {
  const from = (lowest: QualityLevel) => forced ?? qualityLevels.indexOf(level) >= qualityLevels.indexOf(lowest);
  return { textures: from('medium'), shine: from('low'), water: from('low'), shops: from('medium'), soft: from('high') };
}

export const detailRules = {
  /** A pattern fades out as a pixel grows from this share of its finest step to that share. */
  fadeFrom: 0.25,
  fadeTo: 0.5,
  /** Every noise repeats after this many of its cells: the noise texture holds that many across. */
  wrap: 128,
  /** The noise texture's texels to a cell, and so its size: 512 × 512, one byte each. */
  perCell: 4,
  ground: { broad: 9, mid: 2.7, mottle: 0.2, tint: 0.08 },
  asphalt: {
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
  /** Weathering on walls. */
  wall: { stain: 3, stainAmp: 0.08 },
};

/** Which recipe a material uses: the ground, the roads, walls by what they're made of, trees (redwoods with needles) or still props. */
export type DetailKind = 'ground' | 'road' | 'siding' | 'stucco' | 'tree' | 'redwood' | 'prop';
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

/** The ground's broad pattern at (x, z): a multiplier for each of red, green and blue. */
export function groundDetail(x: number, z: number, footprint: number): Rgb {
  const g = detailRules.ground;
  const broad = (detailNoise(x / g.broad, z / g.broad, 1) - 0.5) * detailFade(g.broad, footprint);
  const mid = (detailNoise(x / g.mid, z / g.mid, 2) - 0.5) * detailFade(g.mid, footprint);
  // −0.5 to 0.5: lighter and greener up, darker and more golden down.
  const m = 0.6 * broad + 0.4 * mid;
  const k = 1 + 2 * g.mottle * m;
  const t = 2 * g.tint * m;
  return [k * (1 - t), k * (1 + 0.3 * t), k];
}

/** Asphalt's broad pattern at (x, z), as one multiplier. */
export function asphaltDetail(x: number, z: number, footprint: number) {
  const a = detailRules.asphalt;
  const wear = (detailNoise(x / a.wear, z / a.wear, 5) - 0.5) * 2 * a.wearAmp * detailFade(a.wear, footprint);
  const patch = -a.patchDark * (smoothstep(a.patchFrom, a.patchTo, detailNoise(x / a.patch, z / a.patch, 6)) - a.patchShare) * detailFade(a.patch, footprint);
  return 1 + wear + patch;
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

/** A wall's weathering `u` m along it and `y` m up, as one multiplier. */
export function wallDetail(u: number, y: number, footprint: number) {
  const w = detailRules.wall;
  return 1 + (detailNoise(u / w.stain, y / w.stain, 9) - 0.5) * 2 * w.stainAmp * detailFade(w.stain, footprint);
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
// What's on (Detail): textures, paint and glass, water, shops.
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

/**
 * GLSL for the texture sheet. A pick is a `vec4`: where in the texture (xy, in tiles), which one
 * and how strongly, 0 for none. `stLook` turns it into the multiplier: one lookup a spot,
 * whatever was picked.
 */
export const textureSheetGLSL = `
uniform mediump sampler2DArray uSurfaceTex;
vec3 stLook(vec4 pick) {
  return mix(vec3(1.0), texture(uSurfaceTex, vec3(pick.xy, pick.z)).rgb * 2.0, pick.w);
}
`;

/** GLSL picking `name` at `at` (meters). */
const pick = (name: SurfaceTexture, at: string) => {
  const t = surfaceTextures[name];
  return `vec4((${at}) / ${f(t.meters)}, ${textureNames.indexOf(name).toFixed(1)}, ${f(t.strength)})`;
};
const none = 'vec4(0.0)';

/** GLSL for which way a face runs and how colorful its paint is; `c` is a color as painted. */
const facesGLSL = `
float stSat(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  return hi > 0.0 ? (hi - min(c.r, min(c.g, c.b))) / hi : 0.0;
}
// Meters along a flat upright face and down it.
vec2 stWall(vec3 p, vec3 n) {
  float h = length(n.xz);
  vec2 a = h > 1e-6 ? vec2(-n.z, n.x) / h : vec2(1.0, 0.0);
  return vec2(dot(p.xz, a), -p.y);
}
// Meters across a curved shape's nearest plane: from above, or down one side.
vec2 stPlanar(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return a.y > max(a.x, a.z) ? p.xz : vec2(a.x > a.z ? p.z : p.x, -p.y);
}
`;

/** GLSL for `propTexture`: planks on browns, concrete on warm grays. */
function propGLSL() {
  const { wood, stone } = textureRules;
  return `
vec4 stProp(vec3 c, vec2 at) {
  if (c.r < c.g || c.g < c.b) return ${none};
  float hi = c.r, sat = stSat(c), hue = (c.g - c.b) / max(1e-4, c.r - c.b);
  if (sat >= ${f(wood.from)} && sat <= ${f(wood.to)} && hi < ${f(wood.bright)} && hue > ${f(wood.low)} && hue < ${f(wood.high)}) return ${pick('plank', 'at')};
  if (sat < ${f(stone.gray)} && hi > ${f(stone.from)} && hi < ${f(stone.to)}) return ${pick('concrete', 'at')};
  return ${none};
}
`;
}

function groundGLSL() {
  const g = detailRules.ground;
  return `
vec3 sdGround(vec2 p, float fp) {
  float m = 0.3 * sdSigned(p, ${f(g.broad)}, 1.0, fp) + 0.2 * sdSigned(p, ${f(g.mid)}, 2.0, fp);
  float k = 1.0 + ${f(2 * g.mottle)} * m;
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
  return 1.0 + ${f(a.wearAmp)} * sdSigned(q, ${f(a.wear)}, 5.0, fp) - ${f(a.patchDark)} * seal * sdFade(${f(a.patch)}, fp);
}
float sdPaint(vec2 q, float fp) {
  float worn = smoothstep(${f(p.wearFrom)}, ${f(p.wearTo)}, sdNoise(q / ${f(p.wear)}, 7.0));
  return 1.0 - ${f(p.wearDark)} * (worn - ${f(p.wearShare)}) * sdFade(${f(p.wear)}, fp);
}
`;
}

/**
 * GLSL defining `vec3 surfaceDetail(vec3 albedo)` for the albedo step of the lit shader (see
 * `snowAlbedoPS`): the albedo with `kind`'s detail worked in, or as it was where `uDetail.x` is
 * 0 (Low) or outside the main pass. Needs `detailNoiseGLSL` before it, `vPositionW`,
 * `vNormalW`, the vertex color (its alpha is the depth layer, but on the terrain) and, for the
 * trees, `vSnowP`: where a crown stands when the wind doesn't move it.
 */
export function surfaceDetailGLSL(kind: DetailKind) {
  const r = detailRules,
    t = textureRules;
  const ground = {
    tools: groundGLSL(),
    body: `float edge = ${f(t.grassFrom)} + ${f(t.ragged)} * sdSigned(p.xz, ${f(t.raggedCell)}, 30.0, fp);
  float sat = stSat(c);
  bool grassy = (c.g >= c.r || sat > edge) && !(c.b > c.r && sat < ${f(t.floor)});
  vec4 look = grassy ? ${pick('grass', 'p.xz')} : ${pick('sand', 'p.xz')};
  return albedo * sdGround(p.xz, fp) * stLook(look);`,
  };
  const road = {
    tools: groundGLSL() + roadGLSL() + propGLSL(),
    body: `float sat = stSat(c);
  bool lined = layer > ${f(r.paint.layer - 0.5)};
  vec4 look = ${none};
  if (lined) look = ${none};
  else if (abs(n.y) < ${f(t.standing)}) look = stProp(c, stWall(p, n));
  else if (sat < ${f(t.gray)}) look = max(c.r, max(c.g, c.b)) > ${f(t.pale)} ? ${pick('concrete', 'p.xz')} : ${pick('asphalt', 'p.xz')};
  else if (c.b <= c.r) look = c.g > c.r ? ${pick('grass', 'p.xz')} : ${pick('sand', 'p.xz')};
  vec3 worn = albedo * stLook(look);
  if (lined) return worn * sdPaint(p.xz, fp);
  float asphalt = 1.0 - smoothstep(${f(r.asphalt.grayFrom)}, ${f(r.asphalt.grayTo)}, sat);
  float earth = (c.b > c.r && c.b >= c.g) ? 0.0 : 1.0 - asphalt;
  if (asphalt < 0.001 && earth < 0.001) return worn;
  vec3 k = vec3(1.0 + asphalt * (sdAsphalt(p.xz, fp) - 1.0));
  if (earth > 0.001) k += earth * (sdGround(p.xz, fp) - 1.0);
  return worn * k;`,
  };
  const building = (walls: 'siding' | 'stucco') => ({
    tools: '',
    body: `vec2 at = stWall(p, n);
  bool wall = abs(n.y) < ${f(t.wall)};
  vec4 look = wall ? ${pick(walls, 'at')}
    : n.y > ${f(t.flat)} ? (max(c.r, max(c.g, c.b)) < ${f(t.sill)} ? ${pick('gravel', 'p.xz')} : ${none})
    : n.y > ${f(t.roof)} ? ${pick('shingle', 'vec2(at.x, at.y / max(1e-3, length(n.xz)))')} : ${none};
  // Trim, windows and doors lie in layers over the wall.
  if (layer > 0.5) { look.w = 0.0; wall = false; }
  float worn = wall ? 1.0 + ${f(r.wall.stainAmp)} * sdSigned(at, ${f(r.wall.stain)}, 9.0, fp) : 1.0;
  return albedo * worn * stLook(look);`,
  });
  const tree = (redwood: boolean) => ({
    tools: '',
    body: `vec2 at = stPlanar(vSnowP.xyz, n);
  vec4 look = c.g > c.r * ${f(t.leafy)} ? ${pick(redwood ? 'needle' : 'leaf', 'at')} : ${pick('bark', 'vec2(at.x, at.y * 0.5)')};
  return albedo * stLook(look);`,
  });
  const { tools, body } =
    kind === 'ground' ? ground
    : kind === 'road' ? road
    : kind === 'tree' || kind === 'redwood' ? tree(kind === 'redwood')
    : kind === 'prop' ? {
      tools: propGLSL(),
      body: `vec4 look = stProp(c, abs(n.y) > 0.7 ? p.xz : stPlanar(p, n));
  if (layer > 127.5) look.w = 0.0;
  return albedo * stLook(look);`,
    }
    : building(kind);
  return `${textureSheetGLSL}${facesGLSL}${tools}
vec3 surfaceDetail(vec3 albedo) {
#ifdef FORWARD_PASS
  if (uDetail.x < 0.5) return albedo;
  #ifdef STD_DIFFUSE_VERTEX
  vec4 vc = vVertexColor;
  #else
  vec4 vc = vec4(1.0);
  #endif
  float layer = (1.0 - vc.a) * 255.0;
  // As painted (sRGB, roughly).
  vec3 c = sqrt(saturate(vc.rgb));
  vec3 p = vPositionW, n = normalize(vNormalW);
  vec3 w = fwidth(p);
  float fp = max(w.x, max(w.y, w.z));
  ${body}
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
 * with `seams`, their seams), stains and blotches. The rock texture goes over it on Medium, High and Ultra.
 */
export function rockDetail(p: [number, number, number], n: [number, number, number], footprint: number, seams = true) {
  const k = rockRules;
  const [x, y, z] = p;
  const { layer, up } = rockLayer(p);
  const fade = detailFade(k.strata, footprint);
  let m = 1 + (detailHash(layer, 23) - 0.5) * 2 * k.layerAmp * fade;
  if (seams) m -= k.lineDark * ((up < k.line ? 1 : 0) - k.line) * fade;
  m += (detailNoise(x / k.streak, z / k.streak, 22) - 0.5) * 2 * k.streakAmp * detailFade(k.streak, footprint);
  // The blotches on the faces' own planes: east-west faces across x, the others across z.
  const wx = Math.abs(n[0]),
    wz = Math.abs(n[2]),
    sum = Math.max(1e-6, wx + wz);
  const planar = (cell: number, seed: number) => ((detailNoise(z / cell, y / cell, seed) * wx + detailNoise(x / cell, y / cell, seed + 1) * wz) / sum - 0.5) * 2 * detailFade(cell, footprint);
  m += k.blotchAmp * planar(k.blotch, 24);
  return m;
}

/**
 * GLSL defining `vec3 rockFace(vec3 albedo)` for the terrain's albedo step, after
 * `detailNoiseGLSL` and the ground's `surfaceDetailGLSL`: the albedo turned to rock as steep as
 * its triangle is, at every level (only its texture waits for `uDetail.x`). Needs `vPositionW` and `vNormalW`.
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
  vec3 rock = mix(vec3(${lin}), albedo, ${f(k.keep)}) * m;
  if (uDetail.x > 0.5) rock *= stLook(${pick('rock', 'w.x > w.y ? p.zy : p.xy')});
  return mix(albedo, rock, share);
#else
  return albedo;
#endif
}
`;
}
