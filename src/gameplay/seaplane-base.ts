// The seaplane base: a wooden dock run out from the shore nearest Seaplane Adventures on
// Redwood Highway, forking at its end into two fingers, with the de Havilland Beaver moored
// outside one and the Piper Super Cub outside the other, noses toward open water. The fingers
// spread apart, so each airplane taxis straight out clear of the other's wings. The map's water is found at load time, so the base follows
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

/**
 * The second base, at Deer Park Landing on Phoenix Inlet, under the Meadow Club's peninsula
 * (specs/05-flight.md#seaplanes): where the inlet's head opens out south-east, past the marina.
 */
export const deerParkSeaplane: Point = { x: -4660, z: -7150 };

/** The nearer of the seaplane bases to (x, z), for a floatplane heading home. */
export function nearestBase<T extends Point>(bases: readonly T[], x: number, z: number): T | undefined {
  let best: T | undefined;
  for (const b of bases) if (!best || Math.hypot(b.x - x, b.z - z) < Math.hypot(best.x - x, best.z - z)) best = b;
  return best;
}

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
  /** The dock forks at its end into two fingers this long, each turned this far off its line. */
  finger: 12,
  fork: Math.PI / 6,
  /** How far along its finger each airplane's center is moored. */
  moor: 9,
};

export interface SeaplaneBase {
  /** The dock from the shore out to the fork. */
  dock: Dock;
  /** The two fingers from the fork: the Beaver's, then the Cub's. */
  fingers: [Dock, Dock];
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
  // The fork: the Beaver's finger turned toward +n, the Cub's toward −n. Each airplane lies
  // outside its finger, its nose along it, so their high wings reach in over the fingers, and
  // the fingers spread apart, so neither airplane's way out crosses the other's wings.
  const offset = (spec: PlaneSpec) => r.dockWidth / 2 + spec.floats!.x + spec.floats!.width / 2 + r.gap;
  const moorings = ([1, -1] as const).map((side) => {
    const c = Math.cos(r.fork),
      sn = Math.sin(r.fork) * side;
    const f = { x: u.x * c + n.x * sn, z: u.z * c + n.z * sn };
    // Out to the side, away from the other finger.
    const o = { x: (n.x * c - u.x * Math.sin(r.fork)) * side, z: (n.z * c - u.z * Math.sin(r.fork)) * side };
    const spec = side > 0 ? specs.beaver : specs.cub;
    const spot = { x: end.x + f.x * r.moor + o.x * offset(spec), z: end.z + f.z * r.moor + o.z * offset(spec) };
    return { f, o, spec, spot, yaw: Math.atan2(-f.x, -f.z), tip: { x: end.x + f.x * r.finger, z: end.z + f.z * r.finger } };
  });
  for (const { f, o, spec, spot, yaw, tip } of moorings) {
    // The finger out over deep water, and clear water ahead of the airplane to taxi out.
    if (depth(tip.x, tip.z) < r.depth) return null;
    for (let s = 4; s <= r.ahead; s += 4)
      for (const side of [-8, 0, 8]) if (depth(spot.x + f.x * s + o.x * side, spot.z + f.z * s + o.z * side) < r.floatDepth) return null;
    const fl = spec.floats!;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const side of [-1, 0, 1])
      for (const z of [fl.front, (fl.front + fl.back) / 2, fl.back]) {
        const x = spot.x + side * fl.x * c + z * s,
          zz = spot.z - side * fl.x * s + z * c;
        if (depth(x, zz) < r.floatDepth) return null;
      }
    // Wings clear of buildings and anything standing in the water.
    if (world.solid(spot.x, spot.z, spec.wingspan / 2, world.waterLevel, world.waterLevel + spec.height)) return null;
  }
  const deck = world.waterLevel + r.deckHeight;
  // From 4 m up the bank out to the end.
  const a = { x: shore.x - u.x * 4, z: shore.z - u.z * 4 };
  const dock: Dock = { a, b: { ...end }, width: r.dockWidth, y: deck };
  const [beaver, cub] = moorings;
  const finger = (m: (typeof moorings)[number]): Dock => ({ a: { ...end }, b: m.tip, width: r.dockWidth, y: deck });
  return {
    dock,
    fingers: [finger(beaver), finger(cub)],
    spots: { beaver: { ...beaver.spot, yaw: beaver.yaw }, cub: { ...cub.spot, yaw: cub.yaw } },
    arrival: { x: shore.x + u.x * 2, z: shore.z + u.z * 2, yaw: Math.atan2(-u.x, -u.z) },
  };
}
