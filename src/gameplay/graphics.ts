// What each graphics level draws on top of the scene (ambient occlusion, grading, shadow reach,
// smoothed edges, and on Ultra bloom), and the blue haze over the far hills. See specs/35-graphics.md.
import type { QualityLevel } from '../settings';
import type { Rgb, Sky } from './sky';

export interface Post {
  /** Bloom intensity, 0 for none: only Ultra has it (specs/35-graphics.md#by-graphics-level). */
  bloom: number;
  ssao: boolean;
  grading: { contrast: number; saturation: number } | null;
  shadows: { distance: number; cascades: number };
  /** The shadow map size for your own headlight beam, 0 for no shadows. */
  headlightShadows: number;
  /** Multisamples in the pass (Ultra's); 1 on High, and where the canvas's own smoothing is used. */
  samples: number;
  /** Whether the pass smooths the finished picture's edges with SMAA (High's smoothing). */
  smaa: boolean;
}

/**
 * Whether a graphics level draws through the post-processing pass (ambient occlusion, grading
 * and its own smoothing): High, and Ultra, which is High near you.
 */
export const postPass = (level: QualityLevel) => level === 'high' || level === 'ultra';

/** The finish for a graphics level, `night` 0 (day) to 1 (night): Ultra's bloom comes on with the dusk, strongest at night. */
export function postFor(level: QualityLevel, night = 0): Post {
  if (!postPass(level))
    return { bloom: 0, ssao: false, grading: null, shadows: { distance: 75, cascades: 2 }, headlightShadows: level === 'medium' ? 512 : 0, samples: 1, smaa: false };
  const ultra = level === 'ultra';
  return {
    // Bloom costs 2–3 ms of the graphics card's frame at any hour, and by day is all but
    // invisible (docs/performance-findings-2026-12-04.md): Ultra's alone, and only as the light
    // goes. At 0 the pass skips it, so by day Ultra doesn't pay for it either.
    bloom: ultra ? 0.04 * night : 0,
    ssao: true,
    grading: { contrast: 1, saturation: 1.1 },
    shadows: { distance: 200, cascades: 3 },
    headlightShadows: 2048,
    // Smooth edges on Ultra. Any multisampling (2× too) keeps the pass from reading the scene's
    // depth, so ambient occlusion draws the whole scene twice: on High ~2,400 more draw calls
    // and 4 ms of the processor's frame, while 2× saved under 1 ms of the graphics card's.
    samples: ultra ? 4 : 1,
    // High smooths the finished picture instead: no extra draw calls, and nothing trails behind
    // a fast car as with temporal smoothing. Ultra's multisampling already does it.
    smaa: !ultra,
  };
}

/** Your car's real headlight beam: how far it reaches (m), how bright, and how it fades. */
export const headlightBeam = { range: 90, intensity: 8, falloff: 'inverse-square' as const };

// In clear daylight start the existing linear fade between successive ridges.
// Ease in above the treetops. Leave the far limit and the bad-weather view alone.
export function flightHazeStart(reach: number, daylight: number, obscured: number) {
  const start = 700 + reach * 2200;
  const t = Math.max(0, Math.min(1, (reach - 0.04) / 0.21));
  const blend = t * t * (3 - 2 * t) * daylight * (1 - obscured);
  return start + blend * (320 + 360 * reach - start);
}

const blueHaze: Rgb = [0.62, 0.74, 0.9];

/** A big fire's smoke over the daylight, `k` 0–1: the sun small and orange, the sky and haze the color of it (specs/63-fire-season.md#the-story). */
export function smokySky(sky: Sky, k: number): Sky {
  const t = k * sky.daylight;
  if (t <= 0) return sky;
  const mix = (a: Rgb, b: Rgb, by: number) => a.map((v, i) => v + (b[i] - v) * by) as Rgb;
  return {
    ...sky,
    horizon: mix(sky.horizon, [0.86, 0.56, 0.34], 0.75 * t),
    skyTint: mix(sky.skyTint, [1, 0.62, 0.36], 0.75 * t),
    sunColor: mix(sky.sunColor, [1, 0.6, 0.3], 0.7 * t),
    ambient: mix(sky.ambient, sky.ambient.map((v, i) => v * [1.05, 0.82, 0.66][i]) as Rgb, t),
    sunIntensity: sky.sunIntensity * (1 - 0.25 * t),
    smoke: t,
  };
}

/** Far terrain fades to this: bluer than the horizon by day, the horizon itself at night. */
export function hazeColor(sky: Sky): Rgb {
  const k = 0.4 * sky.daylight * (1 - (sky.smoke ?? 0));
  return k <= 0 ? sky.horizon : (sky.horizon.map((v, i) => v + (blueHaze[i] - v) * k) as Rgb);
}

// ---------------------------------------------------------------------------------------
// Skid marks

export const skidRules = {
  /** A segment is laid every this many meters. */
  spacing: 0.3,
  /** A squealing tire marks the road when sliding faster than this, m/s. */
  slide: 2.5,
  /** Marks last this long, fading over the last `fade` seconds. */
  life: 40,
  fade: 10,
  max: 600,
};

/** What a wheel tells the skid marks: where it touches, how wide, and how it's sliding. */
export interface SkidWheel {
  key: string;
  x: number;
  y: number;
  z: number;
  width: number;
  skidding: boolean;
  /** How fast the tire slides over the road, m/s. */
  slide: number;
  surface: string;
}

export interface SkidSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  width: number;
  /** 0–1 how dark the rubber is. */
  dark: number;
  born: number;
}

/** Rubber laid on the road by sliding tires, oldest first. */
export class SkidMarks {
  readonly segments: SkidSegment[] = [];
  /** Bumped whenever the marks change, so the renderer knows to rebuild. */
  version = 0;
  private last = new Map<string, { x: number; y: number; z: number }>();

  update(time: number, wheels: SkidWheel[]) {
    while (this.segments.length && time - this.segments[0].born > skidRules.life) {
      this.segments.shift();
      this.version++;
    }
    const marking = new Set<string>();
    for (const w of wheels) {
      if (!w.skidding || w.surface !== 'pavement' || w.slide < skidRules.slide) continue;
      marking.add(w.key);
      const last = this.last.get(w.key);
      if (!last) {
        this.last.set(w.key, { x: w.x, y: w.y, z: w.z });
        continue;
      }
      if (Math.hypot(w.x - last.x, w.z - last.z) < skidRules.spacing) continue;
      const dark = Math.min(0.7, 0.3 + (w.slide - skidRules.slide) * 0.1);
      this.segments.push({ ax: last.x, ay: last.y, az: last.z, bx: w.x, by: w.y, bz: w.z, width: w.width, dark, born: time });
      this.last.set(w.key, { x: w.x, y: w.y, z: w.z });
      this.version++;
    }
    for (const key of [...this.last.keys()]) if (!marking.has(key)) this.last.delete(key);
    while (this.segments.length > skidRules.max) {
      this.segments.shift();
      this.version++;
    }
  }

  /** 1 while fresh, fading to 0 over a mark's last seconds. */
  fade(s: SkidSegment, time: number) {
    return Math.max(0, Math.min(1, (skidRules.life - (time - s.born)) / skidRules.fade));
  }
}

// ---------------------------------------------------------------------------------------
// Dust, debris and spray

/** What one wheel throws each second: puffs of dust and road spray, and bits of each kind. */
export interface DebrisRates {
  dust: number;
  spray: number;
  pebbles: number;
  clippings: number;
  clods: number;
}

/**
 * What a wheel rolling at `speed` throws off the ground at a wetness from 0 to 1 (see
 * specs/35-graphics.md#wheel-debris): dust, pebbles and clippings when dry; road spray and mud
 * clods when wet. Nothing under 4 m/s, and more the faster it goes.
 */
export function wheelDebris(surface: string, speed: number, wetness: number): DebrisRates {
  const rates: DebrisRates = { dust: 0, spray: 0, pebbles: 0, clippings: 0, clods: 0 };
  if (speed <= 4 || surface === 'water') return rates;
  const s = speed - 4;
  const wet = Math.max(0, Math.min(1, wetness));
  // Dust thins out as the ground wets, gone by half wet.
  const dry = Math.max(0, 1 - 2 * wet);
  const loose = surface === 'dirt' || surface === 'sand' || surface === 'mud';
  if (loose) rates.dust = Math.min(8, s * 0.5) * dry;
  if (surface === 'pavement') rates.spray = Math.min(10, s * 0.6) * wet;
  else rates.spray = Math.min(4, s * 0.25) * wet;
  if (surface === 'dirt' || surface === 'sand') rates.pebbles = Math.min(3, s * 0.2) * (1 - 0.7 * wet);
  if (surface === 'grass') rates.clippings = Math.min(4, s * 0.3);
  if (surface === 'mud') rates.clods = Math.min(6, s * 0.35) * (0.4 + 0.6 * wet);
  else if (surface === 'dirt' || surface === 'grass') rates.clods = Math.min(4, s * 0.25) * wet;
  return rates;
}

/**
 * Snow thrown up off a wheel (or a track, `tracked`) moving at `speed` m/s through `snow`: puffs
 * of powder and solid clumps a second. Nothing off ice or a dusting under 2 cm; powder throws the
 * most, packed snow and slush less.
 */
export function snowDebris(snow: { condition: string; depth: number } | null, speed: number, tracked: boolean) {
  const out = { powder: 0, clumps: 0 };
  if (!snow || snow.condition === 'ice' || snow.depth < 0.02 || speed <= 4) return out;
  const loose = snow.condition === 'powder' ? 1 : snow.condition === 'slush' ? 0.5 : 0.4;
  const deep = Math.min(1, 0.3 + snow.depth * 3);
  const s = (speed - 4) * loose * deep * (tracked ? 2.2 : 1);
  out.powder = Math.min(tracked ? 30 : 12, s * 0.8);
  out.clumps = Math.min(tracked ? 10 : 4, s * 0.25);
  return out;
}

/** Puffs a second of snow sprayed off skis or skates scrubbing `scrub` m/s² of speed into the snow. */
export function skiSpray(scrub: number) {
  return scrub <= 1 ? 0 : Math.min(60, (scrub - 1) * 5);
}

/** The wind's velocity over the ground: `speed` m/s blowing toward `direction` (radians from +x toward +z). */
export function windDrift(speed: number, direction: number) {
  return speed === 0 ? { x: 0, z: 0 } : { x: Math.cos(direction) * speed, z: Math.sin(direction) * speed };
}

export const rainWindRules = {
  /** How fast a streak falls, m/s (the shader's). */
  fall: 9,
  /** Its lean, as metres across for each metre down: none below `calm` m/s of wind, `slight` at it, `gale` at `full` m/s. */
  calm: 2,
  slight: 0.1,
  gale: 0.95,
  full: 21,
  /** A gust leans it as much again as this share, a lull eases it as much. */
  gust: 0.4,
  /** Waves: from `wavesFrom` m/s, up to `depth` of the rain thins in the lull between gusts at `full`. */
  wavesFrom: 8,
  depth: 0.45,
};

/**
 * Rain in the wind (specs/20-water.md#weather): how fast the streaks drift across as they fall
 * (m/s along x and z, the way `windDrift` blows), leaning slightly in a breeze and near sideways
 * in a gale, more in a gust; and how much of the `rain` is falling at this moment of `gust` (the
 * shared gust clock, −1 to 1), heavy rain sweeping through in waves with the gusts in a high wind.
 */
export function rainInWind(rain: number, wind: number, direction: number, gust: number) {
  const r = rainWindRules;
  const g = Math.max(-1, Math.min(1, gust));
  const k = Math.max(0, Math.min(1, (wind - r.calm) / (r.full - r.calm)));
  const lean = wind <= r.calm ? 0 : (r.slight + (r.gale - r.slight) * k * k) * (1 + r.gust * g * k);
  const across = lean * r.fall;
  const depth = r.depth * Math.max(0, Math.min(1, (wind - r.wavesFrom) / (r.full - r.wavesFrom)));
  return { drift: { x: Math.cos(direction) * across, z: Math.sin(direction) * across }, amount: rain * (1 - (depth * (1 - g)) / 2) };
}

/** Spray puffs a second from a hull or float moving on the water. */
export function sprayRate(onWater: boolean, speed: number) {
  return onWater && speed > 3 ? Math.min(30, (speed - 3) * 2) : 0;
}

export interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  age: number;
}

/**
 * Short-lived puffs that drift, grow and fade; the oldest go first past `max`. The wind carries
 * them: their sideways speed settles toward `carry` times the wind's.
 */
export class Puffs {
  readonly list: Puff[] = [];
  constructor(
    private readonly max: number,
    private readonly carry = 0,
  ) {}

  add(p: Omit<Puff, 'age'>) {
    this.list.push({ ...p, age: 0 });
    while (this.list.length > this.max) this.list.shift();
  }

  step(dt: number, wind: { x: number; z: number } = { x: 0, z: 0 }) {
    const drag = Math.exp(-1.5 * dt);
    const wx = wind.x * this.carry,
      wz = wind.z * this.carry;
    for (const p of this.list) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx = wx + (p.vx - wx) * drag;
      p.vz = wz + (p.vz - wz) * drag;
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].age >= this.list[i].life) this.list.splice(i, 1);
  }

  opacity(p: Puff) {
    return Math.max(0, 1 - p.age / p.life);
  }

  /** Puffs grow as they spread. */
  sizeOf(p: Puff) {
    return p.size * (1 + (2.5 * p.age) / p.life);
  }
}

export type BitKind = 'pebble' | 'clipping' | 'clod' | 'wetClod' | 'snow';

export interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  /** Ground height where it was thrown, where it lands. */
  ground: number;
  kind: BitKind;
  age: number;
  /** Age when it landed, or null while in the air. */
  landed: number | null;
}

/** Bits flung off the tires: at most `max` at once, fading over `fade` s once landed (`life` s at most). */
export const bitRules = { max: 160, fade: 0.4, life: 3 };

/** Small solid bits (pebbles, clippings, clods) that arc under gravity, land and fade. */
export class Bits {
  readonly list: Bit[] = [];

  add(b: Omit<Bit, 'age' | 'landed'>) {
    this.list.push({ ...b, age: 0, landed: null });
    if (this.list.length > bitRules.max) this.list.splice(0, this.list.length - bitRules.max);
  }

  step(dt: number) {
    for (const b of this.list) {
      b.age += dt;
      if (b.landed !== null) continue;
      b.vy -= 9.81 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y <= b.ground && b.vy < 0) {
        b.y = b.ground;
        b.vx = b.vy = b.vz = 0;
        b.landed = b.age;
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.age >= bitRules.life || (b.landed !== null && b.age - b.landed >= bitRules.fade)) this.list.splice(i, 1);
    }
  }

  /** Full size in the air, shrinking away once landed. */
  scaleOf(b: Bit) {
    return b.landed === null ? b.size : b.size * Math.max(0, 1 - (b.age - b.landed) / bitRules.fade);
  }
}

// ---------------------------------------------------------------------------------------
// Wet roads

/** How wet the roads are: soaking up rain in a few seconds, drying over about 30 s. */
export class Wetness {
  private wet = 0;

  step(dt: number, rain: number) {
    if (rain > this.wet) this.wet = Math.min(rain, this.wet + dt / 5);
    else this.wet = Math.max(rain, this.wet - dt / 30);
  }

  /** How wet the ground is, 0 (dry) to 1 (soaked). */
  get level() {
    return this.wet;
  }

  /** How much darker (0–0.35) and glossier the roads are. */
  look() {
    return { darken: 0.35 * this.wet, gloss: 0.55 * this.wet };
  }
}

/** A tire's tread facets (see `wheelMesh`): the finest pattern on a drawn wheel. */
export const tireSides = 16;

/**
 * How far to turn a drawn wheel this frame, for a tire turning at `rate` rad/s. Between
 * frames a fast wheel turns further than its tread pattern repeats, so it strobes: it seems
 * to stand still, crawl backward or jitter (the wagon-wheel effect). Turning at most 40% of
 * a facet per frame always reads as rolling forward, so faster than that it turns at that.
 */
export function drawnSpinStep(rate: number, dt: number, sides = tireSides) {
  const most = ((2 * Math.PI) / sides) * 0.4;
  return Math.max(-most, Math.min(most, rate * dt));
}

export const trafficLookRules = {
  /** Most steer drawn on a traffic car's front wheels, radians, and the slowest speed it's worked out at, m/s. */
  lock: 0.6,
  slowest: 1.5,
  /** Body roll per m/s² sideways and pitch per m/s² along, radians, and the most of each. */
  rollPer: 0.012,
  pitchPer: 0.006,
  roll: 0.07,
  pitch: 0.035,
  /** How fast the drawn steer, roll and pitch follow the motion, per second. */
  follow: 6,
};

/**
 * How a traffic car is drawn alive from its path (finding 3.5): its front wheels steered by the
 * turn it's making, the body leaning out of turns and pitching as it brakes or speeds up. The
 * town moves cars along lanes, so this reads it all from the heading and speed each frame.
 * Steer is positive to the left; roll positive leaning right; pitch positive nose up.
 */
export class TrafficLook {
  steer = 0;
  roll = 0;
  pitch = 0;
  private last: { yaw: number; speed: number } | null = null;

  update(yaw: number, speed: number, dt: number, wheelbase: number) {
    const R = trafficLookRules;
    const prev = this.last;
    this.last = { yaw, speed };
    if (!prev || dt <= 0) return this;
    const yawRate = Math.atan2(Math.sin(yaw - prev.yaw), Math.cos(yaw - prev.yaw)) / dt;
    const accel = (speed - prev.speed) / dt;
    const v = Math.max(Math.abs(speed), R.slowest);
    const steer = Math.max(-R.lock, Math.min(R.lock, Math.atan((wheelbase * yawRate) / v)));
    // Turning left (yaw rising), the weight swings right: it leans right.
    const roll = Math.max(-R.roll, Math.min(R.roll, Math.abs(speed) * yawRate * R.rollPer));
    // Braking, the nose dips; speeding up, it squats.
    const pitch = Math.max(-R.pitch, Math.min(R.pitch, accel * R.pitchPer));
    const k = 1 - Math.exp(-R.follow * dt);
    this.steer += (steer - this.steer) * k;
    this.roll += (roll - this.roll) * k;
    this.pitch += (pitch - this.pitch) * k;
    return this;
  }
}

/** Most blades on any propeller (the C-130's four): a drawn propeller turns as one of those would. */
export const propBlades = 4;
/**
 * How far to turn a drawn propeller this frame, turning at `rate` rad/s: like a wheel's tread,
 * its blades repeat every turn ÷ blades, so a fast one strobes (finding 3.6). At most 40% of a
 * four-bladed propeller's repeat per frame, which reads as turning forward on two or three blades too.
 */
export function drawnPropStep(rate: number, dt: number) {
  return drawnSpinStep(rate, dt, propBlades);
}

export const brakeLightRules = {
  /** Slowing at least this hard, m/s², lights them when nobody says whether the pedal is down. */
  decel: 1.5,
  /** Under this speed, m/s, a car is stopped: the driver holds the brake. */
  stopped: 0.5,
  /** Seconds they stay lit after the last reason, so blended speeds don't flicker them. */
  hold: 0.3,
};

/**
 * A vehicle's brake lights: lit while the pedal is down (`pedal`, when the driver's controls are
 * known), or, for traffic and other players, while it slows hard; and while it's stopped.
 */
export class BrakeLight {
  private last: number | null = null;
  private lit = 0;

  /** Steps `dt` seconds at forward speed `speed` (m/s, negative backing up); true while lit. */
  update(dt: number, speed: number, pedal?: boolean) {
    const r = brakeLightRules;
    const slowing = this.last !== null && dt > 0 ? (Math.abs(this.last) - Math.abs(speed)) / dt : 0;
    this.last = speed;
    const reason = Math.abs(speed) < r.stopped || (pedal ?? slowing >= r.decel);
    this.lit = reason ? r.hold : Math.max(0, this.lit - dt);
    return this.lit > 0;
  }
}

export const reverseLightRules = {
  /** Backing up faster than this, m/s, lights them when nobody says what the pedals do, and they stay lit down to `off`. */
  on: 0.5,
  off: 0.2,
  /** Seconds they stay lit once it has stopped and the driver has let go. */
  hold: 0.5,
};

/** A car's white reverse lights: lit while it's in reverse, not while it merely slides or rolls backward. */
export class ReverseLight {
  private lit = false;
  private still = 0;

  /** Steps `dt` seconds at forward speed `speed` (m/s, negative backing up), with the driver's `throttle` (negative in reverse) when it's known; true while lit. */
  update(dt: number, speed: number, throttle?: number) {
    const r = reverseLightRules;
    if (throttle === undefined) return (this.lit = speed < -(this.lit ? r.off : r.on));
    // Backing off the gas still rolling forward is braking (`braking`); once that's done, it's in reverse.
    if (throttle < 0 && speed < r.on) this.lit = true;
    else if (throttle > 0 || speed > r.on) this.lit = false;
    this.still = throttle === 0 && Math.abs(speed) < r.off ? this.still + dt : 0;
    if (this.still > r.hold) this.lit = false;
    return this.lit;
  }
}

/**
 * How strongly the band of the fog's color low on the sky shows (0–0.95): always some, so the
 * fogged land never meets the sky in a hard line, and more in haze (0–1) and with rain or snow
 * falling (0–1). See specs/35-graphics.md#distance-haze.
 */
export function skyHazeStrength(haze: number, falling: number) {
  return Math.min(0.95, 0.45 + haze * 0.6 + falling * 0.5);
}
