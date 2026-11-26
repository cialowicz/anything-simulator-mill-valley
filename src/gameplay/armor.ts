// Steelsuit's armor (specs/37-superheroes.md, phase 3): flying, hovering and boosting.
import { V3 } from '../physics/math';

const degree = Math.PI / 180;

export const armorRules = {
  /** Cruising, m/s, and climbing or coming down, m/s. */
  cruise: 14,
  climb: 9,
  /** Boosting the way he looks, m/s. */
  boost: 60,
  /** How quickly he reaches the speed he's after, per second: cruising and hovering, and boosting. */
  respond: 6,
  boostRespond: 0.8,
  /** Highest above the sea he flies, m. */
  ceiling: 1500,
  /** Leaning into the way he moves: degrees per m/s, and the most. */
  lean: 1.8,
  maxLean: 25 * degree,
};

/** Flying: his velocity, and whether he's boosting. */
export interface Flight {
  velocity: V3;
  boost: boolean;
}

/**
 * The velocity he's after: boosting the way he looks, or cruising where the keys say (`ahead`,
 * `side` and `up` each -1 to 1) at his heading `yaw`.
 */
export function flightTarget(yaw: number, pitch: number, boost: boolean, ahead: number, side: number, up: number) {
  const sn = Math.sin(yaw),
    cs = Math.cos(yaw);
  if (boost) return new V3(-sn * Math.cos(pitch), Math.sin(pitch), -cs * Math.cos(pitch)).scale(armorRules.boost);
  const across = Math.max(1, Math.hypot(ahead, side));
  return new V3((-sn * ahead + cs * side) / across, 0, (-cs * ahead - sn * side) / across).scale(armorRules.cruise).add(new V3(0, up * armorRules.climb, 0));
}
