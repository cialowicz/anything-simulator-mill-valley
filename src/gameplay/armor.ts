// Steelsuit's armor (specs/37-superheroes.md, phase 3): flying, hovering and boosting.
import { V3, clamp } from '../physics/math';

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
  /** Boosting, he banks into a turn as far as it pulls him sideways against gravity, up to this. */
  maxBank: 70 * degree,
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

/**
 * How far he banks boosting with velocity `velocity` while looking toward `yaw`, radians: positive
 * to his left. He turns toward where he looks, so the sideways pull is the boost's response to the
 * part of his look across his path; he banks like a plane in a coordinated turn, tan(bank) = pull / g.
 */
export function boostBank(yaw: number, velocity: V3) {
  const flat = Math.hypot(velocity.x, velocity.z);
  if (flat < 1) return 0;
  const heading = Math.atan2(-velocity.x, -velocity.z);
  // How far his look is to the left of his path, -π to π; looking back past his side pulls as hard as a look square to it.
  const across = Math.atan2(Math.sin(yaw - heading), Math.cos(yaw - heading));
  const pull = armorRules.boostRespond * flat * Math.sin(clamp(across, -Math.PI / 2, Math.PI / 2));
  return clamp(Math.atan2(pull, 9.81), -armorRules.maxBank, armorRules.maxBank);
}
