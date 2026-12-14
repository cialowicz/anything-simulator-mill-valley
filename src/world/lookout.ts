// Gardner Lookout, the fire lookout on Mt. Tamalpais's East Peak, and its two hang-glider
// launches (specs/43-flight-challenges.md#gardner-lookout): where the cabin stands, where you
// arrive, where Wren waits, and the cleared slopes off the summit.
import type { MillValley } from './map';

/** A launch: the top of its slope, and the way down it (forward is (−sin yaw, −cos yaw)). */
export interface Launch {
  x: number;
  z: number;
  yaw: number;
}

export interface Lookout {
  /** The summit's highest point. */
  summit: { x: number; y: number; z: number };
  /** The cabin on the summit, its front (−z in its model) toward the east launch. */
  cabin: { x: number; z: number; yaw: number };
  /** Where fast travel sets you down, facing the east launch. */
  arrival: { x: number; z: number; yaw: number };
  /** Where Wren the flight instructor stands. */
  wren: { x: number; z: number; yaw: number };
  east: Launch;
  west: Launch;
}

export const lookoutRules = {
  /** Compass bearings down each launch, degrees (0 north, 90 east). */
  eastBearing: 130,
  westBearing: 245,
  /** How far out from the summit each launch's top is, m. */
  launchOut: 12,
  /** Each launch is cleared of trees this far either side, from 10 m above its top to `length` down it. */
  clear: 32,
  length: 160,
  /** No trees this near the summit, m, so a lookout can see all round (specs/63-fire-season.md#first-smoke). */
  top: 45,
  /** The cabin's footprint, m square. */
  cabin: 5,
};

const yawOf = (bearing: number) => (-bearing * Math.PI) / 180;

/** The lookout, or null on a map without the East Peak. */
export function gardnerLookout(world: MillValley): Lookout | null {
  const peak = world.pois.find((p) => p.kind === 'peak' && p.name === 'Mount Tamalpais East Peak');
  if (!peak) return null;
  const h = (x: number, z: number) => world.terrain.heightAt(x, z);
  // The highest ground within 30 m of the mapped peak.
  let summit = { x: peak.x, y: h(peak.x, peak.z), z: peak.z };
  for (let dx = -30; dx <= 30; dx += 2)
    for (let dz = -30; dz <= 30; dz += 2) {
      if (dx * dx + dz * dz > 900) continue;
      const y = h(peak.x + dx, peak.z + dz);
      if (y > summit.y) summit = { x: peak.x + dx, y, z: peak.z + dz };
    }
  const launch = (bearing: number): Launch => {
    const yaw = yawOf(bearing);
    return { x: summit.x - Math.sin(yaw) * lookoutRules.launchOut, z: summit.z - Math.cos(yaw) * lookoutRules.launchOut, yaw };
  };
  const east = launch(lookoutRules.eastBearing);
  const west = launch(lookoutRules.westBearing);
  // You arrive on the cabin's south side, 5 m out, looking down the east launch.
  const side = yawOf(lookoutRules.eastBearing + 75);
  const arrival = { x: summit.x - Math.sin(side) * 5.5, z: summit.z - Math.cos(side) * 5.5, yaw: 0 };
  arrival.yaw = Math.atan2(-(east.x - arrival.x), -(east.z - arrival.z));
  // Wren stands a little farther round, facing you.
  const round = yawOf(lookoutRules.eastBearing + 115);
  const wren = { x: summit.x - Math.sin(round) * 6, z: summit.z - Math.cos(round) * 6, yaw: 0 };
  wren.yaw = Math.atan2(-(arrival.x - wren.x), -(arrival.z - wren.z));
  return { summit, cabin: { x: summit.x, z: summit.z, yaw: east.yaw }, arrival, wren, east, west };
}

/**
 * Mayor's Lookout's launch (specs/43-flight-challenges.md#more-launches): from the highest
 * ground within 20 m of the viewpoint, 6 m out down the steepest slope that falls the whole
 * way for 150 m. Null on a map without the viewpoint or such a slope.
 */
export function mayorsLaunch(world: MillValley): Launch | null {
  const view = world.pois.find((p) => p.kind === 'viewpoint' && p.name === "Mayor's Lookout");
  if (!view) return null;
  const h = (x: number, z: number) => world.terrain.heightAt(x, z);
  let top = { x: view.x, y: h(view.x, view.z), z: view.z };
  for (let dx = -12; dx <= 12; dx += 2)
    for (let dz = -12; dz <= 12; dz += 2) {
      if (dx * dx + dz * dz > 144) continue;
      const y = h(view.x + dx, view.z + dz);
      if (y > top.y) top = { x: view.x + dx, y, z: view.z + dz };
    }
  let best: Launch | null = null,
    drop = 15;
  for (let bearing = 0; bearing < 360; bearing += 5) {
    const yaw = yawOf(bearing);
    const fx = -Math.sin(yaw),
      fz = -Math.cos(yaw);
    const x = top.x + fx * 6,
      z = top.z + fz * 6;
    const at = (d: number) => h(x + fx * d, z + fz * d);
    let falls = true;
    for (let d = 0; d < 150 && falls; d += 10) if (at(d + 10) > at(d) + 0.3) falls = false;
    // No road down the first stretch.
    for (let d = 0; d <= 40 && falls; d += 4) if (world.roadAt(x + fx * d, z + fz * d)) falls = false;
    if (falls && at(0) - at(60) > drop) {
      drop = at(0) - at(60);
      best = { x, z, yaw };
    }
  }
  return best;
}

/** Whether (x, z) is on the lookout's cleared hilltop. */
export function onSummit(lookout: Lookout | null, x: number, z: number) {
  return !!lookout && Math.hypot(x - lookout.summit.x, z - lookout.summit.z) <= lookoutRules.top;
}

/** Whether (x, z) lies on one of the cleared `launches`, where no tree grows. */
export function onLaunch(launches: readonly Launch[], x: number, z: number) {
  for (const l of launches) {
    const fx = -Math.sin(l.yaw),
      fz = -Math.cos(l.yaw);
    const dx = x - l.x,
      dz = z - l.z;
    const along = dx * fx + dz * fz;
    if (along < -10 || along > lookoutRules.length) continue;
    if (Math.abs(dx * fz - dz * fx) <= lookoutRules.clear) return true;
  }
  return false;
}
