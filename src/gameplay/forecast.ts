// The forecast under the minimap (specs/20-water.md#the-forecast): the weather now, and the kind
// that takes up most of each two game hours to come, read from the weather's own schedule. Plain
// data, so it can be tested without a page; forecast-strip.ts draws it.
import { seasonDays, type Season } from '../net/town-clock';
import type { Weather, WeatherKind } from './weather';

export const forecastRules = {
  /** Game hours a picture stands for: the shortest a kind lasts, so each kind fills at least half of one. */
  hours: 2,
  /** Pictures after the one for now: as many as fit under the minimap (a phone's shows 6). */
  pictures: 7,
};

export type ForecastIcon = 'sun' | 'moon' | 'breeze' | 'breeze-night' | 'wind' | 'showers' | 'storm' | 'hail' | 'snow' | 'thunder' | 'thundersnow';

export interface Forecast {
  nowKind: WeatherKind;
  now: ForecastIcon;
  /** The pictures to come, soonest first; the first may have partly gone by. */
  kinds: WeatherKind[];
  icons: ForecastIcon[];
  /** How many two-hour steps the row has taken, and how far into this one it is, 0–1 of its hours. */
  step: number;
  gone: number;
}

/** The picture for a kind of weather in a season, by day or night. */
export function forecastIcon(kind: WeatherKind, season: Season, night: boolean): ForecastIcon {
  switch (kind) {
    case 'clear':
    case 'sunny':
      return night ? 'moon' : 'sun';
    case 'breezy':
      return night ? 'breeze-night' : 'breeze';
    case 'windy':
      return 'wind';
    case 'showers':
      return 'showers';
    case 'snowy':
      return 'snow';
    case 'stormy':
      return season === 'winter' ? 'hail' : 'storm';
    case 'thunder':
      return season === 'winter' ? 'thundersnow' : 'thunder';
  }
}

/**
 * The forecast at game hour `hours` of the weather's schedule, with the clock showing `hour`;
 * `held` while the time of day stands still (pinned, or held by a story).
 */
export function forecast(weather: Weather, hours: number, clock: { hour: number; held: boolean }): Forecast {
  const { season } = weather;
  const day = seasonDays[season];
  const icon = (kind: WeatherKind, ahead: number) => {
    const hour = (clock.hour + (clock.held ? 0 : ahead)) % 24;
    return forecastIcon(kind, season, hour < day.sunrise || hour >= day.sunset);
  };
  const size = forecastRules.hours;
  const first = Math.floor(hours / size);
  const kinds: WeatherKind[] = [],
    icons: ForecastIcon[] = [];
  for (let i = 0; i < forecastRules.pictures; i++) {
    // The first counts only what's still to come of its hours.
    const from = Math.max(hours, (first + i) * size),
      to = (first + i + 1) * size;
    const kind = weather.mostly(from, to);
    kinds.push(kind);
    icons.push(icon(kind, (from + to) / 2 - hours));
  }
  return { nowKind: weather.kind, now: icon(weather.kind, 0), kinds, icons, step: first, gone: hours / size - first };
}

const names: Record<WeatherKind, string> = {
  clear: 'clear',
  sunny: 'sunny',
  breezy: 'breezy',
  windy: 'windy',
  showers: 'showers',
  snowy: 'snowy',
  stormy: 'stormy',
  thunder: 'thunderstorm',
};

/** The forecast in words, for screen readers: the weather now, then each change and about when. */
export function forecastText({ season }: Pick<Weather, 'season'>, f: Pick<Forecast, 'nowKind' | 'kinds' | 'gone'>) {
  const name = (kind: WeatherKind) => (kind === 'thunder' && season === 'winter' ? 'thundersnow' : names[kind]);
  let text = `Forecast: ${name(f.nowKind)} now`;
  let last = f.nowKind;
  for (const [i, kind] of f.kinds.entries()) {
    if (kind === last) continue;
    last = kind;
    const hours = Math.max(1, Math.round((i - f.gone) * forecastRules.hours));
    text += `, ${name(kind)} in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  return text;
}
