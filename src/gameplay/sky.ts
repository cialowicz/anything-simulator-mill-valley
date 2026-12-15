// The time of day: the game clock, the sun's path, sky and light colors, and when the town's
// lights come on. (The fog that lies on it some mornings is fog.ts's.)
import { V3, clamp, degrees } from '../physics/math';
import { hash } from '../world/trees';
import { clockRules, pinnedHour, type Season, type TimeSetting } from '../net/town-clock';
import { dayOf, seasonRules, type DayRules } from './seasons';

export type Rgb = [number, number, number];

export interface Sky {
  hour: number;
  /** Radians above the horizon (negative at night). */
  sunElevation: number;
  /** Unit vector from the ground toward the sun. */
  sunDirection: V3;
  sunColor: Rgb;
  sunIntensity: number;
  /** Dim blue light from the opposite side at night. */
  moonIntensity: number;
  ambient: Rgb;
  /** Horizon, fog and clear color. */
  horizon: Rgb;
  /** Multiplies the daytime sky dome gradient. */
  skyTint: Rgb;
  /** Star visibility, 0–1. */
  stars: number;
  lightsOn: boolean;
  /** 0–1 how lit the night lights look (fades in around dusk). */
  glow: number;
  /** 0 in full night, 1 in full daylight; between only at dusk and dawn. */
  daylight: number;
  /** How thick a big fire's smoke lies over it, 0–1 (`smokySky`). */
  smoke?: number;
}

// The sun's day comes from the season (summer: up 6 am to 8 pm, 60° at its height), and every
// change of light happens while it's within `twilight` degrees of the horizon, about half an
// hour each side. A summer day has about 13 hours of full daylight, an hour each of dusk and
// dawn, and 9 hours of night.
const twilight = 6;
const summer = dayOf('summer');
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const times = (a: Rgb, b: Rgb): Rgb => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

/** Elevation in radians and azimuth clockwise from north, in radians. */
function sunPosition(hour: number, { sunrise, sunset, peak }: DayRules) {
  const h = ((hour % 24) + 24) % 24;
  const day = sunset - sunrise;
  if (h >= sunrise && h <= sunset) {
    const t = (h - sunrise) / day;
    return { elevation: peak * Math.sin(Math.PI * t), azimuth: Math.PI / 2 + Math.PI * t };
  }
  // Below the horizon: down to 40° at 1 am, swinging round through the north.
  const night = 24 - day;
  const t = ((h - sunset + 24) % 24) / night;
  return { elevation: -40 * degrees * Math.sin(Math.PI * t), azimuth: (3 * Math.PI) / 2 + Math.PI * t };
}

const dayHorizon: Rgb = [0.83, 0.9, 0.92];

/** The sky at `hour` on a season's day (summer's unless given). */
export function skyAt(hour: number, season: DayRules = summer): Sky {
  const { elevation, azimuth } = sunPosition(hour, season);
  const e = elevation / degrees;
  const sunDirection = new V3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation));
  // 0 at night, 1 in full day; "golden" peaks with the sun just above the horizon.
  const day = smooth(-twilight, twilight, e);
  const golden = clamp(1 - Math.abs(e - 2) / 10, 0, 1);
  let sunColor = mix([1, 0.96, 0.88], [1, 0.56, 0.3], Math.max(golden, 1 - smooth(2, 18, e)));
  const sunIntensity = 1.6 * smooth(-1.5, twilight, e);
  const moonIntensity = 0.35 * (1 - smooth(-twilight, 0, e));
  const skyTint = mix(mix([0.1, 0.13, 0.28], [1.08, 0.8, 0.7], smooth(-twilight, -1, e)), [1, 1, 1], smooth(1, twilight, e));
  const horizon = times(dayHorizon, skyTint);
  // Cool open shade against the warm sun. Keep some skylight in the greens
  // at night so an unlit verge and the road still separate.
  let ambient = mix([0.19, 0.235, 0.335], mix([0.555, 0.53, 0.63], [0.55, 0.6, 0.69], smooth(4, 16, e)), day);
  // Crisp Indian-summer warm late-afternoon light (driven by seasonRules; 0 in summer and winter).
  const rules = season === seasonRules.autumn.day ? seasonRules.autumn : season === seasonRules.winter.day ? seasonRules.winter : seasonRules.summer;
  if (rules.warmth > 0) {
    const h = ((hour % 24) + 24) % 24;
    const afternoon = rules.warmth * smooth(13, 15.5, h) * smooth(-2, 4, e);
    if (afternoon > 0) {
      sunColor = mix(sunColor, [1, 0.76, 0.48], afternoon * 0.32);
      ambient = mix(ambient, [0.67, 0.56, 0.43], afternoon * 0.26);
    }
  }
  const stars = 1 - smooth(-twilight, -1, e);
  const lightsOn = e < 4;
  const glow = 1 - smooth(-2, 4, e);
  return {
    hour,
    sunElevation: elevation,
    sunDirection,
    sunColor,
    sunIntensity,
    moonIntensity,
    ambient,
    horizon,
    skyTint,
    stars,
    lightsOn,
    glow: lightsOn ? Math.max(0.35, glow) : 0,
    daylight: day,
  };
}

/**
 * The sky as night vision goggles show it (specs/16-character.md#night-vision): the ambient
 * light, the sky dome and the horizon and fog raised enough to see by. Only as it gets dark,
 * fading out through dusk and dawn; never darker.
 */
export function nightVisionSky(sky: Sky): Sky {
  const dark = 1 - sky.daylight;
  const floor = (c: Rgb, low: Rgb): Rgb => [Math.max(c[0], low[0] * dark), Math.max(c[1], low[1] * dark), Math.max(c[2], low[2] * dark)];
  return {
    ...sky,
    ambient: floor(sky.ambient, [0.95, 0.95, 0.95]),
    horizon: floor(sky.horizon, [0.36, 0.4, 0.44]),
    skyTint: floor(sky.skyTint, [0.45, 0.5, 0.55]),
  };
}

/**
 * How much the goggles brighten the picture, from 0 daylight (night) to 1 (full day). Made for
 * the dark, they're far too bright by day.
 */
export const nightVisionBrightness = (daylight: number) => 1.1 + 1.5 * daylight;

/** Game time: 2 pm at the start, one game hour per real minute, or pinned by a setting. */
export class GameClock {
  private time: number = clockRules.startHour;
  private mode: TimeSetting = 'cycle';
  private when: Season = 'summer';
  /** An hour shown over the clock's own, which runs on beneath (Mesozoic Mountain's night). */
  override: number | null = null;

  get hour() {
    return this.override ?? this.time;
  }
  /** The clock's own hour, whatever is shown. */
  get base() {
    return this.time;
  }
  /** Moves a cycling clock on to `hour`, at the island story's dawn. */
  morning(hour: number) {
    if (this.mode === 'cycle') this.time = hour;
  }
  get setting() {
    return this.mode;
  }
  set setting(value: TimeSetting) {
    this.mode = value;
    if (value !== 'cycle') this.time = pinnedHour(value, this.when);
  }
  /** The season, whose day sets where a pinned Sunset holds the clock. */
  get season() {
    return this.when;
  }
  set season(value: Season) {
    this.when = value;
    if (this.mode !== 'cycle') this.time = pinnedHour(this.mode, value);
  }
  step(dt: number) {
    if (this.mode === 'cycle') this.time = (this.time + dt / clockRules.secondsPerHour) % 24;
  }
  /** Takes the hour and setting from the shared town clock. */
  follow(hour: number, setting: TimeSetting) {
    this.mode = setting;
    this.time = hour;
  }
}

/**
 * An hour held for a while by a job, then let go of without a jump (specs/63-fire-season.md#the-story):
 * a cycling clock of your own goes on from it; one that's pinned or shared eases back.
 */
export class HeldHour {
  /** Seconds to ease back over. */
  static readonly back = 20;
  private last: number | null = null;
  private t = 0;

  /** The hour to show over the clock's own, null for none; `held` is what's asked for now, `mine` whether the clock's yours to move. */
  update(dt: number, held: number | null, clock: GameClock, mine: boolean): number | null {
    if (held !== null) {
      this.t = 0;
      return (this.last = held);
    }
    if (this.last === null) return null;
    if (mine && clock.setting === 'cycle') {
      clock.morning(this.last);
      this.last = null;
      return null;
    }
    this.t += dt;
    if (this.t >= HeldHour.back) {
      this.last = null;
      return null;
    }
    const k = this.t / HeldHour.back;
    const way = ((((clock.base - this.last) % 24) + 36) % 24) - 12;
    return (((this.last + way * k * k * (3 - 2 * k)) % 24) + 24) % 24;
  }
}

export function clockText(hour: number) {
  const total = Math.round((((hour % 24) + 24) % 24) * 60) % (24 * 60);
  const h = Math.floor(total / 60),
    m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Whether a building's window is lit at night: about 60%, the same ones every night. */
export function litWindow(building: number, window: number) {
  return hash(building, window, 77) < 0.6;
}
