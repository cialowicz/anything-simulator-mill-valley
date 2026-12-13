// Close wildlife in the bay (spec 62). Each species shares its mesh, bind pose and
// weights. Only the angles of the two moving joints differ from actor to actor.
import type { SeaKind } from '../../gameplay/sealife';
import { seaModel } from './sealife';

export type Swimmer = 'shark' | 'ray' | 'seal';
export const swimLimit = 6;

/** Approximate long axis in render pixels. A zero focal length disables close detail. */
export function closeSwimmer(kind: SeaKind, distance: number, focal: number, close: boolean): kind is Swimmer {
  if (kind !== 'shark' && kind !== 'ray' && kind !== 'seal') return false;
  const size = kind === 'ray' ? 1.7 : kind === 'seal' ? 1.9 : 2;
  return focal > 0 && size * focal >= Math.max(0.1, distance) * (close ? 78 : 105);
}

/** Rays bend about z. Sharks sweep about y. Seals undulate about x. */
export function swimAngles(kind: Swimmer, time: number, down: boolean): [number, number] {
  if (down) return [0, 0];
  if (kind === 'ray') {
    const flap = Math.sin(time * 2.2) * 19;
    return [-flap, flap];
  }
  const stroke = time * 3;
  return [Math.sin(stroke) * 9, Math.sin(stroke - 0.9) * (kind === 'seal' ? 16 : 23)];
}

export function swimSkin(kind: Swimmer) {
  const mesh = seaModel(kind, 0, true);
  const ray = kind === 'ray';
  const rest = [
    { x: 0, y: 0, z: 0 },
    { x: ray ? -0.14 : 0, y: 0, z: ray ? 0 : 0.12 },
    { x: ray ? 0.14 : 0, y: 0, z: ray ? 0 : 0.57 },
  ];
  const joints: number[] = [], weights: number[] = [];
  const ramp = (t: number) => Math.max(0, Math.min(1, t));
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], z = mesh.positions[i + 2];
    const body = ray ? ramp((Math.abs(x) - 0.14) / 0.54) : ramp((z - 0.08) / 0.4);
    const tip = ray ? (x > 0 ? body : 0) : ramp((z - 0.5) / 0.34);
    joints.push(0, 1, 2, 0);
    weights.push(1 - body, body - tip, tip, 0);
  }
  return { mesh, rest, joints, weights, names: ['center', 'first', 'second'] };
}
