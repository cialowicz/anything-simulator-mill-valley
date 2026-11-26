// The town's clock shared by everyone in the lobby: the hour, the game hours that drive the
// weather schedule, and the host's Time of day and Weather settings. The server keeps it and
// sends it out stamped with its time; each device runs it on from there.
// No imports and only erasable TypeScript, so Node runs it as is.

export type TimeSetting = 'cycle' | 'morning' | 'noon' | 'sunset' | 'night';
export type WeatherSetting = 'changing' | 'clear' | 'windy' | 'stormy';
export const timeSettings: TimeSetting[] = ['cycle', 'morning', 'noon', 'sunset', 'night'];
export const weatherSettings: WeatherSetting[] = ['changing', 'clear', 'windy', 'stormy'];

/** The hour each pinned time of day holds. */
export const pinnedHours: Record<Exclude<TimeSetting, 'cycle'>, number> = { morning: 8, noon: 12, sunset: 19.75, night: 23 };

export const clockRules = {
  /** The hour a new day starts at. */
  startHour: 14,
  /** Real seconds per game hour. */
  secondsPerHour: 60,
  /** Seconds between the server's clock updates. */
  shareEvery: 10,
};

/** The settings, and optionally where a device's own clock is (to seed the server's). */
export interface LocalSky {
  time: TimeSetting;
  weather: WeatherSetting;
  hour?: number;
  hours?: number;
}

/** The clock as sent: right at server time `at`. */
export interface SkyState {
  at: number;
  time: TimeSetting;
  weather: WeatherSetting;
  /** Hour of the day, 0–24. */
  hour: number;
  /** Game hours since the clock started, for the weather. */
  hours: number;
}

const wrap = (h: number) => ((h % 24) + 24) % 24;

/** Where a state sent at `state.at` puts the clock at server time `now`. */
export function skyNow(state: SkyState, now: number): SkyState {
  const gone = (now - state.at) / clockRules.secondsPerHour;
  return { ...state, at: now, hour: state.time === 'cycle' ? wrap(state.hour + gone) : state.hour, hours: state.hours + gone };
}

export class TownClock {
  private current: SkyState;

  constructor(now: number) {
    this.current = { at: now, time: 'cycle', weather: 'changing', hour: clockRules.startHour, hours: 0 };
  }

  /** The clock at server time `now`, as it's sent. */
  state(now: number): SkyState {
    return skyNow(this.current, now);
  }

  /** New settings from `now` on, and the hour and game hours if given. */
  set(sky: LocalSky, now: number) {
    const s = skyNow(this.current, now);
    s.time = sky.time;
    s.weather = sky.weather;
    if (sky.hours !== undefined) s.hours = sky.hours;
    if (sky.hour !== undefined) s.hour = wrap(sky.hour);
    if (sky.time !== 'cycle') s.hour = pinnedHours[sky.time];
    this.current = s;
  }
}
