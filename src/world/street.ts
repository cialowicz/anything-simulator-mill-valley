// Where the streetlights stand: along downtown's main streets every 32 m, and along every
// street wherever the town is dense (Mill Valley's neighborhoods and the other towns) every
// 40 m, alternating sides on the sidewalk, each lamp facing the street. Trails, fire roads and
// empty country roads stay dark. See specs/12-day-and-night.md#streetlights.
import type { TrafficControl } from '../gameplay/traffic-control';
import { Kind, roadLift, type MillValley } from './map';

/** A pool triangle can span from verge to pavement. Drape both ends at
 * road height so it cannot sink into the lane between samples. Keep decks. */
export function streetlightSurface(terrain: number, ground: number) {
  return Math.max(terrain + roadLift[Kind.Motorway], ground);
}

export const streetlightRules = {
  /** Buildings within `reach` that make a street dense enough to light… */
  dense: 20,
  /** …or a main road (tertiary and up). */
  denseMain: 8,
  reach: 75,
  /** Spacing on downtown's main streets, and on lit streets elsewhere, m. */
  downtown: 32,
  elsewhere: 40,
  /** Downtown is this close to the origin, m. */
  downtownRadius: 900,
};

/** How many buildings stand within `streetlightRules.reach` of a point, by their centers. */
export function buildingDensity(world: MillValley) {
  const cell = 25;
  const counts = new Map<number, number>();
  const key = (i: number, j: number) => i * 100003 + j;
  const centers: { x: number; z: number }[] = [];
  for (const b of world.buildings) {
    const x = (b.minX + b.maxX) / 2,
      z = (b.minZ + b.maxZ) / 2;
    centers.push({ x, z });
    const k = key(Math.floor(x / cell), Math.floor(z / cell));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const reach = streetlightRules.reach;
  const span = Math.ceil(reach / cell);
  return (x: number, z: number) => {
    const ci = Math.floor(x / cell),
      cj = Math.floor(z / cell);
    let n = 0;
    for (let i = ci - span; i <= ci + span; i++)
      for (let j = cj - span; j <= cj + span; j++) {
        // Cells whose middle lies within reach.
        const mx = (i + 0.5) * cell - x,
          mz = (j + 0.5) * cell - z;
        if (Math.hypot(mx, mz) <= reach) n += counts.get(key(i, j)) ?? 0;
      }
    return n;
  };
}

export function streetlightSpots(world: MillValley): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = [];
  const density = buildingDensity(world);
  const r = streetlightRules;
  for (const e of world.edges) {
    if (e.kind > Kind.Residential || e.deck) continue;
    const mid = e.points[e.points.length >> 1];
    const downtown = e.kind <= Kind.Tertiary && Math.hypot(mid.x, mid.z) <= r.downtownRadius;
    const spacing = downtown ? r.downtown : r.elsewhere;
    for (let d = 12; d < e.length - 6; d += spacing) {
      const p = world.along(e, d);
      const side = Math.floor(d / spacing) % 2 ? 1 : -1;
      const off = e.width / 2 + 0.9;
      const x = p.x - p.dz * off * side,
        z = p.z + p.dx * off * side;
      if (!downtown && density(x, z) < (e.kind <= Kind.Tertiary ? r.denseMain : r.dense)) continue;
      if (world.buildingNear(x, z, 0.8) || world.roadAt(x, z)) continue;
      out.push({ x, z, yaw: Math.atan2(-p.dz * side, p.dx * side) });
    }
  }
  return out;
}

/** Ordered identically for the LAN host and browsers so pole IDs agree. */
export function roadPoles(world: MillValley, control: TrafficControl) {
  return [
    ...streetlightSpots(world).map((l) => ({ kind: 'streetlight' as const, ...l })),
    ...control.approaches.map((a) => {
      const p = control.post(a);
      return { kind: a.kind === 'stop' ? ('stopSign' as const) : ('signal' as const), x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz) };
    }),
  ];
}
