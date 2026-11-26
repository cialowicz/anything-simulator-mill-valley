// The F-16's weapons ([military vehicles](../../specs/39-military-vehicles.md#the-f-16)): the
// Vulcan cannon, and Sidewinders whose seeker locks onto a vehicle ahead and steers to it.
import { V3 } from '../physics/math';
import type { BlastPower } from './explosions';

const degree = Math.PI / 180;

export const fighterWeapons = {
  /** Six barrels at 100 rounds a second; the game flies a round every 0.03 s. */
  vulcan: { name: 'M61 Vulcan', damage: 25, rate: 0.03, range: 1000, spread: 0.35 * degree, burst: { damage: 12, radius: 2, shove: 2 } satisfies BlastPower },
  sidewinder: {
    name: 'Sidewinder',
    /** Seconds between missiles. */
    reload: 1.5,
    /** m/s faster than the airplane as it leaves the rail. */
    launch: 20,
    /** Speeding up at this, m/s², to its top speed, m/s. */
    accel: 400,
    speed: 550,
    /** Its sharpest turn, m/s² sideways: 30 g. */
    turn: 30 * 9.81,
    /** Proportional navigation's constant. */
    nav: 4,
    /** How far it flies, m, and how close it passes its target to burst, m. */
    range: 5000,
    fuse: 6,
    power: { damage: 350, radius: 9, shove: 12 } satisfies BlastPower,
  },
};

/** The seeker: its cone to find a target and the wider one to keep it, its reach, and the seconds to lock. */
export const seekerRules = { cone: 12 * degree, keep: 20 * degree, range: 3000, min: 100, lockTime: 1, scan: 0.1 };

export type SeekerState = 'off' | 'search' | 'locking' | 'locked';

/** Of `points`, the one nearest the nose within `cone` and the seeker's reach; -1 if none. */
export function seekerPick(from: V3, forward: V3, points: readonly { x: number; y: number; z: number }[], cone: number = seekerRules.cone) {
  const f = forward.normalize();
  let best = -1,
    bestCos = Math.cos(cone);
  points.forEach((p, i) => {
    const to = new V3(p.x - from.x, p.y - from.y, p.z - from.z);
    const d = to.length();
    if (d < seekerRules.min || d > seekerRules.range) return;
    const cos = to.dot(f) / d;
    if (cos >= bestCos) {
      bestCos = cos;
      best = i;
    }
  });
  return best;
}

/**
 * A guided missile's velocity after `dt`: speeding up toward its top speed, and turned by
 * proportional navigation (sideways acceleration along the line of sight's turning, times its
 * constant and its speed), no more than its sharpest turn. A target behind it is chased directly.
 */
export function steerMissile(pos: V3, vel: V3, target: V3, targetVel: V3, dt: number) {
  const w = fighterWeapons.sidewinder;
  const speed = Math.min(w.speed, vel.length() + w.accel * dt);
  const heading = vel.normalize();
  const r = target.sub(pos);
  const range2 = Math.max(1, r.dot(r));
  const closing = targetVel.sub(vel);
  let accel: V3;
  if (r.dot(heading) > 0) {
    // The line of sight's rate of turn: the missile turns its velocity N times as fast.
    const omega = r.cross(closing).scale(1 / range2);
    accel = omega.cross(heading).scale(w.nav * speed);
  } else accel = r.normalize().scale(w.turn);
  // Only sideways, and no harder than it can turn.
  let side = accel.sub(heading.scale(accel.dot(heading)));
  const l = side.length();
  if (l > w.turn) side = side.scale(w.turn / l);
  return heading.scale(speed).addScaled(side, dt).normalize().scale(speed);
}
