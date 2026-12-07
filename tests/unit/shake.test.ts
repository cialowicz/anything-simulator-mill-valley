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

  it('jolts at a T. rex\'s footfall, harder the nearer, and runs together into a heavy shake as it runs close by (specs/45-mesozoic-mountain.md#footfalls)', () => {
    const jolt = (distance: number) => {
      const s = new Shake();
      s.footfall(distance);
      return peak(s, 0.3);
    };
    expect(jolt(10)).toBeGreaterThan(0.35);
    expect(jolt(10)).toBeLessThan(1);
    expect(jolt(30)).toBeLessThan(jolt(10));
    expect(jolt(30)).toBeGreaterThan(0.02);
    expect(jolt(55)).toBe(0);
    // Running at you, four steps a second from 12 m.
    const run = new Shake();
    let most = 0;
    for (let i = 0; i < 16; i++) {
      run.footfall(12);
      most = Math.max(most, peak(run, 0.25));
    }
    expect(most).toBeGreaterThan(1.2);
    expect(most).toBeLessThanOrEqual(shakeRules.maxDegrees);
  });

  it('is off when the player asks for less motion', () => {
    const s = new Shake();
    s.reduced = true;
    s.blast(1, true);
    expect(peak(s, 0.5)).toBe(0);
  });
});
