// The fire stations the game uses (specs/42-jobs.md#fires, specs/13-navigation.md#places): the
// one nearest downtown, where Chief Ruiz and Dana stand by the fire engine, and Throckmorton
// Ridge's, up on Panoramic Highway, home of the wildfire crew.
import type { MillValley, Point } from '../world/map';
import { clearSpot } from './story-map';

type Giver = Point & { yaw: number; shop: string };

/** The map's fire station nearest downtown, or null on a map without one. */
export function downtownFireStation(world: MillValley) {
  return world.pois.filter((p) => p.kind === 'fire_station').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? null;
}

/** The map's Throckmorton Fire Station, or null on a map without it. */
export function throckmortonStation(world: MillValley) {
  return world.pois.find((p) => p.kind === 'fire_station' && p.name === 'Throckmorton Fire Station') ?? null;
}

/**
 * Dana the paramedic by the downtown station, facing the street, and Chief Ruiz 3 m to her side
 * (specs/42-jobs.md). Off the map's stations, somewhere out of the way.
 */
export function fireCrew(world: MillValley): { dana: Giver; ruiz: Giver } {
  const poi = downtownFireStation(world) ?? { x: -60, z: 60, name: '' };
  const spot = clearSpot(world, poi, [], { min: 2, max: 30 }) ?? poi;
  const curb = world.streetNear(spot.x, spot.z, 40);
  const dana = { x: spot.x, z: spot.z, yaw: curb ? Math.atan2(spot.x - curb.x, spot.z - curb.z) : 0, shop: poi.name || 'the fire station' };
  const ruiz = { ...dana, x: dana.x + Math.cos(dana.yaw) * 3, z: dana.z - Math.sin(dana.yaw) * 3 };
  return { dana, ruiz };
}
