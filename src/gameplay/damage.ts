// Car damage: condition lost in crashes, the stages from steam to a wrecked engine, and
// dents pressed into a car's own copy of its body mesh.
import type { VehicleSpec } from './vehicles';

export const damageRules = {
  /** Impacts up to this speed (m/s) are free. */
  free: 4,
  /** Condition lost per m/s over `free`. */
  perSpeed: 3,
  steam: 60,
  smoke: 30,
  /** Engine power below the smoke threshold. */
  weakPower: 0.6,
  dentRadius: 1.2,
  /** Dent depth per m/s over `free`. */
  dentPerSpeed: 0.04,
  /** Deepest any point can be pushed in, in meters. */
  maxDent: 0.25,
};

export type Stage = 'fine' | 'steam' | 'smoke' | 'wrecked';

export interface Dent {
  /** Contact point in the model frame. */
  point: [number, number, number];
  /** Unit direction to push the body in, in the model frame. */
  normal: [number, number, number];
  depth: number;
}

export const conditionLoss = (impact: number) => Math.max(0, impact - damageRules.free) * damageRules.perSpeed;

export function stage(condition: number): Stage {
  if (condition <= 0) return 'wrecked';
  if (condition < damageRules.smoke) return 'smoke';
  if (condition < damageRules.steam) return 'steam';
  return 'fine';
}

export function enginePower(condition: number) {
  const s = stage(condition);
  return s === 'wrecked' ? 0 : s === 'smoke' ? damageRules.weakPower : 1;
}

/** Where the engine sits in the model frame: the back of the Maluch, the front of the rest. */
export function engineAt(spec: VehicleSpec): [number, number, number] {
  // A boat's engine is at its stern: the outboard on the transom, or inboards under the cockpit.
  if (spec.kind === 'boat') return [0, spec.depth + 0.2, spec.length * 0.4];
  if (spec.kind !== 'car') return [0, 1.2, -2];
  const { length, height } = spec;
  return spec.style === 'maluch' ? [0, height * 0.55, length / 2 - 0.45] : [0, height * 0.5, -length / 2 + 0.55];
}

/** Presses a dent into `positions` (flat xyz), limited to `maxDent` from `original`. */
export function dent(positions: number[] | Float32Array, original: ArrayLike<number>, d: Dent) {
  const r = damageRules.dentRadius,
    max = damageRules.maxDent;
  const [px, py, pz] = d.point,
    [nx, ny, nz] = d.normal;
  for (let i = 0; i < positions.length; i += 3) {
    const dist = Math.hypot(positions[i] - px, positions[i + 1] - py, positions[i + 2] - pz);
    if (dist >= r) continue;
    const push = d.depth * (1 - dist / r);
    let x = positions[i] + nx * push,
      y = positions[i + 1] + ny * push,
      z = positions[i + 2] + nz * push;
    const ox = x - original[i],
      oy = y - original[i + 1],
      oz = z - original[i + 2];
    const moved = Math.hypot(ox, oy, oz);
    if (moved > max) {
      const k = max / moved;
      x = original[i] + ox * k;
      y = original[i + 1] + oy * k;
      z = original[i + 2] + oz * k;
    }
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = z;
  }
}
