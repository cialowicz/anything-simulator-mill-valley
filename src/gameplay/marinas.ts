// The marinas ([watercraft](../../specs/40-watercraft.md#where-they-are)): at each, a wooden
// dock from the shore out into water deep enough for its boats, the boats moored along both
// sides of it, bows out toward open water. Like the seaplane base, the docks are laid out at
// load time on whatever water the map build made.
import type { PhysicsWorld } from '../physics/world';
import type { Dock, Place, Point } from '../world/map';
import { hash } from '../world/trees';
import { specs, type BoatSpec, type ModelId } from './vehicles';

export interface Marina {
  name: string;
  /** Where it is, in map meters (from its OpenStreetMap outline). */
  anchor: Point;
  /** The boats moored at its dock. */
  boats: ModelId[];
  /** False where it's no fast-travel place of its own (Mesozoic Mountain's landing is the island's only one). */
  place?: boolean;
}

/** A latitude and longitude in map meters, as the map build projects them (scripts/map-area.mjs). */
export function at(lat: number, lon: number): Point {
  const rad = Math.PI / 180;
  const origin = { lat: 37.90649, lon: -122.54801 };
  return { x: (lon - origin.lon) * rad * 6378137 * Math.cos(origin.lat * rad), z: -(lat - origin.lat) * rad * 6378137 };
}

/**
 * Phoenix Landing's car park on the beach below the west end of Lagunitas Road in Ross
 * (specs/40-watercraft.md#phoenix-landing), as the map build levels it (scripts/made-roads.mjs
 * landingPad): its marina's dock and the second seaplane base's run out from the shore beside it.
 */
export const phoenixLanding: Point = { x: -1902, z: -6402 };

export const marinas: Marina[] = [
  // With Dee's Sea Pickle, kept back until she's built it (specs/49-the-tide-things.md#dees-boat).
  { name: 'Schoonmaker Point Marina', anchor: at(37.86326, -122.49014), boats: ['runabout', 'seaPickle', 'jetski', 'sloop'] },
  { name: 'Clipper Yacht Harbor', anchor: at(37.87004, -122.49887), boats: ['yacht', 'sloop'] },
  { name: 'Richardson Bay Marina', anchor: at(37.8757, -122.50504), boats: ['runabout', 'speedboat', 'jetski'] },
  { name: 'Sausalito Yacht Club', anchor: at(37.85663, -122.47825), boats: ['sloop', 'yacht'] },
  { name: 'Travis Marina', anchor: at(37.83314, -122.47426), boats: ['runabout', 'yacht'] },
  { name: 'Corinthian Yacht Club', anchor: at(37.87154, -122.45725), boats: ['sloop', 'speedboat', 'jetski'] },
  { name: 'Bolinas Lagoon', anchor: at(37.9093, -122.6865), boats: ['runabout', 'jetski'] },
  // Mesozoic Mountain's, on Angel Island (specs/45-mesozoic-mountain.md#the-landing).
  { name: 'Ayala Cove Marina', anchor: at(37.86804, -122.43461), boats: ['speedboat', 'runabout', 'jetski'], place: false },
  // Made up, on the made-up coast (specs/40-watercraft.md#where-they-are): at Phoenix Landing,
  // west of the car park, beside the second seaplane base, and below Duxbury Point Light, which
  // is that dock's fast-travel place.
  { name: 'Phoenix Landing Marina', anchor: { x: -1925, z: -6428 }, boats: ['sloop', 'speedboat', 'runabout', 'jetski'] },
  { name: 'Duxbury Point', anchor: { x: -16880, z: -2290 }, boats: ['runabout', 'jetski'], place: false },
];

export const marinaRules = {
  /** The deck's height above the water. */
  deckHeight: 0.45,
  dockWidth: 2.4,
  /** The shortest and longest dock, shore to end. */
  shortest: 12,
  longest: 110,
  /** How far from the marina to look for water, m. */
  search: 400,
  /** Water under every boat's keel at least this deep, m. */
  underKeel: 0.3,
  /** Between a hull's side and the dock's edge, and between boats end to end, m. */
  gap: 0.6,
  spacing: 1.2,
  /** Open water ahead of the dock's end the boats need to get away, m. */
  ahead: 30,
};

export interface MarinaDock {
  name: string;
  /** Whether fast travel lists it. */
  place: boolean;
  dock: Dock;
  spots: (Place & { model: ModelId })[];
  /** Where you arrive by fast travel: on the dock near its shore end, facing the water. */
  arrival: Place;
}

/** The water a set of boats needs at their moorings: the deepest draft and keel, plus room under it. */
export function mooredDepth(models: ModelId[]) {
  return Math.max(...models.map((m) => (specs[m] as BoatSpec).draft + (specs[m] as BoatSpec).keel)) + marinaRules.underKeel;
}

/**
 * The nearest good dock to the marina: an end in water deep enough for its boats, a shore
 * within reach, room alongside for every boat, and open water ahead. Null if none.
 */
export function marinaDock(world: PhysicsWorld, marina: Marina): MarinaDock | null {
  const r = marinaRules;
  const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, world.waterLevel - 1).y;
  const need = mooredDepth(marina.boats);
  for (let radius = 0; radius <= r.search; radius += 10) {
    const steps = Math.max(1, Math.ceil((2 * Math.PI * radius) / 10));
    for (let k = 0; k < steps; k++) {
      const angle = (k / steps) * 2 * Math.PI;
      const end = { x: marina.anchor.x + Math.cos(angle) * radius, z: marina.anchor.z + Math.sin(angle) * radius };
      if (depth(end.x, end.z) < need) continue;
      const laid = layOut(world, marina, end, depth, need);
      if (laid) return laid;
    }
  }
  return null;
}

function layOut(world: PhysicsWorld, marina: Marina, end: Point, depth: (x: number, z: number) => number, need: number): MarinaDock | null {
  const r = marinaRules;
  // The nearest shore, out of 32 directions.
  let shore: Point | null = null,
    nearest = Infinity;
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * 2 * Math.PI;
    for (let s = 2; s <= r.longest && s < nearest; s += 2) {
      const x = end.x + Math.cos(a) * s,
        z = end.z + Math.sin(a) * s;
      // Solid ground: dry here and on up the bank, where the dock starts.
      const dry = (d: number) => depth(end.x + Math.cos(a) * d, end.z + Math.sin(a) * d) < 0;
      if (dry(s) && dry(s + 2) && dry(s + 4)) {
        shore = { x, z };
        nearest = s;
        break;
      }
    }
  }
  if (!shore || nearest < r.shortest) return null;
  const u = { x: (end.x - shore.x) / nearest, z: (end.z - shore.z) / nearest };
  const n = { x: -u.z, z: u.x };
  const along = (s: number, across: number): Point => ({ x: end.x + u.x * s + n.x * across, z: end.z + u.z * s + n.z * across });
  // Open water ahead, to get away from the dock.
  for (let s = 6; s <= r.ahead; s += 6) for (const side of [-6, 0, 6]) if (depth(along(s, side).x, along(s, side).z) < need) return null;
  // Nothing standing in the way along the dock (houseboats, piers, buildings).
  for (let s = 0; s <= nearest; s += 3) {
    const p = along(-s, 0);
    if (world.solid(p.x, p.z, r.dockWidth / 2, world.waterLevel - 0.5, world.waterLevel + 2)) return null;
  }
  // The boats, alternating sides from the end inward, each its length plus a gap along its side.
  const yaw = Math.atan2(-u.x, -u.z);
  const cursor = { [-1]: 0, [1]: 0 } as Record<number, number>;
  const spots: MarinaDock['spots'] = [];
  const order = [...marina.boats].sort((a, b) => (specs[b] as BoatSpec).length - (specs[a] as BoatSpec).length);
  for (const [i, model] of order.entries()) {
    const spec = specs[model] as BoatSpec;
    const side = i % 2 ? -1 : 1;
    const centre = -(cursor[side] + spec.length / 2 + 0.8);
    cursor[side] += spec.length + r.spacing;
    if (-centre + spec.length / 2 > nearest - 2) return null;
    const across = side * (r.dockWidth / 2 + spec.width / 2 + r.gap);
    const spot = along(centre, across);
    // Deep water under the whole hull, and clear of anything else standing in it.
    for (const a of [-0.55, -0.25, 0, 0.25, 0.55])
      for (const c of [-0.6, 0, 0.6]) {
        const p = along(centre + a * spec.length, across + c * spec.width);
        if (depth(p.x, p.z) < spec.draft + spec.keel + r.underKeel) return null;
      }
    if (world.solid(spot.x, spot.z, spec.width / 2 + 0.3, world.waterLevel - 0.5, world.waterLevel + 1.5)) return null;
    spots.push({ model, x: spot.x, z: spot.z, yaw });
  }
  const deck = world.waterLevel + r.deckHeight;
  // From 4 m up the bank out to the end.
  const a = { x: shore.x - u.x * 4, z: shore.z - u.z * 4 };
  return {
    name: marina.name,
    place: marina.place !== false,
    dock: { a, b: { ...end }, width: r.dockWidth, y: deck, solid: true },
    spots,
    arrival: { x: shore.x + u.x * 3, z: shore.z + u.z * 3, yaw },
  };
}

/**
 * The sailboats at anchor out in Richardson Bay ([watercraft](../../specs/40-watercraft.md#where-they-are)):
 * how many, the least depth, spacing and distances from the airfield's middle and from any dock,
 * and their hull colors.
 */
export const anchorRules = { count: 14, depth: 2.5, apart: 60, airfield: 650, docks: 150, paints: [0xf4f1e8, 0x23466e, 0x9a3b32] };

/** Where the sailboats lie at anchor: the same spots every time, out in the bay. */
export function anchorages(world: PhysicsWorld, docks: readonly Dock[], airfield: readonly [Point, Point]) {
  const r = anchorRules;
  const mid = { x: (airfield[0].x + airfield[1].x) / 2, z: (airfield[0].z + airfield[1].z) / 2 };
  const out: { x: number; z: number; yaw: number; paint: number }[] = [];
  for (let k = 0; k < 600 && out.length < r.count; k++) {
    const x = 1400 + hash(k, 1, 31) * 3200,
      z = 1200 + hash(k, 2, 31) * 2600;
    if (world.waterLevel - world.ground(x, z, world.waterLevel - 1).y < r.depth) continue;
    if (Math.hypot(x - mid.x, z - mid.z) < r.airfield) continue;
    if (docks.some((d) => Math.hypot(x - d.a.x, z - d.a.z) < r.docks || Math.hypot(x - d.b.x, z - d.b.z) < r.docks)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < r.apart)) continue;
    out.push({ x, z, yaw: hash(k, 3, 31) * Math.PI * 2, paint: r.paints[k % r.paints.length] });
  }
  return out;
}
