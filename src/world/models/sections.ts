import type { Vec3 } from '../lowpoly';

/** Transverse trapezoid for a shell that changes height and width along z. */
export function section(z: number, bottom: number, top: number, half: number, upper = half): Vec3[] {
  return [
    [-half, bottom, z],
    [half, bottom, z],
    [upper, top, z],
    [-upper, top, z],
  ];
}
