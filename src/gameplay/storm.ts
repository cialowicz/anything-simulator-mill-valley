// The island story's storm (specs/45-mesozoic-mountain.md#the-storm): how fast it rolls in,
// its lightning and the thunder after each strike, and gusts. Pure, so tests can run it.

import { hash01 } from '../net/objects';

export const stormRules = {
  /** How strong it is gathering, after the tour's first stop and its second, and how often (s) and how far off (m) thunder rumbles then. */
  gather: [0.28, 0.45],
  /** No rain from it below this strength. */
  dry: 0.32,
  /** Far-off rumbles: one in each `every` s, `within` its first seconds (so 11–23 s apart), from this far off (m). */
  rumbles: { every: 17, within: 6, from: [1300, 1800] as [number, number] },
  /** Seconds to roll in, and to clear; and, slower, at the story's dawn. */
  rollIn: 30,
  rollOut: 20,
  dawnOut: 70,
  /** Strikes once it's raging: one in each `every` s, `within` its first seconds (so 4–14 s apart). */
  strikes: { every: 9, within: 5 },
  /** How far from the storm's middle a strike may be, m: thunder follows at the speed of sound. */
  distance: [80, 1800] as [number, number],
  sound: 343,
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
    // Gathering: far-off thunder, before any lightning.
    if (target > 0 && target <= stormRules.grounds && this.strength > 0.15) {
      const { every, within, from: far } = stormRules.rumbles;
      for (const r of slots('storm:rumble', from, now, every, within)) thunder.push(far[0] + hash01('storm:rumble:far', r.k) * (far[1] - far[0]));
    }
    let strike: Strike | null = null;
    // Lightning once it's mostly here.
    if (this.strength > 0.5)
      for (const s of slots('storm:strike', from, now, stormRules.strikes.every, stormRules.strikes.within)) {
        const [lo, hi] = stormRules.distance;
        const bearing = hash01('storm:where', 2 * s.k) * Math.PI * 2,
          reach = lo + hash01('storm:where', 2 * s.k + 1) * (hi - lo);
        const x = Math.sin(bearing) * reach,
          z = Math.cos(bearing) * reach;
        const distance = Math.max(lo, Math.hypot(x - me.x, z - me.z));
        strike = { bearing: Math.atan2(x - me.x, z - me.z), distance, x, z, seed: hash01('storm:seed', s.k) };
        this.struck = s.at;
        this.rolling.push({ at: s.at + distance / stormRules.sound, distance });
        this.rolling.sort((a, b) => a.at - b.at);
      }
    while (this.rolling.length && this.rolling[0].at <= now) thunder.push(this.rolling.shift()!.distance);
    // A flash: a bright stab, a flicker and a second, fainter one, from the moment it struck.
    const t = now - this.struck;
    this.flash = t < 0 || t >= 0.55 ? 0 : t < 0.09 ? 1 : t < 0.18 ? 0.15 : t < 0.3 ? 0.8 : Math.max(0, (0.55 - t) * 2);
    return { strike, thunder };
  }

  /** How hard the wind gusts now, a share of the storm's wind. */
  gust() {
    return this.strength * (1 + 0.3 * Math.sin(this.time * 0.9) + 0.2 * Math.sin(this.time * 2.3 + 1));
  }
}
