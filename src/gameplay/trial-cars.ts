// A car waiting by each time trial's start gate (specs/46-activities-tab.md#where-you-land),
// so the Activities tab can put you beside one.
import { Kind, type MillValley, type Place } from '../world/map';
import { allTrials } from './activity-map';
import { stageCars } from './rally';
import type { ModelId } from './vehicles';

/** How far a trial's car waits from its gate, m (a car starts a trial only from 20 m or more away), and the steepest way in, rise per meter. */
export const trialCarRules = { min: 22, max: 70, slope: 0.25 };

const models: Record<string, ModelId> = { miller: 'coupe', panoramic: 'sedan', camino: 'hatchback', ridge: 'offroad' };

type Clutter = { clutter(x: number, z: number, radius: number): boolean };
type Spot = (near: Place, ok: (x: number, z: number) => boolean) => Place | null;

/** Nothing solid, growing or steeper than 1 in 4 between (x, z) and the gate, so you can drive straight in. */
function clear(world: MillValley, x: number, z: number, gate: { x: number; z: number }, plants?: Clutter) {
  const d = Math.hypot(gate.x - x, gate.z - z);
  let last = world.ground(x, z, 1e4).y;
  for (let s = 0; s < d; s += 1) {
    const px = x + ((gate.x - x) * s) / d,
      pz = z + ((gate.z - z) * s) / d;
    const y = world.ground(px, pz, 1e4).y;
    if (Math.abs(y - last) > trialCarRules.slope) return false;
    last = y;
    if (world.solid(px, pz, 1.2, y + 0.2, y + 1.8) || plants?.clutter(px, pz, 1.2)) return false;
  }
  return true;
}

/**
 * Spots at the side of the streets within reach of the gate, nearest first, each facing along
 * its street toward the gate: for where a slope leaves no room off the road.
 */
function streetSides(world: MillValley, gate: { x: number; z: number }) {
  const out: (Place & { d: number })[] = [];
  for (const e of world.edges) {
    if (e.kind > Kind.Track) continue;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (!length || Math.hypot(a.x - gate.x, a.z - gate.z) > trialCarRules.max + length) continue;
      const ux = (b.x - a.x) / length,
        uz = (b.z - a.z) / length;
      for (let s = 0; s < length; s += 2)
        for (const side of [1, -1]) {
          const across = side * (e.width / 2 - 1.1);
          const x = a.x + ux * s - uz * across,
            z = a.z + uz * s + ux * across;
          const ahead = Math.sign((gate.x - x) * ux + (gate.z - z) * uz) || 1;
          out.push({ x, z, yaw: Math.atan2(-ux * ahead, -uz * ahead), d: Math.hypot(x - gate.x, z - gate.z) });
        }
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * A car for each trial, behind its gate where there's room, facing it. `park` finds a parking
 * spot off the road near a point that `ok` accepts; failing that the car waits at a street's
 * side. Either way it's clear of the vehicles already `taken`.
 */
export function trialCars(world: MillValley, park: Spot, taken: { x: number; z: number }[], plants?: Clutter) {
  return allTrials(world).flatMap(({ plan, trial }) => {
    // A rally stage has its own two, at spots of their own (specs/86-rally-cars.md#where-they-are).
    if ('cars' in plan) return plan.cars.map((spot, i) => ({ id: `trial-${plan.id}-car${i ? `-${i + 1}` : ''}`, model: stageCars[i] as ModelId, ...spot }));
    const { x, z, dx, dz } = trial.start;
    const at = (along: number, across: number): Place => ({ x: x + dx * along - dz * across, z: z + dz * along + dx * across, yaw: 0 });
    const reachable = (px: number, pz: number) => {
      const d = Math.hypot(px - x, pz - z);
      return d >= trialCarRules.min && d <= trialCarRules.max && clear(world, px, pz, trial.start, plants);
    };
    const behind = (px: number, pz: number) => (px - x) * dx + (pz - z) * dz < 0 && reachable(px, pz);
    const search: [Place, (px: number, pz: number) => boolean][] = [
      ...[at(-30, 0), at(-45, 0), at(-30, 20), at(-30, -20)].map((near) => [near, behind] as [Place, typeof behind]),
      // No room behind it: anywhere around.
      ...[at(0, 30), at(0, -30), at(30, 0), at(45, 0), at(-45, 0)].map((near) => [near, reachable] as [Place, typeof reachable]),
    ];
    const car = (spot: Place, yaw: number) => [{ id: `trial-${plan.id}-car`, model: models[plan.id] ?? ('hatchback' as ModelId), x: spot.x, z: spot.z, yaw }];
    for (const [near, ok] of search) {
      const spot = park(near, ok);
      if (spot) return car(spot, Math.atan2(spot.x - x, spot.z - z));
    }
    const free = (s: Place) => !taken.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 4.5);
    const sides = streetSides(world, trial.start);
    const side = sides.find((s) => behind(s.x, s.z) && free(s)) ?? sides.find((s) => reachable(s.x, s.z) && free(s));
    return side ? car(side, side.yaw) : [];
  });
}
