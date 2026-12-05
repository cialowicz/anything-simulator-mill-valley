// Turret weapons and tank tracks ([military vehicles](../../specs/39-military-vehicles.md)): the
// Humvee's machine gun and the tank's cannon, how a turret swings to where you look, and how
// a tracked hull turns.
import type { BlastPower } from './explosions';
import type { TurretSpec } from './vehicles';

const degree = Math.PI / 180;

export const turretWeapons = {
  lmg: { name: 'M249 light machine gun', damage: 12, rate: 0.075, range: 300, spread: 1 * degree },
  cannon: { name: '120 mm cannon', reload: 4, speed: 300, range: 1500, power: { damage: 400, radius: 9, shove: 14 } satisfies BlastPower },
  chaingun: { name: 'M230 chain gun', damage: 25, rate: 0.1, range: 1200, spread: 0.5 * degree, burst: { damage: 25, radius: 2.5, shove: 3 } satisfies BlastPower },
  hydra: { name: 'Hydra rockets', rate: 0.25, speed: 150, range: 1500 },
  /**
   * The fire engine's water cannon (specs/42-jobs.md#fires): a burst of water each `rate` s,
   * thrown at `speed` m/s and wetting `radius` m around where it lands, after the arc's time
   * in the air sped up to `pace` of it.
   */
  water: { name: 'Water cannon', rate: 0.05, speed: 32, radius: 6, pace: 0.65 },
  /** The AC-130's 105 mm howitzer, out its left side (specs/39-military-vehicles.md#the-ac-130). */
  howitzer: { name: '105 mm howitzer', reload: 3, speed: 470, range: 5000, power: { damage: 450, radius: 12, shove: 15 } satisfies BlastPower },
};

/**
 * The look's pitch limits from a gunner's chase view, radians: the guns barely point down, and
 * looking far up shows only sky ([military vehicles](../../specs/39-military-vehicles.md)).
 */
export const gunnerPitch = [-0.35, 0.6] as const;

/** A tracked hull's turning, rad/s: pivoting in place, and at speed; its tracks' sideways grip while turning. */
export const trackRules = { pivot: 0.7, atSpeed: 0.45, scrub: 0.4, speedForSlowest: 15, gain: 40 };

/** A turret's aim, relative to the hull: yaw about its up axis (positive left) and the gun's pitch (positive up). */
export interface TurretAim {
  yaw: number;
  pitch: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Swings a turret toward `want` (hull frame) at its slew rate, the gun within its limits. */
export function slewTurret(aim: TurretAim, want: TurretAim, spec: TurretSpec, dt: number) {
  const step = spec.slew * dt;
  const limit = spec.yawLimit ?? Infinity;
  // Within its limits either side of its middle (ahead, or the AC-130's left side).
  const center = spec.yawCenter ?? 0;
  const target = center + Math.max(-limit, Math.min(limit, wrap(want.yaw - center)));
  // A turret that can't turn all the way round swings the short way within its limits.
  const dy = limit < Math.PI ? target - aim.yaw : wrap(target - aim.yaw);
  aim.yaw = wrap(aim.yaw + Math.max(-step, Math.min(step, dy)));
  const pitch = Math.max(spec.elevation[0], Math.min(spec.elevation[1], want.pitch));
  aim.pitch += Math.max(-step, Math.min(step, pitch - aim.pitch));
}

/** Whether a turret can point where `want` asks, within its yaw limits and elevation (else the crosshair is a red X). */
export function reaches(spec: TurretSpec, want: TurretAim) {
  const off = Math.abs(wrap(want.yaw - (spec.yawCenter ?? 0)));
  const slack = 1e-6;
  return off <= (spec.yawLimit ?? Infinity) + slack && want.pitch >= spec.elevation[0] - slack && want.pitch <= spec.elevation[1] + slack;
}

/** A direction in the hull's frame (x right, y up, −z forward) as a turret aim. */
export function aimOf(local: { x: number; y: number; z: number }): TurretAim {
  const l = Math.hypot(local.x, local.y, local.z) || 1;
  return { yaw: Math.atan2(-local.x, -local.z), pitch: Math.asin(Math.max(-1, Math.min(1, local.y / l))) };
}

/** The gun's direction in the hull's frame for an aim. */
export function gunDirection(aim: TurretAim) {
  const c = Math.cos(aim.pitch);
  return { x: -Math.sin(aim.yaw) * c, y: Math.sin(aim.pitch), z: -Math.cos(aim.yaw) * c };
}

/** The muzzle, in the hull's model frame (origin on the ground under the center of gravity). */
export function muzzleOf(spec: TurretSpec, aim: TurretAim) {
  const d = gunDirection(aim);
  // The gun's pivot, turned with the turret about the ring.
  const s = Math.sin(aim.yaw),
    c = Math.cos(aim.yaw);
  const gx = spec.gun[0] * c + spec.gun[2] * s,
    gz = -spec.gun[0] * s + spec.gun[2] * c;
  return {
    x: spec.ring[0] + gx + d.x * spec.barrel,
    y: spec.ring[1] + spec.gun[1] + d.y * spec.barrel,
    z: spec.ring[2] + gz + d.z * spec.barrel,
  };
}
