// Glow Watch, the second act's second mission (specs/49-the-tide-things.md#glow-watch): three
// green glows on the coast's beaches, spotted from the air at night, the calls that point the
// way to the next one, and Pilot Frank riding along to spot them.
import type { StateRule } from '../net/shared-state';
import { held } from './blackout';
import { Ride, type RideView } from './rides';
import type { Place } from './story';

/** Co-op: who Frank rides with (a player's id, '' nobody), free to take, let go of only by them. */
export const frankState = (): Record<string, StateRule> => ({ 'story:frank': { initial: '', allow: held('story:frank') } });

export const glowRules = {
  /** A glow is spotted within this across the ground, m, from at least `above` m over what's below. */
  spot: 600,
  above: 30,
  /** Frank gets into an aircraft with a free seat this close to where he stands, m. */
  board: 30,
  /** The first call this long after you're up, s, then one every `every`. */
  call: { first: 3, every: 15 },
  /** Placing them: on dry sand this close to the water, m, and this far outside every safe area. */
  water: 25,
  margin: 80,
};

/** A green glow on a beach. */
export interface Glow extends Place {
  name: string;
}

const hours = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];

/** Where `to` is from `from` heading `yaw`, as a clock position (12 dead ahead, 3 to the right). */
export function clockPosition(yaw: number, from: Place, to: Place) {
  // Forward is (−sin yaw, −cos yaw), and yaw grows turning left.
  const bearing = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  const off = Math.atan2(Math.sin(bearing - yaw), Math.cos(bearing - yaw));
  const k = Math.round(-off / (Math.PI / 6));
  return ((k % 12) + 12) % 12 || 12;
}

/** The glow spotted from `me`, `height` m over what's below, if any not yet `spotted`. */
export function spotGlow(glows: readonly Glow[], spotted: readonly number[], me: Place, height: number): number | null {
  if (height < glowRules.above) return null;
  const i = glows.findIndex((g, k) => !spotted.includes(k) && Math.hypot(g.x - me.x, g.z - me.z) <= glowRules.spot);
  return i < 0 ? null : i;
}

/** What the calls need to know each step. */
export interface CallView {
  /** Frank has briefed you, on Glow Watch. */
  on: boolean;
  /** You're up in the air. */
  air: boolean;
  /** Another message is showing. */
  busy: boolean;
  me: Place & { yaw: number };
  glows: readonly Glow[];
  spotted: readonly number[];
  /** Frank is beside you, not on the radio. */
  aboard: boolean;
}

/** The calls pointing to the nearest glow not yet spotted, while you're in the air. */
export class GlowCalls {
  /** Seconds to the next call, or null while you're on the ground. */
  private due: number | null = null;

  /** Off the watch, or back on the ground: the next call comes `first` s after you're up again. */
  stop() {
    this.due = null;
  }

  update(dt: number, v: CallView): string | null {
    if (!v.on || !v.air) {
      this.stop();
      return null;
    }
    this.due = (this.due ?? glowRules.call.first) - dt;
    if (this.due > 1e-9 || v.busy) return null;
    let best = -1,
      far = Infinity;
    v.glows.forEach((g, i) => {
      const d = Math.hypot(g.x - v.me.x, g.z - v.me.z);
      if (!v.spotted.includes(i) && d < far) [best, far] = [i, d];
    });
    if (best < 0) return null;
    this.due = glowRules.call.every;
    const g = v.glows[best];
    const who = v.aboard ? 'Frank:' : '📻 Pilot Frank:';
    if (far <= glowRules.spot) return `${who} Right below us! ${g.name}!`;
    return `${who} Green glow at ${hours[clockPosition(v.me.yaw, v.me, g) % 12]} o'clock, ${(far / 1000).toFixed(1)} km. That's ${g.name}!`;
  }
}

/** Pilot Frank, riding along to spot on Glow Watch: aircraft only, and he doesn't shoot. */
export class FrankRide extends Ride {
  constructor() {
    super(glowRules.board);
  }

  step(v: RideView) {
    return this.board(v);
  }
}
