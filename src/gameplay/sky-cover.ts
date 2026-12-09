// Cloud cover (specs/35-graphics.md#cloud-cover): how much of the sky is cloud, from the
// weather's haze and how hard rain or snow falls; how far the overcast deck has taken over the
// sky dome; how dark the strongest storms make it; how much of the stars still shows; and how far
// falling rain or snow lets you see, on every graphics level.

export const coverRules = {
  /** Cover = base + haze × haze + falling × falling, at most 1. */
  base: 0.1,
  haze: 0.9,
  falling: 0.6,
  /** Where scattered, broken and overcast start. */
  scattered: 0.25,
  broken: 0.5,
  overcast: 0.85,
  /** Cover over which the sky dome turns to the deck's color. */
  deck: [0.45, 0.95] as [number, number],
  /** How hard rain or snow falls over which the strongest storms darken the sky. */
  dark: [0.5, 1] as [number, number],
  /** Cover over which the stars and moon go behind the clouds. */
  stars: [0.3, 0.9] as [number, number],
  /** How far the haze reaches through falling rain or snow, m: at the lightest and the heaviest. */
  visibility: [16_000, 2_500] as [number, number],
  /** Past this much falling, a downpour closes in faster, to this at the heaviest, m (specs/35-graphics.md). */
  downpour: { from: 0.75, heaviest: 700 },
  /** Below this nothing caps the view. */
  dry: 0.02,
  /** How much farther you see through it from 600 m up. */
  airReach: 0.6,
};

export type CoverName = 'few' | 'scattered' | 'broken' | 'overcast';

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of the sky is cloud, 0–1, from the haze (0–1) and how hard anything falls (0–1). */
export function cloudCover(haze: number, falling: number) {
  const r = coverRules;
  return Math.max(0, Math.min(1, r.base + r.haze * haze + r.falling * falling));
}

/** The sky named as a pilot would. */
export function coverName(cover: number): CoverName {
  const r = coverRules;
  return cover >= r.overcast ? 'overcast' : cover >= r.broken ? 'broken' : cover >= r.scattered ? 'scattered' : 'few';
}

/** How far the sky dome has taken on the cloud deck's color, 0–1. */
export const deckShare = (cover: number) => smooth(coverRules.deck[0], coverRules.deck[1], cover);

/** How dark the strongest storms make the sky, 0–1: none in showers, all in the heaviest rain. */
export const stormDarkness = (falling: number) => smooth(coverRules.dark[0], coverRules.dark[1], falling);

/** How much of the stars and moon shows through the clouds, 0–1. */
export const starsSeen = (cover: number) => 1 - smooth(coverRules.stars[0], coverRules.stars[1], cover);

/**
 * How far the haze may reach, m, through rain or snow falling this hard (0–1): from 16 km at
 * the lightest toward 2.5 km at the heaviest, evenly on a log scale, until a downpour (past
 * three quarters) closes in faster, to 700 m at the heaviest; and farther from the air (`reach`
 * 0 on the ground to 1 from 600 m up). Infinity when nothing falls.
 */
export function rainVisibility(falling: number, reach: number) {
  const r = coverRules;
  if (falling < r.dry) return Infinity;
  const f = Math.min(1, falling);
  const [light, heavy] = r.visibility;
  const curve = (v: number) => heavy * Math.pow(light / heavy, 1 - v);
  const { from, heaviest } = r.downpour;
  const ground = f <= from ? curve(f) : curve(from) * Math.pow(heaviest / curve(from), (f - from) / (1 - from));
  return ground * (1 + r.airReach * Math.max(0, Math.min(1, reach)));
}
