// The seaplane base: a wooden dock run out from the shore nearest Seaplane Adventures on
// Redwood Highway, with the de Havilland Beaver and the Piper Super Cub moored either side
// of it, noses toward open water. The map's water is found at load time, so the base follows
// the shoreline wherever the map build puts it.
import type { PhysicsWorld } from '../physics/world';
import { type Dock, type Place, type Point } from '../world/map';
export { dockGround, type Dock } from '../world/map';
import { specs, type PlaneSpec } from './vehicles';

/**
 * Seaplane Adventures' hangar on Redwood Highway (37.8789° N, 122.5134° W), in map meters.
 * The bay reaches the shore in front of it (the map build floods the mud flats out to the
 * coastline), so the dock runs out right off the hangar.
 */
export const seaplaneAnchor: Point = { x: 3041, z: 3068 };

export const mooringRules = {
  /** The dock's end stands in water at least this deep. */
  depth: 1.5,
  /** Water under each moored airplane's floats at least this deep. */
  floatDepth: 0.85,
  /** The deck's height above the water. */
  deckHeight: 0.45,
  dockWidth: 2.4,
  /** The longest dock, shore to end. */
  longest: 60,
  /** How far from the anchor to look for water. */
  search: 1200,
  /** Space between a float's outer edge and the dock's edge. */
  gap: 0.85,
  /** A road at most this far from the dock's shore end. */
  roadReach: 80,
  /** Water at least this long straight ahead of the moored airplanes, for a take-off run. */
  run: 300,
  /** How far the dock may turn from straight out from the shore, toward the longest run. */
  swing: Math.PI / 4,
  /** Open water the airplanes need ahead of them to taxi out. */
  ahead: 40,
};

export interface SeaplaneBase {
  dock: Dock;
  spots: { beaver: Place; cub: Place };
  /** Where you arrive by fast travel: on the dock, near its shore end, facing the water. */
  arrival: Place;
  /** The nearest point on a road, when one was asked for. */
  road?: Point;
}

/**
 * Finds the nearest good mooring to `anchor`: water deep enough for the dock's end, a shore
 * within reach, room under both airplanes' floats and clear water ahead. Null if none.
 */
export function seaplaneBase(world: PhysicsWorld, anchor: Point, road?: (x: number, z: number) => Point | null): SeaplaneBase | null {
  const r = mooringRules;
  const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, 1e4).y;
  for (let radius = 10; radius <= r.search; radius += 10) {
    const steps = Math.ceil((2 * Math.PI * radius) / 10);
    for (let k = 0; k < steps; k++) {
      const angle = (k / steps) * 2 * Math.PI;
      const end = { x: anchor.x + Math.cos(angle) * radius, z: anchor.z + Math.sin(angle) * radius };
      if (depth(end.x, end.z) < r.depth) continue;
      const base = layOut(world, end, depth);
      if (!base) continue;
      // Somewhere you can drive to: a road near the dock's shore end.
      const access = road?.(base.dock.a.x, base.dock.a.z);
      if (road && !access) continue;
      return access ? { ...base, road: access } : base;
    }
  }
  return null;
}

function layOut(world: PhysicsWorld, end: Point, depth: (x: number, z: number) => number): SeaplaneBase | null {
  const r = mooringRules;
  // The nearest shore: march out in 32 directions until the ground is above the water.
  let shore: Point | null = null,
    nearest = Infinity;
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * 2 * Math.PI;
    for (let s = 2; s <= r.longest && s < nearest; s += 2) {
      const x = end.x + Math.cos(a) * s,
        z = end.z + Math.sin(a) * s;
      if (depth(x, z) < 0) {
        shore = { x, z };
        nearest = s;
        break;
      }
    }
  }
  if (!shore || nearest < 14) return null;
  // Out from the shore (`out`), turned up to 45° toward the longest stretch of open water, so
  // the moored airplanes point down their take-off run.
  const out = Math.atan2(end.z - shore.z, end.x - shore.x);
  let best: { run: number; turn: number; length: number } | null = null;
  for (let turn = -r.swing; turn <= r.swing + 1e-9; turn += r.swing / 9) {
    const a = out + turn;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    let length = 0;
    while (length <= r.longest && depth(end.x - dx * length, end.z - dz * length) >= 0) length += 2;
    if (length > r.longest || length < 14) continue;
    let run = 0;
    while (run < r.run * 2 && depth(end.x + dx * (run + 5), end.z + dz * (run + 5)) >= r.floatDepth) run += 5;
    if (!best || run > best.run + 20 || (run > best.run - 20 && Math.abs(turn) < Math.abs(best.turn))) best = { run, turn, length };
  }
  if (!best || best.run < r.run) return null;
  nearest = best.length;
  const u = { x: Math.cos(out + best.turn), z: Math.sin(out + best.turn) };
  shore = { x: end.x - u.x * nearest, z: end.z - u.z * nearest };
  const n = { x: -u.z, z: u.x };
  const yaw = Math.atan2(-u.x, -u.z);
  const at = (along: number, across: number): Point => ({ x: end.x + u.x * along + n.x * across, z: end.z + u.z * along + n.z * across });
  // Clear water ahead to taxi out.
  for (let s = 4; s <= r.ahead; s += 4) for (const side of [-8, 0, 8]) if (depth(at(s, side).x, at(s, side).z) < r.floatDepth) return null;
  // The Beaver at the end on one side, the Cub a little nearer the shore on the other, so
  // their high wings, which reach out over the dock, never overlap.
  const offset = (spec: PlaneSpec) => r.dockWidth / 2 + spec.floats!.x + spec.floats!.width / 2 + r.gap;
  const beaver = at(-5, offset(specs.beaver));
  const cub = at(-12.5, -offset(specs.cub));
  for (const [spot, spec] of [
    [beaver, specs.beaver],
    [cub, specs.cub],
  ] as [Point, PlaneSpec][]) {
    const f = spec.floats!;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const side of [-1, 0, 1])
      for (const z of [f.front, (f.front + f.back) / 2, f.back]) {
        const x = spot.x + side * f.x * c + z * s,
          zz = spot.z - side * f.x * s + z * c;
        if (depth(x, zz) < r.floatDepth) return null;
      }
    // Wings clear of buildings and anything standing in the water.
    if (world.solid(spot.x, spot.z, spec.wingspan / 2, world.waterLevel, world.waterLevel + spec.height)) return null;
  }
  const deck = world.waterLevel + r.deckHeight;
  // From 4 m up the bank out to the end.
  const a = { x: shore.x - u.x * 4, z: shore.z - u.z * 4 };
  const dock: Dock = { a, b: { ...end }, width: r.dockWidth, y: deck };
  return {
    dock,
    spots: { beaver: { ...beaver, yaw }, cub: { ...cub, yaw } },
    arrival: { x: shore.x + u.x * 2, z: shore.z + u.z * 2, yaw },
  };
}
