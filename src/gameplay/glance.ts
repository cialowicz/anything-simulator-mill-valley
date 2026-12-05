// Glancing around with the right mouse button held: the view turns on its own, and nothing you
// steer or aim does (specs/01-browser-prototype.md#camera-and-mouse).
import { clamp, Quat, V3 } from '../physics/math';

export const glanceRules = {
  /** Farthest a glance turns up or down, rad (70°). */
  pitch: (70 * Math.PI) / 180,
  /** The view never looks farther up or down than this altogether, rad (85°). */
  steepest: (85 * Math.PI) / 180,
  /** How fast the view swings back on letting go, per second: e^-12t, 95% in a quarter second. */
  back: 12,
  /** Close enough to ahead to snap the rest of the way, rad. */
  snap: 1e-3,
};

export type Glance = { yaw: number; pitch: number };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A glance turned by a mouse move: yaw (positive left) all the way round, pitch (positive up) to its limit. */
export function turnGlance(g: Glance, dYaw: number, dPitch: number): Glance {
  return { yaw: wrap(g.yaw + dYaw), pitch: clamp(g.pitch + dPitch, -glanceRules.pitch, glanceRules.pitch) };
}

/**
 * The glance the camera shows, from the one held: the same at once while glancing, swinging
 * back toward it (ahead, once let go) otherwise.
 */
export function easeGlance(shown: Glance, held: Glance, glancing: boolean, dt: number): Glance {
  if (glancing) return { ...held };
  const k = Math.exp(-glanceRules.back * dt);
  const yaw = held.yaw + wrap(shown.yaw - held.yaw) * k,
    pitch = held.pitch + (shown.pitch - held.pitch) * k;
  const near = Math.abs(yaw - held.yaw) < glanceRules.snap && Math.abs(pitch - held.pitch) < glanceRules.snap;
  return near ? { ...held } : { yaw, pitch };
}

/**
 * A camera's pose (position, and rotation whose forward is -z) turned by a glance about `pivot`:
 * the focus in third person, so the camera swings round it, or the eye in first person, so it
 * turns in place. Pitch tips it about its level right, up toward the sky, stopping short of
 * straight up or down; then yaw turns it about the world's up.
 */
export function glancePose(position: V3, rotation: Quat, pivot: V3, yaw: number, pitch: number): { position: V3; rotation: Quat } {
  const forward = rotation.rotate(new V3(0, 0, -1));
  const rise = Math.asin(clamp(forward.y, -1, 1));
  const S = glanceRules.steepest;
  const tip = clamp(pitch, Math.min(0, -S - rise), Math.max(0, S - rise));
  let right = forward.cross(V3.up);
  if (right.length() < 1e-6) right = rotation.rotate(new V3(1, 0, 0));
  const turn = Quat.axisAngle(V3.up, yaw).multiply(Quat.axisAngle(right, tip));
  return {
    position: pivot.add(turn.rotate(position.sub(pivot))),
    rotation: turn.multiply(rotation).normalize(),
  };
}
