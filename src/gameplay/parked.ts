// Parked cars all over town: half on the shoulder of residential streets, and now and then in
// a house's driveway. Every model but the bikes, in many colors, never the same model and
// color close together. Placement comes from the map, so it's the same every time.
import { Kind, closestOnSegment, onApronPavement, type MillValley } from '../world/map';
import { hash } from '../world/trees';
import { onIsland } from '../world/mesozoic';
import type { Clutter } from './fleet';
import { specs, type CarStyle } from './vehicles';

export interface ParkedSpot {
  id: number;
  style: CarStyle;
  paint: number;
  x: number;
  z: number;
  yaw: number;
  where: 'curb' | 'driveway';
}

export const parkedRules = {
  /** Average gap between curb cars along a street, m. */
  gap: 70,
  /** A curb car's middle sits this far outside the street's edge, clear of traffic's lane. */
  shoulder: 0.55,
  /** No curb car within this of a junction, m. */
  junction: 15,
  /** Steepest street to park on. */
  grade: 0.08,
  /** Least distance between parked cars, m. */
  spacing: 6,
  /** One house in this many has a car in its driveway. */
  driveways: 8,
  /** Clearance from the street and the house front in a driveway, m. */
  clearance: 2,
  /** No two cars of the same model within this share a paint, m. */
  colorRange: 80,
  /** Within this of the player, a parked car is a real vehicle; untouched ones go back to scenery beyond `release`. */
  live: 60,
  release: 120,
};

export const parkedStyles: CarStyle[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'pickup', 'sedan', 'sport', 'suv', 'wagon', 'maluch', 'rs6'];
export const parkedPaints = [
  0xd8d8d4, 0x2b2f36, 0x9aa3ab, 0xb33a35, 0x2f5f9e, 0xe6e0cf, 0x3f6b4c, 0xc9a24a, 0x6e4a7e, 0x5e86a8, 0xe07b39, 0x7f2a2a,
];

/** Where the parked cars are, for this map, avoiding `keepClear` circles. */
export function parkedCars(world: MillValley, options: { keepClear?: { x: number; z: number; r: number }[]; plants?: Clutter } = {}): ParkedSpot[] {
  const keep = options.keepClear ?? [];
  const out: ParkedSpot[] = [];
  // A coarse grid of what's already placed, for spacing and colors.
  const G = 40;
  const grid = new Map<number, ParkedSpot[]>();
  const key = (x: number, z: number) => Math.floor(x / G) * 100000 + Math.floor(z / G);
  const near = function* (x: number, z: number) {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) yield* grid.get(key(x + i * G, z + j * G)) ?? [];
  };
  const groundAt = (x: number, z: number) => world.terrain.heightAt(x, z);
  const clear = (x: number, z: number, yaw: number, style: CarStyle) => {
    const spec = specs[style];
    if (spec.kind !== 'car') return false;
    // None on Mesozoic Mountain (specs/45-mesozoic-mountain.md#the-island).
    if (onIsland(x, z) || keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r)) return false;
    for (const o of near(x, z)) if (Math.hypot(o.x - x, o.z - z) < parkedRules.spacing) return false;
    if (world.buildingNear(x, z, 1.2) || options.plants?.clutter(x, z, 1.5)) return false;
    const y = groundAt(x, z);
    if (y < world.waterLevel + 0.5) return false;
    // Level enough at both ends, and clear of buildings, bushes and trunks there too.
    const fx = -Math.sin(yaw) * (spec.length / 2 - 0.4),
      fz = -Math.cos(yaw) * (spec.length / 2 - 0.4);
    for (const s of [-1, 1]) {
      const px = x + fx * s,
        pz = z + fz * s;
      if (Math.abs(groundAt(px, pz) - y) > 0.6 || world.buildingNear(px, pz, 0.8) || options.plants?.clutter(px, pz, 0.9)) return false;
    }
    return true;
  };
  // A model for a spot, and a paint that no car of that model nearby already has.
  const styleAt = (x: number, z: number, salt: number) => parkedStyles[Math.floor(hash(Math.floor(x * 4), Math.floor(z * 4), salt) * parkedStyles.length)];
  const paintFor = (x: number, z: number, salt: number, style: CarStyle) => {
    const cx = Math.floor(x * 4),
      cz = Math.floor(z * 4);
    const taken = new Set<number>();
    for (const o of near(x, z)) if (o.style === style && Math.hypot(o.x - x, o.z - z) < parkedRules.colorRange) taken.add(o.paint);
    const start = Math.floor(hash(cx, cz, salt + 1) * parkedPaints.length);
    for (let k = 0; k < parkedPaints.length; k++) {
      const paint = parkedPaints[(start + k) % parkedPaints.length];
      if (!taken.has(paint)) return paint;
    }
    return parkedPaints[start];
  };
  const add = (spot: Omit<ParkedSpot, 'id'>) => {
    const s = { ...spot, id: out.length };
    out.push(s);
    const k = key(s.x, s.z);
    grid.set(k, [...(grid.get(k) ?? []), s]);
  };

  // Junctions: nodes where three or more streets meet.
  const degree = new Map<number, number>();
  for (const e of world.edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
  const junctions = [...degree].filter(([, d]) => d >= 3).map(([n]) => world.nodes[n]);
  const junctionGrid = new Map<number, { x: number; z: number }[]>();
  for (const j of junctions) {
    const k = key(j.x, j.z);
    junctionGrid.set(k, [...(junctionGrid.get(k) ?? []), j]);
  }
  const nearJunction = (x: number, z: number) => {
    for (let i = -1; i <= 1; i++)
      for (let k = -1; k <= 1; k++)
        for (const j of junctionGrid.get(key(x + i * G, z + k * G)) ?? []) if (Math.hypot(j.x - x, j.z - z) < parkedRules.junction) return true;
    return false;
  };
  // A curb car stands beside its own street only: not on a road, and no other street or
  // footpath close by. Edges are found through a grid of their bounding boxes.
  const edgeGrid = new Map<number, (typeof world.edges)[number][]>();
  for (const e of world.edges) {
    const xs = e.points.map((p) => p.x),
      zs = e.points.map((p) => p.z);
    const pad = e.width / 2 + 2;
    for (let gx = Math.floor((Math.min(...xs) - pad) / G); gx <= Math.floor((Math.max(...xs) + pad) / G); gx++)
      for (let gz = Math.floor((Math.min(...zs) - pad) / G); gz <= Math.floor((Math.max(...zs) + pad) / G); gz++) {
        const k = gx * 100000 + gz;
        const list = edgeGrid.get(k) ?? [];
        list.push(e);
        edgeGrid.set(k, list);
      }
  }
  const besideOnly = (x: number, z: number, edge: (typeof world.edges)[number]) =>
    !world.roadAt(x, z) &&
    !(edgeGrid.get(key(x, z)) ?? []).some((e) => {
      if (e === edge) return false;
      for (let i = 1; i < e.points.length; i++) if (closestOnSegment(x, z, e.points[i - 1], e.points[i]).distance < e.width / 2 + 1.6) return true;
      return false;
    });

  // At the curb, half on the shoulder. Seeded from the street's own coordinates rather than its
  // array index, so map edits elsewhere don't reshuffle parked cars across town.
  for (const e of world.edges) {
    if (e.kind !== Kind.Residential || e.deck || e.length < 30) continue;
    const p0 = e.points[0],
      p1 = e.points[e.points.length - 1];
    const seed = Math.round((p0.x + p1.x) * 2) * 131 + Math.round((p0.z + p1.z) * 2);
    let d = 8 + hash(seed, 1, 71) * parkedRules.gap;
    let side = hash(seed, 2, 71) < 0.5 ? 1 : -1;
    for (; d < e.length - 8; d += parkedRules.gap * (0.5 + hash(seed, Math.floor(d), 72)), side = -side) {
      const p = world.along(e, d);
      const off = e.width / 2 + parkedRules.shoulder;
      const x = p.x - p.dz * off * side,
        z = p.z + p.dx * off * side;
      // Airfield Road shares a shoulder with Richardson Bay's aircraft apron.
      if (nearJunction(x, z) || onApronPavement(world.airfield, x, z)) continue;
      const ahead = world.along(e, Math.min(e.length, d + 3)),
        behind = world.along(e, Math.max(0, d - 3));
      const rise = Math.abs(groundAt(ahead.x, ahead.z) - groundAt(behind.x, behind.z)) / 6;
      if (rise > parkedRules.grade) continue;
      // Nobody parks on a sharp bend: the street turns less than 20° over a car's length.
      if (ahead.dx * behind.dx + ahead.dz * behind.dz < Math.cos((20 * Math.PI) / 180)) continue;
      // Facing the way traffic drives on this side (along the street on its right, against it on
      // its left), lined up with the street over a car's length.
      const chord = Math.hypot(ahead.x - behind.x, ahead.z - behind.z) || 1;
      const fx = ((ahead.x - behind.x) / chord) * side,
        fz = ((ahead.z - behind.z) / chord) * side;
      const yaw = Math.atan2(-fx, -fz);
      const style = styleAt(x, z, seed);
      if (!clear(x, z, yaw, style) || !besideOnly(x, z, e)) continue;
      add({ style, paint: paintFor(x, z, seed, style), x, z, yaw, where: 'curb' });
    }
  }

  // In driveways: between a house and the residential street it faces.
  const streets = world.edges.filter((e) => e.kind === Kind.Residential && !e.deck);
  const streetGrid = new Map<number, (typeof streets)[number][]>();
  for (const e of streets)
    for (const p of e.points) {
      const k = key(p.x, p.z);
      const list = streetGrid.get(k) ?? [];
      if (!list.includes(e)) list.push(e);
      streetGrid.set(k, list);
    }
  for (const b of world.buildings) {
    if (b.type !== 'house') continue;
    const cx = b.ring.reduce((t, p) => t + p.x, 0) / b.ring.length,
      cz = b.ring.reduce((t, p) => t + p.z, 0) / b.ring.length;
    if (hash(Math.floor(cx), Math.floor(cz), 73) * parkedRules.driveways >= 1) continue;
    let best: { x: number; z: number; d: number; width: number } | null = null;
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (const e of streetGrid.get(key(cx + a * G, cz + c * G)) ?? [])
          for (let k = 1; k < e.points.length; k++) {
            const hit = closestOnSegment(cx, cz, e.points[k - 1], e.points[k]);
            if (!best || hit.distance < best.d) best = { x: hit.x, z: hit.z, d: hit.distance, width: e.width };
          }
    if (!best || best.d > 45) continue;
    const ux = (cx - best.x) / best.d,
      uz = (cz - best.z) / best.d;
    // Walk from the street toward the house until we reach its front wall.
    let front = best.d;
    for (let t = best.width / 2; t < best.d; t += 0.5)
      if (world.buildingNear(best.x + ux * t, best.z + uz * t, 0)) {
        front = t;
        break;
      }
    const style = styleAt(cx, cz, 74);
    const spec = specs[style];
    if (spec.kind !== 'car') continue;
    const t = best.width / 2 + parkedRules.clearance + spec.length / 2;
    if (t + spec.length / 2 + parkedRules.clearance > front) continue;
    const x = best.x + ux * t,
      z = best.z + uz * t;
    const yaw = Math.atan2(-ux, -uz);
    if (world.roadAt(x, z) || !clear(x, z, yaw, style)) continue;
    add({ style, paint: paintFor(x, z, 74, style), x, z, yaw, where: 'driveway' });
  }
  return out;
}
