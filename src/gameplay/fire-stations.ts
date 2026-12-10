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

/** Where Throckmorton Ridge's crew is laid out against the station's west wall, in meters (specs/42-jobs.md#wildfires). */
export const ridgeCrewRules = {
  /** The wildland engine on the paved drive along the wall: its middle this far up the wall from the south end, and out from it. */
  engine: { along: 9, out: 2.8 },
  /** Captain Hollis by the engine's tail, on the grass between the drive and the Hogback fire road. */
  hollis: { along: 2.5, out: 5.2 },
};

/**
 * The wildland engine and Captain Hollis on Throckmorton Ridge Fire Station's west side: the
 * engine parked along the west wall, nose to the north, and Hollis by its tail facing west, clear
 * of its doors. Null on a map without the station or its building.
 */
export function ridgeCrew(world: MillValley): { engine: Point & { yaw: number }; hollis: Giver } | null {
  const station = throckmortonStation(world);
  if (!station) return null;
  const building = world.buildings.find((b) => contains(b.ring, station));
  if (!building) return null;
  const ring = building.ring;
  const cx = ring.reduce((t, p) => t + p.x, 0) / ring.length;
  // The west wall: the side facing most to the west, by its length.
  let best = -Infinity,
    wall: [Point, Point] = [ring[0], ring[1]];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const west = Math.abs(q.z - p.z) * (p.x + q.x < 2 * cx ? 1 : -1);
    if (west > best) [best, wall] = [west, [p, q]];
  });
  // From its south end (+z is south) toward the north, and out to the west.
  const [south, north] = wall[0].z > wall[1].z ? wall : [wall[1], wall[0]];
  const length = Math.hypot(north.x - south.x, north.z - south.z);
  const up = { x: (north.x - south.x) / length, z: (north.z - south.z) / length };
  const out = up.z < 0 ? { x: up.z, z: -up.x } : { x: -up.z, z: up.x };
  const at = ({ along, out: off }: { along: number; out: number }) => ({ x: south.x + up.x * along + out.x * off, z: south.z + up.z * along + out.z * off });
  // Facing (−sin yaw, −cos yaw): the engine up the wall, Hollis out to the west.
  const engine = { ...at(ridgeCrewRules.engine), yaw: Math.atan2(-up.x, -up.z) };
  const hollis = { ...at(ridgeCrewRules.hollis), yaw: Math.atan2(-out.x, -out.z), shop: 'Throckmorton Ridge Fire Station' };
  return { engine, hollis };
}

/** Whether a point is inside a footprint (even-odd rule). */
function contains(ring: Point[], v: Point) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > v.z !== b.z > v.z && v.x < ((b.x - a.x) * (v.z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}
