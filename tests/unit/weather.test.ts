import { describe, expect, it } from 'vitest';
import { Weather, weatherKinds } from '../../src/gameplay/weather';

describe('weather', () => {
  it('follows the same schedule for the same seed, changing every 2–5 hours', () => {
    const a = new Weather(9),
      b = new Weather(9);
    const kinds: string[] = [];
    let last = a.kind,
      since = 0;
    for (let hour = 0; hour < 72; hour += 0.05) {
      a.update(hour);
      b.update(hour);
      expect(a.kind).toBe(b.kind);
      if (a.kind !== last) {
        if (kinds.length) {
          expect(since).toBeGreaterThanOrEqual(2 - 0.06);
          expect(since).toBeLessThanOrEqual(5 + 0.06);
        }
        kinds.push(a.kind);
        last = a.kind;
        since = 0;
      }
      since += 0.05;
    }
    expect(new Set(kinds).size).toBeGreaterThan(2);
  });

  it('holds a pinned setting', () => {
    const w = new Weather(1);
    w.setting = 'stormy';
    for (let hour = 0; hour < 30; hour += 0.5) {
      w.update(hour);
      expect(w.kind).toBe('stormy');
    }
    expect(w.wind).toBeCloseTo(16, 0);
    expect(w.rain).toBeCloseTo(1, 1);
  });

  it('matches the table and blends smoothly between kinds', () => {
    expect(weatherKinds).toEqual({
      clear: { wind: 2, rain: 0, haze: 0 },
      breezy: { wind: 6, rain: 0, haze: 0 },
      windy: { wind: 11, rain: 0, haze: 0.25 },
      stormy: { wind: 16, rain: 1, haze: 1 },
    });
    const w = new Weather(3);
    let prev: number | null = null;
    for (let hour = 0; hour < 48; hour += 0.002) {
      w.update(hour);
      if (prev !== null) expect(Math.abs(w.wind - prev)).toBeLessThan(0.15);
      prev = w.wind;
      // Mostly from the west: the wind blows toward the east (+x).
      expect(Math.cos(w.direction)).toBeGreaterThan(0.4);
    }
  });
});
