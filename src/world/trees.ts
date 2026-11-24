// Deterministic tree placement. Each 12 m cell holds at most one tree, chosen by hashing
// the cell, so the renderer and the physics agree on every trunk without storing them.
// Redwoods fill the shady north-facing canyons, oaks dot the sunny grassy slopes, bay
// laurels mix in between, eucalyptus line the flats by the bay, and scrub grows as bushes.
import { BUILDING_BIT, Cover, ROAD_BIT, closestOnSegment, type MillValley, type Obstacle } from './map';

export type TreeKind = 'redwood' | 'oak' | 'bay' | 'eucalyptus' | 'bush';
export const treeKinds: TreeKind[] = ['redwood', 'oak', 'bay', 'eucalyptus', 'bush'];
export const TREE_CELL = 12;

export interface Tree {
  x: number;
  z: number;
  y: number;
  kind: TreeKind;
  variant: number;
  /** Uniform scale applied to the model. */
  scale: number;
  yaw: number;
  /** Trunk radius for collisions; 0 for bushes. */
  trunk: number;
  height: number;
}

/** Repeatable 0–1 value for a cell and a salt. */
export function hash(cx: number, cz: number, salt: number) {
  let h = Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const trunkRadius: Record<TreeKind, number> = { redwood: 0.9, oak: 0.45, bay: 0.35, eucalyptus: 0.5, bush: 0 };
const baseHeight: Record<TreeKind, number> = { redwood: 32, oak: 9, bay: 11, eucalyptus: 26, bush: 1.5 };

export class Forest {
  private cache = new Map<number, Tree | null>();
  constructor(private readonly world: MillValley) {}

  at(cx: number, cz: number): Tree | null {
    const key = (cx + 32768) * 65536 + (cz + 32768);
    let tree = this.cache.get(key);
    if (tree === undefined) {
      tree = this.place(cx, cz);
      this.cache.set(key, tree);
    }
    return tree;
  }

  private place(cx: number, cz: number): Tree | null {
    const { world } = this;
    const t = world.terrain;
    const x = (cx + 0.15 + 0.7 * hash(cx, cz, 1)) * TREE_CELL;
    const z = (cz + 0.15 + 0.7 * hash(cx, cz, 2)) * TREE_CELL;
    if (x < t.minX || z < t.minZ || x > t.maxX || z > t.maxZ) return null;
    const y = t.heightAt(x, z);
    if (y < 0.8) return null;
    const cover = t.coverAt(x, z);
    if (cover & (ROAD_BIT | BUILDING_BIT)) return null;
    const n = t.normalAt(x, z);
    const steep = Math.sqrt(Math.max(0, 1 - n.y * n.y));
    // Positive on slopes that face north (their normal leans toward -z).
    const north = steep > 0.05 ? -n.z / steep : 0;
    const roll = hash(cx, cz, 3);
    let kind: TreeKind | null = null;
    const cls = cover & 15;
    const shady = north > 0.2 && steep > 0.12;
    const wild = (shadyChance: number, sunnyChance: number) => {
      if (shady ? roll < shadyChance : roll < sunnyChance) {
        const pick = hash(cx, cz, 4);
        if (shady && y < 420) return pick < 0.7 ? 'redwood' : 'bay';
        if (shady) return pick < 0.5 ? 'bay' : 'oak';
        return pick < 0.75 ? 'oak' : pick < 0.9 ? 'bay' : 'bush';
      }
      return null;
    };
    switch (cls) {
      case Cover.wood:
        kind = roll < 0.85 ? (y < 380 && north > -0.3 ? 'redwood' : hash(cx, cz, 4) < 0.5 ? 'bay' : 'oak') : null;
        break;
      case Cover.scrub:
        kind = roll < 0.45 ? 'bush' : roll < 0.52 ? 'oak' : null;
        break;
      case Cover.developed: {
        if (roll < 0.32) {
          const pick = hash(cx, cz, 4);
          kind = y < 25 && pick < 0.35 ? 'eucalyptus' : pick < 0.45 ? 'redwood' : pick < 0.75 ? 'oak' : 'bay';
        }
        break;
      }
      case Cover.park:
        kind = roll < 0.12 ? (hash(cx, cz, 4) < 0.5 ? 'oak' : 'redwood') : null;
        break;
      case Cover.grass:
        kind = roll < 0.05 ? 'oak' : null;
        break;
      case Cover.wild:
        kind = y < 25 ? (roll < 0.12 ? 'eucalyptus' : null) : wild(0.8, 0.16);
        break;
      default:
        kind = null;
    }
    if (!kind) return null;
    // Keep clear of roads, footpaths, buildings and the airfield.
    if (world.roadAt(x, z) || world.roadAt(x + 2.5, z) || world.roadAt(x - 2.5, z) || world.roadAt(x, z + 2.5) || world.roadAt(x, z - 2.5))
      return null;
    if (world.buildingNear(x, z, 2)) return null;
    const [a, b] = world.airfield.centerline;
    if (closestOnSegment(x, z, a, b).distance < 220) return null;
    const scale = 0.75 + 0.5 * hash(cx, cz, 5);
    return {
      x,
      z,
      y,
      kind,
      variant: Math.floor(hash(cx, cz, 6) * 4),
      scale,
      yaw: hash(cx, cz, 7) * Math.PI * 2,
      trunk: trunkRadius[kind] * scale,
      height: baseHeight[kind] * scale,
    };
  }

  /** All trees whose cells overlap the box. */
  *within(minX: number, minZ: number, maxX: number, maxZ: number) {
    for (let cx = Math.floor(minX / TREE_CELL); cx <= Math.floor(maxX / TREE_CELL); cx++)
      for (let cz = Math.floor(minZ / TREE_CELL); cz <= Math.floor(maxZ / TREE_CELL); cz++) {
        const tree = this.at(cx, cz);
        if (tree) yield tree;
      }
  }

  /** Trunks near a circle, as physics obstacles. */
  trunks(x: number, z: number, radius: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (const t of this.within(x - radius - 2, z - radius - 2, x + radius + 2, z + radius + 2))
      if (t.trunk > 0) out.push({ x: t.x, z: t.z, radius: t.trunk, height: t.y + t.height });
    return out;
  }
}

