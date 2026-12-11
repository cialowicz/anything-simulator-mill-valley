// Retractable landing gear (specs/05-flight.md#retractable-gear): the rules, and how a leg
// folds up into the airplane, shared by the models, the drawn airplanes and the tests.
import type { Vec3 } from '../world/lowpoly';

export const gearRules = {
  /**
   * Fully raised gear cuts this share of an airplane's parasitic drag (`dragZero` is tuned
   * gear down): the gear-up airplane, which flies exactly as it always has.
   */
  dragCut: 0.2,
  /**
   * The gear down adds this share to the gear-up parasitic drag, about real legs, wheels and
   * open doors; part-way, in proportion (specs/05-flight.md#retractable-gear).
   */
  down: 0.7,
  /** The gear warning: below this height above the ground (m)… */
  warnHeight: 60,
  /** …sinking faster than this (m/s), with the gear not down. */
  warnSink: 1,
};

/** How one leg folds: about `axis` (a unit vector) through `pivot`, by `angle` when fully up. */
export interface Fold {
  pivot: Vec3;
  axis: Vec3;
  angle: number;
}

/** Where a point on a leg (model frame) is with the gear `down` of the way down (1 down, 0 up). */
export function foldPoint(leg: Fold, p: Vec3, down: number): Vec3 {
  const angle = leg.angle * (1 - down);
  if (!angle) return p;
  const [ax, ay, az] = leg.axis;
  const v: Vec3 = [p[0] - leg.pivot[0], p[1] - leg.pivot[1], p[2] - leg.pivot[2]];
  // Rodrigues' rotation.
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const dot = ax * v[0] + ay * v[1] + az * v[2];
  const cross: Vec3 = [ay * v[2] - az * v[1], az * v[0] - ax * v[2], ax * v[1] - ay * v[0]];
  return [
    leg.pivot[0] + v[0] * c + cross[0] * s + ax * dot * (1 - c),
    leg.pivot[1] + v[1] * c + cross[1] * s + ay * dot * (1 - c),
    leg.pivot[2] + v[2] * c + cross[2] * s + az * dot * (1 - c),
  ];
}
