// The bay's surface: four Gerstner waves traveling with the wind, calming in the shallows,
// plus ripples spreading from swimmers, splashes, vehicles and raindrops, and boats' wakes
// (src/gameplay/wakes.ts). The same numbers drive the shader that draws the water and the
// game that floats things on it.

export interface Wave {
  /** Unit direction of travel. */
  dx: number;
  dz: number;
  /** Wavenumber, 2π/λ. */
  k: number;
  /** Angular frequency: √(g·k) for deep water. */
  omega: number;
  amp: number;
  phase: number;
  /** Steepness, 0–1: the water's sideways motion is `q·amp`, bunching it into sharp crests. */
  q: number;
}

const g = 9.81;
const lengths = [14, 9, 5.5, 3.2];
const shares = [0.4, 0.3, 0.2, 0.1];
const turns = [-0.35, 0.2, 0.55, -0.6];
const phases = [0, 1.7, 4.1, 2.6];

/** Total wave height (sum of amplitudes) for a wind speed in m/s: it grows with the square of the wind. */
export const waveAmplitude = (wind: number) => 0.08 + 0.02 * wind + 0.0016 * wind * wind;

/** How steep (Gerstner) the waves and swell are in a wind of `wind` m/s: gentle when calm, peaked in a storm. */
export const waveSteepness = (wind: number) => Math.min(1, 0.3 + 0.045 * wind);

/** How tightly a set of waves can bunch the water at worst; under 1, a crest never curls over. */
export const fold = (set: Wave[]) => set.reduce((s, w) => s + w.q * w.k * w.amp, 0);

/** The four waves for a wind blowing toward `direction` (radians from +x toward +z). */
export function waveSet(wind: number, direction: number): Wave[] {
  const total = waveAmplitude(wind);
  // Longer waves in stronger wind.
  const stretch = 0.6 + wind / 16;
  return lengths.map((l, i) => {
    const lambda = l * stretch;
    const k = (2 * Math.PI) / lambda;
    const a = direction + turns[i];
    return { dx: Math.cos(a), dz: Math.sin(a), k, omega: Math.sqrt(g * k), amp: total * shares[i], phase: phases[i], q: waveSteepness(wind) };
  });
}

/** How much of the waves reach water this deep: all of them past 2 m. */
export const shallows = (depth: number) => Math.max(0, Math.min(1, depth / 2));

/**
 * Height above sea level of the point of water that rests at (x, z), at time t, over water
 * `depth` deep. (Gerstner waves also move it sideways: see `waveShift`.)
 */
export function waveHeight(x: number, z: number, t: number, set: Wave[], depth: number) {
  let h = 0;
  for (const w of set) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
  return h * shallows(depth);
}

/** How far the point of water resting at (x, z) is moved sideways at time t, scaled by `scale`. */
export function waveShift(x: number, z: number, t: number, set: Wave[], scale: number): [number, number] {
  let dx = 0,
    dz = 0;
  for (const w of set) {
    const c = w.q * w.amp * Math.cos(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    dx += c * w.dx;
    dz += c * w.dz;
  }
  return [dx * scale, dz * scale];
}

// ---------------------------------------------------------------------------------------
// The Pacific: long swell from the south-south-west, and surf where it breaks.

/** Unit direction the swell travels: toward the north-north-east, onto the beaches. */
const swellHeading = { dx: 0.45, dz: -0.893 };
const swellLengths = [90, 140];
const swellShares = [0.6, 0.4];
const swellTurns = [-0.17, 0.21];
const swellPhases = [0.9, 3.3];

/** Total swell height (sum of amplitudes) for a wind speed in m/s. */
export const swellAmplitude = (wind: number) => 0.35 + 0.0055 * wind * wind;

export function swellSet(wind: number): Wave[] {
  const total = swellAmplitude(wind);
  const base = Math.atan2(swellHeading.dz, swellHeading.dx);
  return swellLengths.map((lambda, i) => {
    const k = (2 * Math.PI) / lambda;
    const a = base + swellTurns[i];
    return { dx: Math.cos(a), dz: Math.sin(a), k, omega: Math.sqrt(g * k), amp: total * swellShares[i], phase: swellPhases[i], q: waveSteepness(wind) };
  });
}

/** The swell before it meets the shallows or the shelter of the land. */
function rawSwell(x: number, z: number, t: number, set: Wave[]) {
  let h = 0;
  for (const w of set) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
  return h;
}

/** How much of the swell reaches water `depth` deep that is `exposure` open to the Pacific. */
export const swellReach = (depth: number, exposure: number) => (exposure <= 0 || depth <= 0 ? 0 : exposure * Math.min(1, depth / 3));

/** Swell height at (x, z) over water `depth` deep that is `exposure` open to the Pacific. */
export function swellHeight(x: number, z: number, t: number, set: Wave[], depth: number, exposure: number) {
  if (exposure <= 0 || depth <= 0) return 0;
  return rawSwell(x, z, t, set) * swellReach(depth, exposure);
}

// ---------------------------------------------------------------------------------------
// The whole sea: wind waves, swell and wakes, and finding its height at a spot.

/** Everything that shapes the water's surface. */
export interface Sea {
  waves: Wave[];
  swell: Wave[];
  /** Depth of the floor below sea level, m (negative on land). */
  depth(x: number, z: number): number;
  /** How open the water is to the Pacific swell, 0–1. */
  exposure(x: number, z: number): number;
  /** Boats' wakes, calmed in the shallows like the waves. */
  wakes?: { height(x: number, z: number, t: number, owner?: string): number };
}

/** Where the point of water resting at (x0, z0) is at time t, and its height from waves and swell. */
export function seaAt(sea: Sea, x0: number, z0: number, t: number) {
  const out = { x: 0, z: 0, height: 0, depth: 0 };
  moveWater(sea, x0, z0, t, out);
  return out;
}

/** `seaAt` into `out`, without allocating: it runs a few times for every float point, every step. */
function moveWater(sea: Sea, x0: number, z0: number, t: number, out: { x: number; z: number; height: number; depth: number }) {
  const depth = sea.depth(x0, z0);
  const shallow = shallows(depth),
    open = swellReach(depth, sea.exposure(x0, z0));
  let x = x0,
    z = z0,
    height = 0;
  if (shallow > 0)
    for (const w of sea.waves) {
      const theta = w.k * (w.dx * x0 + w.dz * z0) - w.omega * t + w.phase;
      const c = w.q * w.amp * Math.cos(theta) * shallow;
      x += c * w.dx;
      z += c * w.dz;
      height += w.amp * Math.sin(theta) * shallow;
    }
  if (open > 0)
    for (const w of sea.swell) {
      const theta = w.k * (w.dx * x0 + w.dz * z0) - w.omega * t + w.phase;
      const c = w.q * w.amp * Math.cos(theta) * open;
      x += c * w.dx;
      z += c * w.dz;
      height += w.amp * Math.sin(theta) * open;
    }
  out.x = x;
  out.z = z;
  out.height = height;
  out.depth = depth;
}

/** At most this many steps to find the point of water that has moved to a spot; it stops sooner, within a millimeter. */
const inverseSteps = 6;
const moved = { x: 0, z: 0, height: 0, depth: 0 };

/**
 * The surface's height above sea level at (x, z) and time t: the waves and swell of the point
 * of water that has moved there (found in a few fixed-point steps; they converge because the
 * sea's fold stays under 1), plus wakes calmed by its depth. A hull `owner` doesn't feel its
 * own newest wake.
 */
export function seaSurface(sea: Sea, x: number, z: number, t: number, owner?: string) {
  let x0 = x,
    z0 = z;
  moveWater(sea, x0, z0, t, moved);
  for (let i = 0; i < inverseSteps; i++) {
    const ex = moved.x - x,
      ez = moved.z - z;
    if (ex * ex + ez * ez < 1e-6) break;
    x0 -= ex;
    z0 -= ez;
    moveWater(sea, x0, z0, t, moved);
  }
  const height = moved.height,
    depth = moved.depth;
  const wake = sea.wakes ? sea.wakes.height(x, z, t, owner) * shallows(depth) : 0;
  return { height: height + wake, depth };
}

const smoothstep = (a: number, b: number, v: number) => {
  const q = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return q * q * (3 - 2 * q);
};

/**
 * Surf foam, 0–1, on open water: swell crests breaking where it's shallower than 6 m, and
 * whitewater rolling on through the last 2.5 m, thickest on each wave's face.
 */
export function surf(x: number, z: number, t: number, set: Wave[], depth: number, exposure: number) {
  if (exposure <= 0 || depth >= 6) return 0;
  const total = set.reduce((s, w) => s + w.amp, 0);
  const r = rawSwell(x, z, t, set) / total;
  const crest = (1 - smoothstep(2, 6, depth)) * smoothstep(0.05, 0.55, r);
  const white = (1 - smoothstep(0.4, 2.5, depth)) * (0.35 + 0.65 * smoothstep(-0.4, 0.4, r));
  return exposure * Math.min(1, crest + white);
}

/** How open each patch of water is to the Pacific swell, on a coarse grid. */
export interface OceanField {
  minX: number;
  minZ: number;
  cell: number;
  cols: number;
  rows: number;
  /** 0 (land or sheltered) to 1 (open ocean), row-major from the north-west. */
  data: Float32Array;
}

/**
 * Sweeps in from the swell's direction: each water cell is as open as the water just upwind
 * of it, averaged over three headings ±35° about the swell, so land casts a shadow that
 * softens with distance. Leaving the map upwind counts as open only where `openSea` says
 * that edge is the Pacific.
 */
export function oceanField(terrain: { minX: number; minZ: number; maxX: number; maxZ: number; heightAt(x: number, z: number): number }, options: { cell?: number; openSea: (x: number, z: number) => boolean }): OceanField {
  const cell = options.cell ?? 20;
  const { minX, minZ } = terrain;
  const cols = Math.floor((terrain.maxX - minX) / cell) + 1,
    rows = Math.floor((terrain.maxZ - minZ) / cell) + 1;
  const data = new Float32Array(cols * rows);
  const water = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) water[r * cols + c] = terrain.heightAt(minX + c * cell, minZ + r * cell) < 0 ? 1 : 0;
  // Upwind sample offsets, in cells: two cells back along each heading.
  const base = Math.atan2(swellHeading.dz, swellHeading.dx);
  const back = [-0.61, 0, 0.61].map((turn) => ({ c: -2 * Math.cos(base + turn), r: -2 * Math.sin(base + turn) }));
  // Every bilinear corner of an upwind sample lies upwind of the cell, so sweep in order.
  const order = Array.from({ length: cols * rows }, (_, i) => i).filter((i) => water[i]);
  const along = (i: number) => (i % cols) * swellHeading.dx + Math.floor(i / cols) * swellHeading.dz;
  order.sort((a, b) => along(a) - along(b));
  const sample = (gc: number, gr: number) => {
    if (gc < 0 || gr < 0 || gc > cols - 1 || gr > rows - 1) return options.openSea(minX + gc * cell, minZ + gr * cell) ? 1 : 0;
    const c = Math.min(Math.floor(gc), cols - 2),
      r = Math.min(Math.floor(gr), rows - 2);
    const fc = gc - c,
      fr = gr - r,
      i = r * cols + c;
    return (data[i] * (1 - fc) + data[i + 1] * fc) * (1 - fr) + (data[i + cols] * (1 - fc) + data[i + cols + 1] * fc) * fr;
  };
  for (const i of order) {
    const c = i % cols,
      r = Math.floor(i / cols);
    let sum = 0;
    for (const b of back) sum += sample(c + b.c, r + b.r);
    data[i] = sum / back.length;
  }
  return { minX, minZ, cell, cols, rows, data };
}

/** Openness at (x, z), interpolated; 0 off the field. */
export function exposureAt(f: OceanField, x: number, z: number) {
  const gc = (x - f.minX) / f.cell,
    gr = (z - f.minZ) / f.cell;
  if (gc < 0 || gr < 0 || gc > f.cols - 1 || gr > f.rows - 1) return 0;
  const c = Math.min(Math.floor(gc), f.cols - 2),
    r = Math.min(Math.floor(gr), f.rows - 2);
  const fc = gc - c,
    fr = gr - r,
    i = r * f.cols + c;
  const d = f.data;
  return (d[i] * (1 - fc) + d[i + 1] * fc) * (1 - fr) + (d[i + f.cols] * (1 - fc) + d[i + f.cols + 1] * fc) * fr;
}

/** Packs the swell into the shader's uniforms. */
export function swellUniforms(set: Wave[]) {
  return {
    waves: set.flatMap((w) => [w.dx * w.k, w.dz * w.k, w.omega, w.amp]),
    phases: set.map((w) => w.phase),
    chop: set.map((w) => w.q),
    total: set.reduce((s, w) => s + w.amp, 0),
  };
}

/** Ripple rings spreading from points on the water. */
export interface Ripple {
  x: number;
  z: number;
  t0: number;
  strength: number;
}

export const rippleLife = 3;
const rippleSpeed = 1.5;
const rippleCount = 16;

export class Ripples {
  private list: Ripple[] = [];

  /** Adds a ripple; the oldest goes when there are already 16. */
  add(x: number, z: number, t: number, strength: number) {
    this.list.push({ x, z, t0: t, strength });
    if (this.list.length > rippleCount) this.list.shift();
  }

  active(t: number) {
    return this.list.filter((r) => t - r.t0 < rippleLife);
  }

  /** Extra surface height from ripples (same formula as the shader). */
  height(x: number, z: number, t: number) {
    let h = 0;
    for (const r of this.list) h += rippleAt(Math.hypot(x - r.x, z - r.z), t - r.t0, r.strength);
    return h;
  }
}

/** One ripple's height at distance d, `age` seconds old. */
export function rippleAt(d: number, age: number, strength: number) {
  if (age < 0 || age >= rippleLife) return 0;
  const front = rippleSpeed * age;
  if (d > front + 0.5) return 0;
  return strength * 0.06 * Math.sin(8 * (d - front)) * (1 - age / rippleLife) * Math.exp(-d * 0.3);
}

/** GLSL for the same waves and ripples, for the water shader. */
export function waveShaderSource(fragment = false) {
  return `
uniform vec4 uWaves[4];   // (dx·k, dz·k, omega, amp)
uniform vec4 uPhases;
uniform vec4 uChop;       // each wave's steepness q
uniform vec4 uRipples[16]; // (x, z, age, strength)
uniform float uTime;
uniform vec4 uSwell[2];   // (dx·k, dz·k, omega, amp)
uniform vec3 uSwellPhases; // (phase 0, phase 1, total amplitude)
uniform vec2 uSwellChop;

float rawSwell(vec2 p) {
  return uSwell[0].w * sin(dot(uSwell[0].xy, p) - uSwell[0].z * uTime + uSwellPhases.x)
       + uSwell[1].w * sin(dot(uSwell[1].xy, p) - uSwell[1].z * uTime + uSwellPhases.y);
}
float swellHeight(vec2 p, float depth, float exposure) {
  return rawSwell(p) * exposure * clamp(depth / 3.0, 0.0, 1.0);
}
float surf(vec2 p, float depth, float exposure) {
  float r = rawSwell(p) / max(0.001, uSwellPhases.z);
  float crest = (1.0 - smoothstep(2.0, 6.0, depth)) * smoothstep(0.05, 0.55, r);
  float white = (1.0 - smoothstep(0.4, 2.5, depth)) * (0.35 + 0.65 * smoothstep(-0.4, 0.4, r));
  return exposure * min(1.0, crest + white);
}

float rippleAt(float d, float age, float strength) {
  if (age < 0.0 || age >= ${rippleLife.toFixed(1)}) return 0.0;
  float front = ${rippleSpeed.toFixed(2)} * age;
  if (d > front + 0.5) return 0.0;
  return strength * 0.06 * sin(8.0 * (d - front)) * (1.0 - age / ${rippleLife.toFixed(1)}) * exp(-d * 0.3);
}

float rippleHeight(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 16; i++) h += rippleAt(length(p - uRipples[i].xy), uRipples[i].z, uRipples[i].w);
  return h;
}

// One Gerstner wave's (sideways x, height, sideways z) for the water resting at p.
vec3 gerstner(vec4 w, float phase, float q, vec2 p) {
  float theta = dot(w.xy, p) - w.z * uTime + phase;
  vec2 d = w.xy / max(1e-6, length(w.xy));
  float c = q * w.w * cos(theta);
  return vec3(d.x * c, w.w * sin(theta), d.y * c);
}

// Where the waves and swell move the water resting at p: (sideways x, height, sideways z).
// 'shallow' calms the wind waves (depth / 2 m), 'open' the swell (its reach).
vec3 seaOffset(vec2 p, float shallow, float open) {
  vec3 o = gerstner(uWaves[0], uPhases.x, uChop.x, p) + gerstner(uWaves[1], uPhases.y, uChop.y, p)
         + gerstner(uWaves[2], uPhases.z, uChop.z, p) + gerstner(uWaves[3], uPhases.w, uChop.w, p);
  o *= shallow;
  if (open > 0.0) o += (gerstner(uSwell[0], uSwellPhases.x, uSwellChop.x, p) + gerstner(uSwell[1], uSwellPhases.y, uSwellChop.y, p)) * open;
  return o;
}

${fragment ? `
// Project the wave vector onto each screen axis. Preserve wavelengths of
// six pixels or more, then roll off to zero at two pixels per cycle.
vec4 wavePixel;
float resolvedWave(vec2 k) {
  vec2 shift = abs(vec2(dot(wavePixel.xy, k), dot(wavePixel.zw, k)));
  float phaseStep = max(shift.x, shift.y);
  return 1.0 - smoothstep(1.0472, 3.1416, phaseStep);
}
` : ''}
// One wave's share of the surface's slope (d height / d x, d height / d z) and of how it
// bunches the water (xx, zz, xz), for the water resting at p, times 'scale'.
void gerstnerSlope(vec4 w, float phase, float q, vec2 p, float scale, inout vec2 slope, inout vec3 bunch) {
  float theta = dot(w.xy, p) - w.z * uTime + phase;
  float k = max(1e-6, length(w.xy));
  vec2 d = w.xy / k;
  float ka = k * w.w * scale${fragment ? ' * resolvedWave(w.xy)' : ''};
  slope += ka * cos(theta) * d;
  bunch += q * ka * sin(theta) * vec3(d.x * d.x, d.y * d.y, d.x * d.y);
}

// The sea's shape at the water resting at p: (slope x, slope z, Jacobian, normal's up part).
// The Jacobian is 1 on flat water and falls toward 0 where crests bunch up: whitecaps.
vec4 seaShape(vec2 p, float shallow, float open) {
  vec2 slope = vec2(0.0);
  vec3 b = vec3(0.0);
  gerstnerSlope(uWaves[0], uPhases.x, uChop.x, p, shallow, slope, b);
  gerstnerSlope(uWaves[1], uPhases.y, uChop.y, p, shallow, slope, b);
  gerstnerSlope(uWaves[2], uPhases.z, uChop.z, p, shallow, slope, b);
  gerstnerSlope(uWaves[3], uPhases.w, uChop.w, p, shallow, slope, b);
  if (open > 0.0) {
    gerstnerSlope(uSwell[0], uSwellPhases.x, uSwellChop.x, p, open, slope, b);
    gerstnerSlope(uSwell[1], uSwellPhases.y, uSwellChop.y, p, open, slope, b);
  }
  return vec4(slope, (1.0 - b.x) * (1.0 - b.y) - b.z * b.z, 1.0 - b.x - b.y);
}
`;
}

/** Packs a wave set into the shader's uniforms. */
export function waveUniforms(set: Wave[]) {
  return {
    waves: set.flatMap((w) => [w.dx * w.k, w.dz * w.k, w.omega, w.amp]),
    phases: set.map((w) => w.phase),
    chop: set.map((w) => w.q),
  };
}

/**
 * Whether the map's edge at `x` faces the open Pacific: the whole west edge, and the south
 * edge out to about Lands End. Past that, San Francisco stands between it and the swell.
 */
export const pacificEdge = (x: number) => x < 3500;

// Richardson Bay, between Sausalito, Mill Valley's shore and Belvedere, in world meters.
const richardsonBay = [
  { x: 6236, z: 5954 },
  { x: 7641, z: 4953 },
  { x: 6851, z: 1503 },
  { x: 2460, z: 500 },
  { x: 1100, z: 1200 },
  { x: 1100, z: 3200 },
  { x: 2020, z: 3700 },
  { x: 4216, z: 5177 },
];
function inRing(ring: { x: number; z: number }[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

// The Mt. Tamalpais watershed's lakes drowned into fjords, with Lagunitas Creek's gorge below
// Alpine Dam (specs/03-mill-valley-map.md#the-fjords).
const lagunitasFjord = [
  { x: -9000, z: -4300 },
  { x: -8100, z: -3000 },
  { x: -6500, z: -2900 },
  { x: -5300, z: -3600 },
  { x: -3700, z: -4000 },
  { x: -3700, z: -4800 },
  { x: -4400, z: -5900 },
  { x: -5700, z: -6250 },
  { x: -7000, z: -6250 },
  { x: -7600, z: -5600 },
  { x: -7900, z: -4700 },
  { x: -8600, z: -4700 },
];

/** The name of the water at (x, z), for the location panel. */
export function waterName(x: number, z: number) {
  if (inRing(lagunitasFjord, x, z)) return 'Lagunitas Fjord';
  // The drowned valleys either side of the Meadow Club (specs/03-mill-valley-map.md#the-drowned-valleys).
  if (x > -13500 && x < -6800 && z > -8000 && z < -3500) return 'Kent Sound';
  if (x > -5200 && x < -1800 && z > -7400 && z < -4900) return 'Phoenix Inlet';
  // West of the Marin Headlands, and off their south shore out to Point Bonita.
  if (x < -2000 || (x < 2500 && z > 7000)) return 'Pacific Ocean';
  if (inRing(richardsonBay, x, z)) return 'Richardson Bay';
  if (x < 8000 && z > 8000) return 'Golden Gate';
  return 'San Francisco Bay';
}

/**
 * The flat water out past the waves: a square of `cells` × `cells` centered on the map, wide
 * enough to cover it and run on `margin` meters past every edge, out to the horizon.
 */
export function flatSea(map: { minX: number; minZ: number; maxX: number; maxZ: number }, margin = 40_000, cells = 36) {
  const span = Math.max(map.maxX - map.minX, map.maxZ - map.minZ) + 2 * margin;
  return { x: (map.minX + map.maxX) / 2, z: (map.minZ + map.maxZ) / 2, cells, spacing: Math.ceil(span / cells) };
}
