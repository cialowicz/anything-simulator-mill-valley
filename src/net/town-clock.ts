// The town's clock shared by everyone in the lobby: the hour, the game hours that drive the
// weather schedule, and the host's Time of day, Weather and Season settings. The server keeps it and
// sends it out stamped with its time; each device runs it on from there.
// No imports and only erasable TypeScript, so Node runs it as is.

export type TimeSetting = 'cycle' | 'morning' | 'noon' | 'sunset' | 'night';
export type WeatherSetting = 'changing' | 'clear' | 'foggy' | 'windy' | 'stormy' | 'thunder';
export const timeSettings: TimeSetting[] = ['cycle', 'morning', 'noon', 'sunset', 'night'];
export const weatherSettings: WeatherSetting[] = ['changing', 'clear', 'foggy', 'windy', 'stormy', 'thunder'];
/**
 * What the Weather setting's choices are called in a season: winter's are Sunny, Snowy, Stormy (hail)
 * and Thundersnow, autumn's has Showers, with the same values (specs/20-water.md#thunderstorms).
 */
export function weatherLabels(season: Season): Record<WeatherSetting, string> {
  if (season === 'winter') return { changing: 'Changing', clear: 'Sunny', foggy: 'Foggy', windy: 'Snowy', stormy: 'Stormy', thunder: 'Thundersnow' };
  if (season === 'autumn') return { changing: 'Changing', clear: 'Clear', foggy: 'Foggy', windy: 'Showers', stormy: 'Stormy', thunder: 'Thunderstorm' };
  return { changing: 'Changing', clear: 'Clear', foggy: 'Foggy', windy: 'Windy', stormy: 'Stormy', thunder: 'Thunderstorm' };
}
/** Summer is today's game; autumn is specs/52-autumn.md; winter is specs/48-seasons.md. */
export type Season = 'summer' | 'autumn' | 'winter';
export const seasons: Season[] = ['summer', 'autumn', 'winter'];

/** When the sun rises and sets in each season, in hours (specs/48-seasons.md, specs/52-autumn.md). */
export const seasonDays: Record<Season, { sunrise: number; sunset: number }> = {
  summer: { sunrise: 6, sunset: 20 },
  autumn: { sunrise: 7 + 28 / 60, sunset: 18 + 17 / 60 },
  winter: { sunrise: 7 + 20 / 60, sunset: 16 + 55 / 60 },
};

/** The hour each pinned time of day holds in summer. */
export const pinnedHours: Record<Exclude<TimeSetting, 'cycle'>, number> = { morning: 8, noon: 12, sunset: 19.75, night: 23 };

/** The hour a pinned time of day holds in a season: Sunset is a quarter hour before the sun goes down. */
export function pinnedHour(setting: Exclude<TimeSetting, 'cycle'>, season: Season) {
  return setting === 'sunset' ? seasonDays[season].sunset - 0.25 : pinnedHours[setting];
}

/**
 * Halloween's evening (specs/52-autumn.md#trick-or-treating): starting trick-or-treating or the
 * haunted house outside `from`–`to` shifts the clock to `hour`; alone it holds there, in a shared
 * town it moves everyone's clock there and runs on.
 */
export const halloweenDusk = { from: 18.2, to: 22.5, hour: 18.75 };

/** Is the hour outside Halloween's evening, so trick-or-treating needs dusk brought on? */
export function needsHalloweenDusk(hour: number) {
  return hour < halloweenDusk.from || hour > halloweenDusk.to;
}

export const clockRules = {
  /** The hour a new day starts at. */
  startHour: 14,
  /** Real seconds per game hour. */
  secondsPerHour: 60,
  /** How fast the day goes while the Dipsea's on, as a share of the usual: 4 minutes of it to a minute (dipseaRules.dayPace). */
  racePace: 4 / 60,
  /** Seconds between the server's clock updates. */
  shareEvery: 10,
};

/** The settings, and optionally where a device's own clock is (to seed the server's). */
export interface LocalSky {
  time: TimeSetting;
  weather: WeatherSetting;
  /** Left as it was if not given. */
  season?: Season;
  hour?: number;
  hours?: number;
}

/** The clock as sent: right at server time `at`. */
export interface SkyState {
  at: number;
  time: TimeSetting;
  weather: WeatherSetting;
  season: Season;
  /** Hour of the day, 0–24. */
  hour: number;
  /** Game hours since the clock started, for the weather. */
  hours: number;
  /** How fast the day goes, as a share of the usual (1 when left out): slower while the Dipsea's on (specs/60-dipsea.md#together). */
  pace?: number;
}

const wrap = (h: number) => ((h % 24) + 24) % 24;

/** Where a state sent at `state.at` puts the clock at server time `now`. */
export function skyNow(state: SkyState, now: number): SkyState {
  const gone = (now - state.at) / clockRules.secondsPerHour;
  return { ...state, at: now, hour: state.time === 'cycle' ? wrap(state.hour + gone * (state.pace ?? 1)) : state.hour, hours: state.hours + gone };
}

export class TownClock {
  private current: SkyState;

  constructor(now: number) {
    this.current = { at: now, time: 'cycle', weather: 'changing', season: 'summer', hour: clockRules.startHour, hours: 0 };
  }

  /** The clock at server time `now`, as it's sent. */
  state(now: number): SkyState {
    return skyNow(this.current, now);
  }

  /** The day goes at this share of its usual speed from `now` on; the weather as ever. True if that's a change. */
  setPace(pace: number, now: number) {
    if ((this.current.pace ?? 1) === pace) return false;
    const { pace: _, ...s } = skyNow(this.current, now);
    this.current = pace === 1 ? s : { ...s, pace };
    return true;
  }

  /** New settings from `now` on, and the hour and game hours if given. */
  set(sky: LocalSky, now: number) {
    const s = skyNow(this.current, now);
    s.time = sky.time;
    s.weather = sky.weather;
    if (sky.season !== undefined) s.season = sky.season;
    if (sky.hours !== undefined) s.hours = sky.hours;
    if (sky.hour !== undefined) s.hour = wrap(sky.hour);
    if (sky.time !== 'cycle') s.hour = pinnedHour(sky.time, s.season);
    this.current = s;
  }
}
