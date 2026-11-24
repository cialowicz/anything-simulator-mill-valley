import { describe, expect, it } from 'vitest';
import { frameSteps } from '../../src/gameplay/timing';

describe('frame stepping', () => {
  it('advances the game by exactly each rendered frame, in steps of at most 1/60 s', () => {
    for (const fps of [30, 60, 75, 120, 144, 240]) {
      const steps = frameSteps(1 / fps);
      expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(1 / fps, 12);
      for (const s of steps) expect(s).toBeLessThanOrEqual(1 / 60 + 1e-12);
    }
    // At 120 frames a second every frame moves the world: no frames that stand still.
    expect(frameSteps(1 / 120)).toEqual([1 / 120]);
  });

  it('caps a long hitch at 0.1 s and ignores empty frames', () => {
    expect(frameSteps(2).reduce((a, b) => a + b, 0)).toBeCloseTo(0.1, 12);
    expect(frameSteps(0)).toEqual([]);
  });
});
