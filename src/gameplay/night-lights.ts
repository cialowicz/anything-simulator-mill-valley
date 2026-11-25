// When the town's lights are on through the night: households' windows by bedtime, early
// risers before sunrise, and porch lights. Each light has a fixed "bedtime" level in 0–1:
// low levels stay up latest, high levels go to bed first and rise first. A chunk's lights are
// sorted by level, so the lit ones are always a prefix (evening) or a suffix (morning), and
// switching them is just drawing part of a mesh. See specs/12-day-and-night.md#windows.
import { hash } from '../world/trees';

/** Interpolates a [hour, value] table; hours may run past 24 for after midnight. */
function table(points: [number, number][], hour: number) {
  if (hour <= points[0][0] || hour >= points[points.length - 1][0]) return 0;
  for (let i = 1; i < points.length; i++) {
    const [h1, v1] = points[i];
    if (hour <= h1) {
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

/** Windows lit at `hour`: levels below `evening`, or above 1 − `morning`. */
export function windowShares(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  return { evening: table(evening, night(h)), morning: table(morning, h) };
}

/** Porch lights lit at `hour`: levels below this. */
export function porchShare(hour: number) {
  return table(porch, night(hour));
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
