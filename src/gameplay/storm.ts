// The island story's storm (specs/45-mesozoic-mountain.md#the-storm): how fast it rolls in,
// its lightning and the thunder after each strike, and gusts. Pure, so tests can run it.

import { hash01 } from '../net/objects';

export const stormRules = {
  /**
   * How fierce the story makes it (specs/45-mesozoic-mountain.md#how-fierce): on the tour as it
   * sets off, after its first stop and after its second; then at each later step.
   */
  gather: [0.15, 0.3, 0.45],
  stages: { crossing: 0.85, generator: 1, escape: 1, roundup: 0.85, radio: 0.75, camp: 0.65 },
  /** No rain from it below this strength. */
  dry: 0.32,
  /** Seconds to roll in, and to clear; and, slower, at the story's dawn. */
  rollIn: 30,
  rollOut: 20,
  dawnOut: 70,
  /**
   * Its lightning by how fierce it is, the fiercest kind it has reached: one strike in each
   * `every` s, `within` its first seconds, `distance` m from the storm's middle, flashing this
   * bright (`glow`, 1 full). Thunder follows at the speed of sound.
   */
  lightning: [
    { from: 0.12, every: 32, within: 10, distance: [3000, 4500], glow: 0.15 },
    { from: 0.3, every: 18, within: 7, distance: [2000, 3500], glow: 0.3 },
    { from: 0.4, every: 12, within: 5, distance: [1200, 2500], glow: 0.45 },
    { from: 0.6, every: 9, within: 5, distance: [80, 1800], glow: 1 },
    { from: 0.95, every: 6, within: 4, distance: [80, 1200], glow: 1 },
  ] as { from: number; every: number; within: number; distance: [number, number]; glow: number }[],
  /** The nearest any strike is heard from, m. */
  near: 80,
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
  /** Thunder on its way: when it's heard, and from how far. */
  private rolling: { at: number; distance: number }[] = [];

  /**
   * Steps `dt` seconds with the storm `on`, off, or gathering to a strength under 1, clearing
   * over `out` seconds: returns a strike, and thunder now heard (distances, m). With `clock`,
   * strikes come at the shared clock's moments; without, its own, the listener at its middle.
   */
  update(dt: number, on: boolean | number, out = stormRules.rollOut, clock?: StormClock): { strike: Strike | null; thunder: number[] } {
    const now = clock ? clock.now : (this.time += dt);
    if (clock) this.time = now;
    const me = clock ?? { x: 0, z: 0 };
    // From the last step, or (first, or after a jump in the clock) from a step ago: no backlog.
    const from = this.last === null || now - this.last > 2 || now < this.last ? now - dt : this.last;
    this.last = now;
    const target = Number(on);
    this.strength = target > this.strength ? Math.min(target, this.strength + dt / stormRules.rollIn) : Math.max(target, this.strength - dt / out);
    const thunder: number[] = [];
    let strike: Strike | null = null;
    // Its lightning, as fierce as it has grown: faint and far as it gathers, all around once it rages.
    let kind = -1;
    stormRules.lightning.forEach((k, i) => {
      if (this.strength >= k.from) kind = i;
    });
    if (kind >= 0) {
      const { every, within, distance: [lo, hi], glow } = stormRules.lightning[kind];
      for (const s of slots(`storm:strike:${kind}`, from, now, every, within)) {
        const key = `storm:where:${kind}`;
        const bearing = hash01(key, 2 * s.k) * Math.PI * 2,
          reach = lo + hash01(key, 2 * s.k + 1) * (hi - lo);
        strike = this.strikeAt({ x: Math.sin(bearing) * reach, z: Math.cos(bearing) * reach }, me, s.at, hash01(`storm:seed:${kind}`, s.k), glow);
      }
    }
    while (this.rolling.length && this.rolling[0].at <= now) thunder.push(this.rolling.shift()!.distance);
    // A flash: a bright stab, a flicker and a second, fainter one, from the moment it struck.
    const t = now - this.struck;
    this.flash = this.glow * (t < 0 || t >= 0.55 ? 0 : t < 0.09 ? 1 : t < 0.18 ? 0.15 : t < 0.3 ? 0.8 : Math.max(0, (0.55 - t) * 2));
    return { strike, thunder };
  }

  /**
   * The bolt the storm breaks with (specs/45-mesozoic-mountain.md#the-storm): a full strike at
   * `at` (from the storm's middle) now, for the listener `clock` places; its flash and thunder
   * come with the next steps.
   */
  bolt(at: { x: number; z: number }, clock: StormClock): Strike {
    return this.strikeAt(at, clock, clock.now, hash01('storm:bolt', Math.floor(clock.now)), 1, 1);
  }

  private strikeAt(at: { x: number; z: number }, me: { x: number; z: number }, when: number, seed: number, glow: number, nearest = stormRules.near): Strike {
    const distance = Math.max(nearest, Math.hypot(at.x - me.x, at.z - me.z));
    this.struck = when;
    this.glow = glow;
    this.rolling.push({ at: when + distance / stormRules.sound, distance });
    this.rolling.sort((a, b) => a.at - b.at);
    return { bearing: Math.atan2(at.x - me.x, at.z - me.z), distance, x: at.x, z: at.z, seed, glow };
  }

  /** How hard the wind gusts now, a share of the storm's wind. */
  gust() {
    return this.strength * (1 + 0.3 * Math.sin(this.time * 0.9) + 0.2 * Math.sin(this.time * 2.3 + 1));
  }
}
