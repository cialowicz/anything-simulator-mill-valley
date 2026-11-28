// How the terrain file is stored (specs/03-mill-valley-map.md#the-terrain-file): the bytes are
// rearranged without loss so that gzip shrinks them to half what it would otherwise. Used by the
// game, the map build, the LAN server and the tests, so this file imports nothing at run time.

/** Where things are in the unpacked file: heights (2 bytes a cell), cover (1 a cell), trees (8 each). */
export interface TerrainLayout {
  cols: number;
  rows: number;
  treeOffset: number;
  treeCount: number;
}

const TREE = 8;

export function terrainLayout(json: { terrain: { cols: number; rows: number }; trees?: { offset: number; count: number } }): TerrainLayout {
  const { cols, rows } = json.terrain;
  return { cols, rows, treeOffset: json.trees?.offset ?? cols * rows * 3, treeCount: json.trees?.count ?? 0 };
}

function check(file: Uint8Array, { treeOffset, treeCount }: TerrainLayout) {
  if (file.length !== treeOffset + treeCount * TREE) throw new Error(`Terrain size ${file.length}, expected ${treeOffset + treeCount * TREE}`);
}

/**
 * The file ready for gzip, as a new array of the same size:
 * - each height becomes its difference from the flat slope its west, north and north-west
 *   neighbours make, which is mostly near zero;
 * - each tree's x and z become the step from the tree before, and the trees' bytes are stored
 *   column by column, so like sits beside like.
 */
export function packTerrain(raw: Uint8Array, layout: TerrainLayout) {
  check(raw, layout);
  const { cols, rows, treeOffset, treeCount } = layout;
  // Copied this way because a Node Buffer's slice() shares the bytes rather than copying them.
  const out = new Uint8Array(raw);
  const from = new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
    to = new DataView(out.buffer);
  const height = (c: number, r: number) => (c < 0 || r < 0 ? 0 : from.getUint16((r * cols + c) * 2, true));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) to.setUint16((r * cols + c) * 2, (height(c, r) - height(c - 1, r) - height(c, r - 1) + height(c - 1, r - 1)) & 0xffff, true);
  let x = 0,
    z = 0;
  for (let i = 0; i < treeCount; i++) {
    const o = treeOffset + i * TREE;
    const nx = from.getUint16(o, true),
      nz = from.getUint16(o + 2, true);
    const bytes = [(nx - x) & 0xff, ((nx - x) >> 8) & 0xff, (nz - z) & 0xff, ((nz - z) >> 8) & 0xff, raw[o + 4]!, raw[o + 5]!, raw[o + 6]!, raw[o + 7]!];
    for (let k = 0; k < TREE; k++) out[treeOffset + k * treeCount + i] = bytes[k]!;
    x = nx;
    z = nz;
  }
  return out;
}

/** Unzips into one buffer of `size` bytes, so the map is never held in pieces as well. */
export async function inflate(zipped: Uint8Array<ArrayBuffer>, size: number) {
  const reader = new Response(zipped).body!.pipeThrough(new DecompressionStream('gzip')).getReader();
  const into = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) throw new Error(`Terrain size over ${size}`);
    into.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new Error(`Terrain size ${at}, expected ${size}`);
  return into;
}

/** Undoes `packTerrain` in place (the file is big and the iPads are short of memory). */
export function unpackTerrain<T extends Uint8Array>(file: T, layout: TerrainLayout): T {
  check(file, layout);
  const { cols, rows, treeOffset, treeCount } = layout;
  // A view for each, since this runs once for every cell. The file is little-endian, like every
  // machine the game runs on (parseMap reads it the same way).
  const heights = new Uint16Array(file.buffer, file.byteOffset, cols * rows);
  // Row by row from the north, so the neighbours a height is added to are already whole. The
  // array keeps only the low 16 bits, which is what undoes the packing's wrapping.
  for (let c = 1; c < cols; c++) heights[c] = heights[c]! + heights[c - 1]!;
  for (let r = 1; r < rows; r++) {
    const row = r * cols;
    // What each height is above the one north of it, summed along the row.
    let above = 0;
    for (let c = 0; c < cols; c++) {
      above = (above + heights[row + c]!) & 0xffff;
      heights[row + c] = heights[row - cols + c]! + above;
    }
  }
  const trees = new Uint8Array(file.subarray(treeOffset));
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let x = 0,
    z = 0;
  for (let i = 0; i < treeCount; i++) {
    const o = treeOffset + i * TREE;
    for (let k = 4; k < TREE; k++) file[o + k] = trees[k * treeCount + i]!;
    x = (x + trees[i]! + (trees[treeCount + i]! << 8)) & 0xffff;
    z = (z + trees[2 * treeCount + i]! + (trees[3 * treeCount + i]! << 8)) & 0xffff;
    view.setUint16(o, x, true);
    view.setUint16(o + 2, z, true);
  }
  return file;
}
