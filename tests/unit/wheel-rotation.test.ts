import { describe, expect, it } from 'vitest';
import { couplingDissipates, slipTune, solveWheel, splitTorque, type RotationInput } from '../../src/physics/wheel-rotation';

// Spec 81 isolated wheel. The hub moves at constant speed on a dynamometer.
const fixture: RotationInput = {
  dt: 1 / 120, radius: 0.30, inertia: 1.20, rate: 10 / 0.30,
  u: 10, v: 0, drive: 0, brake: 0, rolling: 0, braking: false,
  limit: 4000, dig: 0, peakSlip: 8 * Math.PI / 180, wetness: 0,
  tune: { peak: 0.10, sliding: 0.82 },
};

describe('wheel torque and road reaction', () => {
  it.each([
    [0, 0, 0, 10 / 0.3, 0],
    [400, 0, 952.38, 34.1270, 0.02381],
    [0, 400, -952.38, 32.5397, -0.02381],
  ])('integrates %i N·m drive and %i N·m brake in either direction', (drive, brake, force, rate, ratio) => {
    for (const sign of [1, -1]) {
      const w = solveWheel({
        ...fixture, u: sign * 10, rate: sign * fixture.rate,
        drive: sign * drive, brake, braking: brake > 0,
      });
      expect(w.fx).toBeCloseTo(sign * force, 2);
      expect(w.fy).toBeCloseTo(0, 9);
      expect(w.rate).toBeCloseTo(sign * rate, 4);
      expect(w.ratio).toBeCloseTo(sign * ratio, 4);
      expect(w.brake).toBeCloseTo(sign * brake, 8);
    }
  });

  it('does no road work in air, keeps wheel inertia across touchdown and spins down progressively', () => {
    const air = { ...fixture, limit: 0, peakSlip: 0, drive: 120, rolling: 100 };
    let w = solveWheel(air);
    expect(w.rate - air.rate).toBeCloseTo(0.8333, 4);
    expect(w.ratio).toBeNull();
    expect([w.fx, w.fy, w.rolling]).toEqual([0, 0, 0]);
    for (let i = 1; i < 120; i++) w = solveWheel({ ...air, rate: w.rate });
    expect(w.rate).toBeCloseTo(fixture.rate + 100, 8);
    expect(solveWheel({ ...air, rate: w.rate, drive: 0 }).rate).toBe(w.rate);
    for (let i = 0; i < 240; i++) {
      const before = w.rate;
      w = solveWheel({ ...fixture, rate: before });
      if (i === 0) {
        expect(w.rate).toBeGreaterThan(fixture.rate);
        expect(w.fx).toBeCloseTo(fixture.limit * fixture.tune.sliding, 6);
      }
      expect(w.rate).toBeLessThanOrEqual(before + 1e-10);
      expect(w.rate).toBeGreaterThanOrEqual(fixture.rate - 1e-10);
    }
    expect(w.rate).toBeCloseTo(fixture.rate, 8);
  });

  it('applies rolling resistance once, reports the signed torque, and never back-drives a held wheel', () => {
    const w = solveWheel({ ...fixture, brake: 300, rolling: 100, braking: true });
    expect(w.fx).toBeCloseTo(-952.38, 2);
    expect(w.brake).toBe(300);
    expect(w.rolling).toBe(100);
    for (const sign of [1, -1]) {
      const stopped = solveWheel({ ...fixture, u: 0, rate: sign, brake: 2000, braking: true });
      expect(stopped.rate).toBe(0);
      expect(stopped.brake).toBeCloseTo(sign * fixture.inertia / fixture.dt);
      expect(stopped.fx).toBeCloseTo(0, 8);
      expect(solveWheel({ ...fixture, u: 0, rate: 0, drive: 400 }).fx).toBeGreaterThan(0);
    }
  });

  it('uses the accepted crawl impulse for both brake reaction and wheel speed', () => {
    for (const sign of [1, -1]) {
      const p = { ...fixture, u: sign * 0.2, rate: sign * 0.2 / fixture.radius, brake: 3000, braking: true };
      const w = solveWheel({ ...p, maxBrakeForce: 100 });
      expect(w.fx).toBeCloseTo(-sign * 100);
      expect(w.rate).toBe(0);
      expect(w.brake + w.fx * p.radius).toBeCloseTo(p.inertia * p.rate / p.dt, 8);
      expect(w.ratio).toBeCloseTo(-p.u, 8);
      const coast = solveWheel({ ...p, brake: 20, maxBrakeForce: 5 });
      expect(coast.fx).toBeCloseTo(-sign * 5);
      expect(coast.rate).toBeCloseTo(p.rate - p.dt * (coast.brake + p.radius * coast.fx) / p.inertia, 8);
    }
  });
});

const surfaces = [
  ['pavement', 0.10, 0.82, 0.08, 0.68],
  ['dirt', 0.18, 0.87, 0.21, 0.82],
  ['grass', 0.16, 0.80, 0.20, 0.72],
  ['sand', 0.24, 0.90, 0.20, 0.90],
  ['mud', 0.24, 0.85, 0.30, 0.80],
  ['ice', 0.06, 0.65, 0.06, 0.65],
  ['water', 0.20, 0.80, 0.20, 0.80],
] as const;

describe('longitudinal and combined slip', () => {
  it.each(surfaces)('interpolates the local wetness of %s', (surface, peak, sliding, wetPeak, wetSliding) => {
    expect(slipTune(surface, -1, null)).toEqual({ peak, sliding });
    expect(slipTune(surface, 2, null)).toEqual({ peak: wetPeak, sliding: wetSliding });
    const wet = slipTune(surface, 0.5, null);
    expect(wet.peak).toBeCloseTo((peak + wetPeak) / 2);
    expect(wet.sliding).toBeCloseTo((sliding + wetSliding) / 2);
  });

  it.each([
    ['packed', 0.16, 0.82], ['powder', 0.22, 0.85], ['slush', 0.22, 0.85], ['ice', 0.06, 0.65],
  ] as const)('uses the %s layer instead of the surface beneath it', (condition, peak, sliding) => {
    expect(slipTune('grass', 0.65, { condition, depth: 0.1 })).toEqual({ peak, sliding });
  });

  it('reaches each peak, falls off past it and dissipates energy within the combined force ellipse', () => {
    const tunes = surfaces.flatMap(([s]) => [slipTune(s, 0, null), slipTune(s, 1, null)]);
    tunes.push(slipTune('grass', 0, { condition: 'packed', depth: 0.1 }), slipTune('grass', 0, { condition: 'slush', depth: 0.1 }));
    for (const tune of tunes) {
      for (const x of [-4, -1, 0, 1, 4]) for (const y of [-4, -1, 0, 1, 4]) {
        const { u, peakSlip, radius, limit } = fixture;
        const rate = (u + x * tune.peak * u) / radius, v = u * Math.tan(y * peakSlip);
        // Balance the known contact torque to hold the prescribed speed during the step.
        const pure = Math.abs(x) === 4 ? tune.sliding : 1;
        const fx = Math.sign(x) * pure * limit / Math.hypot(1, 0.45 * y);
        const w = solveWheel({ ...fixture, rate, v, tune, drive: fx * radius });
        expect(w.rate).toBeCloseTo(rate, 7);
        expect(w.fx).toBeCloseTo(fx, 6);
        expect(w.slip).toBeCloseTo(y * peakSlip, 8);
        if (x === 0) expect(w.fy).toBeCloseTo(-Math.sign(y) * limit * (Math.abs(y) === 4 ? 0.7 : 1), 6);
        expect((w.fx / w.dx) ** 2 + (w.fy / w.dy) ** 2).toBeLessThanOrEqual(1 + 1e-6);
        expect(w.fx * (u - radius * w.rate) + w.fy * v).toBeLessThanOrEqual(1e-6);
      }
    }
  });

  it('reserves extra loose-ground longitudinal bite for a deliberate opposing brake', () => {
    for (const sign of [-1, 1]) {
      const p = { ...fixture, u: sign * 10, rate: sign * fixture.rate, dig: 0.5, v: sign };
      const stop = solveWheel({ ...p, braking: true, brake: 2400 });
      expect(stop.dx).toBeCloseTo(6000);
      expect(stop.dy).toBeCloseTo(5000);
      expect(stop.fx * p.u).toBeLessThan(0);
      expect(solveWheel({ ...p, brake: 20 }).dx).toBe(4000);
      expect(solveWheel({ ...p, drive: sign * 3000, brake: 10, braking: true }).dx).toBe(4000);
      expect(solveWheel({ ...p, rate: 0 }).dx).toBe(4000);
    }
  });
});

describe('differentials', () => {
  const split = (torque: number, left: number, right: number) =>
    splitTorque('sport', torque, left, right, 1.2, 1.2, 1 / 120);

  it('shares equally on an open axle and transfers torque to the slower side under power', () => {
    expect(splitTorque('open', 800, 70, 58, 1.2, 1.2, 1 / 120)).toEqual({ left: 400, right: 400, transfer: 0 });
    expect(split(800, 70, 58)).toEqual({ left: 200, right: 600, transfer: 200 });
    expect(split(800, 58, 70)).toEqual({ left: 600, right: 200, transfer: -200 });
    expect(split(-800, -70, -58)).toEqual({ left: -200, right: -600, transfer: -200 });
    expect(split(800, 62, 58).transfer).toBe(60);
    expect(split(800, 58, 58).transfer).toBe(0);
    expect(split(800, 58, 59).transfer).toBe(0);
    expect(split(0, 58, 70).transfer).toBe(0);
  });

  it.each([['mild', 0.15], ['sport', 0.25], ['trail', 0.35]] as const)(
    'limits %s coupling by torque and inertia and detects positive coupling work', (kind, bias) => {
      const split = splitTorque(kind, 800, 300, -100, 1.2, 1.2, 1 / 120);
      expect(split.transfer).toBeCloseTo(800 * bias);
      expect(split.left + split.right).toBeCloseTo(800);
      const light = splitTorque(kind, 800, 5, 0, 0.02, 0.03, 1 / 120);
      expect(light.transfer).toBeCloseTo(0.012 * 5 * 120);
      expect(couplingDissipates(light.transfer, 5, -5)).toBe(true);
      expect(couplingDissipates(light.transfer, 5, -6)).toBe(false);
      expect(couplingDissipates(-light.transfer, -5, 6)).toBe(false);
    },
  );
});
