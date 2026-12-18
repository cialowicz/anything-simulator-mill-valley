// Mill Valley's trees. Where the LiDAR scan covers the ground, they are the real trees found
// in it (see scripts/vegetation.mjs), each at its measured height and spread. Elsewhere each
// 12 m cell holds at most one tree, chosen by hashing the cell: redwoods fill the shady
// north-facing canyons, oaks dot the sunny grassy slopes, bay laurels mix in between,
// eucalyptus line the flats by the bay, and scrub grows as bushes. Either way the renderer
// and the physics agree on every trunk.
import { onWashLot } from './wash-sites';
import { onLaunch, onSummit } from './lookout';
import { inStableYard } from './stable';
import { inParkClearing } from './mesozoic';
import { BUILDING_BIT, Cover, LIDAR_BIT, ROAD_BIT, closestOnSegment, type MillValley, type Obstacle } from './map';
import { treeModel, treeParts, trunkColliders } from './models/nature';

export type TreeKind = 'redwood' | 'oak' | 'bay' | 'eucalyptus' | 'bush';
export const treeKinds: TreeKind[] = ['redwood', 'oak', 'bay', 'eucalyptus', 'bush'];
export const TREE_CELL = 12;

/** A tree as the far view draws it: where it stands, its height and its crown's radius. */
export interface FarTree {
  x: number;
  y: number;
  z: number;
  kind: Exclude<TreeKind, 'bush'>;
  height: number;
  radius: number;
  yaw: number;
  /** From the scan, rather than grown from the land cover. */
  scanned: boolean;
}

export interface Tree {
  x: number;
  z: number;
  y: number;
  kind: TreeKind;
  variant: number;
  /** Vertical scale applied to the model. */
  scale: number;
  /** Horizontal scale applied to the model (the crown's spread). */
  spread: number;
  yaw: number;
  /** How far the trunk (or stems) reach from the tree's center, as drawn; 0 for bushes. */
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


const modelSizes = new Map<string, { height: number; crown: number }>();
/** A tree model's own height and crown radius. */
export function modelSize(kind: TreeKind, variant: number) {
  const key = kind + variant;
  let size = modelSizes.get(key);
  if (!size) {
    const { min, max } = treeModel(kind, variant).bounds();
    size = { height: max[1], crown: (max[0] - min[0] + max[2] - min[2]) / 4 };
    modelSizes.set(key, size);
  }
  return size;
}

/** How far a tree model's trunk colliders reach from its center, in model units. */
const reaches = new Map<string, number>();
function trunkReach(kind: TreeKind, variant: number) {
  const key = kind + variant;
  let reach = reaches.get(key);
  if (reach === undefined) reaches.set(key, (reach = Math.max(0, ...trunkColliders(kind, variant).map((c) => Math.hypot(c.x, c.z) + c.radius))));
  return reach;
}

/** A tree's trunk colliders in the world: the model is drawn `spread` wide, `scale` tall and sunk 0.2 m. */
export function placeTrunk(t: Tree): Obstacle[] {
  const base = t.y - 0.2;
  const c = Math.cos(t.yaw) * t.spread,
    s = Math.sin(t.yaw) * t.spread;
  // Turned as the model is (see `placeColliders`), then scaled.
  return trunkColliders(t.kind, t.variant).map((o) => {
    const placed: Obstacle = { x: t.x + o.x * c + o.z * s, z: t.z - o.x * s + o.z * c, radius: o.radius * t.spread, height: base + o.height * t.scale };
    if (o.bottom !== undefined) placed.bottom = base + o.bottom * t.scale;
    return placed;
  });
}

/**
 * Scanned tree `i` of the world's trees as drawn where no road is near: its model, scale, spread
 * and turn. The forest narrows the spread of a tree beside a road (`Forest.offRoad`).
 */
export function scannedTree(world: MillValley, i: number): Tree {
  const s = world.trees!;
  const kind = (s.kinds[s.kind[i]] ?? 'oak') as TreeKind;
  const x = s.x[i],
    z = s.z[i];
  const cx = Math.floor(x * 8),
    cz = Math.floor(z * 8);
  const variant = Math.floor(hash(cx, cz, 6) * 2);
  const size = modelSize(kind, variant);
  const scale = s.h[i] / size.height;
  const spread = Math.min(1.6 * scale, Math.max(0.6 * scale, s.crown[i] / size.crown));
  return { x, z, y: world.terrain.heightAt(x, z), kind, variant, scale, spread, yaw: hash(cx, cz, 7) * Math.PI * 2, trunk: trunkReach(kind, variant) * spread, height: s.h[i] };
}

/** The lowest foliage of each tree model, in model units over its base. */
const crownBottoms = new Map<string, number>();

/** The world height of a tree's lowest foliage, as drawn. */
export function crownBottomAt(t: Pick<Tree, 'kind' | 'variant' | 'y' | 'scale'>) {
  const key = t.kind + (((Math.round(t.variant) % 4) + 4) % 4);
  let low = crownBottoms.get(key);
  if (low === undefined) crownBottoms.set(key, (low = treeParts(t.kind, t.variant).crown.bounds().min[1]));
  return t.y - 0.2 + low * t.scale;
}

/** How far a tree's crown reaches from its middle, as drawn (as the far view takes it). */
export function crownRadiusOf(t: Pick<Tree, 'kind' | 'variant' | 'spread'>) {
  return t.spread * modelSize(t.kind, t.variant).crown;
}

/** How far a tree's trunk reaches from its center at world height `y` (0 above the tree or for a bush). */
export function trunkReachAt(t: Tree, y: number) {
  let reach = 0;
  for (const o of placeTrunk(t)) if (y <= o.height && y >= (o.bottom ?? -Infinity)) reach = Math.max(reach, Math.hypot(o.x - t.x, o.z - t.z) + o.radius);
  return reach;
}

/** Where a tree stands, as a key: trees are found again by where they are. */
const treeKey = (t: { x: number; z: number }) => `${Math.round(t.x * 10)},${Math.round(t.z * 10)}`;

/**
 * The glades cut down the ski runs in winter (specs/48-seasons.md#skiing): no crown hangs within
 * `clear` m of a run's line, no bush grows within `thin` m of it, and of the trees out to `thin` m
 * only one in `keep` stands, so you can see down the run ahead of you.
 */
export const gladeRules = { clear: 5, thin: 16, keep: 0.5 };
type Segment = { a: { x: number; z: number }; b: { x: number; z: number } };
const gladeCell = (x: number, z: number) => (Math.floor(x / TREE_CELL) + 32768) * 65536 + (Math.floor(z / TREE_CELL) + 32768);

export class Forest {
  /**
   * Trees Mr. Hangreen has felled (specs/37-superheroes.md): the way each fell, and when. They
   * stand again `back` seconds later, once nobody's within `away` m.
   */
  readonly felled = new Map<string, { x: number; z: number; dx: number; dz: number; time: number }>();
  /** Where trees fell or stood again since the renderer last looked. */
  readonly changed: { x: number; z: number }[] = [];
  /** Seconds, set by the game, for when trees fell. */
  now = 0;
  private cache = new Map<number, Tree | null>();
  /** Scanned trees by 12 m cell: `start[cell]`…`start[cell + 1]` index into `order`. */
  private scan: { cols: number; rows: number; start: Int32Array; order: Int32Array } | null = null;
  /** Each scanned tree's spread once its trunk is kept off the roads; NaN until first needed. */
  private spreads: Float32Array | null = null;
  /** The ski runs' glades, if cut: their lines, and the segments within `gladeRules.thin` of each 12 m cell. */
  private glades: { lines: { x: number; z: number }[][]; cells: Map<number, Segment[]> } | null = null;

  constructor(private readonly world: MillValley) {
    const s = world.trees;
    if (!s) return;
    const t = world.terrain;
    const cols = Math.ceil((t.maxX - t.minX) / TREE_CELL) + 1,
      rows = Math.ceil((t.maxZ - t.minZ) / TREE_CELL) + 1;
    const cellOf = (i: number) =>
      Math.min(rows - 1, Math.max(0, Math.floor((s.z[i] - t.minZ) / TREE_CELL))) * cols +
      Math.min(cols - 1, Math.max(0, Math.floor((s.x[i] - t.minX) / TREE_CELL)));
    const start = new Int32Array(cols * rows + 1);
    for (let i = 0; i < s.count; i++) start[cellOf(i) + 1]++;
    for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
    const fill = start.slice(0, cols * rows);
    const order = new Int32Array(s.count);
    for (let i = 0; i < s.count; i++) order[fill[cellOf(i)]++] = i;
    this.scan = { cols, rows, start, order };
    this.spreads = new Float32Array(s.count).fill(NaN);
  }

  /**
   * The spread, at most `spread` and no less than `least`, that keeps the drawn trunk 0.3 m
   * clear of every road. The model is drawn `spread` wide, trunk and all, so the broadest
   * crowns would otherwise stand on fat trunks out into the street.
   */
  private offRoad(x: number, z: number, kind: TreeKind, variant: number, spread: number, least: number) {
    const reach = trunkReach(kind, variant);
    if (!reach) return spread;
    const clear = (s: number) => {
      const r = reach * s + 0.3;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if (this.world.roadAt(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false;
      }
      return true;
    };
    if (clear(spread)) return spread;
    let lo = least,
      hi = spread;
    if (!clear(lo)) return lo;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (clear(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** A scanned tree as the game draws and bumps into it: as `scannedTree` has it, its trunk kept off the roads. */
  private scanned(i: number): Tree {
    const t = scannedTree(this.world, i);
    let spread = this.spreads![i];
    if (Number.isNaN(spread)) {
      spread = this.offRoad(t.x, t.z, t.kind, t.variant, t.spread, 0.4 * t.scale);
      this.spreads![i] = spread;
    }
    return { ...t, spread, trunk: trunkReach(t.kind, t.variant) * spread };
  }


  at(cx: number, cz: number): Tree | null {
    const key = (cx + 32768) * 65536 + (cz + 32768);
    let tree = this.cache.get(key);
    if (tree === undefined) {
      tree = this.place(cx, cz);
      this.cache.set(key, tree);
    }
    return tree;
  }

  /** The tree grown in a 12 m cell, if any; `clearRoads` keeps its trunk off the roads. */
  private place(cx: number, cz: number, clearRoads = true): Tree | null {
    const { world } = this;
    const t = world.terrain;
    const x = (cx + 0.15 + 0.7 * hash(cx, cz, 1)) * TREE_CELL;
    const z = (cz + 0.15 + 0.7 * hash(cx, cz, 2)) * TREE_CELL;
    if (x < t.minX || z < t.minZ || x > t.maxX || z > t.maxZ) return null;
    const y = t.heightAt(x, z);
    if (y < 0.8) return null;
    const cover = t.coverAt(x, z);
    if (cover & (ROAD_BIT | BUILDING_BIT)) return null;
    // The scan's own trees grow here.
    if (this.scan && cover & LIDAR_BIT) return null;
    if (world.lagunitas?.clears(x, z)) return null;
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
    // The hang-glider launches and the stable yard are cleared.
    if (onLaunch(world.launches, x, z) || onSummit(world.lookout, x, z)) return null;
    if (world.stable && inStableYard(world.stable, x, z)) return null;
    if (world.mesozoic && inParkClearing(world.mesozoic, x, z)) return null;
    if (world.hq?.clears(x, z)) return null;
    // The main airfield sits in open fill; the carved ones only keep their pads clear.
    for (const f of world.airfields)
      if (closestOnSegment(x, z, f.centerline[0], f.centerline[1]).distance < (f === world.airfield ? 220 : 40)) return null;
    const scale = 0.75 + 0.5 * hash(cx, cz, 5);
    // The renderer draws two variants of each kind.
    const variant = Math.floor(hash(cx, cz, 6) * 4) % 2;
    const spread = clearRoads ? this.offRoad(x, z, kind, variant, scale, 0.4 * scale) : scale;
    const tree = {
      x,
      z,
      y,
      kind,
      variant,
      scale,
      spread,
      yaw: hash(cx, cz, 7) * Math.PI * 2,
      trunk: trunkReach(kind, variant) * spread,
      // As drawn: the model's own height, scaled.
      height: modelSize(kind, variant).height * scale,
    };
    // Use the full spread even for a tree narrowed beside the road, so
    // the far view and the detailed forest omit the same trees.
    return world.lagunitas?.obstructs({ ...tree, spread: scale }) ? null : tree;
  }

  /** All trees whose cells overlap the box, but for those cleared from the ski runs' glades. */
  *within(minX: number, minZ: number, maxX: number, maxZ: number) {
    for (let cx = Math.floor(minX / TREE_CELL); cx <= Math.floor(maxX / TREE_CELL); cx++)
      for (let cz = Math.floor(minZ / TREE_CELL); cz <= Math.floor(maxZ / TREE_CELL); cz++) {
        const tree = this.at(cx, cz);
        if (tree && !this.cut(tree)) yield tree;
      }
    const scan = this.scan;
    if (!scan) return;
    const t = this.world.terrain;
    const c0 = Math.max(0, Math.floor((minX - t.minX) / TREE_CELL)),
      c1 = Math.min(scan.cols - 1, Math.floor((maxX - t.minX) / TREE_CELL));
    const r0 = Math.max(0, Math.floor((minZ - t.minZ) / TREE_CELL)),
      r1 = Math.min(scan.rows - 1, Math.floor((maxZ - t.minZ) / TREE_CELL));
    const s = this.world.trees!;
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const cell = r * scan.cols + c;
        for (let k = scan.start[cell]; k < scan.start[cell + 1]; k++) {
          const i = scan.order[k];
          if (s.x[i] < minX || s.x[i] > maxX || s.z[i] < minZ || s.z[i] > maxZ) continue;
          const tree = this.scanned(i);
          if (!this.cut(tree)) yield tree;
        }
      }
  }

  /** How many 12 m cells have had their tree looked up and kept. */
  get cachedCells() {
    return this.cache.size;
  }

  /**
   * Every standing tree (not bushes) from `minX` up to `maxX` and `minZ` up to `maxZ`, roughly,
   * for the far view (specs/35-graphics.md#ultra-everything-in-view): where it stands, how tall
   * and how wide its crown is. Unlike `within` it keeps nothing, so it can sweep the whole map,
   * and skips the work of keeping trunks off the roads, which can't be seen from afar.
   */
  sketch(minX: number, minZ: number, maxX: number, maxZ: number, visit: (tree: FarTree) => void) {
    const t = this.world.terrain;
    const standing = (x: number, z: number) => !this.felled.size || !this.felled.has(treeKey({ x, z }));
    for (let cx = Math.floor(minX / TREE_CELL); cx <= Math.floor(maxX / TREE_CELL); cx++)
      for (let cz = Math.floor(minZ / TREE_CELL); cz <= Math.floor(maxZ / TREE_CELL); cz++) {
        const key = (cx + 32768) * 65536 + (cz + 32768);
        const tree = this.cache.has(key) ? this.cache.get(key)! : this.place(cx, cz, false);
        if (!tree || tree.kind === 'bush' || tree.x < minX || tree.x >= maxX || tree.z < minZ || tree.z >= maxZ || !standing(tree.x, tree.z)) continue;
        const radius = tree.spread * modelSize(tree.kind, tree.variant).crown;
        if (this.cleared(tree.x, tree.z, tree.kind, radius)) continue;
        visit({ x: tree.x, y: tree.y, z: tree.z, kind: tree.kind, height: tree.height, radius, yaw: tree.yaw, scanned: false });
      }
    const scan = this.scan;
    if (!scan) return;
    const c0 = Math.max(0, Math.floor((minX - t.minX) / TREE_CELL)),
      c1 = Math.min(scan.cols - 1, Math.floor((maxX - t.minX) / TREE_CELL));
    const r0 = Math.max(0, Math.floor((minZ - t.minZ) / TREE_CELL)),
      r1 = Math.min(scan.rows - 1, Math.floor((maxZ - t.minZ) / TREE_CELL));
    const s = this.world.trees!;
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const cell = r * scan.cols + c;
        for (let k = scan.start[cell]; k < scan.start[cell + 1]; k++) {
          const i = scan.order[k];
          const x = s.x[i],
            z = s.z[i];
          if (x < minX || x >= maxX || z < minZ || z >= maxZ || !standing(x, z)) continue;
          const kind = (s.kinds[s.kind[i]] ?? 'oak') as TreeKind;
          if (kind === 'bush') continue;
          // The crown as `scanned` draws it, before keeping its trunk off the roads.
          const cx = Math.floor(x * 8),
            cz = Math.floor(z * 8);
          const size = modelSize(kind, Math.floor(hash(cx, cz, 6) * 2));
          const scale = s.h[i] / size.height;
          const radius = Math.min(1.6 * scale, Math.max(0.6 * scale, s.crown[i] / size.crown)) * size.crown;
          if (this.cleared(x, z, kind, radius)) continue;
          visit({ x, y: t.heightAt(x, z), z, kind, height: s.h[i], radius, yaw: hash(cx, cz, 7) * Math.PI * 2, scanned: true });
        }
      }
  }

  /**
   * Cuts glades down the ski runs' lines (specs/48-seasons.md#skiing), or with null lets them
   * grow back. The trees cleared or grown back are marked changed, for the renderer.
   */
  setGlades(lines: readonly (readonly { x: number; z: number }[])[] | null) {
    const before = this.glades?.lines ?? [];
    const kept = (lines ?? []).filter((l) => l.length > 1).map((l) => l.map((p) => ({ x: p.x, z: p.z })));
    const cells = new Map<number, Segment[]>();
    const reach = gladeRules.thin + 0.01;
    for (const line of kept)
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        const seg = { a, b };
        for (let cx = Math.floor((Math.min(a.x, b.x) - reach) / TREE_CELL); cx <= Math.floor((Math.max(a.x, b.x) + reach) / TREE_CELL); cx++)
          for (let cz = Math.floor((Math.min(a.z, b.z) - reach) / TREE_CELL); cz <= Math.floor((Math.max(a.z, b.z) + reach) / TREE_CELL); cz++) {
            const key = gladeCell(cx * TREE_CELL, cz * TREE_CELL);
            let list = cells.get(key);
            if (!list) cells.set(key, (list = []));
            list.push(seg);
          }
      }
    this.glades = kept.length ? { lines: kept, cells } : null;
    // Along each line and either side of it, every 8 m, for the chunks and far blocks to rebuild.
    for (const line of [...before, ...kept])
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const nx = -(b.z - a.z) / l,
          nz = (b.x - a.x) / l;
        for (let d = 0; d < l; d += 8)
          for (const side of [-1, 0, 1]) {
            const off = side * gladeRules.thin;
            this.changed.push({ x: a.x + ((b.x - a.x) * d) / l + nx * off, z: a.z + ((b.z - a.z) * d) / l + nz * off });
          }
      }
  }

  /** Whether a tree is cut from the glades, by its crown's reach. */
  private cut(t: Tree) {
    return onWashLot(t.x, t.z, 2) || !!this.glades && this.cleared(t.x, t.z, t.kind, modelSize(t.kind, t.variant).crown * t.spread);
  }

  /** Whether the glades clear a tree at (x, z) of this kind, its crown `crown` m across from its middle. */
  private cleared(x: number, z: number, kind: TreeKind, crown: number) {
    if (onWashLot(x, z, 2)) return true;
    const segs = this.glades?.cells.get(gladeCell(x, z));
    if (!segs) return false;
    let d = Infinity;
    for (const s of segs) d = Math.min(d, closestOnSegment(x, z, s.a, s.b).distance);
    if (d >= gladeRules.thin) return false;
    if (kind === 'bush' || d - crown < gladeRules.clear) return true;
    return hash(Math.floor(x * 8), Math.floor(z * 8), 11) >= gladeRules.keep;
  }

  /** True when a bush's crown or a tree's trunk reaches into the circle. */
  clutter(x: number, z: number, radius: number) {
    for (const t of this.within(x - radius - 4, z - radius - 4, x + radius + 4, z + radius + 4)) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (t.kind === 'bush' ? d < modelSize(t.kind, t.variant).crown * t.spread + radius : t.trunk > 0 && d < t.trunk + radius) return true;
    }
    return false;
  }

  /** How deep a circle is into the nearest bush: 0 outside, 1 at its middle. */
  brush(x: number, z: number, radius: number) {
    let deepest = 0;
    for (const t of this.within(x - radius - 4, z - radius - 4, x + radius + 4, z + radius + 4)) {
      if (t.kind !== 'bush') continue;
      const reach = modelSize(t.kind, t.variant).crown * t.spread + radius;
      deepest = Math.max(deepest, 1 - Math.hypot(t.x - x, t.z - z) / reach);
    }
    return deepest;
  }

  /** Trunks near a circle, as physics obstacles: the drawn trunk's colliders, scaled and turned as it's drawn. */
  trunks(x: number, z: number, radius: number): Obstacle[] {
    const out: Obstacle[] = [];
    // The biggest scanned redwoods' trunks reach about 5 m from their centers.
    for (const t of this.within(x - radius - 6, z - radius - 6, x + radius + 6, z + radius + 6))
      if (t.trunk > 0 && Math.hypot(t.x - x, t.z - z) < radius + t.trunk + 0.5 && !this.isFelled(t)) out.push(...placeTrunk(t));
    return out;
  }

  /** Whether Mr. Hangreen has felled this tree, and which way it lies. */
  fallOf(t: { x: number; z: number }) {
    return this.felled.get(treeKey(t));
  }

  isFelled(t: { x: number; z: number }) {
    return this.felled.has(treeKey(t));
  }

  /** Fells the standing trees whose trunks reach into the circle, tipping them along (dx, dz). Returns how many fell. */
  fell(x: number, z: number, radius: number, dx: number, dz: number) {
    let count = 0;
    const l = Math.hypot(dx, dz) || 1;
    for (const t of this.within(x - radius - 6, z - radius - 6, x + radius + 6, z + radius + 6)) {
      if (t.trunk <= 0 || this.isFelled(t) || Math.hypot(t.x - x, t.z - z) > radius + t.trunk) continue;
      this.felled.set(treeKey(t), { x: t.x, z: t.z, dx: dx / l, dz: dz / l, time: this.now });
      this.changed.push({ x: t.x, z: t.z });
      count++;
    }
    return count;
  }

  /** Felled trees stand again after `back` seconds, once none of `players` is within `away` m. */
  standAgain(back: number, away: number, players: readonly { x: number; z: number }[]) {
    for (const [key, f] of this.felled) {
      if (this.now - f.time < back || players.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < away)) continue;
      this.felled.delete(key);
      this.changed.push({ x: f.x, z: f.z });
    }
  }
}

