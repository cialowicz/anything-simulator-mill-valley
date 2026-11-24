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
