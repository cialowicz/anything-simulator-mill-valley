import { describe, expect, it } from 'vitest';
import { Weather, autumnKinds, snowRules, thunderRules, weatherKinds, weatherLabels, winterKinds, type WeatherSetting } from '../../src/gameplay/weather';
import type { Season } from '../../src/net/town-clock';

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
      thunder: { wind: 16, rain: 1, haze: 1 },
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
  it('has Sunny, Snowy, Stormy and Thundersnow, with snow from Snowy and hail from Stormy', () => {
    expect(Object.keys(winterKinds)).toEqual(['sunny', 'snowy', 'stormy', 'thunder']);
    expect(winterKinds.thunder).toMatchObject({ wind: 16, falls: 'snow', snow: 0.8, hail: 0.5, haze: 0.9 });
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

  it('spends 0.45 of the time sunny, 0.35 snowy, 0.17 stormy and 0.03 in thundersnow over 1,000 days', () => {
    const w = new Weather(31);
    w.season = 'winter';
    const time: Record<string, number> = { sunny: 0, snowy: 0, stormy: 0, thunder: 0 };
    const step = 0.25;
    for (let hour = 0; hour < 24_000; hour += step) {
      w.update(hour);
      time[w.kind] += step;
    }
    expect(Math.abs(time.sunny / 24_000 - 0.45)).toBeLessThan(0.03);
    expect(Math.abs(time.snowy / 24_000 - 0.35)).toBeLessThan(0.03);
    expect(Math.abs(time.stormy / 24_000 - 0.17)).toBeLessThan(0.03);
    expect(Math.abs(time.thunder / 24_000 - 0.03)).toBeLessThan(0.01);
  });

  it('reads the Weather setting as Sunny, Snowy or Stormy in winter', () => {
    const w = new Weather(5);
    w.season = 'winter';
    const seen: Record<string, [string, string]> = { clear: ['sunny', 'none'], foggy: ['sunny', 'none'], windy: ['snowy', 'snow'], stormy: ['stormy', 'hail'], thunder: ['thunder', 'snow'] };
    for (const [setting, [kind, falls]] of Object.entries(seen)) {
      w.setting = setting as WeatherSetting;
      w.update(3);
      expect(w.kind).toBe(kind);
      expect(w.falls).toBe(falls);
    }
    expect(weatherLabels('winter')).toEqual({ changing: 'Changing', clear: 'Sunny', foggy: 'Foggy', windy: 'Snowy', stormy: 'Stormy', thunder: 'Thundersnow' });
    expect(weatherLabels('summer')).toEqual({ changing: 'Changing', clear: 'Clear', foggy: 'Foggy', windy: 'Windy', stormy: 'Stormy', thunder: 'Thunderstorm' });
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

  it('grows 8 cm an hour while it snows, 1 cm an hour in a hailstorm and 6.9 in thundersnow', () => {
    const [a, b] = depths('windy', [2, 4]);
    expect(b - a).toBeCloseTo(16, 0);
    const [c, d] = depths('stormy', [2, 4]);
    expect(d - c).toBeCloseTo(2, 0);
    const [e, f] = depths('thunder', [2, 4]);
    expect(f - e).toBeCloseTo(13.8, 0);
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
    expect(Object.keys(autumnKinds)).toEqual(['clear', 'breezy', 'windy', 'showers', 'stormy', 'thunder']);
    expect(autumnKinds.thunder).toMatchObject({ wind: 16, rain: 1, haze: 1, falls: 'rain' });
    expect(autumnKinds.showers).toMatchObject({ wind: 5, rain: 0.35, haze: 0.4, falls: 'rain' });
    for (const k of Object.values(autumnKinds)) {
      expect(k.snow).toBe(0);
      expect(k.hail).toBe(0);
    }
    expect(weatherLabels('autumn')).toEqual({ changing: 'Changing', clear: 'Clear', foggy: 'Foggy', windy: 'Showers', stormy: 'Stormy', thunder: 'Thunderstorm' });
  });

  it('matches its listed odds within 0.02 over many seeded days (repeats = true)', () => {
    const w = new Weather(31);
    w.season = 'autumn';
    const time: Record<string, number> = { clear: 0, breezy: 0, windy: 0, showers: 0, stormy: 0, thunder: 0 };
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
    expect(Math.abs(time.stormy / total - 0.03)).toBeLessThan(0.01);
    expect(Math.abs(time.thunder / total - 0.02)).toBeLessThan(0.01);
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

// Thunderstorms (specs/20-water.md#thunderstorms): rare in every season, rolling in over the
// hour before, building to a height, and rolling away at the end.
describe('thunderstorms', () => {
  /** The hours of each thunderstorm in a season's schedule, and the kinds either side. */
  const storms = (season: Season, seed = 31, until = 6000) => {
    const w = new Weather(seed);
    w.season = season;
    const out: { start: number; end: number; before: string; after: string }[] = [];
    let last = '',
      startedAt = -1,
      before = '';
    for (let h = 0; h < until; h += 0.01) {
      w.update(h);
      if (w.kind !== last) {
        if (last === 'thunder' && startedAt > 0) out.push({ start: startedAt, end: h, before, after: w.kind });
        if (w.kind === 'thunder') {
          startedAt = h;
          before = last;
        }
        last = w.kind;
      }
    }
    return out;
  };

  it('spends about 0.31 clear, 0.29 breezy, 0.22 windy, 0.12 stormy and 0.065 in thunderstorms in summer (no repeats)', () => {
    const w = new Weather(31);
    const time: Record<string, number> = { clear: 0, breezy: 0, windy: 0, stormy: 0, thunder: 0 };
    const step = 0.25,
      total = 48_000;
    for (let hour = 0; hour < total; hour += step) {
      w.update(hour);
      time[w.kind] += step;
    }
    // A chain that never repeats spends w(1 − w) of its time, normalized, in a kind of odds w.
    const odds = { clear: 0.35, breezy: 0.3, windy: 0.2, stormy: 0.1, thunder: 0.05 };
    const sum = Object.values(odds).reduce((s, o) => s + o * (1 - o), 0);
    for (const [k, o] of Object.entries(odds)) expect(Math.abs(time[k] / total - (o * (1 - o)) / sum)).toBeLessThan(0.015);
  });

  it('pins a thunderstorm at full in every season, as heavy as Stormy', () => {
    const w = new Weather(4);
    w.setting = 'thunder';
    w.update(3);
    expect(w.kind).toBe('thunder');
    expect(w.thunder).toBe(1);
    expect(w.rain).toBeCloseTo(1, 6);
    expect(w.wind).toBeCloseTo(16, 0);
    expect(w.falls).toBe('rain');
    w.season = 'autumn';
    w.update(3);
    expect(w.kind).toBe('thunder');
    expect(w.rain).toBeCloseTo(1, 6);
    w.season = 'winter';
    w.update(3);
    expect(w.kind).toBe('thunder');
    expect(w.thunder).toBe(1);
    expect(w.rain).toBe(0);
    expect(w.snow).toBeCloseTo(0.8, 6);
    expect(w.hail).toBeCloseTo(0.5, 6);
    expect(w.falls).toBe('snow');
    // Any other setting has none.
    for (const setting of ['clear', 'windy', 'stormy'] as WeatherSetting[]) {
      w.setting = setting;
      w.update(3);
      expect(w.thunder).toBe(0);
    }
  });

  it('rolls in over the hour before: the sky darkens and the lightning starts far off, but nothing falls yet', () => {
    const s = storms('summer').find((x) => x.before === 'clear' || x.before === 'breezy')!;
    expect(s).toBeTruthy();
    const w = new Weather(31);
    w.update(s.start - thunderRules.lead - 0.3);
    expect(w.thunder).toBe(0);
    const hazeBefore = w.haze;
    let prev = 0;
    for (let h = s.start - thunderRules.lead; h < s.start - 0.02; h += 0.01) {
      w.update(h);
      expect(w.thunder).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(w.rain).toBe(0);
      prev = w.thunder;
    }
    expect(w.thunder).toBeGreaterThan(thunderRules.before - 0.02);
    expect(w.thunder).toBeLessThanOrEqual(thunderRules.before);
    expect(w.haze).toBeGreaterThan(hazeBefore + 0.6);
    expect(w.wind).toBeGreaterThan(8);
  });

  it('builds to its height over its first 40%, holds, and rolls away over its last 25%', () => {
    for (const season of ['summer', 'autumn', 'winter'] as Season[]) {
      const list = storms(season).filter((x) => x.before !== 'thunder' && x.after !== 'thunder');
      expect(list.length).toBeGreaterThan(0);
      const s = list[0];
      const w = new Weather(31);
      w.season = season;
      const at = (f: number) => {
        w.update(s.start + (s.end - s.start) * f);
        return w.thunder;
      };
      expect(at(0.001)).toBeCloseTo(thunderRules.before, 1);
      expect(at(0.2)).toBeGreaterThan(thunderRules.before);
      expect(at(0.2)).toBeLessThan(1);
      expect(at(0.41)).toBeCloseTo(1, 6);
      expect(at(0.6)).toBeCloseTo(1, 6);
      expect(at(0.85)).toBeLessThan(1);
      expect(at(0.85)).toBeGreaterThan(0);
      expect(at(0.999)).toBeLessThan(0.02);
      // After it, none.
      w.update(s.end + 0.05);
      expect(w.thunder).toBe(0);
    }
  });

  it('changes smoothly, with no jumps in the lightning, the wind or the haze', () => {
    const w = new Weather(31);
    // Check all 1.5 million samples without constructing matchers in the loop.
    w.update(0);
    let thunder = 0, wind = 0, haze = 0;
    for (let h = 0.002; h < 3000; h += 0.002) {
      const beforeThunder = w.thunder, beforeWind = w.wind, beforeHaze = w.haze;
      w.update(h);
      thunder = Math.max(thunder, Math.abs(w.thunder - beforeThunder));
      wind = Math.max(wind, Math.abs(w.wind - beforeWind));
      haze = Math.max(haze, Math.abs(w.haze - beforeHaze));
    }
    expect(thunder).toBeLessThan(0.01);
    expect(wind).toBeLessThan(0.15);
    expect(haze).toBeLessThan(0.02);
  });

  it('runs on at full between two in a row', () => {
    // A repeat shows as one long thunderstorm (the kind never changes between them), longer than one slot's 5 hours.
    const w = new Weather(31);
    w.season = 'winter';
    let longest = 0;
    for (const s of storms('winter', 31, 24_000)) longest = Math.max(longest, s.end - s.start);
    expect(longest).toBeGreaterThan(5);
    // Through the longest, no dip in the middle.
    const s = storms('winter', 31, 24_000).find((x) => x.end - x.start === longest)!;
    for (let f = 0.4 * Math.min(5, longest) / longest; f < 1 - 0.25 * Math.min(5, longest) / longest; f += 0.01) {
      w.update(s.start + longest * f);
      expect(w.thunder).toBeCloseTo(1, 6);
    }
  });

  it('agrees on two devices with the same game hours, whatever each saw before', () => {
    const s = storms('summer')[0];
    const a = new Weather(31),
      b = new Weather(31);
    for (let h = 0; h < s.start + 0.5; h += 0.05) a.update(h);
    b.update(s.start + 0.5);
    a.update(s.start + 0.5);
    expect(b.thunder).toBe(a.thunder);
    expect(b.haze).toBe(a.haze);
  });

  it('holds off while the island story’s storm blows, the morning after, and on a plow run', () => {
    const w = new Weather(2);
    w.setting = 'thunder';
    w.storm = 1;
    w.update(3);
    expect(w.thunder).toBe(0);
    w.storm = 0;
    w.fair = 1;
    w.update(3);
    expect(w.thunder).toBe(0);
    w.fair = 0;
    w.season = 'winter';
    w.plowStorm = 1;
    w.update(3);
    expect(w.thunder).toBe(0);
  });

  it('brings no Diablo gusts in autumn', () => {
    const w = new Weather(11);
    w.season = 'autumn';
    w.setting = 'thunder';
    for (let h = 0; h < 2; h += 0.005) {
      w.update(h);
      expect(w.diabloGust).toBe(0);
    }
  });
});
