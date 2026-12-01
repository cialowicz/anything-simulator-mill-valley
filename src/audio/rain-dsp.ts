// The rain model. Rain is countless drops: far off they blur into a broad wash, nearby they
// land one at a time as ticks, some plink in puddles as the bubble they trap rings, gutters
// drip, and gusts swell and ease it all. Under a roof the drops drum as low thuds. Each ear
// gets its own drops and noise, so the rain surrounds you. It's plain sample-by-sample code,
// so the AudioWorklet and the unit tests run the same thing.
import { Biquad } from './engine-dsp';

export interface RainInput {
  /** How hard it's raining, 0–1. */
  rain: number;
  /** How gusty, 0 calm … 1 a storm (see rainWind). */
  wind: number;
  /** 0 in the open … 1 under a vehicle's roof. */
  roof: number;
  gain: number;
  /** How hard it's hailing, 0–1 (winter, specs/48-seasons.md#sound): pellets rattle and bounce. */
  hail?: number;
  /** Winter's wind heard on its own, 0 calm … 1 a gale: a rushing, gusting bed of noise. */
  howl?: number;
}

/** The weather's wind speed (m/s) as gustiness: 2 m/s is calm and 16 m/s a storm. */
export const rainWind = (speed: number) => Math.max(0, Math.min(1, (speed - 2) / 14));

/** Drops per second in each ear in heavy rain: in the open, and drumming on a roof. */
const openDrops = 140;
const roofDrops = 220;
/** The share of open-air drops that land in a puddle and plink. */
const plinkShare = 1 / 25;
const voicesPerEar = 48;
const dripCount = 3;

/** One drop's sound: a noise burst ringing a resonator, or a plink's rising tone. */
interface Voice {
  active: boolean;
  plink: boolean;
  amp: number;
  /** The burst's envelope and its decay per sample. */
  burst: number;
  burstDecay: number;
  /** Resonator coefficients, input gain and state. */
  c1: number;
  c2: number;
  g: number;
  y1: number;
  y2: number;
  /** The ring's envelope (a plink's loudness), its decay per sample, a plink's phase and frequency (rad/sample) and its rise per sample. */
  env: number;
  envDecay: number;
  phase: number;
  freq: number;
  rise: number;
}

/** A drip from a gutter or a leaf: how often it falls, when next, and where. */
interface Drip {
  period: number;
  next: number;
  left: number;
  right: number;
  pitch: number;
  falls: number;
}

/** A random value that wanders: a new target every so often, glided to through two one-poles. */
class Wander {
  value = 0;
  private mid = 0;
  private target = 0;
  private countdown = 0;
  constructor(
    private readonly hold: [number, number],
    private readonly glide: number,
  ) {}

  step(random: () => number, rate: number) {
    if (--this.countdown <= 0) {
      this.target = random() * 2 - 1;
      this.countdown = (this.hold[0] + random() * (this.hold[1] - this.hold[0])) * rate;
    }
    const k = 1 / (this.glide * rate);
    this.mid += (this.target - this.mid) * k;
    this.value += (this.mid - this.value) * k;
    return this.value;
  }
}

/** One ear: its own wash, drops and flutter. */
class Ear {
  readonly voices: Voice[] = Array.from({ length: voicesPerEar }, () => ({
    active: false,
    plink: false,
    amp: 0,
    burst: 0,
    burstDecay: 0,
    c1: 0,
    c2: 0,
    g: 0,
    y1: 0,
    y2: 0,
    env: 0,
    envDecay: 0,
    phase: 0,
    freq: 0,
    rise: 0,
  }));
  next = 0;
  readonly washHigh = new Biquad();
  readonly washBody = new Biquad();
  readonly roofTone = new Biquad();
  /** Distance and air take the edge off the far drops. */
  readonly air = new Biquad();
  readonly flutter = new Wander([0.08, 0.35], 0.06);
  /** The wind's rush and its whistle. */
  readonly windLow = new Biquad();
  readonly windHigh = new Biquad();
  readonly whistle = new Wander([0.6, 2.5], 0.4);
}

export class RainSynth {
  private seed: number;
  private readonly ears: [Ear, Ear] = [new Ear(), new Ear()];
  private readonly gust = new Wander([1.5, 4.5], 0.9);
  private readonly drips: Drip[] = [];
  /** The random source the wanderers draw from, made once: not a new closure each sample. */
  private readonly draw = () => this.random();

  constructor(
    private readonly rate: number,
    seed: number,
  ) {
    this.seed = seed >>> 0 || 1;
    for (const ear of this.ears) {
      ear.washHigh.set('bandpass', 2600, 0.5, rate);
      ear.washBody.set('bandpass', 420, 0.8, rate);
      ear.air.set('lowpass', 7000, 0.6, rate);
      ear.roofTone.set('lowpass', 950, 0.7, rate);
      ear.windLow.set('lowpass', 380, 0.7, rate);
      ear.windHigh.set('bandpass', 900, 2.5, rate);
    }
    for (let i = 0; i < dripCount; i++) this.drips.push(this.newDrip());
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Between a and b, spread evenly on a log scale (as pitch is heard). */
  private between(a: number, b: number) {
    return a * (b / a) ** this.random();
  }

  private newDrip(): Drip {
    const angle = this.random() * Math.PI * 0.5;
    return {
      period: this.between(0.4, 1.5) * this.rate,
      next: this.random() * 1.5 * this.rate,
      left: Math.cos(angle),
      right: Math.sin(angle),
      pitch: this.between(900, 2500),
      falls: 0,
    };
  }

  /** The voice to use: a free one, or else the quietest. */
  private voiceIn(ear: Ear) {
    let quietest = ear.voices[0];
    for (const v of ear.voices) {
      if (!v.active) return v;
      if (v.amp * Math.max(v.burst, v.env) < quietest.amp * Math.max(quietest.burst, quietest.env)) quietest = v;
    }
    return quietest;
  }

  /**
   * Starts a tick: a noise burst of `burst` s colored around `pitch` Hz. A low `q` (1–2) makes
   * it a click; higher, it rings like a tone and bloops.
   */
  private tick(ear: Ear, amp: number, pitch: number, burst: number, q: number) {
    const v = this.voiceIn(ear);
    const w = (2 * Math.PI * Math.min(pitch, this.rate * 0.45)) / this.rate;
    const ring = q / (Math.PI * pitch);
    const r = Math.exp(-1 / (ring * this.rate));
    v.active = true;
    v.plink = false;
    v.amp = amp;
    v.burst = 1;
    v.burstDecay = Math.exp(-1 / (burst * this.rate));
    v.c1 = 2 * r * Math.cos(w);
    v.c2 = -r * r;
    // Normalized so the ring peaks near the burst's own level whatever its pitch and length.
    v.g = (1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * w) + r * r) * 4;
    v.y1 = 0;
    v.y2 = 0;
    // For a tick, the envelope only tracks the ring, to know when it's done.
    v.env = 1;
    v.envDecay = r;
  }

  /** Starts a plink at `pitch` Hz that rises as it rings for about `ring` s. */
  private plink(ear: Ear, amp: number, pitch: number, ring: number) {
    const v = this.voiceIn(ear);
    v.active = true;
    v.plink = true;
    v.amp = amp;
    v.burst = 0;
    v.env = 1;
    v.envDecay = Math.exp(-1 / (ring * this.rate));
    v.phase = 0;
    v.freq = (2 * Math.PI * pitch) / this.rate;
    // The bubble's pitch climbs by about 60% over its ring.
    v.rise = Math.exp(Math.log(1.6) / (ring * 3 * this.rate));
  }

  /** A hailstone landing in one ear: a hard knock that rings a little, louder on a roof. */
  private stone(ear: Ear, roof: boolean) {
    const u = this.random();
    const amp = 0.1 + 0.6 * u * u;
    if (roof) this.tick(ear, amp * 1.6, this.between(500, 1600), this.between(0.0015, 0.003), this.between(3, 6));
    else this.tick(ear, amp * 0.5, this.between(900, 3200), this.between(0.0008, 0.002), this.between(2, 4));
  }

  /** A drop landing in one ear, in the open or (by `roof`) on a roof. */
  private drop(ear: Ear, roof: boolean) {
    // Most drops are soft and a few are loud.
    const u = this.random();
    const amp = 0.06 + 0.5 * u * u * u;
    if (roof) {
      this.tick(ear, amp * 1.4, this.between(250, 900), this.between(0.0008, 0.0025), this.between(1.5, 3));
      return;
    }
    if (this.random() < plinkShare) this.plink(ear, amp * 0.2, this.between(2000, 5000), this.between(0.0008, 0.0015));
    else this.tick(ear, amp * 0.38, this.between(1500, 5000), this.between(0.0003, 0.0009), this.between(0.8, 2));
  }

  /** A drip splats: a short, fat burst of noise, the same in both ears but placed between them. */
  private fall(drip: Drip, level: number) {
    const amp = (0.12 + 0.12 * this.random()) * level;
    const pitch = drip.pitch * (0.85 + 0.3 * this.random());
    const burst = this.between(0.0008, 0.0016);
    const q = this.between(0.8, 1.4);
    this.tick(this.ears[0], amp * drip.left, pitch, burst, q);
    this.tick(this.ears[1], amp * drip.right, pitch, burst, q);
    drip.next = drip.period * (0.85 + 0.3 * this.random());
    // Now and then the water finds a new path, and the drip changes.
    if (++drip.falls > 12 + this.random() * 20) Object.assign(drip, this.newDrip(), { next: drip.next });
  }

  /** Fills each ear's block with rain. */
  render(left: Float32Array, right: Float32Array, input: RainInput) {
    const rain = Math.max(0, Math.min(1, input.rain));
    const roof = Math.max(0, Math.min(1, input.roof));
    const wind = Math.max(0, Math.min(1, input.wind));
    const hail = Math.max(0, Math.min(1, input.hail ?? 0));
    const howl = Math.max(0, Math.min(1, input.howl ?? 0));
    if ((rain <= 0 && hail <= 0 && howl <= 0) || input.gain <= 0) {
      left.fill(0);
      right.fill(0);
      return;
    }
    // Hail and wind are winter's alone: without them, the rain draws on its random numbers exactly as it always has.
    if (hail > 0 || howl > 0) return this.renderWinter(left, right, input, rain, hail, howl, roof, wind);
    const rate = this.rate;
    const depth = 0.25 + 0.5 * wind;
    // The wash grows faster than the drops, so light rain is drops and heavy rain a roar.
    const wash = 0.22 * rain ** 1.6;
    const dropRate = rain * (openDrops + (roofDrops - openDrops) * roof);
    const drips = rain > 0.05 ? Math.sqrt(rain) * (1 - roof) : 0;
    const outs = [left, right];
    for (let i = 0; i < left.length; i++) {
      const gust = this.gust.step(this.draw, rate);
      for (const drip of this.drips) if (--drip.next <= 0) this.fall(drip, drips);
      for (let e = 0; e < 2; e++) {
        const ear = this.ears[e];
        const swell = Math.max(0, 1 + depth * gust + 0.2 * ear.flutter.step(this.draw, rate));
        // Drops arrive at random, more of them in a gust.
        if (this.random() < (dropRate * swell) / rate) this.drop(ear, this.random() < roof);
        const noise = this.random() * 2 - 1;
        const open = ear.air.run(ear.washHigh.run(noise)) + 0.45 * ear.washBody.run(noise);
        const covered = ear.roofTone.run(noise) * 0.9;
        let s = wash * swell * (open * (1 - roof) + covered * roof);
        for (const v of ear.voices) {
          if (!v.active) continue;
          if (v.plink) {
            s += v.amp * v.env * Math.sin(v.phase);
            v.phase += v.freq;
            v.freq *= v.rise;
            v.env *= v.envDecay;
            if (v.env < 1e-3) v.active = false;
          } else {
            const x = v.burst > 1e-4 ? v.g * v.burst * (this.random() * 2 - 1) : 0;
            v.burst *= v.burstDecay;
            const y = x + v.c1 * v.y1 + v.c2 * v.y2;
            v.y2 = v.y1;
            v.y1 = y;
            s += v.amp * y;
            v.env *= v.envDecay;
            if (v.burst < 1e-4 && v.env < 1e-3) v.active = false;
          }
        }
        // A soft ceiling, so a pile-up of loud drops never clips.
        outs[e][i] = Math.tanh(s * input.gain);
      }
    }
  }

  /** Rain, hail and the wind together. */
  private renderWinter(left: Float32Array, right: Float32Array, input: RainInput, rain: number, hail: number, howl: number, roof: number, wind: number) {
    const rate = this.rate;
    const depth = 0.25 + 0.5 * wind;
    const falling = Math.max(rain, hail);
    const wash = 0.22 * rain ** 1.6 + 0.06 * hail ** 1.6;
    const dropRate = falling * (openDrops + (roofDrops - openDrops) * roof) * (hail > rain ? 0.7 : 1);
    const stones = falling > 0 ? hail / (rain + hail) : 0;
    // The wind is heard less inside: a rush through the body, the whistle gone.
    const blow = 0.5 * howl ** 1.5 * (1 - 0.6 * roof);
    const outs = [left, right];
    for (let i = 0; i < left.length; i++) {
      const gust = this.gust.step(this.draw, rate);
      for (let e = 0; e < 2; e++) {
        const ear = this.ears[e];
        const swell = Math.max(0, 1 + depth * gust + 0.2 * ear.flutter.step(this.draw, rate));
        if (falling > 0 && this.random() < (dropRate * swell) / rate) {
          const covered = this.random() < roof;
          if (this.random() < stones) this.stone(ear, covered);
          else this.drop(ear, covered);
        }
        const noise = this.random() * 2 - 1;
        const open = ear.air.run(ear.washHigh.run(noise)) + 0.45 * ear.washBody.run(noise);
        const covered = ear.roofTone.run(noise) * 0.9;
        let s = wash * swell * (open * (1 - roof) + covered * roof);
        if (blow > 0) {
          // Gusts swell the rush and lift the whistle's pitch a little.
          const whistle = ear.whistle.step(this.draw, rate);
          const g = Math.max(0, 0.55 + 0.6 * gust);
          s += blow * g * (ear.windLow.run(noise) * 1.6 + ear.windHigh.run(noise) * 0.5 * (1 - roof) * (0.6 + 0.4 * whistle));
        }
        for (const v of ear.voices) {
          if (!v.active) continue;
          if (v.plink) {
            s += v.amp * v.env * Math.sin(v.phase);
            v.phase += v.freq;
            v.freq *= v.rise;
            v.env *= v.envDecay;
            if (v.env < 1e-3) v.active = false;
          } else {
            const x = v.burst > 1e-4 ? v.g * v.burst * (this.random() * 2 - 1) : 0;
            v.burst *= v.burstDecay;
            const y = x + v.c1 * v.y1 + v.c2 * v.y2;
            v.y2 = v.y1;
            v.y1 = y;
            s += v.amp * y;
            v.env *= v.envDecay;
            if (v.burst < 1e-4 && v.env < 1e-3) v.active = false;
          }
        }
        outs[e][i] = Math.tanh(s * input.gain);
      }
    }
  }
}
