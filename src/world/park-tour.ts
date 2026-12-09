// Where Mesozoic Mountain's lamps stand (specs/45-mesozoic-mountain.md#lights): along Perimeter
// Road, Fire Road, the last stretch of track to each ranger hut (the tour's stops, where you see
// them die) and the road up from the landing, floodlights at the exhibit signs, porch lamps on the
// huts and an amber lamp on every third fence post. The game lights them while the power is on.
import { closestOnSegment, Kind, pointInRing, type MillValley, type Point } from './map';
import { island, mesozoicRules, onIsland, type MesozoicPark } from './mesozoic';
import { exhibitSizes, hutSize } from './models/mesozoic';

/** Which of the park's circuits a lamp is on; the breakers bring them back in this order. */
export const lampZones = ['road', 'exhibit', 'fence'] as const;
export type LampZone = (typeof lampZones)[number];

export interface Lamp {
  zone: LampZone;
  x: number;
  /** The bulb's height (world). */
  y: number;
  z: number;
  /** The ground under it, for its post. */
  ground: number;
}

/** About how far apart the road lamps are, their height and how far off the road's edge, m. */
export const lampSpacing = 36;
export const lampRules = { height: 1.5, off: 0.9, landing: 700, hut: 200 };

export function parkLamps(world: MillValley, park: MesozoicPark): Lamp[] {
  const ground = (x: number, z: number) => world.ground(x, z, 1e4).y;
  // The ways about the island, to keep the lamps off them all.
  const near = world.edges.filter((e) => e.points.some((p) => Math.hypot(p.x - island.x, p.z - island.z) < island.radius + 100));
  const onWay = (p: Point) =>
    near.some((e) => e.points.some((b, i) => i > 0 && closestOnSegment(p.x, p.z, e.points[i - 1], b).distance < e.width / 2 + 0.4));
  const rings = park.fences.map((runs) => runs.map((r) => r.a));
  const penned = (p: Point) =>
    park.paddocks.some((q, i) => Math.hypot(p.x - q.x, p.z - q.z) < q.radius * 1.2 && (pointInRing(rings[i], p.x, p.z) || park.fences[i].some((r) => closestOnSegment(p.x, p.z, r.a, r.b).distance < 1.5)));
  const lamps: Lamp[] = [];
  const add = (zone: LampZone, x: number, z: number, height: number) => {
    const g = ground(x, z);
    lamps.push({ zone, x, z, y: g + height, ground: g });
  };

  // The road lamps, alternating sides.
  const main = near.filter(
    (e) => e.name === 'Perimeter Road' || e.name === 'Fire Road' || (e.kind === Kind.Residential && e.points.some((p) => Math.hypot(p.x - park.gate.x, p.z - park.gate.z) < lampRules.landing)),
  );
  // And the last stretch of every track up to a ranger hut (the tour's stops among them).
  const byHut = (p: Point) => park.huts.some((h) => Math.hypot(p.x - h.x, p.z - h.z) < lampRules.hut);
  const tracks = near.filter((e) => !main.includes(e) && e.kind <= Kind.Track && e.points.some(byHut));
  const placed: Point[] = [];
  let side = 1;
  for (const e of [...main, ...tracks]) {
    const all = main.includes(e);
    let left = lampSpacing / 2;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      let at = left;
      for (; at < length; at += lampSpacing) {
        const ux = (b.x - a.x) / length,
          uz = (b.z - a.z) / length;
        const out = e.width / 2 + lampRules.off;
        side = -side;
        const spot = [side, -side]
          .map((s) => ({ x: a.x + ux * at - uz * s * out, z: a.z + uz * at + ux * s * out }))
          .find((p) => (all || byHut(p)) && onIsland(p.x, p.z) && ground(p.x, p.z) > world.waterLevel + 0.4 && !onWay(p) && !penned(p) && placed.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > lampSpacing / 3));
        if (!spot) continue;
        placed.push(spot);
        add('road', spot.x, spot.z, lampRules.height);
      }
      left = at - length;
    }
  }

  // Floodlights at each end of each sign, a little in front, and a porch lamp over each hut door.
  for (const e of park.exhibits ?? []) {
    const c = Math.cos(e.yaw),
      s = Math.sin(e.yaw);
    const half = exhibitSizes.board[0] / 2 - 0.3;
    for (const x of [-half, half]) {
      const z = -0.35;
      add('exhibit', e.x + c * x + s * z, e.z - s * x + c * z, exhibitSizes.foot + exhibitSizes.board[1] + 0.25);
    }
  }
  for (const h of park.huts) {
    const d = hutSize.depth / 2 + 0.12;
    add('exhibit', h.x - Math.sin(h.yaw) * d, h.z - Math.cos(h.yaw) * d, hutSize.eave - 0.15);
  }

  // Along the tops of the fences.
  for (const runs of park.fences) for (let i = 0; i < runs.length; i += 3) add('fence', runs[i].a.x, runs[i].a.z, mesozoicRules.fenceHeight + 0.12);
  return lamps;
}
