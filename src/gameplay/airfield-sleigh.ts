// The sleigh at the airfield (specs/48-seasons.md#the-sleigh-at-the-airfield): in winter the
// Iskra at Richardson Bay Airfield is put away and a reindeer sleigh stands on its spot, free to
// fly. Swapping waits on you: never from under you, and never one parked on top of the other.
import type { Layout, ParkingSpot } from './fleet';

export const airfieldSleigh = {
  id: 'airfield-sleigh',
  /** The vehicle it stands in for. */
  jet: 'jet',
  /** Within this of the spot (m), a vehicle is on it: it goes at once, and blocks the other. */
  onSpot: 15,
  /** Left off its spot, an out-of-season vehicle goes once you're this far from it (m). */
  leave: 150,
} as const;

/** Where the airfield's sleigh parks: on the Iskra's spot, facing the same way. */
export function airfieldSleighSpot(layout: Pick<Layout, 'vehicles'>): ParkingSpot | null {
  const jet = layout.vehicles.find((v) => v.id === airfieldSleigh.jet);
  return jet ? { id: airfieldSleigh.id, model: 'sleigh', x: jet.x, z: jet.z, yaw: jet.yaw } : null;
}

/** One of the two, out in the world: where it stands, and whether you're aboard. */
export interface SwapOut {
  x: number;
  z: number;
  aboard: boolean;
}

/**
 * This frame's swap: whether to put the Iskra away ('lock') or bring it back ('unlock'), and to
 * park the sleigh or send it home. `jet` and `sleigh` are null when not out; `you` is where you are.
 */
export function airfieldSwap(winter: boolean, jet: SwapOut | null, sleigh: SwapOut | null, you: { x: number; z: number }, spot: { x: number; z: number }) {
  const r = airfieldSleigh;
  const onSpot = (o: SwapOut) => Math.hypot(o.x - spot.x, o.z - spot.z) < r.onSpot;
  const goes = (o: SwapOut | null) => !!o && !o.aboard && (onSpot(o) || Math.hypot(o.x - you.x, o.z - you.z) > r.leave);
  const leaving = winter ? jet : sleigh;
  const going = goes(leaving);
  const blocked = !!leaving && !going && onSpot(leaving);
  const coming = !(winter ? sleigh : jet) && !blocked;
  return winter ? { jet: going ? ('lock' as const) : null, sleigh: coming ? ('park' as const) : null } : { jet: coming ? ('unlock' as const) : null, sleigh: going ? ('drop' as const) : null };
}
