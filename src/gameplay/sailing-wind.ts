// Sailing weather (specs/40-watercraft.md#sailing-weather): aboard a sailboat the wind turns
// livelier for you. There's always a sailing breeze, gusts and lulls, shifts in direction, and
// now and then a squall. Each follows the clock alone (the lobby's shared one in multiplayer),
// so two sailors feel the same gusts. Also the HUD's wind dial.
import { specs, type ModelId } from './vehicles';

const degrees = Math.PI / 180;

export const sailingRules = {
  /** Aboard, the sailing weather comes in over `in` s, and fades over `out` s once you've left. */
  in: 20,
  out: 30,
  /** The least wind there is to sail in, m/s. */
  breeze: 5,
  /** Gusts and lulls swing the wind's speed up to this share either way. */
  gust: 0.3,
  /** Over this share above the steady wind, the HUD calls it a gust. */
  gusting: 0.15,
  /** Shifts swing the wind's direction up to this far either way. */
  shift: 15 * degrees,
  /**
   * Squalls: in a share `chance` of the `every`-second spells, one blows through for `last` s,
   * building over `rise` and dying away over the last `fall`. At its height the wind is `boost`
   * times as strong, at least `wind` m/s, and veers by `veer`.
   */
  squall: { every: 180, chance: 0.5, last: 50, rise: 8, fall: 20, boost: 1.5, wind: 12, veer: 20 * degrees },
  /** The most wind a sailor ever feels, m/s. */
  most: 20,
};

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Gusts and lulls at `seconds`: -1 (the deepest lull) to 1 (the strongest gust). */
export function gustAt(seconds: number) {
  const tau = 2 * Math.PI;
  return 0.5 * Math.sin((tau * seconds) / 27 + 0.4) + 0.3 * Math.sin((tau * seconds) / 11.3 + 2.1) + 0.2 * Math.sin((tau * seconds) / 4.7 + 4.4);
}

/** The wind's shift at `seconds`: -1 (backed all the way) to 1 (veered all the way). */
export function shiftAt(seconds: number) {
  const tau = 2 * Math.PI;
  return 0.65 * Math.sin((tau * seconds) / 110 + 0.9) + 0.35 * Math.sin((tau * seconds) / 47 + 2.3);
}

/** Two numbers 0–1 from a spell's index, the same every time. */
function spellDraw(n: number): [number, number] {
  let h = Math.imul((n >>> 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  const a = (h >>> 0) / 4294967296;
  let k = Math.imul(h ^ 0x27d4eb2f, 0x165667b1);
  k ^= k >>> 15;
  return [a, (k >>> 0) / 4294967296];
}

/** How far in a squall is at `seconds`, 0 (none) to 1 (at its height). */
export function squallAt(seconds: number) {
  const { every, chance, last, rise, fall } = sailingRules.squall;
  const n = Math.floor(seconds / every);
  const [blows, when] = spellDraw(n);
  if (blows >= chance) return 0;
  const into = seconds - n * every - when * (every - last);
  if (into <= 0 || into >= last) return 0;
  return Math.min(smooth(into / rise), smooth((last - into) / fall));
}

export interface SailingWind {
  /** The wind you feel, m/s, and the direction it blows toward (radians from +x toward +z). */
  wind: number;
  direction: number;
  /** The wind with the breeze and any squall but no gusts: what builds the waves. */
  steady: number;
  /** How far in a squall is, 0–1, at `share`. */
  squall: number;
  /** Whether a gust is blowing well over the steady wind. */
  gusting: boolean;
}

/** The weather's `wind` (m/s) and `direction`, livelier as `share` (0–1) of the sailing weather comes in. */
export function sailingWind(base: { wind: number; direction: number }, seconds: number, share: number): SailingWind {
  const r = sailingRules;
  if (share <= 0) return { wind: base.wind, direction: base.direction, steady: base.wind, squall: 0, gusting: false };
  const s = squallAt(seconds) * share;
  const breezy = base.wind + (Math.max(r.breeze, base.wind) - base.wind) * share;
  const steady = breezy + (Math.min(r.most, Math.max(breezy * r.squall.boost, r.squall.wind)) - breezy) * s;
  const wind = Math.min(r.most, steady * (1 + r.gust * gustAt(seconds) * share));
  const direction = base.direction + (r.squall.veer * s + r.shift * shiftAt(seconds)) * share;
  return { wind, direction, steady, squall: s, gusting: wind > steady * (1 + r.gusting) };
}

/**
 * The HUD's wind dial for the wind `wind` (m/s, the way it blows) over a boat heading `forward`:
 * the arrow's angle, degrees clockwise from the bow, and its length as a share of the dial.
 */
export function windDial(wind: { x: number; z: number }, forward: { x: number; z: number }) {
  const speed = Math.hypot(wind.x, wind.z);
  const length = 0.3 + 0.7 * Math.min(1, speed / sailingRules.most);
  if (speed < 1e-6) return { angle: 0, length };
  // Bearings clockwise from north (-z), east being +x.
  const toward = Math.atan2(wind.x, -wind.z);
  const bow = Math.atan2(forward.x, -forward.z);
  let angle = (toward - bow) / degrees;
  angle = ((((angle + 180) % 360) + 360) % 360) - 180;
  return { angle: angle === -180 ? 180 : angle, length };
}

/** Whether the player is aboard a sailboat: at its helm, standing on its deck, or riding along in one. */
export function aboardSailboat(game: {
  boat: { spec: object } | undefined;
  walker: { deck?: { id: string } | null };
  vehicles: readonly { id: string; spec: object }[];
  passenger: { model: ModelId | string } | null;
}) {
  const sails = (spec: object | undefined) => (spec as { drive?: string } | undefined)?.drive === 'sail';
  if (game.boat) return sails(game.boat.spec);
  const deck = game.walker.deck;
  if (deck) return sails(game.vehicles.find((e) => e.id === deck.id)?.spec);
  if (game.passenger) return sails(specs[game.passenger.model as ModelId]);
  return false;
}

/** What the HUD adds after the wind: a squall, once it's well in, or a gust. */
export function windNote(wind: { gusting?: boolean; squall?: number }) {
  return (wind.squall ?? 0) > 0.5 ? ' · Squall' : wind.gusting ? ' · Gusting' : '';
}
