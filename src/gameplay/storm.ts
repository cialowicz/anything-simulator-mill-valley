// The island story's storm (specs/45-mesozoic-mountain.md#the-storm): how fast it rolls in,
// its lightning and the thunder after each strike, and gusts. Pure, so tests can run it.

export const stormRules = {
  /** How strong it is gathering, after the tour's first stop and its second, and how often (s) and how far off (m) thunder rumbles then. */
  gather: [0.28, 0.45],
  /** No rain from it below this strength. */
  dry: 0.32,
  rumbles: { every: [12, 22] as [number, number], from: [1300, 1800] as [number, number] },
  /** Seconds to roll in, and to clear; and, slower, at the story's dawn. */
  rollIn: 30,
  rollOut: 20,
  dawnOut: 70,
  /** Seconds between strikes once it's raging. */
  strikes: [4, 13] as [number, number],
  /** How far off a strike may be, m: thunder follows at the speed of sound. */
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
}

export class Storm {
  /** 0 calm … 1 raging. */
  strength = 0;
  /** The flash's brightness now, 0–1. */
  flash = 0;
  private next = 0;
  private flashing = 0;
  private time = 0;
  private seed: number;
  /** Thunder on its way: seconds until heard, and how loud. */
  private rolling: { in: number; distance: number }[] = [];
  /** Seconds to the next far-off rumble while it gathers. */
  private rumble = 4;

  constructor(seed = 451) {
    this.seed = seed >>> 0 || 1;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private between([lo, hi]: [number, number]) {
    return lo + this.random() * (hi - lo);
  }

  /**
   * Steps `dt` seconds with the storm `on`, off, or gathering to a strength under 1, clearing
   * over `out` seconds: returns a strike, and thunder now heard (distances, m).
   */
  update(dt: number, on: boolean | number, out = stormRules.rollOut): { strike: Strike | null; thunder: number[] } {
    this.time += dt;
    const target = Number(on);
    this.strength = target > this.strength ? Math.min(target, this.strength + dt / stormRules.rollIn) : Math.max(target, this.strength - dt / out);
    const thunder: number[] = [];
    // Gathering: far-off thunder, before any lightning.
    if (target > 0 && target <= stormRules.grounds && this.strength > 0.15 && (this.rumble -= dt) <= 0) {
      this.rumble = this.between(stormRules.rumbles.every);
      thunder.push(this.between(stormRules.rumbles.from));
    }
    for (const r of this.rolling) r.in -= dt;
    while (this.rolling.length && this.rolling[0].in <= 0) thunder.push(this.rolling.shift()!.distance);
    let strike: Strike | null = null;
    // Lightning once it's mostly here.
    if (this.strength > 0.5) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = this.between(stormRules.strikes);
        strike = { bearing: this.random() * Math.PI * 2, distance: this.between(stormRules.distance) };
        this.flashing = 0.55;
        this.rolling.push({ in: strike.distance / stormRules.sound, distance: strike.distance });
        this.rolling.sort((a, b) => a.in - b.in);
      }
    }
    // A flash: a bright stab, a flicker and a second, fainter one.
    if (this.flashing > 0) {
      this.flashing -= dt;
      const t = 0.55 - this.flashing;
      this.flash = t < 0.09 ? 1 : t < 0.18 ? 0.15 : t < 0.3 ? 0.8 : Math.max(0, (0.55 - t) * 2);
    } else this.flash = 0;
    return { strike, thunder };
  }

  /** How hard the wind gusts now, a share of the storm's wind. */
  gust() {
    return this.strength * (1 + 0.3 * Math.sin(this.time * 0.9) + 0.2 * Math.sin(this.time * 2.3 + 1));
  }
}
