// How Steelsuit's body sits in flight (specs/37-superheroes.md): leaning into the way he moves
// when cruising; boosting, flat out along his path, head first and belly down, banked into a turn.
import { Quat, Vec3 } from 'playcanvas';
import { armorRules, boostBank } from '../gameplay/armor';
import type { V3 } from '../physics/math';

/**
 * His body's rotation, facing `yaw` and flying at `velocity`, and the way his head points (`up`).
 * The body faces -Z at yaw 0 with its head +Y.
 */
export function armorFlightPose(yaw: number, velocity: V3, boost: boolean, bank?: number): { q: Quat; up: Vec3 } {
  const v = velocity;
  const flat = Math.hypot(v.x, v.z);
  if (boost && v.length() > 5) {
    // Facing along his path, not where he looks: turning to face his look before tipping head
    // first would roll him away from the turn. Then rolled about his path into the bank.
    const up = new Vec3(v.x, v.y, v.z).normalize();
    const heading = flat > 0.5 ? Math.atan2(-v.x, -v.z) : yaw;
    const turn = new Quat().setFromEulerAngles(0, (heading * 180) / Math.PI, 0);
    // Boosting by the yoke, his own bank (right positive); else as far as his turn pulls him.
    const roll = new Quat().setFromAxisAngle(up, ((bank ?? -boostBank(yaw, v)) * 180) / Math.PI);
    return { q: new Quat().mul2(roll, new Quat().mul2(tipping(up), turn)), up };
  }
  let up = new Vec3(0, 1, 0);
  if (flat > 0.3) {
    const a = Math.min(armorRules.maxLean, flat * armorRules.lean * (Math.PI / 180));
    up = new Vec3((v.x / flat) * Math.sin(a), Math.cos(a), (v.z / flat) * Math.sin(a));
  }
  const turn = new Quat().setFromEulerAngles(0, (yaw * 180) / Math.PI, 0);
  return { q: new Quat().mul2(tipping(up), turn), up };
}

/** The shortest rotation taking straight up to `up`. */
function tipping(up: Vec3) {
  const axis = new Vec3().cross(Vec3.UP, up);
  return axis.length() > 1e-4 ? new Quat().setFromAxisAngle(axis.normalize(), (Math.acos(Math.min(1, up.y)) * 180) / Math.PI) : new Quat();
}
