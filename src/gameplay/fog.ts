// Fog (specs/12-day-and-night.md#fog): the marine layer, autumn's canyon fog and winter's. When
// it comes (weather.ts marks the foggy stretches of its schedule, and it shows in the season's fog
// hours), and how it lies: a layer over the low ground with a top, which each line of sight is
// measured through. The shaders' measure is here beside the game's, so the tested one is the drawn one.
import type { Season } from '../net/town-clock';
import type { Rgb, Sky } from './sky';

export const fogRules: {
  seasons: Record<Season, { hours: [number, number][]; odds: number; top: [number, number] }>;
  bank: number;
  shown: number;
  least: number;
  density: number;
  curve: number;
  soft: number;
  thin: number;
  lamps: number;
  swell: number;
} = {
  seasons: {
    // How thick by the hour of the day; a bank of weather's odds of being foggy; and its top, m up.
    summer: { hours: [[1, 0], [3, 1], [8.5, 1], [10, 0]], odds: 0.3, top: [120, 210] },
    autumn: { hours: [[8.5, 1], [10, 0], [18.5, 0], [20, 1]], odds: 0.3, top: [90, 150] },
    winter: { hours: [[1, 0], [3, 1], [8.5, 1], [10, 0]], odds: 0.37, top: [80, 140] },
  },
  /** This many kinds of weather in a row share one draw of fog or none, so it lasts. */
  bank: 3,
  /** The forecast calls it fog from this thick, and shows it for at least this many hours of a picture's. */
  shown: 0.3,
  least: 0.5,
  /** How it hides things with distance: 1 − e^−(density × m)^curve, 98% at 250 m when thick. */
  density: 0.00936,
  curve: 1.6,
  /** It thins out to nothing over this far below its top, m. */
  soft: 40,
  /** How much of its height it keeps as it thins to nothing. */
  thin: 0.6,
  /** Lights are dimmed as if by this much of it. */
  lamps: 1 / 3,
  /** Seen from above, its top rolls this far up and down, m. */
  swell: 14,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How thick a foggy stretch's fog is at an hour of the day, 0–1. */
export function fogHours(hour: number, season: Season) {
  const { hours } = fogRules.seasons[season];
  const h = ((hour % 24) + 24) % 24;
  const first = hours[0],
    last = hours[hours.length - 1];
  if (h <= first[0]) return first[1];
  for (let i = 1; i < hours.length; i++) {
    const [h1, f1] = hours[i];
    if (h > h1) continue;
    const [h0, f0] = hours[i - 1];
    return f0 + ((f1 - f0) * (h - h0)) / (h1 - h0);
  }
  return last[1];
}

/** The fog as it lies: how it dims by the meter, its top (m), how far down it's thinner, and how far its top rolls. */
export interface FogLayer {
  density: number;
  top: number;
  soft: number;
}

/** The layer for a thickness, 0–1, of a fog whose top is at `top`: thinner, it sinks. */
export function fogLayer(thickness: number, top: number, out: FogLayer = { density: 0, top: 0, soft: 0 }): FogLayer {
  const t = clamp01(thickness);
  out.density = fogRules.density * t;
  out.top = top * (fogRules.thin + (1 - fogRules.thin) * t);
  out.soft = fogRules.soft;
  return out;
}

/** How much is hidden, 0–1, through a depth of fog (density × m). */
export const fogShare = (depth: number) => 1 - Math.exp(-Math.pow(Math.max(0, depth), fogRules.curve));

/** Meters of full fog straight up from height `y` to its top. */
export function fogColumn({ top, soft }: FogLayer, y: number) {
  const d = Math.max(0, top - y);
  return d < soft ? (d * d) / (2 * soft) : d - soft / 2;
}

type Spot = { x: number; y: number; z: number };

/** How much the fog hides something at `at` from `eye`, 0–1 (as the shaders do, but for the roll of its top). */
export function fogHidden(layer: FogLayer, eye: Spot, at: Spot) {
  if (layer.density <= 0) return 0;
  const dy = at.y - eye.y,
    far = Math.hypot(at.x - eye.x, dy, at.z - eye.z);
  const through = Math.abs(dy) < 0.5 ? clamp01((layer.top - (eye.y + at.y) / 2) / layer.soft) : Math.abs(fogColumn(layer, at.y) - fogColumn(layer, eye.y)) / Math.abs(dy);
  return fogShare(layer.density * far * through);
}

/** How far overhead closes in on the camera at height `y`: the share of the sky straight up that's hidden, 0–1. */
export const fogOverhead = (layer: FogLayer, y: number) => fogShare(layer.density * fogColumn(layer, y));

/** How far the camera at `y` is out of the top of it, 0 (in it) to 1 (above). */
export const fogAbove = (layer: FogLayer, y: number) => smooth(layer.top - layer.soft / 2, layer.top + layer.soft, y);

const dark: Rgb = [0.13, 0.15, 0.21],
  moonlit: Rgb = [0.25, 0.28, 0.38];
const inside: Rgb = [0.74, 0.77, 0.79],
  sea: Rgb = [0.91, 0.93, 0.95];

/**
 * The fog's color: gray from inside, pale from above (`above` 0–1) and warm there while the sun is
 * low, dark blue-gray at night and moonlit from above. Never darker than the sky it's under, for night vision.
 */
export function fogPaint(sky: Pick<Sky, 'daylight' | 'sunColor' | 'horizon'>, above: number, out: Rgb = [0, 0, 0]): Rgb {
  const warm = 0.12 + 0.14 * above;
  for (let i = 0; i < 3; i++) {
    const day = (inside[i] + (sea[i] - inside[i]) * above) * (1 + (sky.sunColor[i] - 1) * warm);
    const night = dark[i] + (moonlit[i] - dark[i]) * above;
    out[i] = Math.max(night + (day - night) * sky.daylight, sky.horizon[i] * 0.85);
  }
  return out;
}

/**
 * GLSL for the same measure. `fogAcross(eye, at, thin)`: how much of the color at `at` the fog
 * hides, how far along the way to it the fog starts (0–1, for the haze of the air before it), and
 * how bright the top looks there. `thin` is 1, or `fogRules.lamps` for lights.
 */
export const fogLayerGLSL = `
// Density (0 for no fog), top, how far down it's thinner, and how far its top rolls now (m).
uniform vec4 uFogLayer;
// How far its top has drifted (m, x and z), and how far the camera is above it (0-1).
uniform vec3 uFogDrift;
// Its color, linear.
uniform vec3 uFogPaint;
float fogShare(float depth) { return 1.0 - exp(-pow(max(depth, 1e-5), ${fogRules.curve.toFixed(2)})); }
float fogColumn(float y, float top) {
  float d = max(0.0, top - y);
  return d < uFogLayer.z ? d * d / (2.0 * uFogLayer.z) : d - 0.5 * uFogLayer.z;
}
float fogSwell(vec2 p) {
  p -= uFogDrift.xy;
  return 0.36 * sin(dot(p, vec2(0.0071, 0.0032)) + 1.7 * sin(dot(p, vec2(-0.0013, 0.0021))))
    + 0.34 * sin(dot(p, vec2(-0.0046, 0.0088)) + 1.3 * sin(dot(p, vec2(0.0027, 0.0009))))
    + 0.3 * sin(dot(p, vec2(0.0153, -0.0117)) + 2.0 * sin(dot(p, vec2(0.0019, 0.0041))));
}
vec3 fogAcross(vec3 eye, vec3 at, float thin) {
  if (uFogLayer.x <= 0.0) return vec3(0.0, 0.0, 1.0);
  vec3 way = at - eye;
  // Where the way crosses the top; the top rolls there.
  float dy = abs(way.y) < 0.5 ? (way.y < 0.0 ? -0.5 : 0.5) : way.y;
  float cross = clamp((uFogLayer.y - eye.y) / dy, 0.0, 1.0);
  float roll = uFogLayer.w > 0.0 ? fogSwell(eye.xz + way.xz * cross) : 0.0;
  float top = uFogLayer.y + uFogLayer.w * roll;
  float through = abs(way.y) < 0.5
    ? clamp((top - 0.5 * (eye.y + at.y)) / uFogLayer.z, 0.0, 1.0)
    : abs(fogColumn(at.y, top) - fogColumn(eye.y, top)) / abs(way.y);
  return vec3(fogShare(uFogLayer.x * length(way) * through * thin), eye.y > top ? cross : 0.0, 1.0 + 0.07 * roll * uFogDrift.z);
}
`;
