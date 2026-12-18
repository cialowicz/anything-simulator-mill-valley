// Temperatures here describe the visual effect, not the engine simulation (spec 74).
import type { QualityLevel } from '../settings';
import type { Vec3 } from '../world/lowpoly';
import type { PlaneSpec } from './vehicles';

const ports = new Map<PlaneSpec, Vec3[]>();
export function exhausts(plane: PlaneSpec): Vec3[] {
  if (plane.exhausts) return plane.exhausts;
  const found = ports.get(plane);
  if (found) return found;
  const points: Vec3[] = [];
  if (plane.style === 'apache') points.push([-1, 2.25, 1.04], [1, 2.25, 1.04]);
  if (plane.style === 'md500') points.push([0, 1.992, 1.698]);
  if (plane.style === 'cargo') for (const [x, y, z] of plane.propellers!) points.push([x, y - 0.3, z + 5.2]);
  ports.set(plane, points);
  return points;
}

/** Maximum background displacement in pixels at 1080p. */
export function heat(level: QualityLevel, power: number, burner: number, distance: number) {
  if (level === 'low' || power <= 0) return 0;
  const medium = level === 'medium';
  const fade = Math.min(1, Math.max(0, medium ? (60 - distance) / 25 : (100 - distance) / 40));
  return (medium ? 1 : 2) * fade * Math.min(1, Math.sqrt(power) * (0.77 + 0.23 * burner));
}

export function visibleHeat(x: number, y: number, endX: number, endY: number, r: number, width: number, height: number) {
  return r >= 0.5 && Math.min(x, endX) - r < width && Math.max(x, endX) + r > 0 && Math.min(y, endY) - r < height && Math.max(y, endY) + r > 0;
}

export const outletLimit = 8;
export function chooseHeat<T extends { distance: number }>(list: T[]) {
  if (list.length > outletLimit) {
    list.sort((a, b) => a.distance - b.distance);
    list.length = outletLimit;
  }
  return list;
}

type Sample = { count: number; p50: number | null; p95: number | null };
export function withinBudget(off: Sample, on: Sample) {
  return (
    off.count >= 120 &&
    on.count >= 120 &&
    off.p50 !== null &&
    on.p50 !== null &&
    off.p95 !== null &&
    on.p95 !== null &&
    on.p50 <= off.p50 + 0.5 &&
    on.p95 <= off.p95 + 1
  );
}
