import { describe, expect, it } from 'vitest';
import { hazeColor, postFor } from '../../src/gameplay/graphics';
import { skyAt } from '../../src/gameplay/sky';

describe('graphics levels', () => {
  it('keeps bloom, ambient occlusion and grading to High', () => {
    expect(postFor('medium', 0).grading).toBeNull();
    expect(postFor('high', 0).grading).not.toBeNull();
    expect(postFor('low', 1).bloom).toBe(0);
    expect(postFor('medium', 1).bloom).toBe(0);
    expect(postFor('low', 0).ssao || postFor('medium', 0).ssao).toBe(false);
    expect(postFor('high', 0).ssao).toBe(true);
    expect(postFor('high', 1).bloom).toBeGreaterThan(postFor('high', 0).bloom);
    expect(postFor('high', 0).bloom).toBeGreaterThan(0);
  });

  it('casts longer shadows on High', () => {
    expect(postFor('high', 0).shadows).toEqual({ distance: 200, cascades: 3 });
    expect(postFor('medium', 0).shadows).toEqual({ distance: 75, cascades: 2 });
  });
});

describe('distance haze', () => {
  it('is bluer than the horizon by day and the same as it at night', () => {
    const noon = skyAt(13),
      night = skyAt(23);
    const h = hazeColor(noon);
    expect(h[2] - h[0]).toBeGreaterThan(noon.horizon[2] - noon.horizon[0] + 0.05);
    expect(hazeColor(night)).toEqual(night.horizon);
  });
});
