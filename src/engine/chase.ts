// Where the chase camera sits behind an airplane. Kept free of the renderer so tests can check it.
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
