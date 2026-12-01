import { describe, expect, it } from 'vitest';
import { RainSynth, rainWind, type RainInput } from '../../src/audio/rain-dsp';
import { underRoof } from '../../src/audio/mix';
import { specs } from '../../src/gameplay/vehicles';

const rate = 48000;

/** Renders `seconds` of rain in 128-sample blocks, like an AudioWorklet does. */
function run(synth: RainSynth, seconds: number, input: RainInput) {
  const n = Math.round(seconds * rate);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  for (let i = 0; i < n; i += 128) {
    synth.render(l, r, input);
    const k = Math.min(128, n - i);
    left.set(l.subarray(0, k), i);
    right.set(r.subarray(0, k), i);
  }
  return { left, right };
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** How much the loudness of `window`-second stretches varies: their RMS's spread over its mean. */
function swing(x: Float32Array, window: number) {
  const n = Math.round(window * rate);
  const levels: number[] = [];
  for (let i = 0; i + n <= x.length; i += n) levels.push(rms(x.subarray(i, i + n)));
  const mean = levels.reduce((s, v) => s + v, 0) / levels.length;
  const sd = Math.sqrt(levels.reduce((s, v) => s + (v - mean) ** 2, 0) / levels.length);
  return sd / mean;
}

/** Kurtosis: about 3 for steady noise, far higher when separate clicks stand out. */
function kurtosis(x: Float32Array) {
  const mean = x.reduce((s, v) => s + v, 0) / x.length;
  let m2 = 0,
    m4 = 0;
  for (const v of x) {
    const d = v - mean;
    m2 += d * d;
    m4 += d ** 4;
  }
  m2 /= x.length;
  m4 /= x.length;
  return m4 / (m2 * m2);
}

function correlation(a: Float32Array, b: Float32Array) {
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
}

/** The RMS frequency in Hz, from how fast the signal changes against how big it is. */
function rmsFrequency(x: Float32Array) {
  let d = 0,
    s = 0;
  for (let i = 1; i < x.length; i++) {
    d += (x[i] - x[i - 1]) ** 2;
    s += x[i] * x[i];
  }
  return (rate / (2 * Math.PI)) * Math.sqrt(d / s);
}

const storm: RainInput = { rain: 1, wind: 1, roof: 0, gain: 1 };

describe('rain', () => {
  it('is silent with no rain or no gain', () => {
    expect(rms(run(new RainSynth(rate, 1), 1, { ...storm, rain: 0 }).left)).toBe(0);
    expect(rms(run(new RainSynth(rate, 1), 1, { ...storm, gain: 0 }).left)).toBe(0);
  });

  it('swings in loudness instead of hissing steadily', () => {
    const { left } = run(new RainSynth(rate, 3), 12, { ...storm, wind: 0.5 });
    expect(swing(left, 0.1)).toBeGreaterThan(0.12);
  });

  it('swings more in a windy storm than in calm air', () => {
    const windy = run(new RainSynth(rate, 5), 24, storm).left;
    const calm = run(new RainSynth(rate, 5), 24, { ...storm, wind: 0 }).left;
    expect(swing(windy, 1)).toBeGreaterThan(swing(calm, 1));
  });

  it('is separate drops in light rain and a roar in heavy rain', () => {
    const light = run(new RainSynth(rate, 7), 6, { ...storm, rain: 0.2 }).left;
    const heavy = run(new RainSynth(rate, 7), 6, storm).left;
    expect(rms(light)).toBeLessThan(rms(heavy));
    expect(kurtosis(light)).toBeGreaterThan(kurtosis(heavy));
    expect(kurtosis(light)).toBeGreaterThan(6);
  });

  it('lands drops as clicks that die at once, not ringing bloops', () => {
    // Light rain, where single drops and drips stand out: the 20 loudest, at least 30 ms apart.
    const x = run(new RainSynth(rate, 17), 10, { ...storm, rain: 0.3, wind: 0 }).left;
    const order = Array.from(x.keys()).sort((a, b) => Math.abs(x[b]) - Math.abs(x[a]));
    const peaks: number[] = [];
    for (const i of order) {
      if (peaks.length === 20) break;
      if (peaks.every((p) => Math.abs(p - i) > rate * 0.03)) peaks.push(i);
    }
    // How long each takes to sink back into the wash: its 0.5 ms loudness under 30 dB below its
    // peak, or under twice the usual loudness.
    const w = rate / 2000;
    const level = (i: number) => rms(x.subarray(Math.max(0, i - w / 2), i + w / 2));
    const levels: number[] = [];
    for (let i = 0; i + w <= x.length; i += w) levels.push(rms(x.subarray(i, i + w)));
    const usual = levels.sort((a, b) => a - b)[levels.length >> 1];
    const tails = peaks.map((p) => {
      const floor = Math.max(level(p) * 0.03, usual * 2);
      let i = p;
      while (i < Math.min(x.length, p + rate * 0.03) && level(i) > floor) i += w / 4;
      return (i - p) / rate;
    });
    expect(Math.max(...tails)).toBeLessThan(0.004);
  });

  it('differs between the ears', () => {
    const { left, right } = run(new RainSynth(rate, 9), 4, storm);
    expect(Math.abs(correlation(left, right))).toBeLessThan(0.3);
  });

  it('drums darker on a roof', () => {
    const open = run(new RainSynth(rate, 11), 4, storm).left;
    const roof = run(new RainSynth(rate, 11), 4, { ...storm, roof: 1 }).left;
    expect(rms(roof)).toBeGreaterThan(0);
    expect(rmsFrequency(roof)).toBeLessThan(rmsFrequency(open) * 0.6);
  });

  // Each sample made new closures for the random source, about 144,000 a second on the
  // audio thread.
  it('hands its wanderers one random source, not a new one each sample', () => {
    const synth = new RainSynth(rate, 5);
    const seen = new Set<unknown>();
    const inner = synth as unknown as { gust: { step: (r: () => number, rate: number) => number }; ears: { flutter: { step: (r: () => number, rate: number) => number } }[] };
    for (const w of [inner.gust, ...inner.ears.map((e) => e.flutter)]) {
      const step = w.step.bind(w);
      w.step = (r, k) => (seen.add(r), step(r, k));
    }
    run(synth, 0.1, storm);
    expect(seen.size).toBe(1);
  });

  it('never clips or goes non-finite, and repeats for the same seed', () => {
    const a = run(new RainSynth(rate, 13), 4, { ...storm, roof: 0.5 });
    const b = run(new RainSynth(rate, 13), 4, { ...storm, roof: 0.5 });
    const c = run(new RainSynth(rate, 14), 4, { ...storm, roof: 0.5 });
    for (const x of [a.left, a.right]) for (const v of x) expect(Number.isFinite(v) && Math.abs(v) <= 1).toBe(true);
    expect(a.left).toEqual(b.left);
    expect(a.left).not.toEqual(c.left);
  });

  it('maps the weather wind from calm to a storm onto 0–1', () => {
    expect(rainWind(2)).toBe(0);
    expect(rainWind(16)).toBe(1);
    expect(rainWind(9)).toBeCloseTo(0.5);
    expect(rainWind(40)).toBe(1);
  });
});

describe('under a roof', () => {
  it('is inside a closed vehicle in first person, not on a bike or behind the chase camera', () => {
    expect(underRoof(true, specs.sedan)).toBe(true);
    expect(underRoof(true, specs.plane)).toBe(true);
    expect(underRoof(false, specs.sedan)).toBe(false);
    expect(underRoof(true, specs.bmx)).toBe(false);
    expect(underRoof(true, specs.sportBike)).toBe(false);
    expect(underRoof(true, undefined)).toBe(false);
  });
});

// Winter (specs/48-seasons.md#sound): hail as a second voice, and the wind heard on its own.
describe('hail and winter wind', () => {
  const base: RainInput = { rain: 0, wind: 0.3, roof: 0, gain: 1 };

  it('leaves the rain exactly as it was without them', () => {
    const a = run(new RainSynth(rate, 5), 0.5, { ...base, rain: 0.6 });
    const b = run(new RainSynth(rate, 5), 0.5, { ...base, rain: 0.6, hail: 0, howl: 0 });
    expect(b.left).toEqual(a.left);
    expect(b.right).toEqual(a.right);
  });

  it('rattles with hail on its own, harder on a roof', () => {
    const open = rms(run(new RainSynth(rate, 3), 1, { ...base, hail: 1 }).left);
    const roof = rms(run(new RainSynth(rate, 3), 1, { ...base, hail: 1, roof: 1 }).left);
    expect(open).toBeGreaterThan(0.01);
    expect(roof).toBeGreaterThan(open);
  });

  it('blows louder in a gale than a breeze, and quieter under a roof', () => {
    const level = (howl: number, roof = 0) => rms(run(new RainSynth(rate, 4), 1, { ...base, howl, roof }).left);
    expect(level(0.25)).toBeGreaterThan(0.002);
    expect(level(1)).toBeGreaterThan(level(0.25) * 4);
    expect(level(1, 1)).toBeLessThan(level(1));
    // No clipping, whatever piles up.
    const loud = run(new RainSynth(rate, 6), 1, { ...base, rain: 1, hail: 1, howl: 1, wind: 1 }).left;
    for (const v of loud) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });
});
