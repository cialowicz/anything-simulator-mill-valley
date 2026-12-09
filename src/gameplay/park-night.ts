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
  /**
   * The storm's mist, whatever the graphics setting (specs/45-mesozoic-mountain.md#night-and-dawn):
   * where the fog ends (m) as the storm grows fiercer, `ends` [fierceness, m], from the clear
   * view at none, closing in evenly between; it starts this share of the way to its end. Above
   * the ground it thins out between these heights, m; and at night it's a moonlit gray, this
   * much over the dark.
   */
  mist: {
    ends: [
      [0.15, 2000],
      [0.45, 450],
      [0.85, 80],
      [1, 70],
    ] as [number, number][],
    start: 0.06,
    above: [250, 450] as [number, number],
    color: [0.2, 0.22, 0.26] as [number, number, number],
    tint: 0.65,
  },
};

/**
 * Fog start and end with the story's mist for the storm at `strength` (0–1) over `clear`: it comes
 * and goes with the storm, and thins out high above the ground (`altitude`, m).
 */
export function stormMist(strength: number, altitude: number, clear: { start: number; end: number }) {
  const { ends, start, above } = nightRules.mist;
  const t = Math.max(0, Math.min(1, (altitude - above[0]) / (above[1] - above[0])));
  const k = Math.max(0, Math.min(1, strength)) * (1 - t * t * (3 - 2 * t));
  if (k <= 0) return { ...clear };
  // Under the first step it comes in from the clear view; past it, it closes in by even ratios, the
  // same distance whatever the graphics setting's own haze.
  const [first, far] = ends[0];
  let end: number;
  if (k <= first) end = clear.end + (far - clear.end) * (k / first);
  else {
    const i = ends.findIndex(([s]) => s >= k);
    const [s0, e0] = ends[i - 1],
      [s1, e1] = ends[i];
    end = e0 * Math.pow(e1 / e0, (k - s0) / (s1 - s0));
  }
  // Its near edge comes in with it.
  const near = Math.min(clear.start, end * start);
  return { start: clear.start + (near - clear.start) * Math.min(1, k / first), end };
}

/** The story's stages that are night. */
const nightStages = new Set(['tour', 'outage', 'crossing', 'generator', 'escape', 'roundup', 'radio', 'camp']);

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

  /** The hour to show, `dt` seconds on, with the clock at `base` and the island story at `stage`. */
  update(dt: number, base: number, stage: string): number {
    return this.hold(dt, base, nightStages.has(stage), stage === 'done');
  }

  /**
   * The hour to show, `dt` seconds on, with the clock at `base`: night while `dark`, and once it
   * isn't, dawn if the danger is `over`, or the clock straight back if not (the story left or
   * started over). The main story's second act holds its night this way too
   * (specs/49-the-tide-things.md#the-missions).
   */
  hold(dt: number, base: number, dark: boolean, over: boolean): number {
    const r = nightRules;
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
      this.go(over && morning ? 'dawn' : 'release', this.shown ?? base);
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

/** The fog's color with the story's mist at `strength` over a night (`daylight` 0) `color`: lit up gray, so shapes show dark in it. */
export function mistColor(strength: number, daylight: number, color: [number, number, number]): [number, number, number] {
  const k = Math.max(0, Math.min(1, strength)) * nightRules.mist.tint * (1 - Math.max(0, Math.min(1, daylight)));
  return color.map((c, i) => Math.max(c, c + (nightRules.mist.color[i] - c) * k)) as [number, number, number];
}
