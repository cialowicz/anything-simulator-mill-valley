// The island story's storm (specs/45-mesozoic-mountain.md#the-storm): how fast it rolls in,
// its lightning and the thunder after each strike, and gusts. Pure, so tests can run it. The
// town's thunderstorms (specs/20-water.md#thunderstorms) run one of their own.

import { hash01 } from '../net/objects';

export const stormRules = {
  /**
   * How fierce the story makes it (specs/45-mesozoic-mountain.md#how-fierce): on the tour as it
   * sets off, after its first stop and after its second; then at each later step.
   */
  gather: [0.15, 0.3, 0.45],
  stages: { outage: 0.6, crossing: 0.85, generator: 1, escape: 1, roundup: 0.85, radio: 0.75, camp: 0.65 },
  /** No rain from it below this strength. */
  dry: 0.32,
  /** Seconds to roll in, and to clear; and, slower, at the story's dawn. */
  rollIn: 30,
  rollOut: 20,
  dawnOut: 70,
  /**
   * Its lightning by how fierce it is, the fiercest kind it has reached: one strike in each
   * `every` s, `within` its first seconds, `distance` m from the storm's middle, flashing this
   * bright (`glow`, 1 full). Thunder follows at the speed of sound, so it rolls in: far off at
   * first, its thunder a quarter of a minute after the flash, then nearer at each step, until at
   * its height the crack comes with the flash or hardly after it.
   */
  lightning: [
    { from: 0.12, every: 30, within: 10, distance: [5000, 7000], glow: 0.12 },
    { from: 0.25, every: 20, within: 8, distance: [3500, 4900], glow: 0.22 },
    { from: 0.4, every: 15, within: 6, distance: [2000, 3400], glow: 0.38 },
    { from: 0.6, every: 11, within: 5, distance: [900, 2000], glow: 0.7 },
    { from: 0.8, every: 8, within: 4, distance: [300, 1200], glow: 1 },
    { from: 0.95, every: 6, within: 4, distance: [40, 700], glow: 1 },
  ] as { from: number; every: number; within: number; distance: [number, number]; glow: number }[],
  /** The nearest any strike is heard from, m. */
  near: 40,
  sound: 343,
  /** The bolt the storm breaks with lands this far beside the third tour stop, m. */
  bolt: 40,
  /** The wind at its height, m/s, gusting by half as much again. */
  wind: 21,
  /** Above this strength it grounds what flies, buffets it (m/s²), and lets planes only taxi (m/s). */
  grounds: 0.5,
  buffet: 7,
  taxi: 9,
  /** Boats can't cross a ring this far outside the island: pushed back (m/s) within `reach` of it, m. */
  line: 150,
  reach: 60,
  push: 4,
};

/** Thunder heard now: from how far, and which way (radians, as a strike's bearing). */
export interface Thunder {
  distance: number;
  bearing: number;
}

export interface Strike {
  /** Where, relative to the listener: bearing (radians) and distance (m). */
  bearing: number;
  distance: number;
  /** Where, from the storm's middle (m), and a number for anything else it decides (0–1). */
  x: number;
  z: number;
  seed: number;
  /** How bright its flash, 1 full: only a full one may show a glimpse. */
  glow: number;
}

/** Where the bolt the storm breaks with lands: beside `stop`, on the far side from `middle`. */
export function boltBeside(stop: { x: number; z: number }, middle: { x: number; z: number }) {
  const dx = stop.x - middle.x,
    dz = stop.z - middle.z,
    d = Math.hypot(dx, dz) || 1;
  return { x: stop.x + (dx / d) * stormRules.bolt, z: stop.z + (dz / d) * stormRules.bolt };
}

/** Where the listener is, from the storm's middle (m), and the shared clock (s): so everyone has the same storm. */
export interface StormClock {
  now: number;
  x: number;
  z: number;
}

/** The moments (s) after `from` up to `to` with one in each `every` s, `within` its first seconds, chosen by `key`. */
function slots(key: string, from: number, to: number, every: number, within: number) {
  const out: { at: number; k: number }[] = [];
  for (let k = Math.floor(from / every); k * every <= to; k++) {
    const at = k * every + hash01(key, k) * within;
    if (at > from && at <= to) out.push({ at, k });
  }
  return out;
}

/**
 * The storm: its strength on this device, its strikes and rumbles from the shared clock (the
 * same everywhere), and its thunder after the listener's own distance from each strike.
 */
export class Storm {
  /** 0 calm … 1 raging. */
  strength = 0;
  /** The flash's brightness now, 0–1. */
  flash = 0;
  /** The clock: the shared one, or its own when it isn't given one. */
  private time = 0;
  private last: number | null = null;
  private struck = -Infinity;
  /** How bright the last strike's flash, 1 full: a far one lights the sky more than the land. */
  glow = 1;
  /** Whether the last strike's flash is a story bolt's long one, flickering for over a second. */
  private long = false;
  /** Thunder on its way: when it's heard, from how far and which way. */
  private rolling: (Thunder & { at: number })[] = [];
  /** What its strikes are chosen by, so two storms never strike together; and its seconds to roll in. */
  private readonly key: string;
  private readonly rollIn: number;

  constructor(options: { key?: string; rollIn?: number } = {}) {
    this.key = options.key ?? 'storm';
    this.rollIn = options.rollIn ?? stormRules.rollIn;
  }

  /**
   * Steps `dt` seconds with the storm `on`, off, or gathering to a strength under 1, clearing
   * over `out` seconds: returns a strike, and thunder now heard (distances, m). With `clock`,
   * strikes come at the shared clock's moments; without, its own, the listener at its middle.
   */
  update(dt: number, on: boolean | number, out = stormRules.rollOut, clock?: StormClock): { strike: Strike | null; thunder: Thunder[] } {
    const now = clock ? clock.now : (this.time += dt);
    if (clock) this.time = now;
    const me = clock ?? { x: 0, z: 0 };
    // From the last step, or (first, or after a jump in the clock) from a step ago: no backlog.
    const from = this.last === null || now - this.last > 2 || now < this.last ? now - dt : this.last;
    this.last = now;
    const target = Number(on);
    this.strength = target > this.strength ? Math.min(target, this.strength + dt / this.rollIn) : Math.max(target, this.strength - dt / out);
    const thunder: Thunder[] = [];
    let strike: Strike | null = null;
    // Its lightning, as fierce as it has grown: faint and far as it gathers, all around once it rages.
    let kind = -1;
    stormRules.lightning.forEach((k, i) => {
      if (this.strength >= k.from) kind = i;
    });
    if (kind >= 0) {
      const { every, within, distance: [lo, hi], glow } = stormRules.lightning[kind];
      for (const s of slots(`${this.key}:strike:${kind}`, from, now, every, within)) {
        const key = `${this.key}:where:${kind}`;
        const bearing = hash01(key, 2 * s.k) * Math.PI * 2,
          reach = lo + hash01(key, 2 * s.k + 1) * (hi - lo);
        strike = this.strikeAt({ x: Math.sin(bearing) * reach, z: Math.cos(bearing) * reach }, me, s.at, hash01(`${this.key}:seed:${kind}`, s.k), glow);
      }
    }
    while (this.rolling.length && this.rolling[0].at <= now) {
      const { distance, bearing } = this.rolling.shift()!;
      thunder.push({ distance, bearing });
    }
    // A flash: a bright stab, a flicker and a second, fainter one, from the moment it struck. A
    // story's bolt flickers on for over a second, so what stands in it can be seen.
    const t = now - this.struck;
    this.flash = this.glow * (this.long ? longFlash(t) : t < 0 || t >= 0.55 ? 0 : t < 0.09 ? 1 : t < 0.18 ? 0.15 : t < 0.3 ? 0.8 : Math.max(0, (0.55 - t) * 2));
    return { strike, thunder };
  }

  /**
   * The bolt the storm breaks with (specs/45-mesozoic-mountain.md#the-storm): a full strike at
   * `at` (from the storm's middle) now, for the listener `clock` places; its flash and thunder
   * come with the next steps. A `long` one (the story's sightings) flickers on for over a second.
   */
  bolt(at: { x: number; z: number }, clock: StormClock, long = false): Strike {
    const strike = this.strikeAt(at, clock, clock.now, hash01('storm:bolt', Math.floor(clock.now)), 1, 1);
    this.long = long;
    return strike;
  }

  private strikeAt(at: { x: number; z: number }, me: { x: number; z: number }, when: number, seed: number, glow: number, nearest = stormRules.near): Strike {
    const distance = Math.max(nearest, Math.hypot(at.x - me.x, at.z - me.z));
    const bearing = Math.atan2(at.x - me.x, at.z - me.z);
    this.struck = when;
    this.glow = glow;
    this.long = false;
    this.rolling.push({ at: when + distance / stormRules.sound, distance, bearing });
    this.rolling.sort((a, b) => a.at - b.at);
    return { bearing, distance, x: at.x, z: at.z, seed, glow };
  }
}

/** A story bolt's flash `t` s after it struck: three bright stabs over a second, dimming between but never out, then fading. */
export function longFlash(t: number) {
  if (t < 0 || t >= 1.4) return 0;
  if (t < 0.09) return 1;
  if (t < 0.17) return 0.3;
  if (t < 0.45) return 0.85;
  if (t < 0.55) return 0.35;
  if (t < 0.7) return 1;
  if (t < 0.85) return 0.4;
  if (t < 1.05) return 0.9;
  return 0.9 * ((1.4 - t) / 0.35);
}
