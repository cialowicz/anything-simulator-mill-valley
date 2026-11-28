import { describe, expect, it } from 'vitest';
import { MovingAir, airRules } from '../../src/gameplay/air';

// Air that moves, during challenges (specs/43-flight-challenges.md#air-that-moves).
const flat = () => 0;
const thermal = { x: 0, z: 0, radius: 100, lift: 3, top: 1000 };

describe('thermals', () => {
  const air = new MovingAir({ thermals: [thermal] }, flat);

  it('lift `lift` in the middle, falling off as 1 − (r/R)² to nothing at the edge', () => {
    expect(air.at(0, 500, 0).y).toBeCloseTo(3, 5);
    expect(air.at(50, 500, 0).y).toBeCloseTo(3 * 0.75, 5);
    expect(air.at(0, 500, 99.99).y).toBeCloseTo(0, 2);
  });

  it('sink at 15% of the lift just outside, out to 1.5 × the radius, and leave the air still beyond', () => {
    expect(air.at(120, 500, 0).y).toBeCloseTo(-0.45, 5);
    expect(air.at(0, 500, -149).y).toBeCloseTo(-0.45, 5);
    expect(air.at(160, 500, 0).y).toBe(0);
  });

  it('fade over their top 100 m, and stop at the top', () => {
    expect(air.at(0, 900, 0).y).toBeCloseTo(3, 5);
    expect(air.at(0, 950, 0).y).toBeCloseTo(1.5, 5);
    expect(air.at(0, 1000, 0).y).toBeCloseTo(0, 5);
    expect(air.at(0, 1200, 0).y).toBe(0);
  });

  it('lean downwind: half the wind speed ÷ the lift, per meter of height', () => {
    const windy = new MovingAir({ wind: { x: 6, z: 0 }, thermals: [thermal] }, flat);
    // 300 m up, the middle has moved 0.5 × 6 / 3 × 300 = 300 m east.
    expect(windy.at(300, 300, 0).y).toBeCloseTo(3, 5);
    expect(windy.at(0, 300, 0).y).toBe(0);
    // The wind itself blows everywhere.
    expect(windy.at(5000, 300, 0).x).toBe(6);
  });

  it('add up where two overlap', () => {
    const two = new MovingAir({ thermals: [thermal, { ...thermal, x: 50 }] }, flat);
    expect(two.at(25, 500, 0).y).toBeCloseTo(2 * 3 * (1 - 0.0625), 5);
  });

  it('measure height from the ground under them', () => {
    const hill = new MovingAir({ wind: { x: 6, z: 0 }, thermals: [{ ...thermal, top: 1500 }] }, () => 400);
    // 300 m above the 400 m hill, leaning 300 m.
    expect(hill.at(300, 700, 0).y).toBeCloseTo(3, 5);
  });
});

describe('ridge lift', () => {
  // A hill rising 25% toward the east (+x); the wind blows from the west, up the slope.
  const slope = (x: number) => Math.max(0, 0.25 * x);
  const up = new MovingAir({ wind: { x: 5, z: 0 }, thermals: [] }, (x) => slope(x));
  const lee = new MovingAir({ wind: { x: -5, z: 0 }, thermals: [] }, (x) => slope(x));

  it('rises at the wind speed times the slope along the wind, right over the slope', () => {
    expect(up.at(500, slope(500) + 0.01, 0).y).toBeCloseTo(1.25, 2);
  });

  it('halves every 100 m above the ground', () => {
    expect(up.at(500, slope(500) + 100, 0).y).toBeCloseTo(0.625, 2);
    expect(up.at(500, slope(500) + 200, 0).y).toBeCloseTo(0.3125, 2);
  });

  it('sinks at half that rate on the lee side', () => {
    expect(lee.at(500, slope(500) + 0.01, 0).y).toBeCloseTo(-0.625, 2);
  });

  it('is measured over 60 m, so a bump smaller than that hardly counts', () => {
    expect(airRules.ridgeSpan).toBe(60);
    const bumpy = new MovingAir({ wind: { x: 5, z: 0 }, thermals: [] }, (x) => 2 * Math.sin(x / 2));
    expect(Math.abs(bumpy.at(10, 5, 0).y)).toBeLessThan(0.4);
  });

  it('is nothing over level ground or with no wind', () => {
    expect(up.at(-500, 10, 0).y).toBeCloseTo(0, 5);
    expect(new MovingAir({ thermals: [] }, (x) => slope(x)).at(500, slope(500) + 1, 0).y).toBe(0);
  });
});
