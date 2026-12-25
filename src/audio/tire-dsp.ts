// The tires' sound (specs/10-sound.md#tires), sample by sample, so the AudioWorklet and the unit
// tests run the same thing. A sliding tire's rubber sticks and lets go hundreds of times a second:
// a rough tone that wavers, rises and turns to noise the faster it slides. A rolling one rumbles over
// the road's grain, washes when it's wet, and growls at the rate its tread's blocks strike.
import { Biquad } from './engine-dsp';

export interface TireInput {
  /** How loud the front and the rear tires slide, and how fast: 0 (just singing) to 1 (sliding hard). */
  front: number;
  frontSlip: number;
  rear: number;
  rearSlip: number;
  /** The pitch these tires squeal at, Hz. */
  pitch: number;
  /** The road's rumble under the tires, and where it falls away above, Hz. */
  road: number;
  tone: number;
  /** Spray washing off a wet road. */
  hiss: number;
  /** The tread's growl: how loud, and how many blocks (or a track's pads) strike a second. */
  lug: number;
  lugRate: number;
  /** A track's steel pads clank rather than hum, 0–1. */
  steel: number;
}

export const quietTires: TireInput = { front: 0, frontSlip: 0, rear: 0, rearSlip: 0, pitch: 900, road: 0, tone: 300, hiss: 0, lug: 0, lugRate: 0, steel: 0 };

/** How far a squeal's pitch climbs from singing to sliding hard, and how much deeper the rear tires' is than the front's. */
const climb = 0.32,
  rearDeeper = 0.88;

/** One axle's tires sliding. */
class Squeal {
  private phase = 0;
  /** Slow and quick wandering of the pitch, and of how well it grabs. */
  private drift = 0;
  private shake = 0;
  private grab = 0;
  private level = 0;
  private slip = 0;
  private readonly body = new Biquad();
  private readonly ring = new Biquad();
  private readonly scrub = new Biquad();

  constructor(
    private readonly rate: number,
    private readonly scale: number,
  ) {}

  tune(pitch: number, slip: number) {
    this.body.set('bandpass', pitch * this.scale * (1 + climb * slip) * 1.1, 1.1, this.rate);
    this.ring.set('bandpass', pitch * this.scale * 2.7, 1.8, this.rate);
    this.scrub.set('bandpass', pitch * this.scale * (1.3 + 0.5 * slip), 1.2, this.rate);
  }

  run(gain: number, slip: number, pitch: number, white: number, other: number) {
    const rate = this.rate;
    this.level += (gain - this.level) * (28 / rate);
    this.slip += (slip - this.slip) * (18 / rate);
    if (this.level < 1e-5) return 0;
    this.drift += (white * 14 - this.drift) * (30 / rate);
    this.shake += (other * 9 - this.shake) * (420 / rate);
    this.grab += (white * 10 - this.grab) * (110 / rate);
    const f = pitch * this.scale * (1 + climb * this.slip) * (1 + 0.05 * this.drift + (0.02 + 0.05 * this.slip) * this.shake);
    this.phase += Math.max(0, f) / rate;
    this.phase -= Math.floor(this.phase);
    // Sticking, dragged along, then letting go: a slow ramp and a quick fall.
    const p = this.phase;
    const stick = p < 0.72 ? -1 + (2 * p) / 0.72 : 1 - (2 * (p - 0.72)) / 0.28;
    const tone = 0.95 * this.body.run(stick) + 0.5 * this.ring.run(stick);
    const noise = this.scrub.run(other) * (0.35 + 1.5 * this.slip);
    return 0.55 * this.level * Math.max(0.15, 1 + (0.5 + 0.5 * this.slip) * this.grab) * (tone * (1 - 0.45 * this.slip) + noise);
  }
}

export class TireSynth {
  private seed: number;
  private readonly front: Squeal;
  private readonly rear: Squeal;
  private readonly low = new Biquad();
  private readonly top = [new Biquad(), new Biquad()];
  private readonly hollow = new Biquad();
  private readonly spray = new Biquad();
  private readonly sprayTop = new Biquad();
  private readonly block = new Biquad();
  private readonly clank = new Biquad();
  private road = 0;
  private hiss = 0;
  private lug = 0;
  /** The road's grain: patches louder and quieter as they pass, quick ones and longer stretches. */
  private grain = 0;
  private stretch = 0;
  private turn = 0;
  private strike = 0;
  /** How long this block is against the rest: treads mix them so they don't sing one note. */
  private pace = 1;

  constructor(
    readonly rate: number,
    seed = 3,
  ) {
    this.seed = seed >>> 0 || 1;
    this.front = new Squeal(rate, 1);
    this.rear = new Squeal(rate, rearDeeper);
  }

  /** xorshift32, -1 ≤ r < 1. */
  private noise() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 2147483648 - 1;
  }

  /** Fills `squeal` (out in the world) and `roll` (under your floor) with the next samples. */
  render(squeal: Float32Array, roll: Float32Array, v: TireInput) {
    const rate = this.rate;
    this.front.tune(v.pitch, v.frontSlip);
    this.rear.tune(v.pitch, v.rearSlip);
    // The floor lets through only the low end. Two low-passes in a row, as one left enough of the
    // noise above 1 kHz to hiss; and the air in the tires rings near 210 Hz.
    this.low.set('lowpass', 95, 0.8, rate);
    for (const t of this.top) t.set('lowpass', v.tone, 0.65, rate);
    this.hollow.set('bandpass', 210, 3, rate);
    this.spray.set('bandpass', 1300, 0.7, rate);
    this.sprayTop.set('lowpass', 2600, 0.7, rate);
    this.block.set('lowpass', 900 - 500 * (1 - v.steel), 0.7, rate);
    this.clank.set('bandpass', 1500, 1.6, rate);
    const ease = 14 / rate;
    const quiet = v.road + v.hiss + v.lug + this.road + this.hiss + this.lug < 1e-5;
    for (let i = 0; i < squeal.length; i++) {
      const a = this.noise(),
        b = this.noise();
      squeal[i] = this.front.run(v.front, v.frontSlip, v.pitch, a, b) + this.rear.run(v.rear, v.rearSlip, v.pitch, b, a);
      if (quiet) {
        roll[i] = 0;
        continue;
      }
      this.road += (v.road - this.road) * ease;
      this.hiss += (v.hiss - this.hiss) * ease;
      this.lug += (v.lug - this.lug) * ease;
      this.grain += (a * 8 - this.grain) * (40 / rate);
      this.stretch += (b * 22 - this.stretch) * (5 / rate);
      const uneven = Math.max(0.3, 1 + 1.3 * this.grain + 1.7 * this.stretch);
      const rumble = this.top[1].run(this.top[0].run(b));
      let s = this.road * uneven * (0.6 * this.low.run(b) + 0.72 * rumble + 1.1 * this.hollow.run(rumble));
      s += 0.33 * this.hiss * uneven * this.sprayTop.run(this.spray.run(a));
      if (this.lug > 1e-5) {
        this.turn += (v.lugRate * this.pace) / rate;
        if (this.turn >= 1) {
          this.turn -= Math.floor(this.turn);
          this.strike = 0.65 + 0.35 * a;
          this.pace = 1 + 0.3 * b * (1 - v.steel);
        }
        // Each block thumps down, and squeezes out a little air.
        const wave = Math.sin(2 * Math.PI * this.turn);
        const thump = this.strike * (wave + 0.6 * b * (1 - v.steel) * Math.max(0, wave));
        this.strike *= 1 - Math.min(0.5, (3 * v.lugRate * v.steel) / rate);
        s += this.lug * (this.block.run(thump) * (1 - 0.5 * v.steel) + v.steel * 2.4 * this.clank.run(a) * this.strike);
      }
      roll[i] = s;
    }
  }
}
