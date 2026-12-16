// The far view for Ultra graphics (specs/35-graphics.md#ultra-everything-in-view): what's drawn
// of the whole map past the radii the town builds around you. The roads are painted into
// pictures the far ground wears, and the buildings and trees are grouped into big blocks.
import { MeshData, type Color } from './lowpoly';
import { addBuilding } from './building-mesh';
import { LitWindows } from './lit-windows';
import { roadColor } from './road-mesh';
import { CHUNK_CELLS } from './terrain-mesh';
import { Kind, type MillValley, type Terrain } from './map';

export const FAR = {
  /** Meters to a texel of the road pictures. */
  texel: 5,
  /** A road picture's width and height in texels (10.24 km). */
  tileTexels: 2048,
  /** A building block's width in chunks (2.56 km). */
  buildingBlock: 8,
  /** A tree block's width in chunks (5.12 km). */
  treeBlock: 16,
};

type Bounds = Pick<Terrain, 'minX' | 'minZ' | 'maxX' | 'maxZ'>;

/** The road pictures' tiles: from the map's corner, `across` by `down`, each `span` meters. */
export function roadTileGrid(t: Bounds) {
  const span = FAR.texel * FAR.tileTexels;
  return { x0: t.minX, z0: t.minZ, span, across: Math.ceil((t.maxX - t.minX) / span), down: Math.ceil((t.maxZ - t.minZ) / span) };
}
export type RoadTileGrid = ReturnType<typeof roadTileGrid>;

/** A color channel (0–255, as painted) in linear light, as the shaders take vertex colors. */
const linear = (c: number) => Math.pow(c / 255, 2.2);

/**
 * Tile (i, j) of the road pictures: every road and runway off the bridges, at its own width and
 * color, `FAR.tileTexels` square, RGBA with the color in linear light multiplied by how much of
 * the texel the road covers (alpha), so blending and smaller copies don't darken the edges.
 * Paints the roads `from` up to `to` into `data`, so a tile can be painted a few at a time.
 */
export function paintRoadTile(
  world: MillValley,
  grid: RoadTileGrid,
  i: number,
  j: number,
  data: Uint8Array = new Uint8Array(FAR.tileTexels * FAR.tileTexels * 4),
  from = 0,
  to = world.edges.length,
) {
  const n = FAR.tileTexels,
    s = FAR.texel;
  const ox = grid.x0 + i * grid.span,
    oz = grid.z0 + j * grid.span;
  for (let e = from; e < Math.min(to, world.edges.length); e++) {
    const edge = world.edges[e];
    // Ridge paths have their own permanent graded meshes. Painting them on
    // the terrain too would put the overpass on the racing surface below.
    if (edge.deck || (edge.ridge && edge.kind === Kind.Path)) continue;
    const half = edge.width / 2;
    const color: Color = roadColor(edge);
    const rgb = [linear((color >> 16) & 255), linear((color >> 8) & 255), linear(color & 255)];
    for (const { points } of edge.trailSections ?? [edge]) for (let k = 1; k < points.length; k++) {
      const a = points[k - 1],
        b = points[k];
      const reach = half + s;
      // The texels whose centers are within reach of the segment's box, inside this tile.
      const tx0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - ox) / s)),
        tx1 = Math.min(n - 1, Math.ceil((Math.max(a.x, b.x) + reach - ox) / s));
      const tz0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - reach - oz) / s)),
        tz1 = Math.min(n - 1, Math.ceil((Math.max(a.z, b.z) + reach - oz) / s));
      if (tx0 > tx1 || tz0 > tz1) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const ll = dx * dx + dz * dz || 1;
      for (let tz = tz0; tz <= tz1; tz++) {
        const z = oz + (tz + 0.5) * s;
        for (let tx = tx0; tx <= tx1; tx++) {
          const x = ox + (tx + 0.5) * s;
          const q = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / ll));
          const d = Math.hypot(a.x + dx * q - x, a.z + dz * q - z);
          // How much of the texel the road covers, roughly: all of it when the road's edge is
          // half a texel past its center, none when half a texel short.
          const cover = Math.max(0, Math.min(1, (half - d) / s + 0.5));
          const o = (tz * n + tx) * 4;
          const alpha = Math.round(cover * 255);
          if (alpha <= data[o + 3]) continue;
          for (let c = 0; c < 3; c++) data[o + c] = Math.round(rgb[c] * alpha);
          data[o + 3] = alpha;
        }
      }
    }
  }
  return data;
}

export interface FarBlock {
  bi: number;
  bj: number;
  x0: number;
  z0: number;
  size: number;
  /** The buildings standing in it (by their first corner, as the chunks count them). */
  buildings(world: MillValley): number[];
}

const buildingLists = new WeakMap<MillValley, Map<number, Map<number, number[]>>>();

/** Square blocks of `chunks` × `chunks` terrain chunks, covering the map, row by row. */
export function farBlocks(t: Terrain, chunks: number): FarBlock[] {
  const size = chunks * CHUNK_CELLS * t.cell;
  const across = Math.ceil((t.maxX - t.minX) / size),
    down = Math.ceil((t.maxZ - t.minZ) / size);
  const blockOf = (x: number, z: number) =>
    Math.min(down - 1, Math.max(0, Math.floor((z - t.minZ) / size))) * across + Math.min(across - 1, Math.max(0, Math.floor((x - t.minX) / size)));
  const out: FarBlock[] = [];
  for (let bj = 0; bj < down; bj++)
    for (let bi = 0; bi < across; bi++) {
      const index = bj * across + bi;
      out.push({
        bi,
        bj,
        x0: t.minX + bi * size,
        z0: t.minZ + bj * size,
        size,
        buildings(world) {
          let byChunks = buildingLists.get(world);
          if (!byChunks) buildingLists.set(world, (byChunks = new Map()));
          let lists = byChunks.get(chunks);
          if (!lists) {
            byChunks.set(chunks, (lists = new Map()));
            world.buildings.forEach((b, i) => {
              const k = blockOf(b.ring[0].x, b.ring[0].z);
              let list = lists!.get(k);
              if (!list) lists!.set(k, (list = []));
              list.push(i);
            });
          }
          return lists.get(index) ?? [];
        },
      });
    }
  return out;
}

/** The blocks in the order to build them: nearest the camera first. */
export function nearestFirst<T extends { x0: number; z0: number; size: number }>(blocks: readonly T[], camera: { x: number; z: number }) {
  const away = (b: T) =>
    Math.hypot(Math.max(b.x0 - camera.x, 0, camera.x - b.x0 - b.size), Math.max(b.z0 - camera.z, 0, camera.z - b.z0 - b.size));
  return blocks
    .map((b) => ({ b, d: away(b) }))
    .sort((p, q) => p.d - q.d)
    .map((p) => p.b);
}

/** The simple shapes of `list`'s buildings in one mesh, with their windows that light at night. */
export function farBuildingMesh(world: MillValley, list: readonly number[]) {
  const mesh = new MeshData();
  const lit = new LitWindows(),
    spill = new LitWindows();
  for (const i of list) addBuilding(mesh, world.buildings[i], i, lit, spill);
  return { mesh, lit };
}
