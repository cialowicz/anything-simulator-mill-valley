import { petShops } from '../world/pet-sites';
// Shops you can walk into: a spot on the sidewalk in front of each real barber, hair salon
// and clothes or shoe shop, where a barber pole or clothing rack stands.
import { Kind, closestOnSegment, type MillValley } from '../world/map';

export type ShopKind = 'barber' | 'clothes' | 'pet';

export interface Spot {
  kind: ShopKind;
  name: string;
  x: number;
  z: number;
  /** Facing the shop: 0 is north (-z), positive turns left. */
  yaw: number;
  /** The point of interest this spot belongs to. */
  shop?: { name: string; x: number; z: number };
}

const kindOf: Record<string, ShopKind> = { hairdresser: 'barber', barber: 'barber', clothes: 'clothes', shoes: 'clothes' };

/** The sidewalk spot in front of each barber, clothes shop and pet store on the map. */
export function shopSpots(world: MillValley): Spot[] {
  const spots: Spot[] = [];
  for (const poi of world.pois) {
    const kind = kindOf[poi.kind];
    if (!kind) continue;
    // The nearest street, then step from its edge toward the shop onto the sidewalk.
    let best: { x: number; z: number; d: number; width: number } | null = null;
    for (const e of world.edges) {
      if (e.kind < Kind.Primary || e.kind > Kind.Service || e.deck) continue;
      const near = e.points.some((p) => Math.abs(p.x - poi.x) < 120 && Math.abs(p.z - poi.z) < 120);
      if (!near) continue;
      for (let i = 1; i < e.points.length; i++) {
        const c = closestOnSegment(poi.x, poi.z, e.points[i - 1], e.points[i]);
        if (!best || c.distance < best.d) best = { x: c.x, z: c.z, d: c.distance, width: e.width };
      }
    }
    const free = (x: number, z: number) => {
      const y = world.ground(x, z, 1e4).y;
      return !world.solid(x, z, 0.45, y + 0.2, y + 1.7) && !world.roadAt(x, z) && !spots.some((s) => Math.hypot(s.x - x, s.z - z) < 2.5);
    };
    const add = (x: number, z: number, ux: number, uz: number) =>
      spots.push({ kind, name: poi.name, x, z, yaw: Math.atan2(-ux, -uz), shop: { name: poi.name, x: poi.x, z: poi.z } });
    let placed = false;
    if (best && best.d <= 60) {
      const ux = (poi.x - best.x) / (best.d || 1),
        uz = (poi.z - best.z) / (best.d || 1);
      for (let off = best.width / 2 + 1.6; off < Math.min(best.d, best.width / 2 + 8) && !placed; off += 0.4) {
        const x = best.x + ux * off,
          z = best.z + uz * off;
        if (Math.hypot(poi.x - x, poi.z - z) < 40 && free(x, z)) {
          add(x, z, ux, uz);
          placed = true;
        }
      }
    }
    // Otherwise the nearest open ground around the shop itself, facing it.
    for (let r = 2; r <= 20 && !placed; r += 1.5)
      for (let k = 0; k < 16 && !placed; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = poi.x + Math.cos(a) * r,
          z = poi.z + Math.sin(a) * r;
        if (free(x, z)) {
          add(x, z, -Math.cos(a), -Math.sin(a));
          placed = true;
        }
      }
  }
  return [...spots, ...petShops];
}

/** What a shop's prompt calls it. */
export function shopTitle(spot: Spot) {
  return spot.name || (spot.kind === 'barber' ? 'the barber' : 'the shop');
}
