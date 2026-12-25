import { describe, expect, it } from 'vitest';
import { EngineSynth } from '../../src/audio/engine-dsp';
import { engineOf, Gearbox, mixFor, silentState, treadOf } from '../../src/audio/mix';
import { quietTires, TireSynth, type TireInput } from '../../src/audio/tire-dsp';
import { rollingOn } from '../../src/gameplay/tire-effects';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';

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

  // It was a broad band of noise, louder than the engine by 30 m/s: a hiss that grew with speed.
  describe('under the engine', () => {
    // As browsers play it: a slower rate packs the same noise into a narrower band, which comes out louder.
    const played = 48000;
    const play = (render: (from: number, to: number) => void) => {
      for (let i = 0; i < played * 2.5; i += 120) render(i, i + 120);
    };
    /** What's left above each of these corners, Hz. */
    const above = (x: Float32Array, corners: number[]) =>
      corners.reduce((from, hz) => {
        const keep = 1 / (1 + (2 * Math.PI * hz) / played);
        let was = 0,
          y = 0;
        return from.map((v) => {
          y = keep * (y + v - was);
          was = v;
          return y;
        });
      }, x);
    /** As loud as the ear hears it, which is deaf to the lowest notes (A-weighting's low corners), and how much of that is hiss. */
    const ear = (x: Float32Array) => {
      const heard = above(x, [20.6, 20.6, 107.7, 737.9]);
      return { all: level(heard.slice(played / 2)), hiss: level(above(heard, [1000, 1000, 1000, 1000]).slice(played / 2)) };
    };
    /** A car cruising at `speed` on light gas: its engine's loudness, and its tires' on a road this wet. */
    const cruise = (spec: CarSpec, speed: number) => {
      const profile = engineOf(spec);
      const box = new Gearbox(spec.topSpeed, profile);
      let rpm = 0;
      for (let i = 0; i < 100; i++) rpm = box.update(speed, 0.3, 0.05);
      const mix = (wet: number) =>
        mixFor({ ...silentState, mode: 'car', engine: profile, rpm, throttle: 0.3, speed, surface: 'pavement', skid: 0, tireCrunch: 0, tires: { ...rollingOn(true), wet }, tread: treadOf(spec) });
      const motor = new Float32Array(played * 2.5);
      const synth = new EngineSynth(played, profile);
      const { engine } = mix(0);
      play((a, b) => synth.render(motor.subarray(a, b), { rpm: engine.rpm, load: engine.load, gain: engine.gain }));
      const rolling = (wet: number) => {
        const out = new Float32Array(played * 2.5),
          squeal = new Float32Array(120);
        const tires = new TireSynth(played);
        const v = mix(wet).tires;
        play((a, b) => tires.render(squeal, out.subarray(a, b), v));
        return ear(out);
      };
      return { engine: ear(motor), rolling };
    };

    it('rumbles on the road, and never hisses', () => {
      for (const speed of [13, 22, 30, 40, 48]) {
        const { engine, rolling } = cruise(specs.sedan, speed);
        const dry = rolling(0);
        expect(dry.all, `${speed} m/s`).toBeGreaterThan(0.03 * engine.all);
        expect(dry.all, `${speed} m/s`).toBeLessThan(0.5 * engine.all);
        expect(dry.hiss, `${speed} m/s`).toBeLessThan(engine.hiss);
        expect(dry.hiss, `${speed} m/s`).toBeLessThan(0.05 * dry.all);
        // Spray is brighter, but it doesn't drown the engine either.
        expect(rolling(1).all, `${speed} m/s, wet`).toBeLessThan(0.7 * engine.all);
      }
    });

    // A rally car's was as loud as its engine by 30 m/s.
    it('growls on knobby and trail tires', () => {
      for (const model of ['offroad', 'pickup', 'rstron', 'grpb', 'wrc'] as const)
        for (const speed of [30, 40]) {
          const { engine, rolling } = cruise(specs[model] as CarSpec, speed);
          expect(rolling(0).all, `${model} at ${speed} m/s`).toBeLessThan(0.5 * engine.all);
        }
    });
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

  it("growls around the rate its tread's blocks strike, with no tone to it, and clanks on steel tracks", () => {
    const growl = hear({ lug: 0.2, lugRate: 220 }).roll;
    const around = [180, 190, 200, 210, 220, 230, 240, 250, 260].map((hz) => at(growl, hz));
    const sum = (x: number[]) => x.reduce((t, v) => t + v, 0);
    expect(sum(around)).toBeGreaterThan(3 * sum([380, 390, 400, 410, 420, 430, 440, 450, 460].map((hz) => at(growl, hz))));
    // A pure tone keeps nearly all of it within a tenth of a second's bin or two.
    expect(Math.max(...around)).toBeLessThan(0.45 * sum(around));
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
