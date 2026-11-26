// Where the chase camera sits behind an airplane. Kept free of the renderer so tests can check it.
import { gunnerPitch } from '../gameplay/turrets';
import type { PlaneSpec } from '../gameplay/vehicles';

type Vec3 = [number, number, number];

/** Light airplanes' chase: 14.5 m back, raised by a fifth of that. */
const light = { range: 14.5, rise: 0.2 };

/**
 * The chase camera behind an airplane flying along `aim` (a unit vector), in the model frame
 * with its origin on the ground below the center of gravity: the camera's `eye`, the point it
 * looks at, and its distance back. Each airplane can set its own (`spec.chase`); the C-130
 * sits far enough back, and high enough, to see the whole airplane over its tail fin.
 */
export function planeChase(spec: PlaneSpec, aim: Vec3) {
  const { range, rise } = spec.chase ?? light;
  const focus: Vec3 = [0, spec.cgHeight, 0];
  const eye: Vec3 = [focus[0] - aim[0] * range, focus[1] - aim[1] * range + range * rise, focus[2] - aim[2] * range];
  const target: Vec3 = [focus[0] + aim[0] * 40, focus[1] + aim[1] * 40 + 2, focus[2] + aim[2] * 40];
  return { eye, target, range };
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
