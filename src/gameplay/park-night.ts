// The island story's night (specs/45-mesozoic-mountain.md#night-and-dawn): it falls as the
// story starts, holds whatever the clock says until the danger is over, then the sun comes up
// slowly. Each device works it out from the story's shared stage, so everyone sees the same.
// No imports of the engine, so the lobby server can read its rules.

export const nightRules = {
  /** The night it falls to, unless it's already deep night (between these hours), m. */
  hour: 22.5,
  deep: { from: 21, to: 4.5 },
  /** Seconds to wheel round to night, and back if you quit. */
  fall: 10,
  back: 4,
  /**
   * Dawn: seconds to wheel to first light, seconds for the sun to come up (to `sunUp`), and
   * seconds on to the clock's own hour.
   */
  wheel: 10,
  rise: 50,
  later: 12,
  firstLight: 5.25,
  sunUp: 6.75,
  /** The clock is set to this as the danger ends, so it's mid-morning once the sun is up. */
  dawnHour: 8.75,
  /** Seconds the fair morning lasts after the sun is up, easing back to the weather. */
  fairFor: 120,
};

/** The story's stages that are night. */
const nightStages = new Set(['tour', 'crossing', 'generator', 'roundup', 'radio', 'camp']);

const wrap = (h: number) => ((h % 24) + 24) % 24;
/** Hours forward from `a` to `b`. */
const forward = (a: number, b: number) => wrap(b - a);
const ease = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

type Phase = 'off' | 'falling' | 'night' | 'dawn' | 'release';

export class ParkNight {
  private phase: Phase = 'off';
  private t = 0;
  private from = 0;
  private held = nightRules.hour;
  private shown: number | null = null;
  private started = false;
  /** How fair the weather is pulled, 0–1, after the danger. */
  fair = 0;

  /** Holding the hour over the clock's own. */
  get active() {
    return this.phase !== 'off';
  }

  /** Forgets what it has seen, on joining a game: its night is then there at once. */
  reset() {
    this.phase = 'off';
    this.shown = null;
    this.started = false;
    this.fair = 0;
  }

  /** The hour to show, `dt` seconds on, with the clock at `base` and the story at `stage`. */
  update(dt: number, base: number, stage: string): number {
    const r = nightRules;
    const dark = nightStages.has(stage);
    const deep = (h: number) => h >= r.deep.from || h <= r.deep.to;
    if (dark && this.phase !== 'falling' && this.phase !== 'night') {
      const now = this.shown ?? base;
      this.held = deep(now) ? now : r.hour;
      // Joining partway, it's night already.
      this.go(this.started && this.held !== now ? 'falling' : 'night', now);
      this.fair = 0;
    } else if (!dark && (this.phase === 'falling' || this.phase === 'night')) {
      // Over: dawn if it's finished and the clock has a morning to come up to.
      const morning = base > r.sunUp && forward(r.firstLight, base) < 15;
      this.go(stage === 'done' && morning ? 'dawn' : 'release', this.shown ?? base);
    }
    this.started = true;
    this.t += dt;
    let hour = base;
    if (this.phase === 'falling') {
      hour = wrap(this.from + forward(this.from, this.held) * ease(this.t / r.fall));
      if (this.t >= r.fall) this.phase = 'night';
    }
    if (this.phase === 'night') hour = this.held;
    if (this.phase === 'release') {
      hour = wrap(this.from + forward(this.from, base) * ease(this.t / r.back));
      if (this.t >= r.back) [this.phase, hour] = ['off', base];
    }
    if (this.phase === 'dawn') {
      this.fair = 1;
      const up = this.t - r.wheel;
      if (up < 0) hour = wrap(this.from + forward(this.from, r.firstLight) * ease(this.t / r.wheel));
      else if (up < r.rise) hour = r.firstLight + (r.sunUp - r.firstLight) * (up / r.rise);
      else hour = r.sunUp + (base - r.sunUp) * ease((up - r.rise) / r.later);
      if (up >= r.rise + r.later) [this.phase, hour] = ['off', base];
    } else if (this.phase === 'off') this.fair = Math.max(0, this.fair - dt / r.fairFor);
    this.shown = hour;
    return hour;
  }

  private go(phase: Phase, from: number) {
    this.phase = phase;
    this.from = from;
    this.t = 0;
  }
}
