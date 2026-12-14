// Where the chase camera sits behind an airplane. Kept free of the renderer so tests can check it.
import { gunnerPitch } from '../gameplay/turrets';
import type { PlaneSpec } from '../gameplay/vehicles';

type Vec3 = [number, number, number];

/** Light airplanes' chase: 14.5 m back, raised by a fifth of that. */
const light = { range: 14.5, rise: 0.2 };
/** How much higher the camera goes tipped right down, as a share of its range. */
const tipRise = 0.5;

/**
 * The chase camera behind an airplane flying along `aim` (a unit vector), in the model frame
 * with its origin on the ground below the center of gravity: the camera's `eye`, the point it
 * looks at, and its distance back. Each airplane can set its own (`spec.chase`); the C-130
 * sits far enough back, and high enough, to see the whole airplane over its tail fin. `tip`
 * (0–1) raises it to look down more, on a retardant run (specs/63-fire-season.md#danger-close).
 */
export function planeChase(spec: PlaneSpec, aim: Vec3, up: Vec3 = [0, 1, 0], tip = 0) {
  const { range, rise: level } = spec.chase ?? light;
  const rise = level + tip * tipRise;
  const focus: Vec3 = [0, spec.cgHeight, 0];
  const eye: Vec3 = [focus[0] - aim[0] * range + up[0] * range * rise, focus[1] - aim[1] * range + up[1] * range * rise, focus[2] - aim[2] * range + up[2] * range * rise];
  const target: Vec3 = [focus[0] + aim[0] * 40 + up[0] * 2, focus[1] + aim[1] * 40 + up[1] * 2, focus[2] + aim[2] * 40 + up[2] * 2];
  return { eye, target, range };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The chase camera's up behind an airplane flown by the yoke, looking along `view` (a unit
 * vector) with the top of the airplane toward `top` (specs/05-flight.md#the-chase-camera).
 * Straight up while the airplane is near enough upright, so the horizon stays level in an
 * ordinary banked turn (up to 45°); the airplane's own up once it's banked past 135° or pointing
 * nearly straight up or down, so the view goes over the top of a loop with it rather than
 * flipping as it passes the vertical. In between it turns from one to the other by angle, at
 * most about 2.3 times as fast as the airplane rolls.
 */
export function chaseUp(view: Vec3, top: Vec3): Vec3 {
  // Straight up, with the part along the line of sight taken off: the up a level horizon has.
  const along = view[1];
  const level: Vec3 = [-along * view[0], 1 - along * view[1], -along * view[2]];
  const steep = Math.hypot(...level);
  if (steep < 1e-6) return top;
  // How far the airplane is banked from that.
  const cos = Math.max(-1, Math.min(1, (level[0] * top[0] + level[1] * top[1] + level[2] * top[2]) / steep));
  const bank = Math.acos(cos);
  // How much of the way to turn with it: all past 135° of bank, none short of 45°; all within
  // about 12° of the vertical, none beyond about 27°.
  const s = Math.max(smoothstep(Math.PI / 4, (3 * Math.PI) / 4, bank), 1 - smoothstep(0.2, 0.45, steep));
  if (s >= 1) return top;
  // That share of the angle between the two (a straight blend turns fastest midway, by angle it turns evenly).
  const a = Math.sin(s * bank),
    b = Math.sin((1 - s) * bank);
  const t = bank < 1e-4 ? s : a / (a + b);
  const up: Vec3 = [(1 - t) * (level[0] / steep) + t * top[0], (1 - t) * (level[1] / steep) + t * top[1], (1 - t) * (level[2] / steep) + t * top[2]];
  const l = Math.hypot(...up) || 1;
  return [up[0] / l, up[1] / l, up[2] / l];
}

/** How quickly the chase camera swings round to a new place behind the airplane, per second. */
export const chaseEase = 12;

/**
 * Eases the chase camera's place relative to the airplane (`from`, m) toward where it should be
 * (`to`) over `dt` s. Relative, not in the world: eased in the world it trailed V/12 behind,
 * 33 m at the F-16's top speed; relative, it stays put however fast the airplane goes and only
 * eases as the view swings round.
 */
export function easeChase(from: Vec3, to: Vec3, dt: number): Vec3 {
  const k = 1 - Math.exp(-dt * chaseEase);
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k];
}

/**
 * A gunner's chase view behind a Humvee or a tank ([military vehicles](../../specs/39-military-vehicles.md)):
 * from behind and above, looking along the aim through a point over the turret, so the crosshair
 * in the middle of the screen sits above the vehicle and the vehicle shows below it.
 */
export const gunnerView = {
  /** How far over the vehicle's top the line of sight passes, m. */
  above: 1.8,
  /** How far back past the vehicle's length the camera sits, m. */
  back: 3.4,
};

/**
 * The gunner's view for a heading `yaw` (0 looks along -z) and a look `pitch`, in a frame with
 * its origin on the ground at the vehicle's center: the camera's `eye` and a point far down the
 * line of sight.
 */
export function gunnerChase(spec: { length: number; height: number }, yaw: number, pitch: number) {
  const p = Math.max(gunnerPitch[0], Math.min(gunnerPitch[1], pitch));
  const dir: Vec3 = [-Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p)];
  const sight: Vec3 = [0, spec.height + gunnerView.above, 0];
  const range = spec.length + gunnerView.back;
  const eye: Vec3 = [sight[0] - dir[0] * range, sight[1] - dir[1] * range, sight[2] - dir[2] * range];
  const target: Vec3 = [sight[0] + dir[0] * 60, sight[1] + dir[1] * 60, sight[2] + dir[2] * 60];
  return { eye, target, range };
}
