// The night sky over Mill Valley (38° north): a field of stars crowded along the Milky Way,
// the Milky Way's own patchy glow, the whole sky wheeling about the north celestial pole, and
// a full moon opposite the sun. Directions are unit vectors with +x east, +y up and -z north.
// Stars and the Milky Way are given in the sky's own frame; `skyTurn(hour)` turns that frame
// into the sky overhead at that hour. See specs/12-day-and-night.md#the-night-sky.
import { Quat, V3 } from '../physics/math';
import { hash } from '../world/trees';
import { skyAt, type Rgb } from './sky';
import type { DayRules } from './seasons';

export const skyRules = {
  stars: 2500,
  /** Share of stars that crowd along the Milky Way. */
  band: 0.4,
  /** Latitude, degrees: the pole's height above the northern horizon. */
  latitude: 38,
  /** The sky turns this many degrees an hour. */
  turn: 15,
  /** Moonlight never comes from lower than this, degrees. */
  moonlightLow: 20,
};

const rad = Math.PI / 180;

/** The north celestial pole. */
export const celestialPole = new V3(0, Math.sin(skyRules.latitude * rad), -Math.cos(skyRules.latitude * rad));

/** How the sky's own frame is turned at `hour`: the stars rise in the east and set in the west. */
export function skyTurn(hour: number) {
  return Quat.axisAngle(celestialPole, -skyRules.turn * hour * rad);
}

// The Milky Way at 11 pm in midsummer: its core low in the south (in Sagittarius), arching up
// past the zenith (Cygnus) to the north-east. Given at 11 pm and carried back to the sky frame.
const at11 = skyTurn(23).conjugate();
const core11 = new V3(0, Math.sin(18 * rad), Math.cos(18 * rad));
const cygnus11 = new V3(0.25, 0.96, -0.12).normalize();
/** The Milky Way's core, in the sky frame. */
export const galacticCore = at11.rotate(core11);
/** The normal to the Milky Way's plane, in the sky frame. */
export const galacticNormal = at11.rotate(core11.cross(cygnus11).normalize());
const across = galacticNormal.cross(galacticCore).normalize();

/** A direction at galactic longitude `l` (from the core) and latitude `b`, radians. */
function galactic(l: number, b: number) {
  return galacticCore
    .scale(Math.cos(l) * Math.cos(b))
    .add(across.scale(Math.sin(l) * Math.cos(b)))
    .add(galacticNormal.scale(Math.sin(b)));
}

/** A normally distributed number from two uniform ones. */
const gauss = (u: number, v: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, u))) * Math.cos(2 * Math.PI * v);

export interface Star {
  direction: V3;
  /** 0.25–1: most faint, a few bright. */
  brightness: number;
  color: Rgb;
}

const starColors: [number, Rgb][] = [
  [0.15, [0.78, 0.86, 1]],
  [0.7, [1, 1, 1]],
  [0.9, [1, 0.93, 0.78]],
  [1, [1, 0.78, 0.58]],
];

let stars: Star[] | null = null;
/** The stars, the same every time, in the sky frame. */
export function starField(): Star[] {
  if (stars) return stars;
  stars = [];
  for (let k = 0; k < skyRules.stars; k++) {
    let direction: V3;
    if (hash(k, 1, 91) < skyRules.band) {
      // Along the Milky Way, thickest toward its core.
      const l = hash(k, 2, 91) < 0.5 ? gauss(hash(k, 3, 91), hash(k, 4, 91)) * 40 * rad : hash(k, 3, 91) * 2 * Math.PI;
      const b = gauss(hash(k, 5, 91), hash(k, 6, 91)) * 6 * rad;
      direction = galactic(l, b).normalize();
    } else {
      const z = 2 * hash(k, 2, 91) - 1,
        phi = 2 * Math.PI * hash(k, 3, 91);
      const r = Math.sqrt(1 - z * z);
      direction = new V3(r * Math.cos(phi), z, r * Math.sin(phi));
    }
    const brightness = 0.25 + 0.75 * hash(k, 7, 91) ** 6;
    const pick = hash(k, 8, 91);
    const color = starColors.find(([limit]) => pick < limit)![1];
    stars.push({ direction, brightness, color });
  }
  return stars;
}

/**
 * Smooth value noise over the band, for the Milky Way's patches (0.55–1): blended along it and
 * across it alike. Rounded to 3° rows across it, each row had its own, and the band was drawn
 * in stripes along its length.
 */
export function milkyPatches(l: number, b: number) {
  const cell = (l / (2 * Math.PI)) * 36;
  const i = Math.floor(cell),
    t = cell - i;
  const across = b / (3 * rad);
  const j = Math.floor(across),
    u = across - j;
  const at = (n: number, row: number) => hash(((n % 36) + 36) % 36, row + 20, 37);
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const s = smooth(t),
    w = smooth(u);
  const rowAt = (row: number) => at(i, row) * (1 - s) + at(i + 1, row) * s;
  return 0.55 + 0.45 * (rowAt(j) * (1 - w) + rowAt(j + 1) * w);
}

export interface Glow {
  direction: V3;
  brightness: number;
  color: Rgb;
}

let band: Glow[] | null = null;
/**
 * The Milky Way's glow as points on a grid along it, every 3° of longitude and latitude out to
 * 15°: brightest at the core, fading off the plane, patchy, with a dark lane along the middle
 * near the core.
 */
/** Rows across the Milky Way's grid, `milkyStep` degrees apart (and 120 along it, 3° apart). */
export const milkyRows = 21;
const milkyStep = 1.5;

export function milkyWay(): Glow[] {
  if (band) return band;
  band = [];
  const half = (milkyRows - 1) / 2;
  for (let li = 0; li < 120; li++)
    for (let bi = -half; bi <= half; bi++) {
      const l = li * 3 * rad,
        b = bi * milkyStep * rad;
      const fromCore = Math.min(l, 2 * Math.PI - l);
      const core = Math.exp(-((fromCore / (50 * rad)) ** 2));
      let brightness = (0.35 + 0.65 * core) * Math.exp(-((b / (7 * rad)) ** 2)) * milkyPatches(l, b);
      // The dark lane down its middle toward the core: a smooth dip, fading out by 70° from it.
      // A step on the middle row (with rows 3° apart) drew crisp stripes along the band.
      const toward = Math.max(0, Math.min(1, (70 * rad - fromCore) / (30 * rad)));
      brightness *= 1 - 0.55 * Math.exp(-((b / (1.8 * rad)) ** 2)) * toward * toward * (3 - 2 * toward);
      const color: Rgb = [0.8 + 0.2 * core, 0.82 + 0.1 * core, 1 - 0.15 * core];
      band.push({ direction: galactic(l, b).normalize(), brightness, color });
    }
  return band;
}

/** Where the full moon is: opposite the sun, so it rises at sunset and sets at sunrise. */
export function moonAt(hour: number, day?: DayRules) {
  return skyAt(hour, day).sunDirection.scale(-1);
}

/** Where the moonlight comes from: the moon, but never lower than 20°, so the town stays readable. */
export function moonlightDirection(hour: number, day?: DayRules) {
  const m = moonAt(hour, day);
  const low = Math.sin(skyRules.moonlightLow * rad);
  if (m.y >= low) return m;
  const flat = new V3(m.x, 0, m.z);
  const h = flat.length() > 1e-6 ? flat.normalize() : new V3(0, 0, 1);
  return h.scale(Math.cos(skyRules.moonlightLow * rad)).add(new V3(0, low, 0));
}
