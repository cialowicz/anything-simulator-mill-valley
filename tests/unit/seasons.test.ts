// Seasons, phase 1 (specs/48-seasons.md): the season setting, the winter day, and the lights
// that follow the earlier sunset. Summer must stay exactly today's.
import { describe, expect, it } from 'vitest';
import { porchShare, windowShares } from '../../src/gameplay/night-lights';
import { dayOf, seasonRules } from '../../src/gameplay/seasons';
import { GameClock, skyAt } from '../../src/gameplay/sky';
import { parseClientMessage } from '../../src/net/protocol';
import { TownClock, pinnedHour, seasons } from '../../src/net/town-clock';
import { defaultSettings, loadSettings } from '../../src/settings';

const deg = (r: number) => (r * 180) / Math.PI;
/** The hour the sun crosses the horizon going up (or down), to a minute, from `from` to `to`. */
function crossing(day: ReturnType<typeof dayOf>, from: number, to: number, rising: boolean) {
  for (let m = from * 60; m <= to * 60; m++) {
    const a = skyAt(m / 60, day).sunElevation,
      b = skyAt((m + 1) / 60, day).sunElevation;
    if (rising ? a <= 0 && b > 0 : a >= 0 && b < 0) return (m + 0.5) / 60;
  }
  return NaN;
}
const memory = (data: Record<string, string> = {}) => ({ getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) });

describe('the seasons', () => {
  it('are summer, autumn and winter, and summer is the default', () => {
    expect(seasons).toEqual(['summer', 'autumn', 'winter']);
    expect(defaultSettings.season).toBe('summer');
  });

  it("keeps summer's day as it is today: 6 am to 8 pm, 60° at its height", () => {
    expect(dayOf('summer')).toEqual({ sunrise: 6, sunset: 20, peak: (60 * Math.PI) / 180 });
    expect(seasonRules.summer.day).toBe(dayOf('summer'));
    // The default sky is summer's, so every caller that doesn't say is unchanged.
    for (let h = 0; h < 24; h += 0.5) expect(skyAt(h)).toEqual(skyAt(h, dayOf('summer')));
  });
});

describe('the winter day', () => {
  const winter = dayOf('winter');

  it('rises at 7:20 and sets at 4:55, give or take 5 minutes', () => {
    expect(Math.abs(crossing(winter, 6, 9, true) - (7 + 20 / 60))).toBeLessThan(5 / 60);
    expect(Math.abs(crossing(winter, 15, 18, false) - (16 + 55 / 60))).toBeLessThan(5 / 60);
  });

  it('stands 28–30° at noon, low in the south', () => {
    const noon = skyAt(12, winter);
    expect(deg(noon.sunElevation)).toBeGreaterThan(28);
    expect(deg(noon.sunElevation)).toBeLessThan(30);
    expect(noon.sunDirection.z).toBeGreaterThan(0.8);
  });

  it('is dark by 6 pm and still dark at 7 am', () => {
    expect(skyAt(18, winter).daylight).toBe(0);
    expect(skyAt(18, winter).lightsOn).toBe(true);
    expect(skyAt(7, winter).daylight).toBeLessThan(0.3);
    expect(skyAt(18, dayOf('summer')).daylight).toBe(1);
  });

  it('pins Sunset a quarter hour before the sun goes down in each season', () => {
    expect(pinnedHour('sunset', 'summer')).toBe(19.75);
    expect(pinnedHour('sunset', 'winter')).toBeCloseTo(16 + 40 / 60, 6);
    for (const t of ['morning', 'noon', 'night'] as const) expect(pinnedHour(t, 'winter')).toBe(pinnedHour(t, 'summer'));
  });

  it('moves a pinned sunset clock when the season changes', () => {
    const clock = new GameClock();
    clock.setting = 'sunset';
    expect(clock.hour).toBe(19.75);
    clock.season = 'winter';
    expect(clock.hour).toBeCloseTo(16 + 40 / 60, 6);
    clock.setting = 'noon';
    clock.season = 'summer';
    expect(clock.hour).toBe(12);
  });
});

describe('lights through a winter night', () => {
  it("keeps summer's light schedules exactly", () => {
    for (let h = 0; h < 24; h += 0.25) {
      expect(windowShares(h, 'summer')).toEqual(windowShares(h));
      expect(porchShare(h, 'summer')).toBe(porchShare(h));
    }
  });

  it('turns porch lights on over the half hour before sunset, in both seasons', () => {
    for (const season of seasons) {
      const { sunset } = dayOf(season);
      expect(porchShare(sunset - 0.55, season)).toBe(0);
      expect(porchShare(sunset, season)).toBe(1);
    }
  });

  it('lights windows from the earlier dusk, but people still go to bed at the same hours', () => {
    expect(windowShares(17.5, 'winter').evening).toBeGreaterThan(0.5);
    expect(windowShares(17.5, 'summer').evening).toBe(0);
    for (const h of [22, 23, 0, 1, 3]) expect(windowShares(h, 'winter').evening).toBeCloseTo(windowShares(h, 'summer').evening, 6);
  });

  it('keeps early risers and porch lights on until the later dawn', () => {
    expect(windowShares(7.5, 'summer').morning).toBe(0);
    expect(windowShares(7.5, 'winter').morning).toBeGreaterThan(0.2);
    expect(windowShares(9, 'winter').morning).toBe(0);
    expect(porchShare(6.4, 'summer')).toBeLessThan(porchShare(6.4, 'winter'));
    expect(porchShare(7.9, 'winter')).toBe(0);
  });
});

describe('the autumn day (specs/52-autumn.md)', () => {
  const autumn = dayOf('autumn');

  it('rises at 7:28 and sets at 6:17, give or take 5 minutes', () => {
    expect(Math.abs(crossing(autumn, 6, 9, true) - (7 + 28 / 60))).toBeLessThan(5 / 60);
    expect(Math.abs(crossing(autumn, 17, 19, false) - (18 + 17 / 60))).toBeLessThan(5 / 60);
  });

  it('stands 39–41° at noon, between summer and winter', () => {
    const noon = skyAt(12.5, autumn);
    expect(deg(noon.sunElevation)).toBeGreaterThan(39);
    expect(deg(noon.sunElevation)).toBeLessThan(41);
  });

  it('pins Sunset at 18:02 and moves a pinned sunset clock when switching to autumn', () => {
    expect(pinnedHour('sunset', 'autumn')).toBeCloseTo(18 + 2 / 60, 6);
    const clock = new GameClock();
    clock.setting = 'sunset';
    clock.season = 'autumn';
    expect(clock.hour).toBeCloseTo(18 + 2 / 60, 6);
  });

  it('starts turning windows on around 17:15 while bedtimes stay the same', () => {
    expect(windowShares(17.1, 'autumn').evening).toBe(0);
    expect(windowShares(17.5, 'autumn').evening).toBeGreaterThan(0);
    expect(windowShares(18.5, 'autumn').evening).toBeGreaterThan(0.5);
    for (const h of [22, 23, 0, 1, 3]) expect(windowShares(h, 'autumn').evening).toBeCloseTo(windowShares(h, 'summer').evening, 6);
  });
});

describe('the season setting', () => {
  it('loads Summer, Autumn or Winter, and anything else as Summer', () => {
    const saved = (season: unknown) => loadSettings(memory({ 'anything-simulator:settings': JSON.stringify({ season }) }), '').season;
    expect(saved('winter')).toBe('winter');
    expect(saved('autumn')).toBe('autumn');
    expect(saved('summer')).toBe('summer');
    expect(saved('spring')).toBe('summer');
    expect(saved(3)).toBe('summer');
  });

  it("travels with the town clock: the host's season reaches everyone", () => {
    const clock = new TownClock(0);
    expect(clock.state(0).season).toBe('summer');
    clock.set({ time: 'sunset', weather: 'changing', season: 'autumn' }, 5);
    expect(clock.state(8)).toMatchObject({ season: 'autumn', time: 'sunset' });
    expect(clock.state(8).hour).toBeCloseTo(18 + 2 / 60, 6);
    clock.set({ time: 'sunset', weather: 'changing', season: 'winter' }, 10);
    expect(clock.state(20)).toMatchObject({ season: 'winter', time: 'sunset' });
    expect(clock.state(20).hour).toBeCloseTo(16 + 40 / 60, 6);
    // A page that doesn't send a season leaves it as it was.
    clock.set({ time: 'cycle', weather: 'changing' }, 30);
    expect(clock.state(30).season).toBe('winter');
  });

  it('is accepted in the sky message only as a known season', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'sky', time: 'cycle', weather: 'changing', season: 'winter' }))).toEqual({
      t: 'sky',
      time: 'cycle',
      weather: 'changing',
      season: 'winter',
    });
    expect(parseClientMessage(JSON.stringify({ t: 'sky', time: 'cycle', weather: 'changing', season: 'autumn' }))).toEqual({
      t: 'sky',
      time: 'cycle',
      weather: 'changing',
      season: 'autumn',
    });
    expect(parseClientMessage(JSON.stringify({ t: 'sky', time: 'cycle', weather: 'changing' }))).toEqual({ t: 'sky', time: 'cycle', weather: 'changing' });
    expect(parseClientMessage(JSON.stringify({ t: 'sky', time: 'cycle', weather: 'changing', season: 'spring' }))).toBeNull();
  });
});
