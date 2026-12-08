// When the town's lights are on through the night: households' windows by bedtime, early
// risers before sunrise, and porch lights. Each light has a fixed "bedtime" level in 0–1:
// low levels stay up latest, high levels go to bed first and rise first. A chunk's lights are
// sorted by level, so the lit ones are always a prefix (evening) or a suffix (morning), and
// switching them is just drawing part of a mesh. See specs/12-day-and-night.md#windows.
import { hash } from '../world/trees';
import { seasonDays, type Season } from '../net/town-clock';

/** Interpolates a [hour, value] table; hours may run past 24 for after midnight. */
function table(points: [number, number][], hour: number) {
  if (hour <= points[0][0] || hour >= points[points.length - 1][0]) return 0;
  for (let i = 1; i < points.length; i++) {
    const [h1, v1] = points[i];
    if (hour <= h1) {
      if (h1 - hour < 1e-12) return v1;
      const [h0, v0] = points[i - 1];
      return v0 + ((v1 - v0) * (hour - h0)) / (h1 - h0);
    }
  }
  return 0;
}

/** Share of lights on in the evening, by the hour (after midnight as 24+). */
const evening: [number, number][] = [
  [19, 0],
  [19.5, 0.3],
  [20.25, 0.75],
  [21, 0.9],
  [22, 0.85],
  [23, 0.6],
  [24, 0.4],
  [25, 0.2],
  [26, 0.12],
  [27, 0.08],
  [28.999, 0.08],
  [29, 0],
];
/** Early risers before sunrise. */
const morning: [number, number][] = [
  [5, 0],
  [5.5, 0.12],
  [6.25, 0.35],
  [6.75, 0.3],
  [7.5, 0],
];
/** Porch lights: all on after dusk, down to a third by 1 am, off at dawn. */
const porch: [number, number][] = [
  [19.5, 0],
  [20, 1],
  [22, 1],
  [25, 1 / 3],
  [30.25, 1 / 3],
  [30.5, 0],
];

/** Hours from noon, so the night runs on without wrapping (1 am is 25). */
const night = (hour: number) => {
  const h = ((hour % 24) + 24) % 24;
  return h < 12 ? h + 24 : h;
};

/**
 * The tables above are for summer's day (sunrise 6, sunset 20). In another season the lights
 * that follow the light move with it: windows and porch lights come on as early before its
 * sunset, and early risers' and porch lights stay on as long after its sunrise. People still
 * go to bed and get up at the same hours (specs/48-seasons.md#the-winter-day).
 */
function seasonTables(season: Season) {
  const { sunrise, sunset } = seasonDays[season];
  const dusk = sunset - seasonDays.summer.sunset,
    dawn = sunrise - seasonDays.summer.sunrise;
  const shift = (points: [number, number][], from: number, to: number, by: number) =>
    points.map(([h, v], i): [number, number] => [i >= from && i < to ? h + by : h, v]);
  // Windows come on up to their most at 9 pm; risers' lights are their most at 6:15 am.
  const most = (points: [number, number][]) => points.reduce((m, p, i) => (p[1] > points[m][1] ? i : m), 0);
  return {
    evening: shift(evening, 0, most(evening), dusk),
    morning: shift(morning, most(morning) + 1, morning.length, dawn),
    // On over the half hour to sunset; off a quarter hour after sunrise.
    porch: shift(shift(porch, 0, 2, dusk), porch.length - 2, porch.length, dawn),
  };
}
const tables: Record<Season, ReturnType<typeof seasonTables>> = {
  summer: seasonTables('summer'),
  autumn: seasonTables('autumn'),
  winter: seasonTables('winter'),
};

/** Windows lit at `hour` in a season (summer's unless given): levels below `evening`, or above 1 − `morning`. */
export function windowShares(hour: number, season: Season = 'summer') {
  const h = ((hour % 24) + 24) % 24;
  return { evening: table(tables[season].evening, night(h)), morning: table(tables[season].morning, h) };
}

/** Porch lights lit at `hour` in a season (summer's unless given): levels below this. */
export function porchShare(hour: number, season: Season = 'summer') {
  return table(tables[season].porch, night(hour));
}

/**
 * The share of houses' holiday lights on (specs/48-seasons.md#lights-on-houses): none in summer;
 * in winter they come on over the half hour before sunset and go off house by house between
 * 23:00 and 1:00.
 */
export function holidayShare(hour: number, season: Season = 'summer') {
  if (season !== 'winter') return 0;
  const { sunset } = seasonDays.winter;
  const h = hour < 12 ? hour + 24 : hour;
  if (h < sunset - 0.5) return 0;
  if (h < sunset) return (h - (sunset - 0.5)) / 0.5;
  if (h < 23) return 1;
  if (h < 25) return 1 - (h - 23) / 2;
  return 0;
}

/**
 * The share of Halloween string lights on (specs/52-autumn.md#the-trick-or-treat-neighborhoods):
 * none outside autumn; in autumn they come on over the half hour before sunset and go off at 23:00.
 */
export function halloweenShare(hour: number, season: Season = 'summer') {
  if (season !== 'autumn') return 0;
  const { sunset } = seasonDays.autumn;
  const h = hour < 12 ? hour + 24 : hour;
  if (h < sunset - 0.5) return 0;
  if (h < sunset) return (h - (sunset - 0.5)) / 0.5;
  if (h < 23) return 1;
  if (h < 23.5) return 1 - (h - 23) / 0.5;
  return 0;
}

/** Whether a house (by its seed) has a lamp by its front door. */
export const hasPorchLight = (seed: number) => hash(seed, 3, 71) < 0.5;

/** A window's bedtime level, the same every night. */
export const bedtime = (seed: number, window: number) => hash(seed, window, 113);

/**
 * Which of a chunk's lights, sorted by `levels` ascending, are lit: a prefix in the evening or
 * a suffix in the morning, as [start, end) indices, and the dark ones that are left.
 */
export function litRanges(levels: number[], shares: { evening: number; morning: number }) {
  const n = levels.length;
  if (shares.evening > 0) {
    let k = 0;
    while (k < n && levels[k] < shares.evening) k++;
    return { lit: [0, k] as [number, number], dark: [[k, n]] as [number, number][] };
  }
  if (shares.morning > 0) {
    let k = n;
    while (k > 0 && levels[k - 1] > 1 - shares.morning) k--;
    return { lit: [k, n] as [number, number], dark: [[0, k]] as [number, number][] };
  }
  return { lit: [0, 0] as [number, number], dark: [[0, n]] as [number, number][] };
}
