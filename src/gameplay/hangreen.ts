// Mr. Hangreen (specs/37-superheroes.md, phase 5): his size, leaps, ground pound, throwing cars
// and smashing through trees.

const degree = Math.PI / 180;

export const hangreenRules = {
  /** He bumps into things as a body this far around, m, and this tall. */
  radius: 0.6,
  tall: 2.5,
  /** Holding Space: past `hold` s it's a leap, full at `full` s; up and ahead, m/s, from least to most. */
  leap: { hold: 0.25, full: 1, up: [12, 22] as [number, number], ahead: [8, 22] as [number, number] },
  /** A landing faster than `min` m/s sends out a shockwave, full size at `full` m/s. */
  shock: { min: 14, full: 25 },
  /** The ground pound, and the bigger one landing from a dive (`dive` m/s straight down). */
  pound: { radius: 8, damage: 60, shove: 12, dive: 35, air: { radius: 10, damage: 80, shove: 14 } },
  /**
   * Grabbing within `reach` m in front; holding a car `over` m and a person or animal `carry` m
   * above his feet; throwing a car at `speed` m/s and anything else at `living`, rising `up`.
   */
  /**
   * `setDown`: a held car is set down gently where the crosshair meets the ground within this many
   * m of him, at least `clear` m out (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
   */
  throw: { reach: 3.5, over: 3.2, carry: 2.9, speed: 28, living: 22, up: 6, setDown: 6, clear: 3 },
  /** Bowling over what's in front while running faster than `speed` m/s, every `every` s. */
  slam: { speed: 6, every: 0.25, damage: 40, range: 1.3, spread: 140 * degree, shove: 9 },
  /** Running into a tree faster than this fells it, m/s; felled trees stand again `back` s later, once he's `away` m off. */
  fell: { speed: 4, back: 90, away: 150 },
};

/** A shockwave on the ground: where, how far it reaches, and when. */
export interface Pound {
  x: number;
  y: number;
  z: number;
  radius: number;
  time: number;
}

/** What Mr. Hangreen can fell: trees near a circle, falling along (dx, dz). Returns how many fell. */
export interface Fellable {
  fell(x: number, z: number, radius: number, dx: number, dz: number): number;
}
