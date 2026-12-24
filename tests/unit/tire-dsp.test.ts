import { describe, expect, it } from 'vitest';
import { quietTires, TireSynth, type TireInput } from '../../src/audio/tire-dsp';

const rate = 24000;
/** A second of these tires, after half a second to settle: what's heard outside, and under the floor. */
function hear(v: Partial<TireInput>) {
  const synth = new TireSynth(rate);
  const squeal = new Float32Array(rate * 1.5),
    roll = new Float32Array(rate * 1.5);
  for (let i = 0; i < squeal.length; i += 128) synth.render(squeal.subarray(i, i + 128), roll.subarray(i, i + 128), { ...quietTires, ...v });
  return { squeal: squeal.slice(rate / 2), roll: roll.slice(rate / 2) };
}
const level = (x: Float32Array) => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length);
/** The energy at `hz`, a tenth of a second at a time. */
function at(x: Float32Array, hz: number) {
  const n = rate / 10;
  let sum = 0;
  for (let o = 0; o + n <= x.length; o += n) {
    let re = 0,
      im = 0;
    for (let i = 0; i < n; i++) {
      const w = (2 * Math.PI * hz * i) / rate;
      re += x[o + i] * Math.cos(w);
      im += x[o + i] * Math.sin(w);
    }
    sum += re * re + im * im;
  }
  return sum;
}
/** The middle of its energy, Hz, between 300 and 4000. */
function center(x: Float32Array) {
  let sum = 0,
    weighted = 0;
  for (let hz = 300; hz <= 4000; hz += 50) {
    const e = at(x, hz);
    sum += e;
    weighted += e * hz;
  }
  return weighted / sum;
}

describe("the tires' sound (specs/10-sound.md#tires)", () => {
  it('is silent rolling to a stop, and says nothing outside while they only roll', () => {
    const still = hear({});
    expect(level(still.squeal)).toBe(0);
    expect(level(still.roll)).toBe(0);
    const rolling = hear({ road: 0.2 });
    expect(level(rolling.squeal)).toBe(0);
    expect(level(rolling.roll)).toBeGreaterThan(0.005);
  });

  it('squeals higher the faster it slides, and lower for a heavier vehicle', () => {
    const singing = hear({ front: 0.2, frontSlip: 0 }).squeal;
    const sliding = hear({ front: 0.2, frontSlip: 1 }).squeal;
    expect(center(sliding)).toBeGreaterThan(1.1 * center(singing));
    expect(center(hear({ front: 0.2, frontSlip: 0.5, pitch: 520 }).squeal)).toBeLessThan(0.75 * center(hear({ front: 0.2, frontSlip: 0.5, pitch: 900 }).squeal));
    // The rear tires' is deeper than the front's: which end lets go can be heard.
    expect(center(hear({ rear: 0.2, rearSlip: 0.3 }).squeal)).toBeLessThan(center(hear({ front: 0.2, frontSlip: 0.3 }).squeal));
  });

  it('is a tone while it sings and rougher once it slides hard', () => {
    // How much of the energy stands in its strongest twentieth of the band.
    const peaky = (x: Float32Array) => {
      const bins = Array.from({ length: 80 }, (_, i) => at(x, 300 + i * 40)).sort((a, b) => b - a);
      return bins.slice(0, 4).reduce((t, v) => t + v, 0) / bins.reduce((t, v) => t + v, 0);
    };
    expect(peaky(hear({ front: 0.2, frontSlip: 0 }).squeal)).toBeGreaterThan(1.3 * peaky(hear({ front: 0.2, frontSlip: 1 }).squeal));
  });

  it("hums at the rate its tread's blocks strike, and clanks on steel tracks", () => {
    const hum = hear({ lug: 0.2, lugRate: 220 }).roll;
    expect(at(hum, 220)).toBeGreaterThan(20 * at(hum, 330));
    const steel = hear({ lug: 0.2, lugRate: 40, steel: 1 }).roll;
    expect(at(steel, 1500)).toBeGreaterThan(20 * at(hear({ lug: 0.2, lugRate: 40 }).roll, 1500));
  });

  it('hisses in the wet and stays within full scale at its loudest', () => {
    expect(at(hear({ hiss: 0.2 }).roll, 4000)).toBeGreaterThan(5 * at(hear({ road: 0.2 }).roll, 4000));
    const loud = hear({ front: 0.35, rear: 0.35, frontSlip: 1, rearSlip: 1, road: 0.5, hiss: 0.3, lug: 0.3, lugRate: 200 });
    for (const x of [loud.squeal, loud.roll]) {
      expect(x.every(Number.isFinite)).toBe(true);
      expect(Math.max(...x.map(Math.abs))).toBeLessThan(1);
    }
  });
});
