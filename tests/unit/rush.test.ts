import { describe, expect, it } from 'vitest';
import { rush, rushRules } from '../../src/gameplay/rush';

describe('the rush of speed', () => {
  it('is nothing at everyday speeds: walking, driving in town, a light plane cruising', () => {
    expect(rush({ kind: 'foot', speed: 6 })).toBe(0);
    expect(rush({ kind: 'car', speed: 25 })).toBe(0);
    expect(rush({ kind: 'plane', speed: 60 })).toBe(0);
  });

  it('builds with a jet’s speed, and is strong in an F-16 flat out', () => {
    expect(rush({ kind: 'plane', speed: 150 })).toBeGreaterThan(0);
    expect(rush({ kind: 'plane', speed: 250 })).toBeGreaterThan(0.8);
    expect(rush({ kind: 'plane', speed: 1000 })).toBe(1);
  });

  it('comes with Steelsuit’s boost, not his cruise', () => {
    expect(rush({ kind: 'foot', speed: 40, boost: false })).toBe(0);
    expect(rush({ kind: 'foot', speed: 45, boost: true })).toBeGreaterThan(0.6);
  });

  it('is a little in the fastest cars and boats, never as much as a jet', () => {
    const boat = rush({ kind: 'car', speed: 47 });
    expect(boat).toBeGreaterThan(0);
    expect(rush({ kind: 'car', speed: 200 })).toBeLessThanOrEqual(rushRules.groundMost);
  });
});
