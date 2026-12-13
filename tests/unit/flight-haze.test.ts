import { expect, it } from 'vitest';
import { flightHazeStart } from '../../src/gameplay/graphics';

it('separates ridges in clear daylight without changing the ground, night or storm envelope', () => {
  expect(flightHazeStart(0, 1, 0)).toBe(700);
  expect(flightHazeStart(0.5, 0, 0)).toBe(1800);
  expect(flightHazeStart(1, 1, 1)).toBe(2900);
  expect(flightHazeStart(0.25, 1, 0)).toBeLessThan(500);
  expect(flightHazeStart(1, 1, 0)).toBeGreaterThanOrEqual(600);
  for (let i = 0; i < 100; i++) {
    const start = flightHazeStart(i / 100, 1, 0);
    expect(start).toBeGreaterThanOrEqual(300);
    expect(Math.abs(start - flightHazeStart((i + 1) / 100, 1, 0))).toBeLessThan(56);
  }
});
