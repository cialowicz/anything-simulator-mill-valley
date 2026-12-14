// The forecast under the minimap (specs/20-water.md#the-forecast).
import { describe, expect, it } from 'vitest';
import { forecast, forecastIcon, forecastRules, forecastText, type ForecastKind } from '../../src/gameplay/forecast';
import { Weather, type WeatherKind } from '../../src/gameplay/weather';
import { seasons, type Season } from '../../src/net/town-clock';

const noon = { hour: 12, held: false };
const townWeather = (season: Season, seed = 31) => {
  const w = new Weather(seed);
  w.season = season;
  return w;
};

describe('the forecast', () => {
  it("looks ahead without changing the schedule", () => {
    for (const season of seasons) {
      const a = townWeather(season),
        b = townWeather(season);
      for (let h = 0; h < 120; h += 0.1) {
        a.update(h);
        b.update(h);
        forecast(a, h, noon);
        expect(a.kind).toBe(b.kind);
        expect(a.wind).toBe(b.wind);
      }
    }
  });

  it('shows every kind that comes before it starts', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      w.update(0);
      let before = w.kind;
      let changes = 0;
      for (let h = 0; h < 240; h += 0.02) {
        const ahead = forecast(w, h, noon);
        w.update(h + 0.02);
        if (w.kind !== before) {
          changes++;
          // In the picture by the box up to half way through its hours, or else in the next one.
          const next = ahead.gone <= 0.51 ? ahead.kinds[0] : ahead.kinds[1];
          expect([ahead.kinds[0], next]).toContain(w.kind);
          before = w.kind;
        }
      }
      expect(changes).toBeGreaterThan(20);
    }
  });

  it('shows the kind that takes up most of each two hours', () => {
    for (const season of seasons) {
      const w = townWeather(season, 7);
      const from = 40.5;
      const { kinds, gone } = forecast(w, from, noon);
      expect(kinds).toHaveLength(forecastRules.pictures);
      expect(gone).toBeCloseTo(0.25, 6);
      for (const [i, kind] of kinds.entries()) {
        const share = new Map<ForecastKind, number>();
        for (let t = Math.max(from, 40 + i * 2) + 0.005; t < 42 + i * 2; t += 0.01) {
          w.update(t);
          share.set(w.kind, (share.get(w.kind) ?? 0) + 0.01);
        }
        expect(share.get(kind)!).toBeGreaterThan(Math.max(...share.values()) - 0.03);
      }
    }
  });

  it('fills the row with pinned weather', () => {
    const w = townWeather('winter');
    w.setting = 'thunder';
    w.update(5);
    const f = forecast(w, 5, noon);
    expect(new Set([f.now, ...f.icons])).toEqual(new Set(['thundersnow']));
    expect(forecastText(w, f)).toBe('Forecast: thundersnow now');
  });

  it('fills the row with fog when Foggy is pinned, at noon too, unless a story keeps it off', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      w.setting = 'foggy';
      for (const hours of [5, 7.97]) {
        w.update(hours);
        for (const held of [false, true]) {
          const f = forecast(w, hours, { hour: 12, held });
          expect(new Set([f.now, ...f.icons])).toEqual(new Set(['fog']));
          expect(forecastText(w, f)).toBe('Forecast: fog now');
        }
        expect(new Set(forecast(w, hours, { hour: 12, held: true, noFog: true }).icons)).toEqual(new Set(['sun']));
      }
    }
  });

  it("shows a moon after sunset, by the season's day, or all the way when the hour is held", () => {
    const w = townWeather('summer');
    w.setting = 'clear';
    w.update(0);
    // 3 pm: pictures of 3–5, 5–7, 7–9 (its middle at 8, sunset), then night.
    expect(forecast(w, 0, { hour: 15, held: false }).icons).toEqual(['sun', 'sun', 'moon', 'moon', 'moon', 'moon', 'moon']);
    w.season = 'winter';
    expect(forecast(w, 0, { hour: 15, held: false }).icons.slice(0, 2)).toEqual(['sun', 'moon']);
    expect(new Set(forecast(w, 0, { hour: 23, held: true }).icons)).toEqual(new Set(['moon']));
    expect(forecast(w, 0, { hour: 23, held: true }).now).toBe('moon');
  });

  it('has a picture for every kind', () => {
    expect(forecastIcon('breezy', 'summer', false)).toBe('breeze');
    expect(forecastIcon('breezy', 'autumn', true)).toBe('breeze-night');
    expect(forecastIcon('windy', 'summer', true)).toBe('wind');
    expect(forecastIcon('showers', 'autumn', false)).toBe('showers');
    expect(forecastIcon('stormy', 'summer', false)).toBe('storm');
    expect(forecastIcon('stormy', 'winter', false)).toBe('hail');
    expect(forecastIcon('snowy', 'winter', false)).toBe('snow');
    expect(forecastIcon('thunder', 'autumn', false)).toBe('thunder');
    expect(forecastIcon('thunder', 'winter', false)).toBe('thundersnow');
  });

  it('says it in words, each change once', () => {
    const w = townWeather('summer');
    const f = { nowKind: 'clear' as const, kinds: ['clear', 'clear', 'breezy', 'breezy', 'thunder', 'clear', 'clear', 'clear'] as WeatherKind[], gone: 0.5 };
    expect(forecastText(w, f)).toBe('Forecast: clear now, breezy in 3 hours, thunderstorm in 7 hours, clear in 9 hours');
    expect(forecastText(w, { ...f, kinds: ['breezy', 'breezy'] })).toBe('Forecast: clear now, breezy in 1 hour');
  });
});
