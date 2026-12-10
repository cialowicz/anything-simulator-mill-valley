// Riding a zip line (specs/55-muir-woods.md#riding): the cable's curve, the ride's speeds,
// braking, stalling and pulling in, arrivals, letting go, par and the score.
import { describe, expect, it } from 'vitest';
import { arrivalGrade, canopyScore, handsOff, lineCable, linePar, newRide, parInput, rideStep, riderVelocity, ziplineRules, type RideInput } from '../../src/gameplay/zipline';
import { medalFor } from '../../src/gameplay/challenges';

const idle: RideInput = { tuck: 0, brake: 0, twist: 0 };
/** A straight cable (no sag) `length` m long, sloping down `degrees`. */
const straight = (length: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return lineCable({ x: 0, y: 1000, z: 0 }, { x: Math.cos(a) * length, y: 1000 - Math.sin(a) * length, z: 0 }, 0);
};
/** Rides `cable` with `input` for `seconds`, from a ride `start`. */
const ride = (cable: ReturnType<typeof lineCable>, input: RideInput, seconds: number, start = newRide()) => {
  const r = start;
  for (let t = 0; t < seconds && !r.arrived; t += ziplineRules.dt) rideStep(r, cable, input, ziplineRules.dt);
  return r;
};

describe('the cable', () => {
  it('sags 4% of its span below the straight line at its middle, steepest leaving', () => {
    const c = lineCable({ x: 0, y: 100, z: 0 }, { x: 200, y: 80, z: 0 });
    const mid = c.at(c.length / 2);
    expect(90 - mid.y).toBeCloseTo(ziplineRules.sag * 200, 0);
    expect(ziplineRules.sag).toBe(0.04);
    expect(c.slope(1)).toBeLessThan(c.slope(c.length - 1));
    expect(c.at(0).y).toBeCloseTo(100, 5);
    expect(c.at(c.length).y).toBeCloseTo(80, 5);
    expect(c.length).toBeGreaterThan(Math.hypot(200, 20));
  });
});

describe('riding', () => {
  it('settles at 16 ± 1 m/s upright and 21 ± 1 m/s tucked on a straight 10° cable', () => {
    const long = straight(2000, 10);
    expect(Math.abs(ride(long, idle, 40).v - 16)).toBeLessThan(1);
    expect(Math.abs(ride(long, { ...idle, tuck: 1 }, 60).v - 21)).toBeLessThan(1);
  });

  it('slows you at 3–4 m/s² braking', () => {
    const long = straight(2000, 10);
    const r = ride(long, idle, 40);
    const before = r.v;
    ride(long, { ...idle, brake: 1 }, 0.5, r);
    const slowing = (before - r.v) / 0.5;
    expect(slowing).toBeGreaterThanOrEqual(3);
    expect(slowing).toBeLessThanOrEqual(4.01);
  });

  it('twists you on the strap up to 60° either way', () => {
    const r = ride(straight(2000, 10), { ...idle, twist: 1 }, 5);
    expect(r.twist).toBeCloseTo(ziplineRules.twist, 5);
    ride(straight(2000, 10), { ...idle, twist: -1 }, 10, r);
    expect(r.twist).toBeCloseTo(-ziplineRules.twist, 5);
  });

  it('rolls a rider stopped short back to near the sag’s lowest point, and W pulls them in at 1.2 m/s', () => {
    const c = lineCable({ x: 0, y: 100, z: 0 }, { x: 140, y: 100, z: 0 });
    const low = c.lowest();
    const r = newRide();
    r.d = low + 25;
    ride(c, idle, 60, r);
    expect(Math.abs(r.d - low)).toBeLessThan(3);
    expect(Math.abs(r.v)).toBeLessThan(0.2);
    expect(r.stalled).toBe(true);
    const from = r.d;
    ride(c, { ...idle, tuck: 1 }, 5, r);
    expect((r.d - from) / 5).toBeCloseTo(ziplineRules.pull, 1);
    ride(c, { ...idle, tuck: 1 }, 200, r);
    expect(r.arrived).toBe(true);
    expect(r.arrival).toBeCloseTo(ziplineRules.pull, 1);
  });

  it('lets you go with the trolley’s velocity, along the cable', () => {
    const c = straight(500, 10);
    const r = ride(c, idle, 10);
    const v = riderVelocity(c, r);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(r.v, 5);
    expect(v.y).toBeLessThan(0);
    expect(v.x).toBeGreaterThan(0);
  });
});

describe('arriving', () => {
  it('grades the arrival by speed', () => {
    expect(arrivalGrade(3)).toEqual({ grade: 'smooth', damage: 0, flat: false });
    expect(arrivalGrade(6)).toEqual({ grade: 'bumpy', damage: 0, flat: false });
    expect(arrivalGrade(10)).toEqual({ grade: 'slam', damage: 0, flat: false });
    expect(arrivalGrade(15)).toEqual({ grade: 'slam', damage: 20, flat: true });
  });

  it('brings a hands-off rider in at the speed a ride gives, and par in tucked then braking to 4 m/s', () => {
    const c = lineCable({ x: 0, y: 130, z: 0 }, { x: 140, y: 118, z: 0 });
    const free = handsOff(c);
    const r = ride(c, idle, 200);
    expect(free).not.toBeNull();
    expect(free!).toBeCloseTo(r.arrival!, 5);
    const par = linePar(c);
    expect(par.brakeAt).toBeGreaterThan(0);
    expect(par.brakeAt).toBeLessThan(c.length);
    // Ridden that way: in at 4 m/s or under, in par's time.
    const p = newRide();
    let t = 0;
    while (!p.arrived && t < 200) {
      rideStep(p, c, parInput(p, par.brakeAt), ziplineRules.dt);
      t += ziplineRules.dt;
    }
    expect(p.arrival!).toBeLessThanOrEqual(4.05);
    expect(Math.abs(t - par.time)).toBeLessThan(0.1);
  });
});

describe('the timed run’s score', () => {
  it('gives 100 for eight smooth arrivals at par, 32 for eight bumpy at twice par, medals from 50, 70 and 90', () => {
    expect(canopyScore(Array(8).fill('smooth'), 120, 120).total).toBe(100);
    expect(canopyScore(Array(8).fill('bumpy'), 240, 120).total).toBe(32);
    expect(canopyScore(Array(8).fill('slam'), 400, 120).total).toBe(0);
    // Shared over however many lines there are: twelve smooth at par are 100 too, a bumpy one 8/15 of a share.
    expect(canopyScore(Array(12).fill('smooth'), 120, 120).total).toBe(100);
    expect(canopyScore([...Array(11).fill('smooth'), 'bumpy'], 120, 120).arrivals).toBeCloseTo(55 + (5 * 8) / 15, 1);
    const s = canopyScore(['smooth', 'smooth', 'bumpy', 'slam', 'smooth', 'smooth', 'smooth', 'bumpy'], 150, 120);
    expect(s.arrivals).toBeCloseTo(5 * 7.5 + 2 * 4, 5);
    expect(s.time).toBeCloseTo(30, 5);
    expect(s.medal).toBe(medalFor(s.total));
    expect(medalFor(49)).toBeNull();
    expect(medalFor(50)).toBe('bronze');
    expect(medalFor(70)).toBe('silver');
    expect(medalFor(90)).toBe('gold');
  });
});
