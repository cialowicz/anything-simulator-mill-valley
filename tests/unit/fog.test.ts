// Fog (specs/12-day-and-night.md#fog): when it comes, what the forecast says of it, and how it lies.
import { describe, expect, it } from 'vitest';
import { forecast, forecastIcon, forecastText } from '../../src/gameplay/forecast';
import { fogHidden, fogHours, fogLayer, fogPaint, fogRules, fogShare } from '../../src/gameplay/fog';
import { dayOf } from '../../src/gameplay/seasons';
import { skyAt } from '../../src/gameplay/sky';
import { Weather, fairKinds } from '../../src/gameplay/weather';
import { clockRules, seasons, weatherSettings, type Season } from '../../src/net/town-clock';

const townWeather = (season: Season, seed = 31) => {
  const w = new Weather(seed);
  w.season = season;
  return w;
};
const hourAt = (hours: number) => (clockRules.startHour + hours) % 24;
/** How thick the fog is in town, 0–1, at game hour `hours` of a running clock. */
const thick = (w: Weather, hours: number) => w.foggy(hours) * fogHours(hourAt(hours), w.season);

describe('when fog comes', () => {
  it('keeps to the small hours and the morning, and to the night too in autumn', () => {
    for (const season of ['summer', 'winter'] as const) {
      expect(fogHours(1, season)).toBe(0);
      expect(fogHours(2, season)).toBeCloseTo(0.5, 6);
      for (const h of [3, 5, 7, 8]) expect(fogHours(h, season)).toBe(1);
      for (const h of [10, 13, 16, 19, 21.5, 23, 0, 24]) expect(fogHours(h, season)).toBe(0);
    }
    expect(fogHours(18, 'autumn')).toBe(0);
    for (const h of [20, 23, 0, 4, 8]) expect(fogHours(h, 'autumn')).toBe(1);
    for (const h of [10, 14, 17]) expect(fogHours(h, 'autumn')).toBe(0);
  });

  it('comes some mornings, not every one', () => {
    for (const season of seasons) {
      let foggy = 0,
        mornings = 0;
      for (const seed of [31, 7, 1234, 99]) {
        const w = townWeather(season, seed);
        // From 1 am to 10 am of each day.
        for (let day = 0; day < 400; day++) {
          let hours = 0;
          for (let h = 11; h < 20; h += 0.1) if (thick(w, day * 24 + h) > 0.5) hours += 0.1;
          mornings++;
          if (hours >= 1) foggy++;
        }
      }
      expect(foggy / mornings, season).toBeGreaterThan(0.25);
      expect(foggy / mornings, season).toBeLessThan(0.4);
    }
  });

  it('is blown and rained away, and never there with other weather pinned', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      for (let h = 0, since = 0; h < 2000; h += 0.1) {
        w.update(h);
        // Gone within the 20 minutes that other weather takes to come in.
        if (['clear', 'sunny', 'breezy'].includes(w.kind)) since = h;
        else if (h - since > 0.45) expect(w.foggy(h)).toBe(0);
        expect(w.fog).toBeCloseTo(w.foggy(h), 6);
      }
      for (const setting of weatherSettings.filter((s) => s !== 'changing' && s !== 'foggy')) {
        w.setting = setting;
        for (let h = 0; h < 100; h++) expect(w.foggy(h)).toBe(0);
      }
    }
  });

  it('lies at every hour with Foggy pinned, in calm weather, its top steady', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      w.setting = 'foggy';
      const [low, high] = fogRules.seasons[season].top;
      for (let h = 0; h < 200; h += 0.7) {
        w.update(h);
        expect(w.fog).toBe(1);
        expect(w.fogHours(h % 24)).toBe(1);
        expect(w.fogHeight).toBe((low + high) / 2);
        expect(w).toMatchObject({ kind: season === 'winter' ? 'sunny' : 'clear', falls: 'none', haze: 0, thunder: 0 });
      }
      // Otherwise it goes by the season's hours.
      w.setting = 'changing';
      for (let hour = 0; hour < 24; hour += 0.5) expect(w.fogHours(hour)).toBe(fogHours(hour, season));
    }
  });

  it('gives way to the stories, pinned too', () => {
    const w = townWeather('winter');
    w.setting = 'foggy';
    for (const key of ['storm', 'fair', 'plowStorm'] as const) {
      w[key] = 1;
      w.update(5);
      expect(w.fog).toBe(0);
      w[key] = 0;
    }
  });

  it('comes and goes smoothly', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      for (let h = 0, last = thick(w, 0), top = w.fogTop(0); h < 1000; h += 0.01) {
        const now = thick(w, h),
          t = w.fogTop(h);
        expect(Math.abs(now - last)).toBeLessThan(0.06);
        // Its top holds still while there's any fog to see.
        if (Math.min(now, last) > 0.01) expect(Math.abs(t - top)).toBeLessThan(6);
        last = now;
        top = t;
      }
    }
  });

  it("gives way to the stories' weather", () => {
    const w = townWeather('winter');
    let h = 0;
    while (w.foggy(h) < 1) h += 0.1;
    for (const own of ['storm', 'fair', 'plowStorm'] as const) {
      w[own] = 1;
      w.update(h);
      expect(w.fog, own).toBe(0);
      w[own] = 0;
    }
    w.update(h);
    expect(w.fog).toBe(1);
  });
});

describe('the forecast of fog', () => {
  it('shows it now exactly when it is in, and any fog of two hours or more before it comes', () => {
    for (const season of seasons)
      for (const seed of [31, 5]) {
        const w = townWeather(season, seed);
        let since = -1,
          told = false,
          fogs = 0;
        for (let h = 0; h < 120 * 24; h += 0.05) {
          w.update(h);
          const f = forecast(w, h, { hour: hourAt(h), held: false });
          const foggy = thick(w, h) >= fogRules.shown;
          expect(f.nowKind === 'foggy').toBe(foggy);
          expect(f.now === 'fog').toBe(foggy);
          if (foggy && since < 0) since = h;
          if (!foggy) {
            if (since >= 0 && h - since >= 2) {
              fogs++;
              expect(told, `${season} ${seed}: fog at ${since.toFixed(2)}`).toBe(true);
            }
            since = -1;
            // In the row now, for the fog to come next.
            told = f.kinds.includes('foggy');
          }
        }
        expect(fogs).toBeGreaterThan(20);
      }
  }, 60_000);

  it('never shows fog that does not come', () => {
    for (const season of seasons) {
      const w = townWeather(season);
      for (let h = 0.3; h < 100 * 24; h += 1.7) {
        const f = forecast(w, h, { hour: hourAt(h), held: false });
        for (const [i, kind] of f.kinds.entries()) {
          if (kind !== 'foggy') continue;
          let some = false;
          for (let t = Math.max(h, (f.step + i) * 2); t < (f.step + i + 1) * 2; t += 0.02) some ||= thick(w, t) >= fogRules.shown;
          expect(some).toBe(true);
        }
      }
    }
  });

  it('keeps showing it to the last of a picture\'s hours', () => {
    const w = townWeather('summer');
    for (let h = 0; h < 60 * 24; h += 0.013) {
      const left = 2 - (h % 2);
      if (left > 0.4 || left < 0.01) continue;
      const held = { hour: 7, held: true };
      // (Not where wind or rain has just started to clear it.)
      let all = fairKinds.includes(w.mostly(h, h + left));
      for (let t = h; t < h + left; t += 0.01) all &&= w.foggy(t) >= fogRules.shown;
      if (all) expect(forecast(w, h, held).kinds[0]).toBe('foggy');
    }
  });

  it('goes by the hour held, and has none where a story holds it off', () => {
    const w = townWeather('summer');
    let h = 0;
    while (w.foggy(h) < 1) h += 0.1;
    w.update(h);
    expect(forecast(w, h, { hour: 8, held: true }).now).toBe('fog');
    expect(forecast(w, h, { hour: 12, held: true }).now).not.toBe('fog');
    expect(forecast(w, h, { hour: 12, held: true }).icons).not.toContain('fog');
    expect(forecast(w, h, { hour: 8, held: true, noFog: true }).now).not.toBe('fog');
    expect(forecast(w, h, { hour: 8, held: true, noFog: true }).icons).not.toContain('fog');
  });

  it('has a picture and words of its own', () => {
    expect(forecastIcon('foggy', 'summer', false)).toBe('fog');
    expect(forecastIcon('foggy', 'autumn', true)).toBe('fog');
    expect(forecastText({ season: 'summer' }, { nowKind: 'clear', kinds: ['clear', 'foggy', 'clear'], gone: 0 })).toBe('Forecast: clear now, fog in 2 hours, clear in 4 hours');
  });
});

describe('how it lies', () => {
  const layer = fogLayer(1, 160);
  const town = { x: 0, y: 15, z: 0 };

  it('hides what is 250 m off down in it, and little close by', () => {
    const eye = { x: 0, y: 12, z: 0 };
    expect(fogHidden(layer, eye, { x: 250, y: 12, z: 0 })).toBeGreaterThan(0.97);
    expect(fogHidden(layer, eye, { x: 20, y: 12, z: 0 })).toBeLessThan(0.1);
  });

  it('covers the low ground from above and leaves the high ground clear', () => {
    for (const y of [200, 300, 450, 600, 1200]) {
      const eye = { x: 3000, y, z: 0 };
      expect(fogHidden(layer, eye, town), `the town from ${y} m`).toBeGreaterThan(0.85);
      expect(fogHidden(layer, eye, { x: -4000, y: 230, z: 0 }), `a ridge from ${y} m`).toBe(0);
    }
    // From inside it, the same ridge is hidden.
    expect(fogHidden(layer, { x: 3000, y: 20, z: 0 }, { x: -4000, y: 230, z: 0 })).toBeGreaterThan(0.99);
    // Straight down through it, the town shows faintly at most.
    expect(fogHidden(layer, { x: 0, y: 600, z: 0 }, town)).toBeGreaterThan(0.6);
  });

  it('opens smoothly as you climb out of it', () => {
    let last = fogHidden(layer, { x: 900, y: 20, z: 0 }, { x: 0, y: 300, z: 0 });
    for (let y = 20; y < 400; y += 0.5) {
      const now = fogHidden(layer, { x: 900, y, z: 0 }, { x: 0, y: 300, z: 0 });
      expect(now).toBeLessThanOrEqual(last + 1e-9);
      expect(last - now).toBeLessThan(0.05);
      last = now;
    }
    expect(last).toBe(0);
  });

  it('has no seam looking level', () => {
    for (const y of [10, 130, 150]) {
      const eye = { x: 0, y, z: 0 };
      const at = (dy: number) => fogHidden(layer, eye, { x: 120, y: y + dy, z: 0 });
      expect(Math.abs(at(0) - at(0.02))).toBeLessThan(0.01);
      expect(Math.abs(at(0) - at(-0.02))).toBeLessThan(0.01);
    }
  });

  it('thins and sinks as it burns off, to nothing', () => {
    expect(fogLayer(0.4, 160).top).toBeLessThan(160);
    expect(fogLayer(0.4, 160).density).toBeLessThan(layer.density);
    expect(fogLayer(0, 160).density).toBe(0);
    expect(fogHidden(fogLayer(0, 160), { x: 0, y: 5, z: 0 }, { x: 5000, y: 5, z: 0 })).toBe(0);
  });

  it('lets lights carry about three times as far', () => {
    const reach = (thin: number) => {
      let d = 1;
      while (fogShare(layer.density * d * thin) < 0.95) d++;
      return d;
    };
    expect(reach(fogRules.lamps) / reach(1)).toBeCloseTo(3, 0);
  });

  it('is pale by day, warm at sunrise from above, and dark at night', () => {
    const light = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
    const noon = skyAt(9, dayOf('summer')),
      dawn = skyAt(6.4, dayOf('summer')),
      night = skyAt(3, dayOf('summer'));
    expect(light(fogPaint(noon, 1))).toBeGreaterThan(light(fogPaint(noon, 0)));
    expect(light(fogPaint(noon, 0))).toBeGreaterThan(0.7);
    const warmth = (c: number[]) => c[0] - c[2];
    expect(warmth(fogPaint(dawn, 1))).toBeGreaterThan(warmth(fogPaint(noon, 1)) + 0.05);
    expect(light(fogPaint(night, 0))).toBeLessThan(0.3);
  });
});

it('refreshes live fog buffers in place', () => {
  const layer = fogLayer(0, 20);
  expect(fogLayer(1, 300, layer)).toBe(layer);
  expect(layer).toEqual(fogLayer(1, 300));
  const sky = skyAt(12);
  const paint = fogPaint(sky, 0);
  expect(fogPaint(sky, 1, paint)).toBe(paint);
  expect(paint).toEqual(fogPaint(sky, 1));
});
