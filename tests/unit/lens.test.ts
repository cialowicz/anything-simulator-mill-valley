import { describe, expect, it } from 'vitest';
import { fitFov, lensRules } from '../../src/gameplay/lens';

const across = (vertical: number, aspect: number) => (2 * Math.atan(Math.tan((vertical * Math.PI) / 360) * aspect) * 180) / Math.PI;

describe('the lens on a tall screen', () => {
  it('leaves a wide or square screen as it is', () => {
    expect(fitFov(60, 16 / 9)).toBe(60);
    expect(fitFov(60, 1)).toBe(60);
    expect(fitFov(12, 1.3)).toBe(12);
  });

  it('opens up on a phone held upright, so it sees as far across as a square screen would, up to a limit', () => {
    const aspect = 390 / 664;
    const v = fitFov(60, aspect);
    expect(v).toBeGreaterThan(60);
    expect(v).toBeLessThanOrEqual(lensRules.tallest);
    // Before, about 37° across; now over 50°.
    expect(across(60, aspect)).toBeLessThan(40);
    expect(across(v, aspect)).toBeGreaterThan(50);
  });

  it('keeps a zoom a zoom: binoculars see across what they saw before on a square screen', () => {
    const aspect = 390 / 664;
    expect(across(fitFov(12, aspect), aspect)).toBeCloseTo(12, 5);
  });

  it('opens up a little more as the screen gets taller, never narrowing', () => {
    let last = 0;
    for (const aspect of [1, 0.9, 0.75, 0.6, 0.46]) {
      const v = fitFov(60, aspect);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
});
