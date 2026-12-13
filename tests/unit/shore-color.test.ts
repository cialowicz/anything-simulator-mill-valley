import { expect, it } from 'vitest';
import { waterFragment } from '../../src/engine/water';

it('shades the shelf between beach and bay, sharing the foam noise and the depth sample', () => {
  expect(waterFragment).toContain('mix(shallow, shelf, smoothstep(0.0, 2.0, here))');
  expect(waterFragment.match(/streakNoise\(p\)/g)).toHaveLength(1);
  // Ice has a separate early return. The final transparency uses the same depth as the foam.
  expect(waterFragment.match(/floorDepth\(p\)/g)).toHaveLength(2);
  expect(waterFragment).toMatch(/alpha \*= smoothstep\(0.0, 0.15, here\)/);
});
