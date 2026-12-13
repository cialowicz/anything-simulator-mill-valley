import { describe, expect, it } from 'vitest';
import { PRIMITIVE_LINES, PRIMITIVE_TRIANGLES, PRIMITIVE_TRIFAN, PRIMITIVE_TRISTRIP } from 'playcanvas';
import { frameLimit, distribution, gpuTimes, hasScene, pairedChange, rexClipPose, submittedTriangles } from '../../scripts/perf-stats.ts';

describe('rendering benchmark', () => {
  it('uses the actual preset for the frame budget and rejects mismatched captures', () => {
    expect(['low', 'medium', 'high', 'ultra'].map(q => frameLimit(q, q))).toEqual([6, 6, 6, 10]);
    expect(() => frameLimit('ultra', 'high')).toThrow();
    expect(() => frameLimit('high', undefined)).toThrow();
    expect(() => frameLimit('custom', 'custom')).toThrow();
  });

  it('counts submitted triangle geometry including instancing, strips and multi-draw', () => {
    const cube = { type: PRIMITIVE_TRIANGLES, count: 36 };
    expect(submittedTriangles(cube)).toBe(12);
    expect(submittedTriangles(cube, 100)).toBe(1200);
    expect(submittedTriangles(cube, 0)).toBe(0);
    expect(submittedTriangles(cube, 1, {})).toBeNaN();
    expect(submittedTriangles({ type: PRIMITIVE_TRISTRIP, count: 4 })).toBe(2);
    expect(submittedTriangles({ type: PRIMITIVE_TRIFAN, count: 1 })).toBe(0);
    expect(submittedTriangles({ type: PRIMITIVE_LINES, count: 6 })).toBe(0);
    expect(submittedTriangles(cube, 3, { getPrimitiveCount: () => 43 })).toBe(43);
  });

  it('retains real zeros and frame order, marking absent data unavailable', () => {
    const samples = [30, 0, 18, 11, 2];
    expect(distribution(samples)).toEqual({ count: 5, p50: 11, p95: 30 });
    expect(samples[0]).toBe(30);
    expect(distribution([])).toEqual({ count: 0, p50: null, p95: null });
  });

  it('ignores invalid timers and repeated readings of the same completed GPU frame', () => {
    expect(gpuTimes([[4, 4.5], [4, 4.5], [5, null], [6, -1], [7, NaN], [8, 0], [10, 4.5]])).toEqual([4.5, 4.5]);
    expect(gpuTimes([])).toEqual([]);
  });
});

it('rejects an empty world canvas even if the HUD and draw counters look normal', () => {
  const flat = Array.from({ length: 32 }, () => [34, 47, 35, 255]).flat();
  expect(hasScene(flat)).toBe(false);
  expect(hasScene([...flat, 34, 47, 35, 0])).toBe(false);
  expect(hasScene([...flat, 52, 120, 90, 255])).toBe(true);
});

describe('matched performance runs', () => {
  it('uses the median of pairwise changes, checks the boundary before rounding and rejects noisy references', () => {
    expect(pairedChange([100, 102, 101], [106, 108.12, 135], 6).status).toBe('within');
    expect(pairedChange([100, 102, 101], [106.001, 120, 95], 6).status).toBe('over');
    expect(pairedChange([100, 102, 109], [96, 97, 99], 6).status).toBe('unverified');
    expect(pairedChange([100, 102, 109], [96, 97, 99], 10).status).toBe('within');
  });
  it('requires three complete positive measurements', () => {
    expect(() => pairedChange([4, 4], [4, 4, 4], 6)).toThrow();
    expect(() => pairedChange([0, 4, 4], [4, 4, 4], 6)).toThrow();
  });
});

it('samples the same watch, roar and full-speed strides for a recorded comparison', () => {
  expect(rexClipPose(0)).toMatchObject({ state: 'watch', speed: 0, since: 0 });
  expect(rexClipPose(1.5)).toMatchObject({ state: 'roar', speed: 0, since: 0.5 });
  expect(rexClipPose(3)).toEqual({ state: 'chase', speed: 20, since: 0, distance: 0 });
  expect(rexClipPose(3 + 120 / 88).distance).toBeCloseTo(4.025);
});
