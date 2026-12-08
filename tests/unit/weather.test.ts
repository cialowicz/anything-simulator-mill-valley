import { describe, expect, it } from 'vitest';
import { Weather, autumnKinds, snowRules, weatherKinds, weatherLabels, winterKinds, type WeatherSetting } from '../../src/gameplay/weather';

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

// Winter weather (specs/48-seasons.md#winter-weather): its own kinds and odds, snow and hail,
// and the town's snow worked out from the schedule alone.
describe('winter weather', () => {
  it('has Sunny, Snowy and Stormy, with snow from Snowy and hail from Stormy', () => {
    expect(Object.keys(winterKinds)).toEqual(['sunny', 'snowy', 'stormy']);
    expect(winterKinds.sunny).toMatchObject({ wind: 2, falls: 'none', haze: 0 });
    expect(winterKinds.snowy).toMatchObject({ wind: 4, falls: 'snow', snow: 1, haze: 0.6 });
    expect(winterKinds.stormy).toMatchObject({ wind: 16, falls: 'hail', hail: 1, haze: 0.8 });
    // Winter never rains.
    for (const k of Object.values(winterKinds)) expect(k.rain).toBe(0);
  });

  it("leaves summer's schedule as it was", () => {
    const a = new Weather(31),
      b = new Weather(31);
    b.season = 'winter';
    b.update(10);
    b.season = 'summer';
    for (let hour = 0; hour < 200; hour += 0.25) {
      a.update(hour);
      b.update(hour);
      expect(b.kind).toBe(a.kind);
      expect(b.wind).toBe(a.wind);
      expect(b.snow).toBe(0);
      expect(b.hail).toBe(0);
    }
  });

  it('spends 0.45 of the time sunny, 0.35 snowy and 0.20 stormy over 1,000 days', () => {
    const w = new Weather(31);
    w.season = 'winter';
    const time: Record<string, number> = { sunny: 0, snowy: 0, stormy: 0 };
    const step = 0.25;
    for (let hour = 0; hour < 24_000; hour += step) {
      w.update(hour);
      time[w.kind] += step;
    }
    expect(Math.abs(time.sunny / 24_000 - 0.45)).toBeLessThan(0.03);
    expect(Math.abs(time.snowy / 24_000 - 0.35)).toBeLessThan(0.03);
    expect(Math.abs(time.stormy / 24_000 - 0.2)).toBeLessThan(0.03);
  });

  it('reads the Weather setting as Sunny, Snowy or Stormy in winter', () => {
    const w = new Weather(5);
    w.season = 'winter';
    const seen: Record<string, [string, string]> = { clear: ['sunny', 'none'], windy: ['snowy', 'snow'], stormy: ['stormy', 'hail'] };
    for (const [setting, [kind, falls]] of Object.entries(seen)) {
      w.setting = setting as WeatherSetting;
      w.update(3);
      expect(w.kind).toBe(kind);
      expect(w.falls).toBe(falls);
    }
    expect(weatherLabels('winter')).toEqual({ changing: 'Changing', clear: 'Sunny', windy: 'Snowy', stormy: 'Stormy' });
    expect(weatherLabels('summer')).toEqual({ changing: 'Changing', clear: 'Clear', windy: 'Windy', stormy: 'Stormy' });
  });

  it('turns the island story’s storm to hail in winter', () => {
    const w = new Weather(5);
    w.season = 'winter';
    w.setting = 'clear';
    w.storm = 1;
    w.update(3);
    expect(w.rain).toBe(0);
    expect(w.hail).toBeGreaterThan(0.9);
    expect(w.falls).toBe('hail');
  });

  // Hal's plow runs are always in a snowstorm (specs/48-seasons.md#the-snowplow): this player's own.
  it('snows as hard as it can for a plow run, over any weather, without touching the schedule or the town’s snow', () => {
    const w = new Weather(5),
      plain = new Weather(5);
    w.season = plain.season = 'winter';
    for (const setting of ['clear', 'stormy', 'changing'] as WeatherSetting[]) {
      w.setting = plain.setting = setting;
      w.plowStorm = 1;
      w.update(30);
      plain.update(30);
      expect(w.kind).toBe('snowy');
      expect(w.snow).toBeCloseTo(1, 6);
      expect(w.hail).toBeCloseTo(0, 6);
      expect(w.wind).toBeCloseTo(8, 6);
      expect(w.haze).toBeCloseTo(0.75, 6);
      expect(w.falls).toBe('snow');
      expect(w.snowDepth(30)).toBe(plain.snowDepth(30));
      expect(w.sinceSnow(30)).toBe(plain.sinceSnow(30));
      expect(w.snowfall(20, 30)).toBe(plain.snowfall(20, 30));
    }
    // Halfway in, halfway there.
    w.setting = 'clear';
    w.plowStorm = 0.5;
    w.update(30);
    expect(w.snow).toBeCloseTo(0.5, 6);
    // Summer ignores it.
    w.season = 'summer';
    w.plowStorm = 1;
    w.update(30);
    expect(w.snow).toBe(0);
    expect(w.kind).toBe('clear');
  });

  it('agrees on two devices with the same game hours, whatever each saw before', () => {
    const a = new Weather(31),
      b = new Weather(31);
    a.season = b.season = 'winter';
    for (let h = 0; h < 50; h += 0.5) a.update(h);
    b.update(49.5);
    expect(b.kind).toBe(a.kind);
    expect(b.snowDepth(49.5)).toBe(a.snowDepth(49.5));
  });
});

describe("the town's snow", () => {
  const depths = (setting: WeatherSetting, hours: number[]) => {
    const w = new Weather(31);
    w.season = 'winter';
    w.setting = setting;
    return hours.map((h) => w.snowDepth(h));
  };

  it('starts at 45 cm', () => {
    expect(depths('changing', [0])[0]).toBe(45);
    expect(snowRules.start).toBe(45);
  });

  it('grows 8 cm an hour while it snows, and 1 cm an hour in a hailstorm', () => {
    const [a, b] = depths('windy', [2, 4]);
    expect(b - a).toBeCloseTo(16, 0);
    const [c, d] = depths('stormy', [2, 4]);
    expect(d - c).toBeCloseTo(2, 0);
  });

  it('melts only in sunny daylight, 1.5 cm an hour', () => {
    // The game starts at 14:00: two hours of winter afternoon sun, then the night (18:00 to 2:00) keeps it.
    const [a, b, c, d] = depths('clear', [0, 2, 4, 12]);
    expect(a - b).toBeCloseTo(3, 0);
    expect(d).toBeCloseTo(c, 6);
  });

  it('stays between 25 and 90 cm', () => {
    for (const d of depths('windy', [0, 5, 10, 20, 40, 80])) expect(d).toBeLessThanOrEqual(90);
    expect(depths('windy', [40])[0]).toBe(90);
    for (const d of depths('clear', [0, 24, 48, 96, 200])) expect(d).toBeGreaterThanOrEqual(25);
    expect(depths('clear', [200])[0]).toBe(25);
    const w = new Weather(77);
    w.season = 'winter';
    for (let h = 0; h < 2000; h += 7.3) {
      const d = w.snowDepth(h);
      expect(d).toBeGreaterThanOrEqual(25);
      expect(d).toBeLessThanOrEqual(90);
    }
  });

  it('changes smoothly, a function of the game hours alone', () => {
    const w = new Weather(31);
    w.season = 'winter';
    let prev = w.snowDepth(100);
    for (let h = 100; h < 160; h += 0.05) {
      const d = w.snowDepth(h);
      expect(Math.abs(d - prev)).toBeLessThan(1);
      prev = d;
    }
    // Asked out of order, it gives the same answers.
    const fresh = new Weather(31);
    fresh.season = 'winter';
    expect(fresh.snowDepth(150)).toBeCloseTo(w.snowDepth(150), 6);
  });

  it('is none in summer and autumn', () => {
    const w = new Weather(31);
    expect(w.snowDepth(30)).toBe(0);
    w.season = 'autumn';
    expect(w.snowDepth(30)).toBe(0);
  });
});

describe('autumn weather (specs/52-autumn.md)', () => {
  it('adds showers with rain 0.35 and keeps summer and winter unchanged', () => {
    expect(Object.keys(autumnKinds)).toEqual(['clear', 'breezy', 'windy', 'showers', 'stormy']);
    expect(autumnKinds.showers).toMatchObject({ wind: 5, rain: 0.35, haze: 0.4, falls: 'rain' });
    for (const k of Object.values(autumnKinds)) {
      expect(k.snow).toBe(0);
      expect(k.hail).toBe(0);
    }
    expect(weatherLabels('autumn')).toEqual({ changing: 'Changing', clear: 'Clear', windy: 'Showers', stormy: 'Stormy' });
  });

  it('matches its listed odds within 0.02 over many seeded days (repeats = true)', () => {
    const w = new Weather(31);
    w.season = 'autumn';
    const time: Record<string, number> = { clear: 0, breezy: 0, windy: 0, showers: 0, stormy: 0 };
    const step = 0.25;
    const total = 48_000;
    for (let hour = 0; hour < total; hour += step) {
      w.update(hour);
      time[w.kind] += step;
    }
    expect(Math.abs(time.clear / total - 0.3)).toBeLessThan(0.02);
    expect(Math.abs(time.breezy / total - 0.25)).toBeLessThan(0.02);
    expect(Math.abs(time.windy / total - 0.2)).toBeLessThan(0.02);
    expect(Math.abs(time.showers / total - 0.2)).toBeLessThan(0.02);
    expect(Math.abs(time.stormy / total - 0.05)).toBeLessThan(0.02);
  });

  it('pins Showers when Weather is set to windy in autumn, and fires Diablo gusts on Windy and Stormy days', () => {
    const w = new Weather(11);
    w.season = 'autumn';
    w.setting = 'windy';
    w.update(5);
    expect(w.kind).toBe('showers');
    expect(w.rain).toBeCloseTo(0.35, 6);
    expect(w.falls).toBe('rain');
    expect(w.diabloGust).toBe(0);

    // Stormy autumn days fire periodic Diablo gusts; summer stormy days do not.
    w.setting = 'stormy';
    let peakAutumn = 0;
    for (let h = 0; h < 2; h += 0.005) {
      w.update(h);
      peakAutumn = Math.max(peakAutumn, w.diabloGust);
    }
    expect(peakAutumn).toBeGreaterThan(0.4);

    w.season = 'summer';
    let peakSummer = 0;
    for (let h = 0; h < 2; h += 0.005) {
      w.update(h);
      peakSummer = Math.max(peakSummer, w.diabloGust);
    }
    expect(peakSummer).toBe(0);
  });
});
