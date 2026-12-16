// How far back a third-person camera can sit: pulled in toward its focus until it's clear of
// the ground and of anything solid (specs/01-browser-prototype.md#camera-and-mouse).
import type { PhysicsWorld } from '../physics/world';

type P3 = { x: number; y: number; z: number };

export const cameraClearance = {
  /** The camera's clearance above the ground, and around it from walls and trees, m. */
  ground: 0.35,
  radius: 0.3,
  /** Samples along the line, then halvings to find the edge between the last two. */
  samples: 16,
  halvings: 8,
  /** How fast the camera eases back out once a wall is gone, of its reach a second. */
  out: 2.5,
};

/**
 * How far from `focus` toward `desired` the camera can be, 0–1: up to the first point where it
 * would touch the ground or something solid, found to within a few millimeters so the camera
 * comes in smoothly as a wall nears instead of in steps of a sixteenth.
 */
export function clearReach(world: Pick<PhysicsWorld, 'ground' | 'solid' | 'ceiling'>, focus: P3, desired: P3): number {
  const C = cameraClearance;
  const blocked = (t: number) => {
    const x = focus.x + (desired.x - focus.x) * t,
      y = focus.y + (desired.y - focus.y) * t,
      z = focus.z + (desired.z - focus.z) * t;
    if (y > focus.y && y + C.radius > (world.ceiling?.(x, z, focus.y) ?? Infinity)) return true;
    return y < world.ground(x, z, y).y + C.ground || world.solid(x, z, C.radius, y - 0.2, y + 0.2) !== null;
  };
  let lo = 0;
  for (let i = 1; i <= C.samples; i++) {
    const t = i / C.samples;
    if (!blocked(t)) {
      lo = t;
      continue;
    }
    let hi = t;
    for (let k = 0; k < C.halvings; k++) {
      const mid = (lo + hi) / 2;
      if (blocked(mid)) hi = mid;
      else lo = mid;
    }
    return lo;
  }
  return 1;
}

/** A camera's reach this frame: in at once (never through a wall), back out at `out` a second. */
export function easeReach(previous: number | null, want: number, dt: number) {
  if (previous === null || want <= previous) return want;
  return Math.min(want, previous + cameraClearance.out * dt);
}
