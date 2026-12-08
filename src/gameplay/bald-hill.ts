// Bald Hill's wild dinosaurs (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs): a herd
// of their own, loose on the island in Phoenix Inlet, with no fence, paddock or story. Apart from
// Mesozoic Mountain's herd (./dinosaurs.ts parkHerd), so either can change without the other.
import type { PhysicsWorld } from '../physics/world';
import type { Point } from '../world/map';
import { Dinosaurs, type HerdPlan } from './dinosaurs';

/** The island, round its summit: its dinosaurs wake while someone is within 600 m of this. */
export const baldHill = { x: -2880, z: -6800, radius: 950 };

/**
 * Is (x, z) on Bald Hill: within its circle, which holds the whole island and its trails and
 * nothing of the mainland across the water. Nobody lives or walks there (no town traffic or
 * townspeople): it's the dinosaurs'.
 */
export function onBaldHill(x: number, z: number) {
  return Math.hypot(x - baldHill.x, z - baldHill.z) < baldHill.radius;
}

/** Its summit, 185 m up, where the T. rex keeps. */
export const baldHillSummit: Point = { x: -2840, z: -6780 };

export const baldHillHerd: HerdPlan = {
  name: 'baldhill',
  // Well past the park's.
  firstId: 1000,
  population: [],
  roamers: [
    ['rex', baldHillSummit, 1],
    // On the wooded slope west of the summit.
    ['raptor', { x: -3240, z: -6680 }, 3],
    ['trike', { x: -2890, z: -6930 }, 2],
    ['parasaur', { x: -2990, z: -6430 }, 3],
    ['stego', { x: -2640, z: -6430 }, 2],
    // On the gentle south shoulder.
    ['brachio', { x: -2890, z: -6280 }, 2],
  ],
  wake: baldHill,
  roam: 90,
  // Where its kinds may live, from the north finger to the south shoulder; each moves on now and then.
  wild: {
    haunts: [
      { x: -2960, z: -7560 },
      { x: -2800, z: -7200 },
      { x: -3200, z: -7100 },
      baldHillSummit,
      { x: -3240, z: -6680 },
      { x: -2520, z: -6800 },
      { x: -2890, z: -6930 },
      { x: -2990, z: -6430 },
      { x: -2640, z: -6430 },
      { x: -2890, z: -6280 },
      { x: -3360, z: -6300 },
      { x: -2900, z: -6050 },
    ],
  },
};

/**
 * Where its two off-roaders wait (fleet.ts finds level ground near each): on a shoulder above the
 * east shore, across the water from Phoenix Landing, and on the flat by the houses at its
 * north-east end.
 */
export const baldHillCars: [landing: Point, north: Point] = [
  { x: -2578, z: -6143 },
  { x: -2420, z: -7175 },
];

/** Bald Hill's herd, or null on a map where Bald Hill isn't an island standing high out of the sea. */
export function baldHillDinos(world: PhysicsWorld, seed = 46): Dinosaurs | null {
  if (world.ground(baldHillSummit.x, baldHillSummit.z, 1e4).y < world.waterLevel + 100) return null;
  return new Dinosaurs({ paddocks: [], fences: [] }, world, { seed, plan: baldHillHerd });
}
