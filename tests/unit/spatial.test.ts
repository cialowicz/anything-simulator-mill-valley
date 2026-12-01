import { describe, expect, it } from 'vitest';
import { airCutoff, attenuate } from '../../src/audio/mix';
import { Motion, doppler, echoFor, echoLength, impulse, survey, toListener, type AcousticWorld } from '../../src/audio/spatial';

const origin = { x: 0, y: 0, z: 0 };
const still = { x: 0, y: 0, z: 0 };
const north = { x: 0, y: 0, z: -1 };

describe('direction', () => {
  it('places sounds right, ahead, behind and above a listener facing north', () => {
    const east = toListener(origin, north, { x: 30, y: 0, z: 0 });
    expect(east.x).toBeCloseTo(30, 6);
    expect(Math.abs(east.z)).toBeLessThan(1e-6);
    expect(toListener(origin, north, { x: 0, y: 0, z: -20 }).z).toBeCloseTo(-20, 6);
    expect(toListener(origin, north, { x: 0, y: 0, z: 20 }).z).toBeCloseTo(20, 6);
    expect(toListener(origin, north, { x: 0, y: 15, z: 0 }).y).toBeCloseTo(15, 6);
  });

  it('turns a sound ahead into one below when looking up', () => {
    const up = { x: 0, y: Math.sin(1.2), z: -Math.cos(1.2) };
    const ahead = toListener(origin, up, { x: 0, y: 0, z: -20 });
    expect(ahead.y).toBeLessThan(-15);
  });

  it('keeps the distance', () => {
    const p = toListener({ x: 5, y: 2, z: -3 }, { x: 0.6, y: 0.1, z: -0.8 }, { x: 25, y: 9, z: 40 });
    expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(Math.hypot(20, 7, 43), 6);
  });

  it('fades airplanes out to 600 m', () => {
    expect(attenuate(600, 600)).toBe(0);
    expect(attenuate(300, 600)).toBeGreaterThan(attenuate(300));
  });
});

describe('doppler', () => {
  const at = { x: 0, y: 0, z: -50 };
  it('keeps the pitch when nothing moves, or a source passes sideways', () => {
    expect(doppler(origin, still, at, still)).toBe(1);
    expect(doppler(origin, still, at, { x: 15, y: 0, z: 0 })).toBeCloseTo(1, 6);
  });

  it('raises a car coming at 15 m/s about 4.6%, and lowers one going away', () => {
    expect(doppler(origin, still, at, { x: 0, y: 0, z: 15 })).toBeCloseTo(343 / 328, 4);
    expect(doppler(origin, still, at, { x: 0, y: 0, z: -15 })).toBeLessThan(1);
  });

  it('raises the pitch as you move toward a sound, and stays within half to double', () => {
    expect(doppler(origin, { x: 0, y: 0, z: -20 }, at, still)).toBeGreaterThan(1);
    expect(doppler(origin, still, at, { x: 0, y: 0, z: 400 })).toBe(2);
    expect(doppler(origin, still, at, { x: 0, y: 0, z: -1000 })).toBe(0.5);
    expect(doppler(origin, still, origin, { x: 0, y: 0, z: 30 })).toBe(1);
  });
});

describe('motion', () => {
  it('reads velocity from positions frame to frame, and a jump, a gap or a pause as standing still', () => {
    const motion = new Motion();
    expect(motion.velocity('car', { x: 0, y: 0, z: 0 }, 1)).toEqual({ x: 0, y: 0, z: 0 });
    const v = motion.velocity('car', { x: 1.5, y: 0, z: -0.5 }, 1.1);
    expect(v.x).toBeCloseTo(15, 6);
    expect(v.z).toBeCloseTo(-5, 6);
    expect(motion.velocity('car', { x: 300, y: 0, z: 0 }, 1.2)).toEqual({ x: 0, y: 0, z: 0 });
    expect(motion.velocity('car', { x: 301, y: 0, z: 0 }, 1.2)).toEqual({ x: 0, y: 0, z: 0 });
    expect(motion.velocity('car', { x: 310, y: 0, z: 0 }, 2)).toEqual({ x: 0, y: 0, z: 0 });
    // Another source starts fresh.
    expect(motion.velocity('plane', { x: 5, y: 5, z: 5 }, 2)).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('echo', () => {
  /** A test world: flat ground, with buildings wherever `building` says and a ridge north of z = -40. */
  const world = (building: (x: number, z: number) => boolean, ridge = 0): AcousticWorld => ({
    heightAt: (_x, z) => (z < -40 ? ridge : 0),
    buildingNear: (x, z) => building(x, z),
  });

  it('finds buildings and hills around the listener', () => {
    const open = survey(world(() => false), { x: 0, y: 2, z: 0 });
    expect(open).toEqual({ buildings: 0, hills: 0 });
    const street = survey(world((x, z) => Math.hypot(x, z) > 12 && Math.hypot(x, z) < 30), { x: 0, y: 2, z: 0 });
    expect(street.buildings).toBe(1);
    const canyon = survey(world(() => false, 60), { x: 0, y: 2, z: 0 });
    expect(canyon.hills).toBeGreaterThan(0.2);
    expect(canyon.hills).toBeLessThan(1);
  });

  it('echoes little in the open, mostly street among buildings, mostly canyon among hills, and not under water', () => {
    const open = echoFor({ buildings: 0, hills: 0 }, false);
    expect(open.street).toBeLessThan(0.1);
    expect(open.canyon).toBeLessThan(0.1);
    const street = echoFor({ buildings: 1, hills: 0 }, false);
    expect(street.street).toBeGreaterThan(0.25);
    expect(street.street).toBeGreaterThan(street.canyon);
    const canyon = echoFor({ buildings: 0, hills: 1 }, false);
    expect(canyon.canyon).toBeGreaterThan(canyon.street);
    expect(echoFor({ buildings: 1, hills: 1 }, true)).toEqual({ street: 0, canyon: 0 });
  });

  it('makes stereo impulse responses that die away by their length, the canyon longer', () => {
    const rate = 22050;
    for (const kind of ['street', 'canyon'] as const) {
      const [left, right] = impulse(kind, rate, 1);
      expect(left.length).toBe(Math.round(echoLength[kind] * rate));
      expect(right.length).toBe(left.length);
      expect(left).not.toEqual(right);
      const peak = left.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      const end = left.subarray(Math.floor(left.length * 0.97)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(end).toBeLessThan(peak * 0.001);
      expect(impulse(kind, rate, 1)[0]).toEqual(left);
    }
    expect(echoLength.canyon).toBeGreaterThan(echoLength.street);
  });
});

describe('how sound carries (specs/10-sound.md#distance)', () => {
  it('spreads as real sound does: full near, then 6 dB quieter each time the distance doubles', () => {
    for (const range of [60, 120, 250, 600]) {
      const near = range / 10;
      expect(attenuate(0, range)).toBe(1);
      expect(attenuate(near, range)).toBeCloseTo(1, 6);
      for (const d of [near, near * 1.5, near * 2, near * 3]) expect(attenuate(2 * d, range) / attenuate(d, range)).toBeCloseTo(0.5, 6);
    }
  });

  it('fades smoothly to nothing over the last quarter of its range, never cutting off', () => {
    const range = 120;
    let last = 1;
    for (let d = 0; d <= range + 10; d += 0.5) {
      const a = attenuate(d, range);
      expect(a).toBeLessThanOrEqual(last + 1e-12);
      // No step bigger than a tiny fraction between neighbouring half metres.
      expect(last - a).toBeLessThan(0.05);
      last = a;
    }
    expect(attenuate(range, range)).toBe(0);
    expect(attenuate(range * 2, range)).toBe(0);
  });

  it('loses its highs to the air with distance, first the highest', () => {
    expect(airCutoff(1)).toBe(20000);
    expect(airCutoff(10)).toBeGreaterThan(12000);
    expect(airCutoff(100)).toBeGreaterThan(3500);
    expect(airCutoff(100)).toBeLessThan(5500);
    expect(airCutoff(1000)).toBeLessThan(1600);
    for (const d of [5, 20, 80, 300]) expect(airCutoff(2 * d)).toBeLessThan(airCutoff(d));
  });
});
