// The seasons (specs/48-seasons.md): one record each, read by the systems that change with
// the season. Summer's record is the game as it was before seasons, value for value; winter's
// is the second set. Systems take their numbers from here rather than from constants of their own.
import { seasonDays, type Season } from '../net/town-clock';
export { seasons, type Season } from '../net/town-clock';

/** The sun's day: when it rises and sets (hours), and how high it stands at its height (radians). */
export interface DayRules {
  sunrise: number;
  sunset: number;
  peak: number;
}

export interface SeasonRules {
  day: DayRules;
}

const degrees = Math.PI / 180;

export const seasonRules: Record<Season, SeasonRules> = {
  // A summer day: the sun up 6 am to 8 pm, 60° at its height.
  summer: { day: { ...seasonDays.summer, peak: 60 * degrees } },
  // Late December at 37.9° N: up 7:20 am to 4:55 pm, 29° at noon, low in the south.
  winter: { day: { ...seasonDays.winter, peak: 29 * degrees } },
};

/** The sun's day in a season. */
export const dayOf = (season: Season): DayRules => seasonRules[season].day;
