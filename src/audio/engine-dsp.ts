// The engine model. Each cylinder's firing pushes a pressure pulse down its exhaust bank; the
// pipe's echoes and the muffler shape the note, and intake roar throbs along with the pulses.
// Every cycle varies a little, so it sounds like an engine rather than a tone. It's plain
// sample-by-sample code, so the AudioWorklet and the unit tests run the same thing.
import type { EngineProfile, TurboSound } from './mix';

export interface EngineInput {
  rpm: number;
  /** 0 coasting … 1 full throttle. */
  load: number;
  gain: number;
}

const soundSpeed = 343;
/** The speed of sound in the hot gas before a turbo, m/s. */
const hotGas = 520;
const pulsesPerBank = 8;
/** Open pipe ends reflect pressure inverted, and lose some on the way. */
const reflection = -0.6;
/** The limiter cuts the sparks in bursts this long, s. */
const limiterBurst = 0.04;

interface Pulse {
  active: boolean;
  age: number;
  delay: number;
  width: number;
  amp: number;
  noise: number;
}

interface Bank {
  pulses: Pulse[];
  pipe: Float32Array;
  /** Round trip down the pipe and back, in samples. */
  echo: number;
  index: number;
  loss: number;
}

/** A biquad filter's coefficients and state. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  /** RBJ cookbook low-pass or band-pass at `frequency` Hz. */
  set(type: 'lowpass' | 'bandpass', frequency: number, q: number, rate: number) {
    const w = (2 * Math.PI * Math.min(frequency, rate * 0.45)) / rate;
    const alpha = Math.sin(w) / (2 * q);
    const cos = Math.cos(w);
    const a0 = 1 + alpha;
    if (type === 'lowpass') {
      this.b0 = (1 - cos) / 2 / a0;
      this.b1 = (1 - cos) / a0;
      this.b2 = this.b0;
    } else {
      this.b0 = alpha / a0;
      this.b1 = 0;
      this.b2 = -alpha / a0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

export class EngineSynth {
  /** Counts of firings, firings cut by the rev limiter, and exhaust pops, for tests. */
  fired = 0;
  skipped = 0;
  pops = 0;
  /** Called at each firing with the cylinder (its place in the firing order), the sample number and the pulse's strength. */
  onFire?: (cylinder: number, sample: number, amp: number) => void;

  private profile!: EngineProfile;
  private banks: Bank[] = [];
  /** Crank angle in the 720° cycle, and a twin's second engine's. */
  private phase = 0;
  private phase2 = 263;
  private sample = 0;
  private rpm = -1;
  /** The turbo's shaft speed, 0-1, read by the tests. */
  boost = 0;
  private whistle = 0;
  /** Beats of flutter since lifting off. */
  private beat = 0;
  private readonly rushTone = new Biquad();
  private readonly flutterTone = new Biquad();
  private load = 0;
  private gain = 0;
  private seed: number;
  private readonly muffler = new Biquad();
  private readonly intake = new Biquad();
  private readonly clatterTone = new Biquad();
  private readonly raspTone = new Biquad();
  /** The clatter's envelope: a tick at each firing that dies away quickly. */
  private tick = 0;
  private dcIn = 0;
  private dcOut = 0;
  /**
   * The offset the shaping leaves of its own from the uneven pulses (up to 0.07 flat out), tracked
   * slowly (2 Hz) and taken off, so the wave keeps its shape.
   */
  private offset = 0;
  /** Another engine to change to, and how loud the sound is through the change: down to nothing, then back. */
  private next: EngineProfile | null = null;
  private swap = 1;
  /** Samples the new engine runs unheard after a change, past its first firings into empty pipes. */
  private hold = 0;

  constructor(
    readonly rate: number,
    profile: EngineProfile,
    seed = 1,
  ) {
    this.seed = seed >>> 0 || 1;
    this.setProfile(profile);
  }

  /**
   * Changes to another engine: straight away before it has sounded, otherwise once it has faded
   * out (10 ms), then running unheard for 50 ms (its first firings, into empty pipes, are
   * louder than it runs) and fading back in over 10 ms, so the change doesn't click.
   */
  setProfile(profile: EngineProfile) {
    if (this.rpm >= 0 && this.gain > 1e-5 && this.profile?.cylinders) {
      this.next = profile;
      return;
    }
    this.next = null;
    this.build(profile);
  }

  private build(profile: EngineProfile) {
    this.profile = profile;
    this.boost = this.beat = 0;
    const count = profile.bank.length ? Math.max(...profile.bank) + 1 : 0;
    this.banks = Array.from({ length: count }, (_, b) => {
      const echo = Math.max(1, Math.round(((2 * profile.pipe[b]) / soundSpeed) * this.rate));
      return {
        pulses: Array.from({ length: pulsesPerBank }, () => ({ active: false, age: 0, delay: 0, width: 1, amp: 0, noise: 0 })),
        pipe: new Float32Array(echo + 1),
        echo,
        index: 0,
        loss: 0,
      };
    });
  }

  /** xorshift32, 0 ≤ r < 1. */
  private random() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  /** Fills `out` with the next samples of engine sound. */
  render(out: Float32Array, input: EngineInput) {
    if (this.next && this.swap <= 0) {
      this.build(this.next);
      this.next = null;
      this.hold = Math.round(0.05 * this.rate);
    }
    const p = this.profile;
    // No engine, or faded right out: skip the work.
    if (p.cylinders === 0 || this.banks.length === 0 || (input.gain === 0 && this.gain < 1e-5)) {
      if (this.rpm >= 0) this.gain = 0;
      out.fill(0);
      return;
    }
    if (this.rpm < 0) {
      this.rpm = input.rpm;
      this.load = input.load;
      this.gain = input.gain;
    }
    const rate = this.rate;
    const kRpm = 1 - Math.exp(-1 / ((p.response ?? 0.035) * rate));
    const kTick = Math.exp(-1 / (0.0015 * rate));
    const kLoad = 1 - Math.exp(-1 / (0.02 * rate));
    const kGain = 1 - Math.exp(-1 / (0.03 * rate));
    const kSwap = 1 / (0.01 * rate);
    const kOffset = 1 - Math.exp((-2 * Math.PI * 2) / rate);
    // The muffler opens with the gas and the revs; the intake roar rises with the revs.
    const revs = Math.min(1, this.rpm / p.redline);
    this.muffler.set('lowpass', p.muffler * (0.45 + 0.55 * this.load) * (0.75 + 0.5 * revs), 0.8, rate);
    this.intake.set('bandpass', 300 + 1400 * revs, 2, rate);
    this.clatterTone.set('bandpass', 4200 + 1800 * revs, 1.4, rate);
    if (p.rasp) this.raspTone.set('bandpass', 650 + 1100 * revs, 0.7, rate);

    for (let i = 0; i < out.length; i++) {
      this.rpm += (input.rpm - this.rpm) * kRpm;
      this.load += (input.load - this.load) * kLoad;
      this.gain += (input.gain - this.gain) * kGain;

      // A lumpy cam's idle hunts up and down about once a second.
      const hunt = p.lope ? 1 + 0.05 * this.lopeNow() * Math.sin((2 * Math.PI * 1.1 * this.sample) / rate) : 1;
      const step = (this.rpm * hunt * 360) / (60 * rate);
      const next = this.phase + step;
      for (let c = 0; c < p.firing.length; c++) {
        const a = p.firing[c];
        if ((a > this.phase && a <= next) || (a + 720 > this.phase && a + 720 <= next)) this.fire(c);
      }
      this.phase = next >= 720 ? next - 720 : next;
      if (p.twin) {
        // The second engine, a touch faster, so the two beat against each other.
        const next2 = this.phase2 + step * 1.006;
        for (let c = 0; c < p.firing.length; c++) {
          const a = p.firing[c];
          if ((a > this.phase2 && a <= next2) || (a + 720 > this.phase2 && a + 720 <= next2)) this.fire(c);
        }
        this.phase2 = next2 >= 720 ? next2 - 720 : next2;
      }

      const white = this.random() * 2 - 1;
      let sum = 0,
        envelope = 0;
      for (let b = 0; b < this.banks.length; b++) {
        const bank = this.banks[b];
        let x = 0;
        for (const pulse of bank.pulses) {
          if (!pulse.active) continue;
          if (pulse.delay > 0) {
            pulse.delay--;
            continue;
          }
          const age = pulse.age,
            w = pulse.width;
          // A pressure push, a little suck-back, and the roar of the burning charge.
          const shape = age < w ? Math.sin((Math.PI * age) / w) : age < 2.5 * w ? -0.3 * Math.sin((Math.PI * (age - w)) / (1.5 * w)) : 0;
          const decay = Math.exp(-age / (0.8 * w));
          x += pulse.amp * (shape + pulse.noise * white * decay);
          envelope += pulse.amp * decay;
          if (++pulse.age > 5 * w) pulse.active = false;
        }
        // The pipe: each pulse comes back inverted from the open end, a little duller each time.
        const back = bank.pipe[(bank.index + 1) % bank.pipe.length];
        bank.loss += 0.45 * (back - bank.loss);
        const y = x + reflection * bank.loss;
        bank.pipe[bank.index] = y;
        bank.index = (bank.index + 1) % bank.pipe.length;
        sum += b === 1 ? 0.92 * y : y;
      }

      let s = this.muffler.run(sum);
      s += this.intake.run(this.random() * 2 - 1) * envelope * p.intake * (0.15 + 0.85 * this.load) * 0.8;
      // An open exhaust's rasp: turbulence riding on each pulse, louder with the gas and the revs.
      if (p.rasp) s += this.raspTone.run(white) * envelope * p.rasp * (0.2 + 0.8 * this.load) * (0.4 + 0.6 * revs);
      // Valves, cam chain and drive chain: a bright tick with each firing.
      if (p.clatter) {
        s += this.clatterTone.run(white) * this.tick * p.clatter * 0.6;
        this.tick *= kTick;
      }
      // Block the DC the pulses leave behind.
      const dc = s - this.dcIn + 0.995 * this.dcOut;
      this.dcIn = s;
      this.dcOut = dc;
      // (0.91 rather than 0.98: with the offset off, the peaks stay below 1, even as it follows a sudden change of gas.)
      let shaped = Math.tanh(dc * (p.drive ?? 2.2)) * 0.91;
      if (p.turbo) shaped = this.spool(p.turbo, shaped, revs);
      this.offset += (shaped - this.offset) * kOffset;
      let level = shaped - this.offset;
      if (p.turbo) level += this.whistling(p.turbo);
      if (this.hold > 0) this.hold--;
      this.swap = this.next || this.hold > 0 ? Math.max(0, this.swap - kSwap) : Math.min(1, this.swap + kSwap);
      out[i] = level * this.gain * this.swap;
      this.sample++;
    }
  }

  /** Turns the turbo's shaft, and gives the engine's `note` with the air a big one moves mixed in. */
  private spool(t: TurboSound, note: number, revs: number) {
    const rate = this.rate;
    // Turbine inertia: it spools up behind the gas, and runs on after a lift.
    const target = revs ** (t.lag ?? 1) * this.load;
    this.boost += ((target - this.boost) * (target > this.boost ? t.up : t.down)) / rate;
    if (t.rush === undefined || t.flutter === undefined) return note;
    if (this.sample % 32 === 0) {
      this.rushTone.set('bandpass', 1500 + 2600 * this.boost, 1.1, rate);
      this.flutterTone.set('bandpass', 900 + 1500 * this.boost, 1.6, rate);
    }
    // Pressure with nowhere to go once the throttle shuts chatters back through the compressor:
    // each beat is a sharp puff dying away, and they slow as the pressure goes.
    const spare = Math.max(0, this.boost - this.load), white = this.random() * 2 - 1;
    this.beat = spare > 0.12 ? this.beat + (13 + 17 * this.boost) / rate : 0;
    const puff = Math.exp(-5 * (this.beat % 1)) * Math.min(1, this.beat * 40);
    // Held under 0.78, which leaves room for the whistle on top.
    return 0.78 * Math.tanh(note + t.rush * this.boost ** 2 * this.load * this.rushTone.run(white) + t.flutter * spare * puff * this.flutterTone.run(white));
  }

  /** The turbo's whistle, and its hiss on lifting off. */
  private whistling(t: TurboSound) {
    this.whistle += ((t.pitch[0] + this.boost * t.pitch[1]) * Math.PI * 2) / this.rate;
    return t.whistle * this.boost * Math.sin(this.whistle) + t.hiss * Math.max(0, this.boost - this.load) * (this.random() - 0.5);
  }

  /** How hard a lumpy cam lopes now: fully at idle off the gas, gone near the redline. */
  private lopeNow() {
    const p = this.profile;
    if (!p.lope) return 0;
    const revs = Math.max(0, Math.min(1, (this.rpm - p.idle) / (p.redline - p.idle)));
    return p.lope * (1 - revs) ** 2 * (1 - 0.6 * this.load);
  }

  private fire(cylinder: number) {
    const p = this.profile;
    const range = p.redline - p.idle;
    // On the limiter the sparks cut in bursts.
    if (this.rpm >= p.redline * 0.985 && this.load > 0.5 && Math.floor(this.sample / (limiterBurst * this.rate)) % 2 === 0) {
      this.skipped++;
      return;
    }
    let amp = (0.3 + 0.7 * this.load) * (1 + p.rough * 0.6 * (this.random() * 2 - 1));
    let noise = 0.15 + 0.35 * this.load;
    // A lumpy cam: the overlap leaves each charge a different strength, and now and then a weak one.
    const lope = this.lopeNow();
    if (lope > 0) {
      amp *= Math.max(0.2, 1 + lope * 0.9 * (this.random() * 2 - 1));
      if (this.random() < lope * 0.15) amp *= 0.3;
    }
    // Lifting off at high revs, unburnt fuel pops in the exhaust.
    if (p.crackle > 0 && this.load < 0.1 && this.rpm > p.idle + 0.45 * range && this.random() < p.crackle) {
      amp = 1.8;
      noise = 1.5;
      this.pops++;
    }
    // The pulse lasts about a third of the gap between firings, and is sharper under load.
    const interval = 120 / (Math.max(this.rpm, 1) * p.cylinders);
    const width = Math.max(1, Math.min(0.005, Math.max(0.0006, interval * 0.3)) * (1.15 - 0.3 * this.load) * this.rate);
    const bank = this.banks[p.bank[cylinder]];
    let slot = bank.pulses.find((q) => !q.active);
    if (!slot) slot = bank.pulses.reduce((oldest, q) => (q.age > oldest.age ? q : oldest));
    slot.active = true;
    slot.age = 0;
    // A longer runner's pulse comes late by the same time at any revs, so it's more uneven the faster it turns.
    slot.delay = Math.floor(((p.rough + lope) * this.random() * 0.0004 + (p.runners ? p.runners[cylinder] / hotGas : 0)) * this.rate);
    slot.width = width;
    slot.amp = amp;
    slot.noise = noise;
    this.tick = 0.6 + 0.4 * this.random();
    this.fired++;
    this.onFire?.(cylinder, this.sample, amp);
  }
}
