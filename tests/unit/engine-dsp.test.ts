import { describe, expect, it } from 'vitest';
import { Biquad, EngineSynth, type EngineInput } from '../../src/audio/engine-dsp';
import { engineForStyle, engines, mixFor, silentState, type EngineProfile } from '../../src/audio/mix';

const rate = 48000;

/** Renders `seconds` of sound in 128-sample blocks, like an AudioWorklet does. */
function run(synth: EngineSynth, seconds: number, input: EngineInput) {
  const out = new Float32Array(Math.round(seconds * rate));
  const block = new Float32Array(128);
  for (let i = 0; i < out.length; i += 128) {
    synth.render(block, input);
    out.set(block.subarray(0, Math.min(128, out.length - i)), i);
  }
  return out;
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** The lag between `min` and `max` samples where the signal best matches itself. */
function period(x: Float32Array, min: number, max: number) {
  let best = 0,
    bestLag = 0;
  for (let lag = min; lag <= max; lag++) {
    let s = 0,
      a = 0,
      b = 0;
    for (let i = 0; i + lag < x.length; i++) {
      s += x[i] * x[i + lag];
      a += x[i] * x[i];
      b += x[i + lag] * x[i + lag];
    }
    const r = s / Math.sqrt(a * b);
    if (r > best) {
      best = r;
      bestLag = lag;
    }
  }
  return bestLag;
}

const make = (engine: EngineProfile, seed = 1) => new EngineSynth(rate, engine, seed);

describe('engine model', () => {
  it('fires a four 100 times a second at 3000 RPM, and repeats every 10 ms', () => {
    const synth = make(engines.four);
    run(synth, 0.5, { rpm: 3000, load: 0.5, gain: 0.5 });
    const before = synth.fired;
    const out = run(synth, 1, { rpm: 3000, load: 0.5, gain: 0.5 });
    expect(synth.fired - before).toBeGreaterThanOrEqual(99);
    expect(synth.fired - before).toBeLessThanOrEqual(101);
    const lag = period(out.subarray(0, rate / 4), rate / 200, rate / 60);
    expect(Math.abs(lag - rate / 100)).toBeLessThanOrEqual(rate / 100 * 0.03);
  });

  it("lopes at idle on a lumpy cam, and smooths out near the redline", () => {
    const e = engines.marineV8;
    const spread = (rpm: number, load: number) => {
      const amps: number[] = [];
      const synth = make(e);
      synth.onFire = (_c, _s, amp) => amps.push(amp);
      run(synth, 2, { rpm, load, gain: 0.5 });
      const mean = amps.reduce((s, a) => s + a, 0) / amps.length;
      return Math.sqrt(amps.reduce((s, a) => s + (a - mean) ** 2, 0) / amps.length) / mean;
    };
    expect(spread(e.idle, 0)).toBeGreaterThan(3 * spread(e.redline * 0.9, 1));
    // An engine without a lumpy cam varies about as much either way.
    const plain = engines.v8;
    const flat = (rpm: number, load: number) => {
      const amps: number[] = [];
      const synth = make(plain);
      synth.onFire = (_c, _s, amp) => amps.push(amp);
      run(synth, 2, { rpm, load, gain: 0.5 });
      const mean = amps.reduce((s, a) => s + a, 0) / amps.length;
      return Math.sqrt(amps.reduce((s, a) => s + (a - mean) ** 2, 0) / amps.length) / mean;
    };
    expect(flat(plain.idle, 0)).toBeLessThan(2 * flat(plain.redline * 0.9, 1));
  });

  it('fires a twin installation twice as often as one engine, the two beating against each other', () => {
    const one = make({ ...engines.marineV8, twin: false });
    const two = make(engines.marineV8);
    run(one, 1, { rpm: 3000, load: 0.5, gain: 0.5 });
    run(two, 1, { rpm: 3000, load: 0.5, gain: 0.5 });
    // A V8 at 3000 RPM fires 200 times a second; the second engine a touch faster.
    expect(one.fired).toBeGreaterThan(195);
    expect(one.fired).toBeLessThan(205);
    expect(two.fired / one.fired).toBeGreaterThan(1.97);
    expect(two.fired / one.fired).toBeLessThan(2.03);
  });

  it("rasps above 1 kHz flat out, the way a recorded big-cam V8 does, and barely at idle", () => {
    /** Share of the sound above 1 kHz, from a plain DFT over 0.25 s. */
    const bright = (profile: EngineProfile, rpm: number, load: number) => {
      const x = run(make(profile, 3), 1.25, { rpm, load, gain: 0.4 }).subarray(rate, rate + rate / 4);
      let high = 0,
        all = 0;
      for (let k = 1; k < 1200; k += 2) {
        const f = (k * rate) / x.length;
        let re = 0,
          im = 0;
        for (let i = 0; i < x.length; i += 2) {
          re += x[i] * Math.cos((2 * Math.PI * k * i) / x.length);
          im -= x[i] * Math.sin((2 * Math.PI * k * i) / x.length);
        }
        const p = re * re + im * im;
        all += p;
        if (f > 1000) high += p;
      }
      return high / all;
    };
    const e = engines.marineV8;
    expect(e.rasp).toBeGreaterThan(0);
    const raspy = bright(e, 2500, 1);
    expect(raspy).toBeGreaterThan(0.1);
    expect(raspy).toBeGreaterThan(2 * bright({ ...e, rasp: 0 }, 2500, 1));
    expect(bright(e, e.idle, 0)).toBeLessThan(0.01);
  });

  it('is louder under load than coasting', () => {
    const coast = rms(run(make(engines.four), 1, { rpm: 3000, load: 0, gain: 0.5 }).subarray(rate / 2));
    const full = rms(run(make(engines.four), 1, { rpm: 3000, load: 1, gain: 0.5 }).subarray(rate / 2));
    expect(full).toBeGreaterThan(coast * 1.3);
  });

  it("alternates the V-twin's firings 405° and 315° apart", () => {
    const synth = make(engines.vTwin);
    const at: number[] = [];
    synth.onFire = (_cylinder, sample) => at.push(sample);
    // At 1200 RPM the crank turns 7.2° per millisecond: 405° is 56.25 ms, 315° is 43.75 ms.
    run(synth, 1, { rpm: 1200, load: 0.5, gain: 0.5 });
    const gaps = at.slice(1).map((s, i) => (s - at[i]) / rate);
    expect(gaps.length).toBeGreaterThan(10);
    const long = gaps.filter((g) => Math.abs(g - 0.05625) < 0.001).length;
    const short = gaps.filter((g) => Math.abs(g - 0.04375) < 0.001).length;
    expect(long + short).toBe(gaps.length);
    expect(Math.abs(long - short)).toBeLessThanOrEqual(1);
  });

  // Renders every engine through its whole range: ~5 s alone, longer beside the full suite.
  it('stays finite and within its gain for every engine across its range', { timeout: 120_000 }, () => {
    for (const engine of Object.values(engines)) {
      const synth = make(engine);
      for (const load of [0, 1, 0, 1])
        for (const rpm of [engine.idle, (engine.idle + engine.redline) / 2, engine.redline]) {
          const out = run(synth, 0.2, { rpm, load, gain: 0.8 });
          // Every sample, but one `expect` for them all: millions of them took minutes on a busy machine.
          const bad = out.findIndex((v) => !Number.isFinite(v) || Math.abs(v) > 0.8);
          expect(bad, `${engine.name} at ${rpm} RPM: ${out[bad]}`).toBe(-1);
        }
    }
  });

  it('is silent at zero gain, or with no cylinders', () => {
    expect(run(make(engines.four), 0.2, { rpm: 3000, load: 1, gain: 0 }).every((v) => v === 0)).toBe(true);
    expect(run(make(engines.none), 0.2, { rpm: 3000, load: 1, gain: 1 }).every((v) => v === 0)).toBe(true);
  });

  it('gives the same sound for the same seed, and a different one for another', () => {
    const input = { rpm: 2500, load: 0.7, gain: 0.5 };
    const a = run(make(engines.v8, 3), 0.2, input);
    const b = run(make(engines.v8, 3), 0.2, input);
    const c = run(make(engines.v8, 4), 0.2, input);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('bounces off the rev limiter at the redline with the gas down, and not below it', () => {
    const limited = make(engines.four);
    run(limited, 1, { rpm: engines.four.redline, load: 1, gain: 0.5 });
    expect(limited.skipped).toBeGreaterThan(0);
    const below = make(engines.four);
    run(below, 1, { rpm: engines.four.redline * 0.9, load: 1, gain: 0.5 });
    expect(below.skipped).toBe(0);
  });

  it("pops the V8's exhaust lifting off at high revs, never a four's, and never with the gas down", () => {
    const lifting = make(engines.v8);
    run(lifting, 2, { rpm: 5000, load: 0, gain: 0.5 });
    expect(lifting.pops).toBeGreaterThan(0);
    const four = make(engines.four);
    run(four, 2, { rpm: 5000, load: 0, gain: 0.5 });
    expect(four.pops).toBe(0);
    const pulling = make(engines.v8);
    run(pulling, 2, { rpm: 5000, load: 1, gain: 0.5 });
    expect(pulling.pops).toBe(0);
  });

  // Eight cars shared one V8 and seven one four; told apart, none may be much louder than the rest.
  it('keeps the road cars as loud as each other flat out, within 6 dB, and under full scale', () => {
    const cars = (['compact', 'coupe', 'hatchback', 'sedan', 'minivan', 'wagon', 'pickup', 'offroad', 'sport', 'rs6', 'nightcar', 'webcar', 'police'] as const).map((s) => engineForStyle(s));
    const loud = cars.map((e) => {
      const x = run(make(e), 1, { rpm: e.idle + 0.85 * (e.redline - e.idle), load: 1, gain: 0.5 }).subarray(rate / 2);
      expect(x.every((v) => Math.abs(v) < 1), e.name).toBe(true);
      return 20 * Math.log10(rms(x));
    });
    expect(Math.max(...loud) - Math.min(...loud)).toBeLessThan(6);
  });

  it('adds bright mechanical clatter with each firing when the engine has some', () => {
    /** Energy in the sample-to-sample change: how much high-frequency sound there is. */
    const bright = (x: Float32Array) => rms(x.subarray(1).map((v, i) => v - x[i])) / rms(x);
    const input = { rpm: 5000, load: 0.6, gain: 0.5 };
    const quiet = run(make({ ...engines.single, clatter: 0 }), 1, input).subarray(rate / 2);
    const noisy = run(make({ ...engines.single, clatter: 1 }), 1, input).subarray(rate / 2);
    expect(bright(noisy)).toBeGreaterThan(bright(quiet) * 1.2);
  });

  it('follows the throttle faster with a quicker response', () => {
    /** Firings in the first 0.1 s after a jump from idle to 8000 RPM. */
    const firings = (response: number) => {
      const synth = make({ ...engines.single, response });
      run(synth, 0.2, { rpm: 1400, load: 0, gain: 0.5 });
      const before = synth.fired;
      run(synth, 0.1, { rpm: 8000, load: 1, gain: 0.5 });
      return synth.fired - before;
    };
    expect(firings(0.015)).toBeGreaterThan(firings(0.06));
  });
  // The pulses' DC was blocked before the shaping, which then made some of its own (an outboard
  // flat out sat at 0.07, -23 dBFS, of offset).
  it('leaves no steady offset for any engine', { timeout: 120_000 }, () => {
    for (const engine of Object.values(engines)) {
      if (engine.cylinders === 0) continue;
      for (const [rpm, load] of [[engine.idle, 0], [(engine.idle + engine.redline) / 2, 1]]) {
        const synth = make(engine);
        run(synth, 0.6, { rpm, load, gain: 1 });
        const out = run(synth, 4, { rpm, load, gain: 1 });
        const mean = out.reduce((s, v) => s + v, 0) / out.length;
        // Under -60 dBFS.
        expect(Math.abs(mean), `${engine.name} at ${rpm}`).toBeLessThan(1e-3);
      }
    }
  });

  // Swapping the engine (another car) rebuilt it at once, mid-wave: a click.
  it('changes to another engine without a click', () => {
    const input = { rpm: 2500, load: 0.6, gain: 1 };
    /** The biggest jump from one sample to the next. */
    const jump = (x: Float32Array) => x.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - x[i - 1])) : m), 0);
    for (const [from, to] of [[engines.v8, engines.four], [engines.four, engines.v8], [engines.twin, engines.v8]] as const) {
      const synth = make(from);
      run(synth, 0.5, input);
      const before = run(synth, 0.2, input);
      synth.setProfile(to);
      const after = run(synth, 0.3, input);
      const across = new Float32Array(before.length + after.length);
      across.set(before);
      across.set(after, before.length);
      const steady = Math.max(jump(before), jump(after.subarray(Math.round(0.1 * rate))));
      expect(jump(across), `${from.name} to ${to.name}`).toBeLessThanOrEqual(steady * 1.05);
    }
  });
});

/** The strength of one frequency in a sound. */
function tone(x: Float32Array, f: number) {
  let re = 0,
    im = 0;
  for (let i = 0; i < x.length; i++) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length), w = (2 * Math.PI * f * i) / rate;
    re += window * x[i] * Math.cos(w);
    im += window * x[i] * Math.sin(w);
  }
  return (4 * Math.hypot(re, im)) / x.length;
}

describe('the Formula 88’s V12 (specs/10-sound.md#your-vehicle)', () => {
  const v12 = engines.formula, flat = (rpm: number, load = 1) => ({ rpm, load, gain: 0.5 });
  /** The note of the engine at `order` notes a turn. */
  const orders = (profile: EngineProfile, rpm: number, load = 1) => {
    const x = run(make(profile, 3), 1.2, flat(rpm, load)).subarray(rate / 4);
    return (order: number) => tone(x, (order * rpm) / 60);
  };

  it('screams: its twelve firings a cycle stay sharp to the redline', () => {
    const bright = (profile: EngineProfile) => {
      const at = orders(profile, 12500);
      return (at(9) + at(12) + at(15) + at(18)) / (at(3) + at(6));
    };
    expect(v12.cylinders).toBe(12);
    expect(v12.turbo).toBeUndefined();
    expect(bright(v12)).toBeGreaterThan(0.25);
    expect(bright(v12)).toBeGreaterThan(1.3 * bright({ ...v12, crisp: undefined }));
  });

  it('growls through the scream, one bank’s runners longer than the other’s', () => {
    const growl = (profile: EngineProfile) => {
      const at = orders(profile, 12500);
      return (at(3) + at(4.5)) / at(6);
    };
    expect(growl(v12)).toBeGreaterThan(0.4);
    expect(growl(v12)).toBeGreaterThan(2 * growl({ ...v12, runners: undefined, pipe: [v12.pipe[0], v12.pipe[0]] }));
  });

  it('climbs in loudness with the revs flat out, as a road car doesn’t, and drops away off the gas', () => {
    const heard = (engine: EngineProfile) => {
      const state = { ...silentState, mode: 'car' as const, engine };
      return (share: number, throttle: number) => {
        const rpm = engine.idle + share * (engine.redline - engine.idle), { gain, load } = mixFor({ ...state, rpm, throttle }).engine;
        return rms(run(make(engine, 3), 0.8, { rpm, load, gain }).subarray(rate / 4));
      };
    };
    const race = heard(v12), road = heard(engines.four);
    expect(race(0.9, 1) / race(0.35, 1)).toBeGreaterThan(1.25);
    expect(road(0.9, 1) / road(0.35, 1)).toBeLessThan(1.1);
    expect(race(0.85, 1) / race(0.85, 0)).toBeGreaterThan(2);
    expect(race(0.85, 1) / race(0.1, 0)).toBeGreaterThan(5);
  });

  it('crackles off the gas at high revs, never on it', () => {
    const synth = make(v12);
    run(synth, 0.5, flat(12500));
    expect(synth.pops).toBe(0);
    run(synth, 0.5, flat(12000, 0));
    expect(synth.pops).toBeGreaterThan(5);
  });
});

describe('the GRP-B’s turbo five (specs/86-rally-cars.md)', () => {
  const five = engines.five, flat = (rpm: number) => ({ rpm, load: 1, gain: 0.5 });

  it('growls between its notes from its unequal runners, more as the revs rise', () => {
    /** The notes a whole turn apart from the firing note, against it. */
    const growl = (profile: EngineProfile, rpm: number) => {
      const x = run(make(profile, 3), 1.5, flat(rpm)).subarray(rate / 2), turn = rpm / 60;
      return (tone(x, 2 * turn) + tone(x, 3 * turn) + tone(x, 3.5 * turn)) / tone(x, 2.5 * turn);
    };
    const even = { ...five, runners: undefined };
    expect(growl(five, 7000)).toBeGreaterThan(0.4);
    expect(growl(five, 7000)).toBeGreaterThan(8 * growl(even, 7000));
    expect(growl(five, 7000)).toBeGreaterThan(1.5 * growl(five, 2500));
  });

  it('spools its big turbo late and slowly, and whistles higher as it does', () => {
    const synth = make(five);
    run(synth, 1, flat(3000));
    expect(synth.boost).toBeLessThan(0.3);
    const lagging = make(five);
    run(lagging, 0.2, flat(7000));
    expect(lagging.boost).toBeLessThan(0.45);
    run(lagging, 1.3, flat(7000));
    expect(lagging.boost).toBeGreaterThan(0.75);
    // The whistle stands clear of the noise round it.
    const { pitch } = five.turbo!, note = pitch[0] + pitch[1] * lagging.boost, x = run(lagging, 0.5, flat(7000));
    let near = 0;
    for (let f = note - 60; f <= note + 60; f += 2) near = Math.max(near, tone(x, f));
    expect(near).toBeGreaterThan(4 * tone(x, note + 700));
    // The shaft keeps turning a while after a lift.
    run(lagging, 0.2, { rpm: 6800, load: 0, gain: 0.3 });
    expect(lagging.boost).toBeGreaterThan(0.5);
    run(lagging, 2.5, { rpm: 4000, load: 0, gain: 0.3 });
    expect(lagging.boost).toBeLessThan(0.1);
  });

  it('flutters 15 to 30 times a second on lifting off boost, and only then', () => {
    /** Loudness every 2 ms of the air between 900 and 3200 Hz or so, through a lift. */
    const lift = (profile: EngineProfile, rpm: number) => {
      const synth = make({ ...profile, crackle: 0 }, 3), low = new Biquad(), band = new Biquad();
      run(synth, 1.5, flat(rpm));
      const x = run(synth, 0.6, { rpm, load: 0, gain: 0.3 }).subarray(rate / 20), env: number[] = [];
      band.set('bandpass', 1900, 0.9, rate);
      low.set('lowpass', 45, 0.7, rate);
      x.forEach((v, i) => {
        const e = low.run(band.run(v) ** 2);
        if (i % 96 === 0) env.push(e);
      });
      return env;
    };
    const mean = (e: number[]) => e.reduce((s, v) => s + v, 0) / e.length;
    const beats = (e: number[]) => e.filter((v, i) => i > 4 && i < e.length - 5 && v > mean(e) * 0.7 && v === Math.max(...e.slice(i - 5, i + 6))).length / (e.length * 0.002);
    const off = lift(five, 7000), without = { ...five, turbo: { ...five.turbo!, flutter: 0 } };
    expect(beats(off)).toBeGreaterThan(15);
    expect(beats(off)).toBeLessThan(30);
    expect(mean(off)).toBeGreaterThan(5 * mean(lift(without, 7000)));
    // Too few revs for any boost: nothing to let out.
    expect(mean(lift(five, 2500))).toBeLessThan(0.1 * mean(off));
  });
});
