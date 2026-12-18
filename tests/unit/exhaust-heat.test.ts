import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { exhausts, heat, visibleHeat, chooseHeat, withinBudget } from '../../src/gameplay/exhaust-heat';

it('places plumes on outlets and behind all four propellers', () => {
  expect(exhausts(specs.jet)).toEqual(specs.jet.exhausts);
  expect(exhausts(specs.f16)).toEqual(specs.f16.exhausts);
  expect(exhausts(specs.md500)).toEqual([[0, 1.992, 1.698]]);
  expect(exhausts(specs.apache)).toEqual([
    [-1, 2.25, 1.04],
    [1, 2.25, 1.04],
  ]);
  for (const plane of [specs.spooky, specs.tanker]) {
    expect(exhausts(plane)).toHaveLength(4);
    exhausts(plane).forEach(([x, , z], i) => {
      const hub = plane.propellers![i];
      expect(x).toBe(hub[0]);
      expect(z).toBeGreaterThan(hub[2] + 5);
    });
  }
  expect(exhausts(specs.plane)).toHaveLength(0);
});

it('cuts out stopped engines and Low, fades with range and caps the displacement', () => {
  expect(heat('low', 1, 1, 5)).toBe(0);
  expect(heat('high', 0, 1, 5)).toBe(0);
  expect(heat('medium', 1, 1, 35)).toBe(1);
  expect(heat('medium', 1, 1, 47.5)).toBeCloseTo(0.5);
  expect(heat('medium', 1, 1, 60)).toBe(0);
  expect(heat('high', 1, 1, 60)).toBe(2);
  expect(heat('ultra', 1, 1, 100)).toBe(0);
  expect(heat('ultra', 1, 0, 10)).toBeLessThan(heat('ultra', 1, 1, 10));
  expect(heat('high', 0.3, 0, 5)).toBeLessThan(heat('high', 1, 0, 5));
});

it('clips to the viewport, skips subpixel sources, and keeps only the nearest eight', () => {
  expect(visibleHeat(10, 10, 30, 30, 0.4, 100, 100)).toBe(false);
  expect(visibleHeat(111, 10, 130, 30, 4, 100, 100)).toBe(false);
  expect(visibleHeat(-30, 20, 110, 20, 4, 100, 100)).toBe(true);
  const list = Array.from({ length: 11 }, (_, i) => ({ distance: 11 - i }));
  expect(chooseHeat(list).map((p) => p.distance)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(chooseHeat([])).toEqual([]);
});

it('requires complete on and off measurements for both performance limits', () => {
  const off = { count: 120, p50: 10, p95: 12 };
  expect(withinBudget(off, { ...off, p50: 10.5, p95: 13 })).toBe(true);
  expect(withinBudget(off, { ...off, p50: 10.51 })).toBe(false);
  expect(withinBudget(off, { ...off, p95: 13.01 })).toBe(false);
  expect(withinBudget({ ...off, count: 119 }, off)).toBe(false);
  expect(withinBudget(off, { ...off, p95: null })).toBe(false);
});
