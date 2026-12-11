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
  /** Boosting by the yoke, Pro or Arcade with a mouse (specs/59-flight-controls.md#steelsuits-boost). */
  yoke?: BoostYoke;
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

/**
 * Boosting by the yoke (specs/59-flight-controls.md#steelsuits-boost): the way he's flying and the
 * way his back faces, each a unit vector, square to each other.
 */
export interface BoostYoke {
  path: V3;
  up: V3;
}

export const boostYokeRules = {
  /** Pro's fastest roll, rad/s, and his pull at full travel back and forward, g. */
  rollRate: 2.2,
  maxPull: 4,
  minPull: -1,
  /** A/D, rad/s. */
  pedalRate: 0.35,
  /** Arcade: the steepest bank, how fast a full pull turns the path held, and its steepest. */
  arcadeBank: 67 * degree,
  pathRate: 0.6,
  maxPath: 80 * degree,
};

/** Flying the way `path` points, back up, at the start of a boost. */
export function boostYokeFrom(path: V3): BoostYoke {
  const d = path.length() > 1e-6 ? path.normalize() : new V3(0, 0, -1);
  return { path: d, up: square(V3.up, d, new V3(0, 0, 1)) };
}

/** `v` made square to `d` (or `fallback`, if it's along `d`), unit length. */
function square(v: V3, d: V3, fallback: V3): V3 {
  const u = v.sub(d.scale(v.dot(d)));
  if (u.length() > 1e-4) return u.normalize();
  const f = fallback.sub(d.scale(fallback.dot(d)));
  return f.length() > 1e-4 ? f.normalize() : new V3(1, 0, 0);
}

/** Rotates `v` about the unit `axis` by `angle`. */
function turn(v: V3, axis: V3, angle: number): V3 {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return v.scale(c).add(axis.cross(v).scale(s)).add(axis.scale(axis.dot(v) * (1 - c)));
}

/** His bank, radians, right positive: how far his back leans from straight up about his path. 0 flying straight up or down. */
export function bankOf(s: BoostYoke) {
  const d = s.path;
  const level = d.cross(V3.up);
  if (level.length() < 1e-4) return 0;
  const right = level.normalize();
  const top = right.cross(d);
  return Math.atan2(s.up.dot(right), s.up.dot(top));
}

/**
 * One step of a boost by the yoke, at `speed`: he rolls about his path at `roll` rad/s (right
 * positive), his path bends along his back by `pull` g less gravity, and swings about the
 * vertical at `yaw` rad/s (left positive).
 */
export function steerBoost(s: BoostYoke, cmd: { roll: number; pull: number; yaw: number }, speed: number, dt: number): BoostYoke {
  let d = s.path;
  // Rolling right swings his back toward his right.
  let u = turn(s.up, d, cmd.roll * dt);
  const g = 9.81;
  const accel = u.scale(cmd.pull * g).sub(new V3(0, g, 0));
  const across = accel.sub(d.scale(accel.dot(d)));
  d = d.add(across.scale(dt / Math.max(speed, 5))).normalize();
  if (cmd.yaw) {
    d = turn(d, V3.up, cmd.yaw * dt);
    u = turn(u, V3.up, cmd.yaw * dt);
  }
  return { path: d, up: square(u, d, s.up) };
}
