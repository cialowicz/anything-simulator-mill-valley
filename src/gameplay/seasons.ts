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
  /** Warm late-afternoon light shift (0 in summer and winter, 1 in autumn; specs/52-autumn.md). */
  warmth: number;
  /** Nighttime valley/canyon ground fog strength (0 in summer and winter, 1 in autumn). */
  canyonFog: number;
}

const degrees = Math.PI / 180;

export const seasonRules: Record<Season, SeasonRules> = {
  // A summer day: the sun up 6 am to 8 pm, 60° at its height.
  summer: { day: { ...seasonDays.summer, peak: 60 * degrees }, warmth: 0, canyonFog: 0 },
  // Late October at 37.9° N (still on DST): up 7:28 am to 6:17 pm, 40° at noon, warm crisp light and canyon fog.
  autumn: { day: { ...seasonDays.autumn, peak: 40 * degrees }, warmth: 1, canyonFog: 1 },
  // Late December at 37.9° N: up 7:20 am to 4:55 pm, 29° at noon, low in the south.
  winter: { day: { ...seasonDays.winter, peak: 29 * degrees }, warmth: 0, canyonFog: 0 },
};

/** The sun's day in a season. */
export const dayOf = (season: Season): DayRules => seasonRules[season].day;
