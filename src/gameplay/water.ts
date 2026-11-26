// The bay's surface: four waves traveling with the wind, calming in the shallows, plus ripples
// spreading from swimmers, splashes, vehicles and raindrops. The same numbers drive the
// shader that draws the water and the game that floats things on it.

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
}

const g = 9.81;
const lengths = [14, 9, 5.5, 3.2];
const shares = [0.4, 0.3, 0.2, 0.1];
const turns = [-0.35, 0.2, 0.55, -0.6];
const phases = [0, 1.7, 4.1, 2.6];

/** Total wave height (sum of amplitudes) for a wind speed in m/s. */
export const waveAmplitude = (wind: number) => 0.08 + 0.035 * wind;

/** The four waves for a wind blowing toward `direction` (radians from +x toward +z). */
export function waveSet(wind: number, direction: number): Wave[] {
  const total = waveAmplitude(wind);
  // Longer waves in stronger wind.
  const stretch = 0.6 + wind / 16;
  return lengths.map((l, i) => {
    const lambda = l * stretch;
    const k = (2 * Math.PI) / lambda;
    const a = direction + turns[i];
    return { dx: Math.cos(a), dz: Math.sin(a), k, omega: Math.sqrt(g * k), amp: total * shares[i], phase: phases[i] };
  });
}

/** How much of the waves reach water this deep: all of them past 2 m. */
export const shallows = (depth: number) => Math.max(0, Math.min(1, depth / 2));

/** Height of the surface above sea level at (x, z) and time t, over water `depth` deep. */
export function waveHeight(x: number, z: number, t: number, set: Wave[], depth: number) {
  let h = 0;
  for (const w of set) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
  return h * shallows(depth);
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
export const swellAmplitude = (wind: number) => 0.35 + 0.035 * wind;

export function swellSet(wind: number): Wave[] {
  const total = swellAmplitude(wind);
  const base = Math.atan2(swellHeading.dz, swellHeading.dx);
  return swellLengths.map((lambda, i) => {
    const k = (2 * Math.PI) / lambda;
    const a = base + swellTurns[i];
    return { dx: Math.cos(a), dz: Math.sin(a), k, omega: Math.sqrt(g * k), amp: total * swellShares[i], phase: swellPhases[i] };
  });
}

/** The swell before it meets the shallows or the shelter of the land. */
function rawSwell(x: number, z: number, t: number, set: Wave[]) {
  let h = 0;
  for (const w of set) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
  return h;
}

/** Swell height at (x, z) over water `depth` deep that is `exposure` open to the Pacific. */
export function swellHeight(x: number, z: number, t: number, set: Wave[], depth: number, exposure: number) {
  if (exposure <= 0 || depth <= 0) return 0;
  return rawSwell(x, z, t, set) * exposure * Math.min(1, depth / 3);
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
    for (const r of this.active(t)) h += rippleAt(Math.hypot(x - r.x, z - r.z), t - r.t0, r.strength);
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
export function waveShaderSource() {
  return `
uniform vec4 uWaves[4];   // (dx·k, dz·k, omega, amp)
uniform vec4 uPhases;
uniform vec4 uRipples[16]; // (x, z, age, strength)
uniform float uTime;
uniform vec4 uSwell[2];   // (dx·k, dz·k, omega, amp)
uniform vec3 uSwellPhases; // (phase 0, phase 1, total amplitude)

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

float waveHeight(vec2 p, float depth) {
  float h = 0.0;
  h += uWaves[0].w * sin(dot(uWaves[0].xy, p) - uWaves[0].z * uTime + uPhases.x);
  h += uWaves[1].w * sin(dot(uWaves[1].xy, p) - uWaves[1].z * uTime + uPhases.y);
  h += uWaves[2].w * sin(dot(uWaves[2].xy, p) - uWaves[2].z * uTime + uPhases.z);
  h += uWaves[3].w * sin(dot(uWaves[3].xy, p) - uWaves[3].z * uTime + uPhases.w);
  h *= clamp(depth / 2.0, 0.0, 1.0);
  for (int i = 0; i < 16; i++) h += rippleAt(length(p - uRipples[i].xy), uRipples[i].z, uRipples[i].w);
  return h;
}
`;
}

/** Packs a wave set into the shader's uniforms. */
export function waveUniforms(set: Wave[]) {
  return {
    waves: set.flatMap((w) => [w.dx * w.k, w.dz * w.k, w.omega, w.amp]),
    phases: set.map((w) => w.phase),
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

/** The name of the water at (x, z), for the location panel. */
export function waterName(x: number, z: number) {
  // The Mt. Tamalpais watershed's lakes, drowned into fjords open to the sea (specs/03-mill-valley-map.md).
  if (x > -10800 && x < -1800 && z > -7000 && z < -3300) return 'Lagunitas Fjord';
  // West of the Marin Headlands, and off their south shore out to Point Bonita.
  if (x < -2000 || (x < 2500 && z > 7000)) return 'Pacific Ocean';
  if (inRing(richardsonBay, x, z)) return 'Richardson Bay';
  if (x < 8000 && z > 8000) return 'Golden Gate';
  return 'San Francisco Bay';
}
