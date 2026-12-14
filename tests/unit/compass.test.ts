// The compass strip over an aircraft's view (specs/05-flight.md#the-compass).
import { describe, expect, it } from 'vitest';
import { bearingTo, headingName, headingOf, place, tape } from '../../src/engine/compass';

const rad = Math.PI / 180;

describe('the compass strip (specs/05-flight.md#the-compass)', () => {
  it('reads north 0, east 90, south 180, west 270, from the game’s yaw', () => {
    // Yaw 0 faces north and grows turning left.
    expect(headingOf(0)).toBe(0);
    expect(headingOf(-90 * rad)).toBeCloseTo(90);
    expect(headingOf(180 * rad)).toBeCloseTo(180);
    expect(headingOf(90 * rad)).toBeCloseTo(270);
    expect(headingOf(-725 * rad)).toBeCloseTo(5);
    expect(bearingTo({ x: 0, z: 0 }, { x: 5, z: 0 })).toBeCloseTo(90);
    expect(bearingTo({ x: 0, z: 0 }, { x: 0, z: 5 })).toBeCloseTo(180);
  });

  it('names headings as pilots do: three figures, and 360 for north', () => {
    expect([5, 60, 240, 359.6, 0].map(headingName)).toEqual(['005', '060', '240', '360', '360']);
  });

  it('puts a heading left or right of the middle by the short way round, and holds it at the edge out of view', () => {
    expect(place(60, 60, 300, 90)).toEqual({ x: 150, held: 0 });
    expect(place(75, 60, 300, 90)).toEqual({ x: 200, held: 0 });
    expect(place(350, 10, 300, 90).x).toBeCloseTo(150 - (20 / 90) * 300);
    expect(place(200, 60, 300, 90)).toEqual({ x: 300, held: 1 });
    expect(place(300, 60, 300, 90)).toEqual({ x: 0, held: -1 });
  });

  it('ticks every 10°, names every 30°, with letters for the four points', () => {
    const t = tape(10, 300, 90);
    expect(t.map((m) => m.heading)).toEqual([330, 340, 350, 0, 10, 20, 30, 40, 50]);
    expect(t.filter((m) => m.label).map((m) => m.label)).toEqual(['33', 'N', '3']);
    for (const m of t) expect(m.x).toBeGreaterThanOrEqual(0);
  });
});
