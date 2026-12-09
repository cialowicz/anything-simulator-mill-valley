import { describe, expect, it } from 'vitest';
import { Shake, shakeRules } from '../../src/gameplay/shake';

const peak = (s: Shake, seconds: number, dt = 1 / 60) => {
  let most = 0;
  for (let t = 0; t < seconds; t += dt) {
    const o = s.update(dt);
    most = Math.max(most, Math.abs(o.pitch), Math.abs(o.yaw), Math.abs(o.roll));
  }
  return most;
};

describe('camera shake', () => {
  it('is still with nothing going on', () => {
    expect(peak(new Shake(), 1)).toBe(0);
  });

  it('shakes harder the nearer and bigger the blast, and not at all from far off', () => {
    const near = new Shake(),
      mid = new Shake(),
      small = new Shake(),
      far = new Shake();
    near.blast(10, true);
    mid.blast(50, true);
    small.blast(10, false);
    far.blast(shakeRules.bigReach + 5, true);
    const [a, b, c, d] = [near, mid, small, far].map((s) => peak(s, 0.3));
    expect(a).toBeGreaterThan(b);
    expect(a).toBeGreaterThan(c);
    expect(d).toBe(0);
    // Never more than the cap, in degrees.
    expect(a).toBeLessThanOrEqual(shakeRules.maxDegrees + 1e-9);
  });

  it('dies away within a couple of seconds', () => {
    const s = new Shake();
    s.blast(5, true);
    peak(s, 2.5);
    expect(peak(s, 0.2)).toBe(0);
  });

  it('kicks on a hard landing or crash, not a soft one, and never stacks past full', () => {
    const soft = new Shake();
    soft.landing(5);
    expect(peak(soft, 0.3)).toBe(0);
    const hard = new Shake();
    hard.landing(18);
    expect(peak(hard, 0.3)).toBeGreaterThan(0.5);
    const crash = new Shake();
    crash.crash(25);
    expect(peak(crash, 0.3)).toBeGreaterThan(0.5);
    const stacked = new Shake();
    for (let i = 0; i < 10; i++) stacked.blast(1, true);
    expect(stacked.trauma).toBeLessThanOrEqual(1);
  });

  it('jolts at a T. rex\'s footfall, harder the nearer, a slow heavy jolt that dies before the next step and never builds past 1.5° (specs/45-mesozoic-mountain.md#footfalls)', () => {
    const jolt = (distance: number) => {
      const s = new Shake();
      s.footfall(distance);
      return peak(s, 0.3);
    };
    // Felt: over half a degree close by.
    expect(jolt(10)).toBeGreaterThan(0.5);
    expect(jolt(10)).toBeLessThan(0.9);
    expect(jolt(30)).toBeLessThan(jolt(10));
    expect(jolt(30)).toBeGreaterThan(0.01);
    expect(jolt(60)).toBeGreaterThan(0);
    expect(jolt(75)).toBe(0);
    // Slow, not a jitter: few swings in its first half second.
    const s = new Shake();
    s.footfall(5);
    let swings = 0,
      last = 0;
    for (let t = 0; t < 0.5; t += 1 / 240) {
      const p = s.update(1 / 240).pitch;
      if (last !== 0 && Math.sign(p) !== Math.sign(last) && p !== 0) swings++;
      if (p !== 0) last = p;
    }
    expect(swings).toBeLessThanOrEqual(5);
    // Gone before the next step at a full chase's 88 a minute.
    const one = new Shake();
    one.footfall(5);
    const first = peak(one, 0.3);
    peak(one, 0.3);
    expect(peak(one, 0.1)).toBeLessThan(first * 0.05);
    // Running at you, from 8 m, as fast as the steps ever come: never past 1.5°.
    for (const every of [0.68, 0.25]) {
      const run = new Shake();
      let most = 0;
      for (let i = 0; i < 16; i++) {
        run.footfall(8);
        most = Math.max(most, peak(run, every));
      }
      expect(most).toBeGreaterThan(0.5);
      expect(most).toBeLessThanOrEqual(1.5 + 1e-9);
    }
  });

  it('is off when the player asks for less motion', () => {
    const s = new Shake();
    s.reduced = true;
    s.blast(1, true);
    expect(peak(s, 0.5)).toBe(0);
  });
});
