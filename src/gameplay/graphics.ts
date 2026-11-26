// What each graphics level draws on top of the scene (bloom, ambient occlusion, grading and
// shadow reach), and the blue haze over the far hills. See specs/35-graphics.md.
import type { QualityLevel } from '../settings';
import type { Rgb, Sky } from './sky';

export interface Post {
  /** Bloom intensity, 0 for none. */
  bloom: number;
  ssao: boolean;
  grading: { contrast: number; saturation: number } | null;
  shadows: { distance: number; cascades: number };
  /** The shadow map size for your own headlight beam, 0 for no shadows. */
  headlightShadows: number;
}

/** The finish for a graphics level, `night` 0 (day) to 1 (night): bloom is stronger at night. */
export function postFor(level: QualityLevel, night: number): Post {
  if (level !== 'high')
    return { bloom: 0, ssao: false, grading: null, shadows: { distance: 75, cascades: 2 }, headlightShadows: level === 'medium' ? 512 : 0 };
  return {
    bloom: 0.012 + 0.028 * night,
    ssao: true,
    grading: { contrast: 1, saturation: 1.1 },
    shadows: { distance: 200, cascades: 3 },
    headlightShadows: 2048,
  };
}

/** Your car's real headlight beam: how far it reaches (m), how bright, and how it fades. */
export const headlightBeam = { range: 90, intensity: 8, falloff: 'inverse-square' as const };

const blueHaze: Rgb = [0.62, 0.74, 0.9];

/** Far terrain fades to this: bluer than the horizon by day, the horizon itself at night. */
export function hazeColor(sky: Sky): Rgb {
  const k = 0.4 * sky.daylight * (1 - sky.fog * 0.7);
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
// Dust and spray

/** Dust puffs a second from one driven wheel on loose ground. */
export function dustRate(surface: string, speed: number) {
  if (surface !== 'dirt' && surface !== 'sand' && surface !== 'mud') return 0;
  return speed > 4 ? Math.min(8, (speed - 4) * 0.5) : 0;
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

/** Short-lived puffs that drift, grow and fade; the oldest go first past `max`. */
export class Puffs {
  readonly list: Puff[] = [];
  constructor(private readonly max: number) {}

  add(p: Omit<Puff, 'age'>) {
    this.list.push({ ...p, age: 0 });
    while (this.list.length > this.max) this.list.shift();
  }

  step(dt: number) {
    const drag = Math.exp(-1.5 * dt);
    for (const p of this.list) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= drag;
      p.vz *= drag;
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

// ---------------------------------------------------------------------------------------
// Wet roads

/** How wet the roads are: soaking up rain in a few seconds, drying over about 30 s. */
export class Wetness {
  private wet = 0;

  step(dt: number, rain: number) {
    if (rain > this.wet) this.wet = Math.min(rain, this.wet + dt / 5);
    else this.wet = Math.max(rain, this.wet - dt / 30);
  }

  /** How much darker (0–0.35) and glossier the roads are. */
  look() {
    return { darken: 0.35 * this.wet, gloss: 0.55 * this.wet };
  }
}
