// Where the streetlights stand: along downtown's main streets, every 32 m, alternating sides
// on the sidewalk, each lamp facing the street.
import { Kind, type MillValley } from './map';

export function streetlightSpots(world: MillValley): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = [];
  for (const e of world.edges) {
    if (e.kind > Kind.Tertiary || e.deck) continue;
    const mid = e.points[e.points.length >> 1];
    if (Math.hypot(mid.x, mid.z) > 900) continue;
    for (let d = 12; d < e.length - 6; d += 32) {
      const p = world.along(e, d);
      const side = Math.floor(d / 32) % 2 ? 1 : -1;
      const off = e.width / 2 + 0.9;
      const x = p.x - p.dz * off * side,
        z = p.z + p.dx * off * side;
      if (world.buildingNear(x, z, 0.8) || world.roadAt(x, z)) continue;
      out.push({ x, z, yaw: Math.atan2(-p.dz * side, p.dx * side) });
    }
  }
  return out;
}
