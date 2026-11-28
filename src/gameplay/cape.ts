// Brooding Benevolent Billionaire (specs/37-superheroes.md, phase 4): gliding on his cape, wingblades, the grappling gun
// and calling the Nightcar.
import type { V3 } from '../physics/math';

export const capeRules = {
  /** Gliding: speed ahead and sink, m/s; diving on W, slowing on S. */
  glide: { speed: 12, sink: 2.5 },
  dive: { speed: 17, sink: 4.5 },
  slow: { speed: 7, sink: 1.8 },
  /** How quickly he reaches the glide he's after, per second. */
  respond: 2,
  /** A wingblade's speed out and back, m/s, and how close to his hand it's caught, m. */
  wingblade: { speed: 35, back: 25, catch: 1 },
  /** The grappling gun: pull, m/s; how far above a wall's top it brings him, m; the launch at the top. */
  grapple: { range: 45, pull: 24, over: 1.5, launch: { up: 7, ahead: 6 }, arrive: 1 },
  /** The Nightcar (and Webshot's car) comes this far to his right, m: its door within reach. */
  nightcar: { aside: 3.5 },
};

/** A wingblade in flight: where, its velocity, how far it's gone out, and whether it's on its way back. */
export interface Wingblade {
  position: V3;
  velocity: V3;
  travelled: number;
  back: boolean;
  /** Spin angle, radians, for drawing. */
  spin: number;
}

/** Being pulled by the grappling line: where it's hooked, and where it's bringing him. */
export interface Grapple {
  hook: V3;
  to: V3;
}
