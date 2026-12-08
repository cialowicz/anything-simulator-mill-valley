// Autumn trees and bushes (specs/52-autumn.md#autumn-trees-and-bushes): deterministic per-tree
// autumn tint from position hash, town land cover / yards, and proximity to creeks.
// Evergreens (redwood, bay, eucalyptus) never turn.
import { mix, type Color } from './lowpoly';
import { Cover, closestOnSegment, type MillValley } from './map';
import { hash, type TreeKind } from './trees';
import { settledness } from './terrain-mesh';

export interface AutumnTint {
  /** Whether the crown turns in autumn. */
  turns: boolean;
  /** Target sRGB hex color for turned crown foliage (0 when unturned). */
  color: Color;
  /** Blend factor 0–1 (0 = stays green; turned crowns keep a touch of green on some trees). */
  mix: number;
  /** Which zone drove the color, for tests and falling-leaf color matching. */
  zone: 'evergreen' | 'wild' | 'town' | 'creek';
}

export const autumnFoliageRules = {
  /** Oaks and bushes within this many meters of a creek take bigleaf-maple yellow. */
  creekReach: 30,
  /** Wild oak turn share (black and valley oaks vs coast live oaks). */
  wildOakShare: 1 / 3,
  /** Wild bush turn share (half poison-oak red, half rusty tan). */
  wildBushShare: 0.4,
  /** Town (developed / yard) oak and bush turn share (planted maples and sweetgums). */
  townShare: 0.6,
};

const wildOakColors: Color[] = [0xa84b2a, 0xc88d2c, 0xb5864c, 0xbc6a28];
const wildBushRed: Color[] = [0xa82e24, 0x992820, 0xb83a28];
const wildBushTan: Color[] = [0x9e6338, 0x8e5d36, 0xae7440];
const townColors: Color[] = [0xc83a22, 0xd85a20, 0xc22b28, 0xd67426, 0xb83220];
const creekColors: Color[] = [0xe0b82e, 0xd4a428, 0xe6c638, 0xcf9b24];

const STREAM_CELL = 64;
type StreamSeg = { a: { x: number; z: number }; b: { x: number; z: number } };
const streamGrids = new WeakMap<MillValley, Map<number, StreamSeg[]>>();
const streamCellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

function streamGrid(world: MillValley) {
  let grid = streamGrids.get(world);
  if (grid) return grid;
  grid = new Map();
  const reach = autumnFoliageRules.creekReach + 1;
  for (const stream of world.streams) {
    for (let i = 1; i < stream.length; i++) {
      const a = stream[i - 1],
        b = stream[i];
      const seg: StreamSeg = { a, b };
      const x0 = Math.floor((Math.min(a.x, b.x) - reach) / STREAM_CELL),
        x1 = Math.floor((Math.max(a.x, b.x) + reach) / STREAM_CELL);
      const z0 = Math.floor((Math.min(a.z, b.z) - reach) / STREAM_CELL),
        z1 = Math.floor((Math.max(a.z, b.z) + reach) / STREAM_CELL);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const key = streamCellKey(cx, cz);
          let list = grid.get(key);
          if (!list) grid.set(key, (list = []));
          list.push(seg);
        }
    }
  }
  streamGrids.set(world, grid);
  return grid;
}

/** True when (x, z) is within `autumnFoliageRules.creekReach` m of any creek in `world`. */
export function nearCreek(world: MillValley, x: number, z: number): boolean {
  const segs = streamGrid(world).get(streamCellKey(Math.floor(x / STREAM_CELL), Math.floor(z / STREAM_CELL)));
  if (!segs) return false;
  for (const s of segs) {
    if (closestOnSegment(x, z, s.a, s.b).distance <= autumnFoliageRules.creekReach) return true;
  }
  return false;
}

/** True when (x, z) is on developed ground or in a settled yard. */
export function inTownYard(world: MillValley, x: number, z: number): boolean {
  const t = world.terrain;
  const cover = t.coverAt(x, z) & 15;
  if (cover === Cover.developed) return true;
  const c = Math.max(0, Math.min(t.cols - 1, Math.round((x - t.minX) / t.cell)));
  const r = Math.max(0, Math.min(t.rows - 1, Math.round((z - t.minZ) / t.cell)));
  return settledness(t, c, r) > 0.25;
}

/** Picks a blend of two neighboring palette hues deterministically for a tree's position. */
function pickColor(palette: readonly Color[], hx: number, hz: number): Color {
  const a = Math.floor(hash(hx, hz, 42) * palette.length) % palette.length;
  const b = (a + 1) % palette.length;
  return mix(palette[a], palette[b], hash(hx, hz, 43));
}

/**
 * Deterministic autumn crown tint for a tree at `(x, z)` of `kind`.
 * Matches identically across near trees, close trees, chunk-far stand-ins and `FarView` pyramids.
 */
export function autumnTreeTint(world: MillValley, kind: TreeKind, x: number, z: number): AutumnTint {
  if (kind !== 'oak' && kind !== 'bush') return { turns: false, color: 0, mix: 0, zone: 'evergreen' };
  const hx = Math.round(x * 10),
    hz = Math.round(z * 10);
  const town = inTownYard(world, x, z);
  const creek = nearCreek(world, x, z);
  const chance = town ? autumnFoliageRules.townShare : kind === 'oak' ? autumnFoliageRules.wildOakShare : autumnFoliageRules.wildBushShare;
  const roll = hash(hx, hz, 41);
  if (roll >= chance) return { turns: false, color: 0, mix: 0, zone: creek ? 'creek' : town ? 'town' : 'wild' };

  // Each turned crown mixes two neighboring hues, leaving a hint of green in some trees.
  const blend = 0.78 + 0.22 * hash(hx, hz, 44);
  if (creek) {
    return { turns: true, color: pickColor(creekColors, hx, hz), mix: blend, zone: 'creek' };
  }
  if (town) {
    return { turns: true, color: pickColor(townColors, hx, hz), mix: blend, zone: 'town' };
  }
  if (kind === 'bush') {
    const red = hash(hx, hz, 45) < 0.5;
    return { turns: true, color: pickColor(red ? wildBushRed : wildBushTan, hx, hz), mix: blend, zone: 'wild' };
  }
  return { turns: true, color: pickColor(wildOakColors, hx, hz), mix: blend, zone: 'wild' };
}

/** Packs an `AutumnTint` into 4 normalized uint8 bytes (R, G, B, mix) for `SEMANTIC_ATTR13`. */
export function packAutumnTint(tint: AutumnTint): [number, number, number, number] {
  if (!tint.turns || tint.mix <= 0) return [0, 0, 0, 0];
  return [
    (tint.color >> 16) & 255,
    (tint.color >> 8) & 255,
    tint.color & 255,
    Math.round(Math.max(0, Math.min(1, tint.mix)) * 255),
  ];
}

/**
 * Falling leaves stay near the ground (specs/52-autumn.md#falling-leaves-and-coastal-monarchs):
 * they drift in a band from the ground up to `leafBand` m (about 50 ft), laid along the slope under
 * the eye, and fade out entirely once the eye is well above that band (a hang glider, a plane).
 */
export const leafFall = { leafBand: 15, monarchBand: 14, fadeFrom: 22, fadeTo: 40 };

/** How much of the falling leaves to show with the eye `agl` m above the ground (1 low, 0 high). */
export function leafAltitudeFade(agl: number): number {
  const t = (agl - leafFall.fadeFrom) / (leafFall.fadeTo - leafFall.fadeFrom);
  return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t);
}
