// Player settings: graphics level, traffic, mouse, flying mode and style, volume and time of day.
// Saved in local storage; URL options override graphics, traffic, time of day, weather and season
// for one visit.

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
// The time of day, weather and season settings are the town clock's, which the lobby shares too.
import { seasons, timeSettings, weatherSettings, type Season, type TimeSetting, type WeatherSetting } from './net/town-clock';
import { saveKeys } from './gameplay/saves';
export { seasons, timeSettings, weatherSettings, type Season, type TimeSetting, type WeatherSetting };

export interface Settings {
  quality: QualityLevel;
  traffic: boolean;
  /** Mouse sensitivity multiplier, 0.25–2.5. */
  mouse: number;
  /** How the vehicles you drive handle (specs/82-driving-model.md). */
  drivingModel: DrivingModel;
  /** How the airplanes fly, and the helicopters (specs/59-flight-controls.md#steps). */
  planeFlight: FlightMode;
  heliFlight: FlightMode;
  /** Pull the mouse back (down) to climb. */
  yoke: boolean;
  /** Master volume, 0–1. */
  volume: number;
  /** The car radio's, on top of it (specs/89-car-radio.md#sound). */
  radioVolume: number;
  time: TimeSetting;
  weather: WeatherSetting;
  /** Summer (the default) or winter (specs/48-seasons.md). */
  season: Season;
  /** Blood and gore when Mesozoic Mountain's predators bite (specs/45-mesozoic-mountain.md#being-attacked). */
  gore: boolean;
  /** A very small frame rate counter in the top right corner (specs/09-settings.md#other-settings). */
  fps: boolean;
}

export interface Graphics {
  /** Radius in meters where roads, buildings and creeks are built. */
  detail: number;
  /** Radius where buildings are drawn in full detail. */
  close: number;
  /** Structural details on the street-facing entrance of detailed buildings. */
  richFronts: boolean;
  /** Radius for trees. */
  trees: number;
  /** Radius of full-resolution (5 m) terrain. */
  fineTerrain: number;
  /** Shadow map size in pixels, or 0 for no shadows. */
  shadows: number;
  /** NPC cars in traffic. */
  cars: number;
  /** Where the haze hides everything on the ground, in meters (it reaches farther from the air). */
  haze: number;
  /** The most pixels drawn per screen point (a Retina screen has 2). */
  pixelRatio: number;
  /** How far the camera draws anything, in meters. */
  view: number;
  /** Where the haze hides everything from 600 m up. */
  airHaze: number;
  /** Whether the far view (specs/35-graphics.md#ultra-everything-in-view) draws the whole map past the radii. */
  far: boolean;
  /** Radius where trees get their fuller crowns (specs/23-parks-and-trees.md#close-trees), or 0 for none. */
  closeTrees: number;
  /** Whether grass stands up around you (specs/35-graphics.md#grass-tufts). */
  tufts: boolean;
}

export const graphics: Record<QualityLevel, Graphics> = {
  low: { richFronts: false, detail: 700, close: 250, trees: 350, fineTerrain: 200, shadows: 0, cars: 30, haze: 900, pixelRatio: 1.25, view: 9500, airHaze: 6400, far: false, closeTrees: 0, tufts: false },
  medium: { richFronts: false, detail: 1500, close: 450, trees: 800, fineTerrain: 350, shadows: 1024, cars: 50, haze: 2400, pixelRatio: 1.5, view: 9500, airHaze: 7900, far: false, closeTrees: 150, tufts: true },
  high: { richFronts: true, detail: 3600, close: 900, trees: 1900, fineTerrain: 650, shadows: 2048, cars: 70, haze: 3400, pixelRatio: 1.5, view: 9500, airHaze: 8900, far: false, closeTrees: 150, tufts: true },
  // High near you, built 1.5 times as far out, then the whole map out to the horizon (computers
  // only). Twice as far cost twice the graphics card's frame and 3.2 GB of its memory.
  ultra: { richFronts: true, detail: 5400, close: 1350, trees: 2850, fineTerrain: 975, shadows: 2048, cars: 70, haze: 16_000, pixelRatio: 1.5, view: 40_000, airHaze: 38_000, far: true, closeTrees: 150, tufts: true },
};

/** How far past the detail radius roads and buildings are kept before they're let go. */
export const detailMargin = 300;

export const qualityLevels: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

/**
 * How an aircraft flies (specs/59-flight-controls.md#steps), picked for airplanes and for
 * helicopters apart: Pro, the yoke or cyclic (the mouse, or on touch the stick and the throttle
 * lever); Arcade, the same with the turns coordinated and the trim automatic; or Mouse aim, where
 * an autopilot flies toward where you point.
 */
export type FlightMode = 'pro' | 'arcade' | 'aim';
export const flightModes: readonly FlightMode[] = ['pro', 'arcade', 'aim'];

/**
 * How the vehicles you drive handle (specs/82-driving-model.md#the-setting): Default, flick
 * handling on the four-wheelers; Realistic, physical handling with the driving aids; or the same
 * without them.
 */
export type DrivingModel = 'default' | 'realistic' | 'unassisted';
export const drivingModels: readonly DrivingModel[] = ['default', 'realistic', 'unassisted'];

export const defaultSettings: Readonly<Settings> = Object.freeze({
  quality: 'high',
  traffic: true,
  mouse: 1,
  drivingModel: 'default',
  planeFlight: 'arcade',
  heliFlight: 'arcade',
  yoke: true,
  volume: 0.7,
  radioVolume: 0.7,
  time: 'cycle',
  weather: 'changing',
  season: 'summer',
  gore: true,
  fps: false,
});

const key = saveKeys.settings.key;
/** Set once a graphics level is picked in Settings: until then a touch screen plays on Medium. */
const pickedKey = saveKeys.qualityPicked.key;

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const number = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
const choice = <T extends string>(v: unknown, options: readonly T[], fallback: T) =>
  options.includes(v as T) ? (v as T) : fallback;
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Accepts anything and returns valid settings, filling gaps with the defaults. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = defaultSettings;
  return {
    quality: choice(r.quality, qualityLevels, d.quality),
    traffic: flag(r.traffic, d.traffic),
    mouse: number(r.mouse, d.mouse, 0.25, 2.5),
    // Saved as Driving Aids before there was a model to pick: off carries over, and on was only the default.
    drivingModel: choice(r.drivingModel ?? (r.drivingAids === 'disabled' ? 'unassisted' : undefined), drivingModels, d.drivingModel),
    // Saved as one Flying setting, before airplanes and helicopters were apart: mouse aim
    // carries into both; Pro was the default then, not necessarily picked, so the rest start Arcade.
    planeFlight: choice(r.planeFlight ?? (r.flight === 'aim' ? 'aim' : undefined), flightModes, d.planeFlight),
    heliFlight: choice(r.heliFlight ?? (r.flight === 'aim' ? 'aim' : undefined), flightModes, d.heliFlight),
    yoke: flag(r.yoke, d.yoke),
    volume: number(r.volume, d.volume, 0, 1),
    radioVolume: number(r.radioVolume, d.radioVolume, 0, 1),
    time: choice(r.time, timeSettings, d.time),
    weather: choice(r.weather, weatherSettings, d.weather),
    season: choice(r.season, seasons, d.season),
    gore: flag(r.gore, d.gore),
    fps: flag(r.fps, d.fps),
  };
}

/**
 * Saved settings, with `?quality=` and `?traffic=off` from the URL on top (not saved). A touch
 * screen plays on Medium until a level is picked in Settings, since High can use more memory than
 * an iPad lets a tab have; once picked, any level is kept, Ultra included.
 */
export function loadSettings(storage: SettingsStorage | undefined, search: string, device: { touch: boolean } = { touch: false }): Settings {
  let saved: unknown = {};
  let picked = false;
  try {
    const text = storage?.getItem(key);
    if (text) saved = JSON.parse(text);
    picked = storage?.getItem(pickedKey) === '1';
  } catch {
    saved = {};
  }
  const settings = sanitize(saved);
  if (device.touch && !picked) settings.quality = 'medium';
  const params = new URLSearchParams(search);
  const quality = params.get('quality');
  if (qualityLevels.includes(quality as QualityLevel)) settings.quality = quality as QualityLevel;
  if (params.get('traffic') === 'off') settings.traffic = false;
  // ?flight= picks how both fly, ?heli= the helicopters alone.
  const flying = params.get('flight'),
    heli = params.get('heli');
  if (flightModes.includes(flying as FlightMode)) settings.planeFlight = settings.heliFlight = flying as FlightMode;
  if (flightModes.includes(heli as FlightMode)) settings.heliFlight = heli as FlightMode;
  // ?driving= picks the driving model.
  const driving = params.get('driving');
  if (drivingModels.includes(driving as DrivingModel)) settings.drivingModel = driving as DrivingModel;
  const time = params.get('time'),
    weather = params.get('weather'),
    season = params.get('season');
  if (timeSettings.includes(time as TimeSetting)) settings.time = time as TimeSetting;
  if (weatherSettings.includes(weather as WeatherSetting)) settings.weather = weather as WeatherSetting;
  if (seasons.includes(season as Season)) settings.season = season as Season;
  return settings;
}

/** Remembers that the graphics level was picked in Settings, so a touch screen keeps it. */
export function markQualityPicked(storage: SettingsStorage | undefined) {
  try {
    storage?.setItem(pickedKey, '1');
  } catch {
    // Storage blocked: the pick lasts for this visit only.
  }
}

/**
 * Whether the graphics level must be picked before playing (specs/09-settings.md#picking-a-level-first):
 * only on a first visit ever, with no level picked here, Play never pressed and nothing saved.
 * `?quality=` counts as a pick for the visit.
 */
export function needsQualityPick(storage: SettingsStorage | undefined, search: string) {
  if (qualityLevels.includes(new URLSearchParams(search).get('quality') as QualityLevel)) return false;
  try {
    return !storage || [pickedKey, saveKeys.welcomed.key, key].every((k) => storage.getItem(k) === null);
  } catch {
    return true;
  }
}

export function saveSettings(storage: SettingsStorage | undefined, settings: Settings) {
  try {
    storage?.setItem(key, JSON.stringify(sanitize(settings)));
  } catch {
    // Storage blocked: settings last for this visit only.
  }
}
