import { describe, expect, it } from 'vitest';
import { frameSteps, maxStep } from '../../src/gameplay/timing';

describe('frame stepping', () => {
  it('advances the game by exactly each rendered frame, in steps of at most 1/50 s', () => {
    for (const fps of [30, 50, 60, 75, 120, 144, 240]) {
      const steps = frameSteps(1 / fps);
      expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(1 / fps, 12);
      for (const s of steps) expect(s).toBeLessThanOrEqual(1 / 50 + 1e-12);
    }
    expect(maxStep).toBeCloseTo(1 / 50, 12);
    // At 120 frames a second every frame moves the world: no frames that stand still.
    expect(frameSteps(1 / 120)).toEqual([1 / 120]);
  });

  it('runs one step per frame on a 60 Hz screen, even when frames arrive a little late', () => {
    // Browsers stamp 60 Hz frames anywhere from about 16.0 to 17.5 ms. A 1/60 s limit made
    // every frame over 16.67 ms two half steps, running the whole town twice.
    for (const ms of [16.0, 16.6, 16.67, 16.7, 16.8, 17.5, 19.9]) expect(frameSteps(ms / 1000)).toHaveLength(1);
    expect(frameSteps(1 / 30)).toHaveLength(2);
  });

  it('caps a long hitch at 0.1 s and ignores empty frames', () => {
    expect(frameSteps(2).reduce((a, b) => a + b, 0)).toBeCloseTo(0.1, 12);
    expect(frameSteps(0)).toEqual([]);
  });
});
