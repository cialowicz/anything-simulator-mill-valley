// The low seawall along Shore Drive's seaward side (specs/03-mill-valley-map.md#made-up-roads):
// concrete, its top a little above the road, its face down past the beach below. Solid to
// cars and people, like the park's fences.
import { boxCollider, placeColliders, type Obstacle } from '../physics/world';
import { MeshData, orientToward, type Vec3 } from './lowpoly';

export const seawallRules = {
  /** Thickness, m. */
  thickness: 0.45,
  /** How far its face runs down below its top, m: past the road, down to the beach. */
  depth: 3.5,
};

/** A point along a seawall and the height of its top there. */
export interface WallPoint {
  x: number;
  z: number;
  top: number;
}

/** Its solid parts: an upright slab along each stretch, from its foot to the higher top. */
export function seawallObstacles(wall: WallPoint[]): Obstacle[] {
  return wall.slice(1).flatMap((b, i) => {
    const a = wall[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const top = Math.max(a.top, b.top),
      foot = Math.min(a.top, b.top) - seawallRules.depth;
    // A box's width runs along its x axis.
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    return placeColliders([boxCollider(0, 0, length + 0.1, seawallRules.thickness, top - foot)], (a.x + b.x) / 2, (a.z + b.z) / 2, yaw, foot);
  });
}

const face = 0xb3ad9f,
  coping = 0xcfcabd;

/** The walls: both faces and a coping along the top, following each wall's points. */
export function seawallMesh(walls: WallPoint[][]) {
  const m = new MeshData();
  const t = seawallRules.thickness / 2;
  for (const wall of walls)
    for (let i = 1; i < wall.length; i++) {
      const a = wall[i - 1],
        b = wall[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      // Across the wall, to its left (the sea side, as the road runs).
      const nx = (b.z - a.z) / length,
        nz = -(b.x - a.x) / length;
      const at = (p: WallPoint, side: number, y: number): Vec3 => [p.x + nx * side, y, p.z + nz * side];
      for (const side of [-t, t]) {
        const out: Vec3 = [(a.x + b.x) / 2 + nx * side * 40, (a.top + b.top) / 2, (a.z + b.z) / 2 + nz * side * 40];
        m.polygon(orientToward([at(a, side, a.top - seawallRules.depth), at(b, side, b.top - seawallRules.depth), at(b, side, b.top), at(a, side, a.top)], out), face);
      }
      const up: Vec3 = [(a.x + b.x) / 2, (a.top + b.top) / 2 + 40, (a.z + b.z) / 2];
      m.polygon(orientToward([at(a, -t - 0.05, a.top), at(b, -t - 0.05, b.top), at(b, t + 0.05, b.top), at(a, t + 0.05, a.top)], up), coping);
    }
  return m;
}
