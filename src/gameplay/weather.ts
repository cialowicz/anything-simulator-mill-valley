// The weather: clear, breezy, windy or stormy, changing every few game hours on a seeded
// schedule (or pinned by a setting), blending over 20 game minutes. It sets the wind that
// raises the waves, the rain, and how hazy the sky is.
import type { WeatherSetting } from '../net/town-clock';
import { stormRules } from './storm';

export type WeatherKind = 'clear' | 'breezy' | 'windy' | 'stormy';
export type { WeatherSetting };

export const weatherKinds: Record<WeatherKind, { wind: number; rain: number; haze: number }> = {
  clear: { wind: 2, rain: 0, haze: 0 },
  breezy: { wind: 6, rain: 0, haze: 0 },
  windy: { wind: 11, rain: 0, haze: 0.25 },
  stormy: { wind: 16, rain: 1, haze: 1 },
};
const weights: [WeatherKind, number][] = [
  ['clear', 0.35],
  ['breezy', 0.3],
  ['windy', 0.2],
  ['stormy', 0.15],
];
/** Game hours to blend from one kind to the next. */
const blend = 1 / 3;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export class Weather {
  setting: WeatherSetting = 'changing';
  kind: WeatherKind;
  wind = 2;
  rain = 0;
  haze = 0;
  /** Where the wind blows toward, radians from +x (east) toward +z. */
  direction = 0;
  /** The island story's storm over the whole map, 0–1, over whatever the weather is (specs/45-mesozoic-mountain.md#the-storm). */
  storm = 0;
  /** A fair morning after the island story, 0–1, pulling the weather toward clear. */
  fair = 0;
  /** The schedule: kinds and the hour each one starts. */
  private plan: { kind: WeatherKind; start: number; end: number }[] = [];
  private seed: number;

  constructor(seed: number) {
    this.seed = seed >>> 0 || 1;
    this.plan.push({ kind: this.pick(null), start: 0, end: 2 + this.random() * 3 });
    this.kind = this.plan[0].kind;
    const k = weatherKinds[this.kind];
    this.wind = k.wind;
    this.rain = k.rain;
    this.haze = k.haze;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private pick(not: WeatherKind | null): WeatherKind {
    const options = weights.filter(([k]) => k !== not);
    const total = options.reduce((s, [, w]) => s + w, 0);
    let r = this.random() * total;
    for (const [k, w] of options) if ((r -= w) <= 0) return k;
    return options[options.length - 1][0];
  }

  /** Sets the weather for `hours` of game time since the start, and the story's storm over it. */
  update(hours: number) {
    this.settle(hours);
    const f = this.fair;
    if (f > 0) {
      const clear = weatherKinds.clear;
      this.wind += (clear.wind - this.wind) * f;
      this.rain += (clear.rain - this.rain) * f;
      this.haze += (clear.haze - this.haze) * f;
      if (f > 0.5) this.kind = 'clear';
    }
    const s = this.storm;
    if (s <= 0) return;
    this.wind += (Math.max(stormRules.wind, this.wind) - this.wind) * s;
    // The sky darkens before the rain comes.
    this.rain += (1 - this.rain) * Math.max(0, (s - stormRules.dry) / (1 - stormRules.dry));
    this.haze += (1 - this.haze) * s;
    if (s > 0.5) this.kind = 'stormy';
  }

  private settle(hours: number) {
    this.direction = 0.5 * Math.sin(hours * 0.13 + 1.7);
    if (this.setting !== 'changing') {
      this.kind = this.setting;
      Object.assign(this, { ...weatherKinds[this.kind] });
      return;
    }
    // Extend the schedule as far as needed: each kind lasts 2–5 hours.
    for (let last = this.plan[this.plan.length - 1]; hours >= last.end; last = this.plan[this.plan.length - 1])
      this.plan.push({ kind: this.pick(last.kind), start: last.end, end: last.end + 2 + this.random() * 3 });
    let i = this.plan.length - 1;
    while (i > 0 && this.plan[i].start > hours) i--;
    const now = this.plan[i],
      before = this.plan[Math.max(0, i - 1)];
    this.kind = now.kind;
    const t = i === 0 ? 1 : smooth((hours - now.start) / blend);
    const a = weatherKinds[before.kind],
      b = weatherKinds[now.kind];
    this.wind = a.wind + (b.wind - a.wind) * t;
    this.rain = a.rain + (b.rain - a.rain) * t;
    this.haze = a.haze + (b.haze - a.haze) * t;
  }
}
