// Boats' wakes (specs/20-water.md#wakes). A moving hull drops wave sources at its stern; each
// sends out a ring spreading at a third of the hull's speed. A third is sin 19.5°, so the
// rings' edges line up into the two arms of a Kelvin wake at any speed. The game floats
// things on the same rings the water shader draws.

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (a: number, b: number, v: number) => {
  const q = clamp((v - a) / (b - a), 0, 1);
  return q * q * (3 - 2 * q);
};

export const wakeRules = {
  /** A ring fades out over this long, s. */
  life: 8,
  /** It rises over this long after it's dropped, s. */
  rise: 0.6,
  /** A hull doesn't feel its own sources younger than this, s. */
  grace: 1.5,
  /** The most sources alive at once. */
  max: 256,
  /** Sources the shader draws, those nearest the camera. */
  drawn: 48,
  /** Slower than this, m/s, a hull ripples instead. */
  minSpeed: 2,
  /** The wake reaches full size at this speed, m/s. */
  fullSpeed: 6,
  /** Wake size per cube root of tonnes, m. */
  scale: 0.17,
  /** Sources at most this far apart, m, and at least this often, s. */
  maxSpacing: 6,
  maxInterval: 0.6,
  /** Sources this many crest widths apart. */
  spacing: 1.5,
};

/** How fast a source's ring spreads, m/s, for a hull going `v` m/s. */
export const wakeSpread = (v: number) => Math.max(0.8, v / 3);

/** Half-width of its crest, m, once it has spread. */
export const wakeWidth = (v: number) => clamp(0.6 + 0.18 * v, 1.2, 4);

/** A young ring's crest is no wider than this, m, for a ring `radius` m across, so the arms start right at the stern. */
export const youngWidth = (radius: number) => 0.4 + 0.6 * radius;

/** How far apart a hull going `v` m/s drops its sources, m. */
export const wakeSpacing = (v: number) => Math.min(wakeRules.maxSpacing, wakeRules.spacing * wakeWidth(v));

/** A hull's wake size from its weight, kg. */
export const wakeSize = (mass: number) => wakeRules.scale * Math.cbrt(mass / 1000);

/** The ring's profile across it, `u` crest widths out from its radius: a crest with a shallower trough inside. */
export function wakeProfile(u: number) {
  if (u > 3 || u < -4.5) return 0;
  return Math.exp(-u * u) - 0.6 * Math.exp(-((u + 1.6) ** 2));
}

export interface WakeSource {
  owner: string;
  x: number;
  z: number;
  t0: number;
  /** Full height, m. */
  amp: number;
  /** The hull's speed as it was dropped, m/s. */
  v: number;
}

/** A source's ring at time t: its radius, crest half-width and height now (0 once gone). */
function ring(s: WakeSource, t: number) {
  const age = t - s.t0;
  if (age < 0 || age >= wakeRules.life) return null;
  const radius = wakeSpread(s.v) * age;
  const amp = (s.amp * smoothstep(0, wakeRules.rise, age) * (1 - age / wakeRules.life)) / Math.sqrt(1 + radius / 8);
  return { radius, width: Math.min(wakeWidth(s.v), youngWidth(radius)), amp, age };
}

export class Wakes {
  private list: WakeSource[] = [];
  /** Where and when each hull last dropped a source. */
  private last = new Map<string, { x: number; z: number; t: number }>();
  /** Where each moving hull's stern is now, for the prop wash. */
  private sterns = new Map<string, { x: number; z: number }>();

  add(owner: string, x: number, z: number, t: number, amp: number, v: number) {
    this.list.push({ owner, x, z, t0: t, amp, v });
    if (this.list.length > wakeRules.max) this.list.splice(0, this.list.length - wakeRules.max);
  }

  /**
   * A hull `owner` of `mass` kg with its stern at (x, z), going `speed` m/s at time t: drops
   * a source when it has gone far enough or long enough since the last.
   */
  trail(owner: string, x: number, z: number, speed: number, mass: number, t: number) {
    if (speed < wakeRules.minSpeed) {
      this.forget(owner);
      return;
    }
    this.sterns.set(owner, { x, z });
    const last = this.last.get(owner);
    const spacing = wakeSpacing(speed);
    if (last && Math.hypot(x - last.x, z - last.z) < spacing && t - last.t < wakeRules.maxInterval && t >= last.t) return;
    this.add(owner, x, z, t, wakeSize(mass) * Math.min(1, speed / wakeRules.fullSpeed), speed);
    this.last.set(owner, { x, z, t });
  }

  /** Stops tracking a hull: its next source starts a fresh trail. */
  forget(owner: string) {
    this.last.delete(owner);
    this.sterns.delete(owner);
  }

  /** The sources whose rings haven't faded yet, oldest first. */
  active(t: number) {
    return this.list.filter((s) => t - s.t0 < wakeRules.life);
  }

  /** Lets go of faded sources. */
  prune(t: number) {
    if (this.list.length && t - this.list[0].t0 >= wakeRules.life) this.list = this.active(t);
  }

  /** The wakes' height at (x, z) and time t; a hull `owner` doesn't feel its own newest sources. */
  height(x: number, z: number, t: number, owner?: string) {
    let h = 0;
    const { life, grace } = wakeRules;
    for (const s of this.list) {
      const age = t - s.t0;
      if (age < 0 || age >= life || (owner !== undefined && s.owner === owner && age < grace)) continue;
      const dx = x - s.x,
        dz = z - s.z;
      // Cheap rejection before the square root: outside the ring's reach or well inside it.
      const radius = wakeSpread(s.v) * age,
        width = wakeWidth(s.v);
      const outer = radius + 3 * width;
      const d2 = dx * dx + dz * dz;
      if (d2 > outer * outer) continue;
      const inner = radius - 4.5 * width;
      if (inner > 0 && d2 < inner * inner) continue;
      const r = ring(s, t)!;
      h += r.amp * wakeProfile((Math.sqrt(d2) - r.radius) / r.width);
    }
    return h;
  }

  /**
   * The shader's uniforms: the `wakeRules.drawn` sources whose rings reach nearest the camera,
   * as (x, z, radius, height now), (crest half-width, youth for foam, 0, 0) and the prop wash
   * churned up behind the stern: a band from the source to the next one the hull dropped (or to
   * its stern now), as (to x, to z, half-width, whiteness). Unused slots are flat.
   */
  uniforms(t: number, eye: { x: number; z: number }) {
    const n = wakeRules.drawn;
    const rings = new Float32Array(n * 4),
      shape = new Float32Array(n * 4),
      wash = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) shape[i * 4] = 1;
    // Each source's next along its hull's path: the next one it dropped, or its stern now.
    const next = new Map<WakeSource, { x: number; z: number }>();
    const newer = new Map<string, { x: number; z: number }>(this.sterns);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      const to = newer.get(s.owner);
      if (to && Math.hypot(to.x - s.x, to.z - s.z) < 2 * wakeRules.maxSpacing) next.set(s, to);
      newer.set(s.owner, s);
    }
    const live: { s: WakeSource; r: NonNullable<ReturnType<typeof ring>>; reach: number }[] = [];
    for (const s of this.list) {
      const r = ring(s, t);
      if (!r || r.amp <= 0) continue;
      const reach = Math.abs(Math.hypot(eye.x - s.x, eye.z - s.z) - r.radius);
      live.push({ s, r, reach });
    }
    live.sort((a, b) => a.reach - b.reach);
    live.slice(0, n).forEach(({ s, r }, i) => {
      rings.set([s.x, s.z, r.radius, r.amp], i * 4);
      shape.set([r.width, 1 - smoothstep(1, 4, r.age), 0, 0], i * 4);
      // Churned white water behind the stern, spreading as it fades.
      const to = next.get(s) ?? s;
      wash.set([to.x, to.z, 1 + 0.5 * r.age, 0.8 * (1 - smoothstep(0.3, 2, r.age)) * Math.min(1, s.v / 8)], i * 4);
    });
    return { rings, shape, wash };
  }
}

/** GLSL for the same wakes, for the water shader. */
export function wakeShaderSource() {
  const n = wakeRules.drawn;
  return `
uniform vec4 uWakes[${n}];     // (x, z, radius, height now)
uniform vec4 uWakeShape[${n}]; // (crest half-width, youth, 0, 0)
uniform vec4 uWakeWash[${n}];  // prop wash: (to x, to z, half-width, whiteness)

float wakeProfile(float u) {
  if (u > 3.0 || u < -4.5) return 0.0;
  return exp(-u * u) - 0.6 * exp(-(u + 1.6) * (u + 1.6));
}
float wakeProfileSlope(float u) {
  if (u > 3.0 || u < -4.5) return 0.0;
  return -2.0 * u * exp(-u * u) + 1.2 * (u + 1.6) * exp(-(u + 1.6) * (u + 1.6));
}

float wakeHeight(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < ${n}; i++) {
    vec4 w = uWakes[i];
    if (w.w == 0.0) continue;
    h += w.w * wakeProfile((length(p - w.xy) - w.z) / uWakeShape[i].x);
  }
  return h;
}

// The wakes' slope (d/dx, d/dz), and foam: the rings' young height (their crests and troughs
// cancel inside the V and stack up along its arms, so the foam draws the arms), and the prop
// wash churned up right behind the stern.
vec3 wakeShape(vec2 p) {
  vec2 slope = vec2(0.0);
  float foam = 0.0;
  for (int i = 0; i < ${n}; i++) {
    vec4 w = uWakes[i];
    if (w.w == 0.0) continue;
    vec4 shape = uWakeShape[i];
    vec4 wash = uWakeWash[i];
    vec2 off = p - w.xy;
    if (wash.w > 0.0) {
      // Distance to the band from this source to the next.
      vec2 along = wash.xy - w.xy;
      float t = clamp(dot(off, along) / max(1e-4, dot(along, along)), 0.0, 1.0);
      foam += wash.w * (1.0 - smoothstep(0.4 * wash.z, wash.z, length(off - along * t)));
    }
    float d = max(1e-3, length(off));
    float u = (d - w.z) / shape.x;
    if (u > 3.0 || u < -4.5) continue;
    slope += w.w * wakeProfileSlope(u) / shape.x * off / d;
    foam += w.w * wakeProfile(u) * shape.y;
  }
  return vec3(slope, foam);
}
`;
}
