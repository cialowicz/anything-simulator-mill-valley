import { describe, expect, it } from 'vitest';
import { PRIMITIVE_LINES, PRIMITIVE_TRIANGLES, PRIMITIVE_TRIFAN, PRIMITIVE_TRISTRIP } from 'playcanvas';
import { frameIntervals, launchFlight, matchingFlights, frameLimit, distribution, gpuTimes, hasScene, pairedChange, rexClipPose, submittedTriangles, watershedCamera, watershedReady } from '../../scripts/perf-stats.ts';
import { hold, testGame } from './helpers';

describe('rendering benchmark', () => {
  it('measures only full game frame intervals, keeping short frames and stalls intact', () => {
    const ends = [102, 118, 133.5, 134, 236, 251];
    expect(frameIntervals(ends)).toEqual([16, 15.5, 0.5, 102, 15]);
    expect(frameIntervals([100])).toEqual([]);
    expect(frameIntervals([])).toEqual([]);
  });

  it('rejects a broken game clock instead of dropping bad samples', () => {
    expect(() => frameIntervals([5, 4])).toThrow('Invalid frame-end clock');
    expect(() => frameIntervals([5, NaN, 30])).toThrow('Invalid frame-end clock');
  });

  it('flies past the bridge at five seconds and retraces the valley without teleporting on long samples', () => {
    const mid = watershedCamera(5);
    expect(mid.position).toEqual([-7835, 158, -3550]);
    expect(mid.target[0]).toBeCloseTo(-8244, 0);
    expect(mid.target[2]).toBeCloseTo(-3435, 0);
    expect(watershedCamera(0)).toEqual(watershedCamera(20));
    expect(watershedCamera(2)).toEqual(watershedCamera(18));
    let previous = watershedCamera(0);
    for (let i = 1; i <= 1201; i++) {
      const current = watershedCamera(i / 60);
      for (const key of ['position', 'target'] as const) {
        const delta = current[key].map((n, j) => n - previous[key][j]);
        expect(Math.hypot(...delta)).toBeLessThan(key === 'position' ? 1.2 : 4);
      }
      previous = current;
    }
  });

  it('holds off on sampling until the surrounding chunks and any enabled far view are ready', () => {
    const progress = { roads: { done: 6, of: 6 }, trees: { done: 23, of: 24 }, buildings: { done: 96, of: 96 } };
    const far = { enabled: false, progress };
    expect(watershedReady({ left: 1, far })).toBe(false);
    expect(watershedReady({ left: 0, far })).toBe(true);
    far.enabled = true;
    expect(watershedReady({ left: 0, far })).toBe(false);
    progress.trees.done++;
    expect(watershedReady({ left: 0, far })).toBe(true);
  });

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

it('flags different end views even when two flight runs report the same frame times', () => {
  const view = { mode: 'plane', airborne: true, x: -500, y: 340, z: 20 };
  expect(matchingFlights([view, { ...view, x: -497 }])).toBe(true);
  expect(matchingFlights([view, { ...view, y: 140 }])).toBe(false);
  expect(matchingFlights([view, { ...view, mode: 'foot' }])).toBe(false);
  expect(matchingFlights([view, { ...view, airborne: false }])).toBe(false);
  expect(matchingFlights([view, { ...view, x: NaN }])).toBe(false);
  // A non-finite coordinate in a saved JSON report becomes null.
  expect(matchingFlights([view, JSON.parse('{"mode":"plane","airborne":true,"x":-500,"y":340,"z":null}')])).toBe(false);
  expect(matchingFlights([view, undefined])).toBe(false);
});

it('starts the performance flight level above a slope and stays in the plane for warmup and sampling', () => {
  const game = testGame({ slope: 0.22 });
  game.flight = 'arcade';
  game.resume();
  launchFlight(game);
  const body = game.plane!.body;
  expect(body.position.x).toBeCloseTo(game.layout.start.x - 3000);
  expect(body.position.y).toBeCloseTo(300);
  expect(body.forward.x).toBeCloseTo(1);
  expect(body.up.y).toBeCloseTo(1);
  expect(body.velocity.x).toBeCloseTo(55);
  hold(game, [], 38);
  expect(game.mode).toBe('plane');
  expect(game.plane!.airborne).toBe(true);
  expect(body.position.x).toBeGreaterThan(game.layout.start.x - 1700);
});
