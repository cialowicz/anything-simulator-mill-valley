// The weather: clear, breezy, windy or stormy, changing every few game hours on a seeded
// schedule (or pinned by a setting), blending over 20 game minutes. It sets the wind that
// raises the waves, the rain, and how hazy the sky is. Winter (specs/48-seasons.md#winter-weather)
// has its own kinds, sunny, snowy and stormy (hail), on a schedule of its own, and the town's snow
// depth worked out from that schedule alone. Every season has a rare thunderstorm, rolling in,
// building and rolling away (specs/20-water.md#thunderstorms).
import { seasons, weatherLabels, type Season, type WeatherSetting } from '../net/town-clock';
import { Storm, stormRules } from './storm';
import { plowStormRules } from './plow-runs';
import { gustAt, sailingWind, squallAt } from './sailing-wind';
import { fogHours, fogRules } from './fog';
import { hash } from '../world/trees';

export type SummerKind = 'clear' | 'breezy' | 'windy' | 'stormy' | 'thunder';
export type AutumnKind = 'clear' | 'breezy' | 'windy' | 'showers' | 'stormy' | 'thunder';
export type WinterKind = 'sunny' | 'snowy' | 'stormy' | 'thunder';
export type WeatherKind = SummerKind | AutumnKind | WinterKind;
export type { WeatherSetting };
/** What falls from the sky. */
export type Falls = 'none' | 'rain' | 'snow' | 'hail';

/** Summer's kinds: today's weather, value for value. */
export const weatherKinds: Record<SummerKind, { wind: number; rain: number; haze: number }> = {
  clear: { wind: 2, rain: 0, haze: 0 },
  breezy: { wind: 6, rain: 0, haze: 0 },
  windy: { wind: 11, rain: 0, haze: 0.25 },
  stormy: { wind: 16, rain: 1, haze: 1 },
  thunder: { wind: 16, rain: 1, haze: 1 },
};

interface KindRules {
  wind: number;
  rain: number;
  snow: number;
  hail: number;
  haze: number;
  falls: Falls;
}

/** Winter's kinds: it snows or hails, and never rains. Its thunderstorm is thundersnow, with hail. */
export const winterKinds: Record<WinterKind, KindRules> = {
  sunny: { wind: 2, rain: 0, snow: 0, hail: 0, haze: 0, falls: 'none' },
  snowy: { wind: 4, rain: 0, snow: 1, hail: 0, haze: 0.6, falls: 'snow' },
  stormy: { wind: 16, rain: 0, snow: 0, hail: 1, haze: 0.8, falls: 'hail' },
  thunder: { wind: 16, rain: 0, snow: 0.8, hail: 0.5, haze: 0.9, falls: 'snow' },
};

/** Autumn's kinds: summer's four plus showers (specs/52-autumn.md#autumn-weather). */
export const autumnKinds: Record<AutumnKind, KindRules> = {
  clear: { wind: 2, rain: 0, snow: 0, hail: 0, haze: 0, falls: 'none' },
  breezy: { wind: 6, rain: 0, snow: 0, hail: 0, haze: 0, falls: 'none' },
  windy: { wind: 11, rain: 0, snow: 0, hail: 0, haze: 0.25, falls: 'none' },
  showers: { wind: 5, rain: 0.35, snow: 0, hail: 0, haze: 0.4, falls: 'rain' },
  stormy: { wind: 16, rain: 1, snow: 0, hail: 0, haze: 1, falls: 'rain' },
  thunder: { wind: 16, rain: 1, snow: 0, hail: 0, haze: 1, falls: 'rain' },
};

const summerRules = (k: SummerKind): KindRules => ({ ...weatherKinds[k], snow: 0, hail: 0, falls: weatherKinds[k].rain > 0 ? 'rain' : 'none' });
const kindRules = (k: WeatherKind, season: Season): KindRules =>
  season === 'winter' ? winterKinds[k as WinterKind] : season === 'autumn' ? autumnKinds[k as AutumnKind] : summerRules(k as SummerKind);

// Thunderstorms last in each list, taking a share of Stormy's odds: every other draw lands as it did.
const summerOdds: [SummerKind, number][] = [
  ['clear', 0.35],
  ['breezy', 0.3],
  ['windy', 0.2],
  ['stormy', 0.1],
  ['thunder', 0.05],
];
const autumnOdds: [AutumnKind, number][] = [
  ['clear', 0.3],
  ['breezy', 0.25],
  ['windy', 0.2],
  ['showers', 0.2],
  ['stormy', 0.03],
  ['thunder', 0.02],
];
const winterOdds: [WinterKind, number][] = [
  ['sunny', 0.45],
  ['snowy', 0.35],
  ['stormy', 0.17],
  ['thunder', 0.03],
];
/** The Weather setting's pinned choices as each season's kinds. Foggy is fair weather with fog lying in it. */
const summerPinned: Record<Exclude<WeatherSetting, 'changing'>, SummerKind> = { clear: 'clear', foggy: 'clear', windy: 'windy', stormy: 'stormy', thunder: 'thunder' };
const winterPinned: Record<Exclude<WeatherSetting, 'changing'>, WinterKind> = { clear: 'sunny', foggy: 'sunny', windy: 'snowy', stormy: 'stormy', thunder: 'thunder' };
const autumnPinned: Record<Exclude<WeatherSetting, 'changing'>, AutumnKind> = { clear: 'clear', foggy: 'clear', windy: 'showers', stormy: 'stormy', thunder: 'thunder' };

/**
 * How a thunderstorm comes and goes (specs/20-water.md#thunderstorms), in game hours and shares of
 * its time: over the `lead` hour before it the lightning grows from nothing to `before` (far off),
 * the sky darkening `haze` of the way to the storm's and the wind `wind` of the way, though nothing
 * falls yet; over the first `build` of its time it grows to full; over the last `fade`, it rolls
 * away. Pinned, its lightning rolls in over `rollIn` real seconds.
 */
export const thunderRules = { lead: 1, before: 0.45, build: 0.4, fade: 0.25, haze: 0.7, wind: 0.5, rollIn: 60 };

export { weatherLabels };

/** The town's snow (specs/48-seasons.md#how-deep-it-is): cm at a snow share of 1. */
export const snowRules = {
  start: 45,
  /** cm per game hour while snowing, and in a hailstorm. */
  snowing: 8,
  hailing: 1,
  /** cm per daylight hour in sunny weather. */
  melting: 1.5,
  min: 25,
  max: 90,
  /** Game hours worked out back from now, and the step (h). */
  window: 48,
  step: 0.05,
  /** The hour of the day at game hour 0 (the clock's start), and winter's daylight. */
  startHour: 14,
  sunrise: 7 + 20 / 60,
  sunset: 16 + 55 / 60,
};

/** Game hours to blend from one kind to the next. */
const blend = 1 / 3;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

type Slot = { kind: WeatherKind; start: number; end: number };

/** The kinds calm and dry enough for fog to lie in (specs/12-day-and-night.md#when-it-comes). */
export const fairKinds: readonly WeatherKind[] = ['clear', 'sunny', 'breezy'];

/** A season's seeded schedule: kinds and the hour each one starts. */
class Schedule {
  readonly plan: Slot[] = [];
  private seed: number;

  constructor(
    seed: number,
    private readonly odds: [WeatherKind, number][],
    /** Summer never picks the same kind twice running; winter's odds are its shares of the time. */
    private readonly repeats: boolean,
  ) {
    this.seed = seed >>> 0 || 1;
    this.plan.push({ kind: this.pick(null), start: 0, end: 2 + this.random() * 3 });
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private pick(not: WeatherKind | null): WeatherKind {
    const options = this.repeats ? this.odds : this.odds.filter(([k]) => k !== not);
    const total = options.reduce((s, [, w]) => s + w, 0);
    let r = this.random() * total;
    for (const [k, w] of options) if ((r -= w) <= 0) return k;
    return options[options.length - 1][0];
  }

  /**
   * The slot at `hours`, the one before it and the one after. Extends the schedule as far as needed
   * (each kind lasts 2–5 hours), always one slot past `hours`: drawn in the same order, so it's the
   * same schedule however far ahead it has looked.
   */
  at(hours: number) {
    for (let last = this.plan[this.plan.length - 1]; hours >= last.start; last = this.plan[this.plan.length - 1])
      this.plan.push({ kind: this.pick(last.kind), start: last.end, end: last.end + 2 + this.random() * 3 });
    // Mostly asked about now, near the end.
    let i = this.plan.length - 1;
    while (i > 0 && this.plan[i].start > hours) i--;
    return { i, now: this.plan[i], before: this.plan[Math.max(0, i - 1)], after: this.plan[i + 1] };
  }
}

/** Blended values of the weather at a moment. */
interface Blend {
  kind: WeatherKind;
  wind: number;
  rain: number;
  snow: number;
  hail: number;
  haze: number;
  /** How fierce a thunderstorm's lightning, 0–1. */
  thunder: number;
}

/** How near overhead (m) a roof keeps the rain, snow and hail off round the camera (specs/20-water.md#weather). */
export const shelterRules = { reach: 30 };

/** Whether an underside at `ceiling` (Infinity for none) roofs over an eye at `y`: nothing falls round it then. */
export const sheltered = (ceiling: number, y: number) => ceiling - y <= shelterRules.reach;

export class Weather {
  setting: WeatherSetting = 'changing';
  /** Which season's weather this is. */
  season: Season = 'summer';
  kind: WeatherKind;
  wind = 2;
  rain = 0;
  /** How hard it snows and hails, 0–1 (winter only). */
  snow = 0;
  hail = 0;
  haze = 0;
  /**
   * Whether there's fog about, 0–1, and its top (m up): how thick it lies also goes by the hour
   * (`fogHours()`; specs/12-day-and-night.md#fog). The stories' own weather clears it.
   */
  fog = 0;
  fogHeight = 0;
  /** Where the wind blows toward, radians from +x (east) toward +z. */
  direction = 0;
  /** The island story's storm over the whole map, 0–1, over whatever the weather is (specs/45-mesozoic-mountain.md#the-storm). */
  storm = 0;
  /**
   * How fierce a thunderstorm's lightning is now, 0–1 (specs/20-water.md#thunderstorms): from the
   * game hours and the schedule alone, so every device agrees. None while the island story's storm,
   * the fair morning after it or a plow run's snowstorm holds it off.
   */
  thunder = 0;
  /**
   * The thunderstorm's lightning and thunder (the island storm's, with strikes of its own), stepped by
   * the game toward `thunder` on the shared clock.
   */
  readonly lightning = new Storm({ key: 'weather', rollIn: thunderRules.rollIn });
  /** A fair morning after the island story, 0–1, pulling the weather toward clear. */
  fair = 0;
  /**
   * Fire Season's own weather, for this player (specs/63-fire-season.md#the-story), not in winter:
   * how far it's held breezy and dry, and how far it breaks at the end, into summer's fog or
   * autumn's rain, each 0–1.
   */
  dry = 0;
  breaking = 0;
  /** The snowstorm Hal's plow runs are in, 0–1 (specs/48-seasons.md#the-snowplow): winter only, this player's own. */
  plowStorm = 0;
  /**
   * Aboard a sailboat, how far its livelier weather has come in, 0–1
   * (specs/40-watercraft.md#sailing-weather): this player's own, like a plow run's storm.
   */
  sailing = 0;
  /** How far in a squall is over the sailor, 0–1, and whether a gust is blowing. */
  squall = 0;
  gusting = false;
  /** Diablo wind gust intensity, 0–1 (autumn Windy and Stormy days only; specs/52-autumn.md). */
  /** The shared gust clock now, −1 (a lull) to 1 (a gust): the rain sweeps through in waves with it (specs/20-water.md#weather). */
  gust = 0;
  diabloGust = 0;
  /** The wind a sailor feels, gusts and shifts and all, m/s along x and z, and whether a gust or squall is blowing. */
  private feltWind = { x: 2, z: 0, gusting: false, squall: 0 };
  private schedules: Record<Season, Schedule>;
  private readonly seed: number;
  /** The last town snow worked out, by the hours and setting it was for. */
  private snowCache = { hours: NaN, key: '', depth: 0 };

  constructor(seed: number) {
    this.seed = seed;
    this.schedules = {
      summer: new Schedule(seed, summerOdds, false),
      // Its own seed and repeats = true, so summer's and winter's schedules draw exactly as before.
      autumn: new Schedule((seed ^ 0xfa11) * 6271, autumnOdds, true),
      // Its own seed, so summer's schedule draws exactly as it always has.
      winter: new Schedule((seed ^ 0x5eed) * 7919, winterOdds, true),
    };
    this.kind = this.schedules.summer.plan[0].kind;
    const k = kindRules(this.kind, 'summer');
    this.wind = k.wind;
    this.rain = k.rain;
    this.haze = k.haze;
  }

  /** What falls from the sky now. */
  get falls(): Falls {
    const most = Math.max(this.rain, this.snow, this.hail);
    if (most < 0.05) return 'none';
    return most === this.hail ? 'hail' : most === this.snow ? 'snow' : 'rain';
  }

  /** Sets the weather for `hours` of game time since the start, and the story's storm over it. */
  update(hours: number) {
    this.direction = 0.5 * Math.sin(hours * 0.13 + 1.7);
    const b = this.blendAt(hours);
    this.kind = b.kind;
    this.wind = b.wind;
    this.rain = b.rain;
    this.snow = b.snow;
    this.hail = b.hail;
    this.haze = b.haze;
    this.thunder = b.thunder;
    this.fog = this.foggy(hours) * (1 - this.fair) * (1 - this.storm) * (this.season === 'winter' ? 1 - this.plowStorm : 1);
    this.fogHeight = this.fogTop(hours);
    const winter = this.season === 'winter';
    const f = this.fair;
    if (f > 0) {
      const clear = kindRules(winter ? 'sunny' : 'clear', this.season);
      this.wind += (clear.wind - this.wind) * f;
      this.rain += (clear.rain - this.rain) * f;
      this.snow += (clear.snow - this.snow) * f;
      this.hail += (clear.hail - this.hail) * f;
      this.haze += (clear.haze - this.haze) * f;
      if (f > 0.5) this.kind = winter ? 'sunny' : 'clear';
    }
    const d = winter ? 0 : this.dry;
    if (d > 0) {
      const fire = kindRules('breezy', this.season);
      this.wind += (fire.wind - this.wind) * d;
      this.rain += (fire.rain - this.rain) * d;
      this.haze += (fire.haze - this.haze) * d;
      this.thunder *= 1 - d;
      this.fog *= 1 - d;
      if (d > 0.5) this.kind = 'breezy';
    }
    const breaks = winter ? 0 : this.breaking;
    if (breaks > 0 && this.season === 'summer') {
      this.fog = Math.max(this.fog, breaks);
      const { top } = fogRules.seasons.summer;
      this.fogHeight = (top[0] + top[1]) / 2;
    } else if (breaks > 0) {
      this.rain = Math.max(this.rain, 0.5 * breaks);
      this.haze = Math.max(this.haze, 0.5 * breaks);
      if (breaks > 0.5) this.kind = 'showers';
    }
    // Only one storm's lightning at a time: the island story's, a plow run's snow and the fair morning come first.
    this.thunder *= Math.max(0, 1 - f) * Math.max(0, 1 - 4 * this.storm) * (winter ? Math.max(0, 1 - this.plowStorm) : 1);
    const p = winter ? this.plowStorm : 0;
    if (p > 0) {
      const r = plowStormRules;
      this.snow += (r.snow - this.snow) * p;
      this.hail -= this.hail * p;
      this.wind += (r.wind - this.wind) * p;
      this.haze += (r.haze - this.haze) * p;
      if (p > 0.5) this.kind = 'snowy';
    }
    const s = this.storm;
    if (s > 0) {
      this.wind += (Math.max(stormRules.wind, this.wind) - this.wind) * s;
      // The sky darkens before the rain comes; in winter it hails instead.
      const falling = Math.max(0, (s - stormRules.dry) / (1 - stormRules.dry));
      if (winter) this.hail += (1 - this.hail) * falling;
      else this.rain += (1 - this.rain) * falling;
      this.haze += (1 - this.haze) * s;
      if (s > 0.5) this.kind = 'stormy';
    }
    // Sailing: a breeze and squalls build the waves; gusts and shifts are only felt. A game hour
    // is a real minute, so the clock in seconds is its hours times 60.
    const sec = hours * 60;
    this.gust = gustAt(sec);
    const felt = sailingWind({ wind: this.wind, direction: this.direction }, sec, this.sailing);
    this.wind = felt.steady;
    this.squall = felt.squall;
    // Diablo wind gusts on Windy and Stormy autumn days (specs/52-autumn.md#autumn-weather).
    const diabloBase = this.season === 'autumn' && (this.kind === 'windy' || this.kind === 'stormy') ? Math.max(0, Math.min(1, (this.wind - 8) / 4)) : 0;
    if (diabloBase > 0) {
      const pulse = Math.max(0, gustAt(sec) - 0.15) / 0.85;
      this.diabloGust = diabloBase * Math.min(1, pulse * 0.85 + squallAt(sec) * 0.5);
    } else {
      this.diabloGust = 0;
    }
    const feltSpeed = this.diabloGust > 0 ? Math.min(22, felt.wind * (1 + 0.35 * this.diabloGust)) : felt.wind;
    this.gusting = felt.gusting || this.diabloGust > 0.35;
    this.feltWind = { x: Math.cos(felt.direction) * feltSpeed, z: Math.sin(felt.direction) * feltSpeed, gusting: this.gusting, squall: felt.squall };
  }

  /** The wind as it blows over a sailor (or anything else), m/s along x and z: the weather's, livelier while sailing; and whether a gust or squall blows. */
  felt() {
    return this.feltWind;
  }

  /** The kind the Weather setting pins in this season, or null while it changes. */
  private pinned(): WeatherKind | null {
    if (this.setting === 'changing') return null;
    return { summer: summerPinned, autumn: autumnPinned, winter: winterPinned }[this.season][this.setting];
  }

  /** The kind that takes up most of game hours `from` to `to`, the earlier on a tie: what the forecast shows (specs/20-water.md#the-forecast). */
  mostly(from: number, to: number): WeatherKind {
    const pinned = this.pinned();
    if (pinned) return pinned;
    const schedule = this.schedules[this.season];
    const share = new Map<WeatherKind, number>();
    for (let t = from; t < to; ) {
      const { now } = schedule.at(t);
      const end = Math.min(now.end, to);
      share.set(now.kind, (share.get(now.kind) ?? 0) + end - t);
      t = end;
    }
    let most = schedule.at(from).now.kind;
    for (const [kind, hours] of share) if (hours > share.get(most)!) most = kind;
    return most;
  }

  /** A bank of weather's fog: whether it has any, and how high its top is (specs/12-day-and-night.md#when-it-comes). */
  private bank(slot: number) {
    const { odds, top } = fogRules.seasons[this.season];
    const n = Math.floor(slot / fogRules.bank),
      key = this.seed * 3 + seasons.indexOf(this.season);
    return { foggy: hash(n, key, 41) < odds, top: top[0] + (top[1] - top[0]) * hash(n, key, 42) };
  }

  /** How thick a foggy stretch's fog is at an hour of the day, 0–1: the season's, or thick at any hour with Foggy pinned. */
  fogHours(hour: number) {
    if (this.setting === 'foggy' || (this.breaking > 0 && this.season === 'summer')) return 1;
    return fogHours(hour, this.season);
  }

  /** Whether the schedule has fog at `hours`, 0–1, easing in and out as the weather changes: always with Foggy pinned, never with other weather pinned. */
  foggy(hours: number) {
    if (this.setting !== 'changing') return this.setting === 'foggy' ? 1 : 0;
    const { i, now, before } = this.schedules[this.season].at(hours);
    const has = (slot: Slot, n: number) => (fairKinds.includes(slot.kind) && this.bank(n).foggy ? 1 : 0);
    const b = has(now, i);
    const a = i === 0 ? b : has(before, i - 1);
    return a + (b - a) * smooth((hours - now.start) / blend);
  }

  /** How high the top of the fog at `hours` is, m: a fog clearing keeps its own top till it's gone. */
  fogTop(hours: number) {
    if (this.setting === 'foggy') {
      const [low, high] = fogRules.seasons[this.season].top;
      return (low + high) / 2;
    }
    const { i, now, before } = this.schedules[this.season].at(hours);
    const has = (slot: Slot, n: number) => fairKinds.includes(slot.kind) && this.bank(n).foggy;
    const b = this.bank(i).top;
    if (i === 0 || !has(before, i - 1)) return b;
    const a = this.bank(i - 1).top,
      t = smooth((hours - now.start) / blend);
    return has(now, i) ? a + (b - a) * t : t < 1 ? a : b;
  }

  /** The weather the schedule (or the setting) gives at `hours`, in this season. */
  private blendAt(hours: number): Blend {
    const season = this.season;
    const pinned = this.pinned();
    if (pinned) return { kind: pinned, ...kindRules(pinned, season), thunder: pinned === 'thunder' ? 1 : 0 };
    const { i, now, before, after } = this.schedules[season].at(hours);
    const r = thunderRules;
    const t = i === 0 ? 1 : smooth((hours - now.start) / blend);
    // Before a thunderstorm the sky darkens and the wind rises over its lead hour; it starts from there.
    const darkened = (k: KindRules, by: number): KindRules => {
      const storm = kindRules('thunder', season);
      return { ...k, haze: k.haze + (storm.haze - k.haze) * r.haze * by, wind: k.wind + (storm.wind - k.wind) * r.wind * by };
    };
    const leadIn = now.kind !== 'thunder' && after.kind === 'thunder' ? smooth(1 - (after.start - hours) / r.lead) : 0;
    const startsStorm = now.kind === 'thunder' && before.kind !== 'thunder' && i > 0;
    const a = startsStorm ? darkened(kindRules(before.kind, season), 1) : kindRules(before.kind, season),
      b = leadIn > 0 ? darkened(kindRules(now.kind, season), leadIn) : kindRules(now.kind, season);
    const mix = (x: number, y: number) => x + (y - x) * t;
    // How fierce its lightning: rolling in, building, at its height, rolling away.
    let thunder = r.before * leadIn;
    if (now.kind === 'thunder') {
      const length = now.end - now.start;
      const up = before.kind === 'thunder' && i > 0 ? 1 : r.before + (1 - r.before) * smooth((hours - now.start) / (r.build * length));
      const down = after.kind === 'thunder' ? 1 : smooth((now.end - hours) / (r.fade * length));
      thunder = Math.min(up, down);
    }
    return { kind: now.kind, wind: mix(a.wind, b.wind), rain: mix(a.rain, b.rain), snow: mix(a.snow, b.snow), hail: mix(a.hail, b.hail), haze: mix(a.haze, b.haze), thunder };
  }

  /** Game hours since snow or hail last fell harder than 0.1 at `hours`, up to `limit` (cached to a hundredth of an hour). */
  sinceSnow(hours: number, limit = 48) {
    const key = `${Math.floor(hours * 100)}:${this.setting}`;
    if (this.sinceCache.key === key) return this.sinceCache.value;
    let value = limit;
    for (let back = 0; back <= limit; back += 0.05) {
      const t = hours - back;
      if (t < 0) break;
      const b = this.blendAt(t);
      if (b.snow + b.hail > 0.1) {
        value = back;
        break;
      }
    }
    this.sinceCache = { key, value };
    return value;
  }
  private sinceCache = { key: '', value: 0 };

  /** Snow fallen (cm at share 1) from game hour `from` to `to`: what refills a plowed road. */
  snowfall(from: number, to: number) {
    if (this.season !== 'winter' || to <= from) return 0;
    let cm = 0;
    const step = 0.1;
    for (let t = from; t < to; t += step) {
      const b = this.blendAt(Math.min(t + step / 2, to));
      cm += (snowRules.snowing * b.snow + snowRules.hailing * b.hail) * Math.min(step, to - t);
    }
    return cm;
  }

  /**
   * The town's snow at `hours`, cm at a snow share of 1 (specs/48-seasons.md#how-deep-it-is):
   * worked out over the last 48 game hours from 45 cm, so every device agrees with nothing saved
   * or sent. None in summer. The island story's storm doesn't count, being only this player's.
   */
  snowDepth(hours: number): number {
    if (this.season !== 'winter') return 0;
    const key = this.setting;
    const c = this.snowCache;
    if (c.hours === hours && c.key === key) return c.depth;
    const r = snowRules;
    const from = Math.max(0, hours - r.window);
    const steps = Math.ceil((hours - from) / r.step);
    const dt = steps ? (hours - from) / steps : 0;
    let depth = r.start;
    for (let n = 0; n < steps; n++) {
      const t = from + (n + 0.5) * dt;
      const w = this.blendAt(t);
      const hour = (((r.startHour + t) % 24) + 24) % 24;
      const sunny = hour > r.sunrise && hour < r.sunset ? Math.max(0, 1 - w.snow - w.hail) : 0;
      depth += (r.snowing * w.snow + r.hailing * w.hail - r.melting * sunny) * dt;
      depth = Math.max(r.min, Math.min(r.max, depth));
    }
    this.snowCache = { hours, key, depth };
    return depth;
  }
}
