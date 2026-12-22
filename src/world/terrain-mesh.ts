// Terrain chunks: one vertex per height sample, colored by land cover, slope and height.
// Triangles split each cell from its north-west to its south-east corner, exactly like
// Terrain.heightAt, so what you see is what the wheels touch.
import { mix, type Color } from './lowpoly';
import { BUILDING_BIT, Cover, ROAD_BIT, type Terrain } from './map';
import { gridShare } from '../gameplay/snow';
import type { Season } from '../net/town-clock';
import { hash } from './trees';
import { patch, standCover } from './redwood-groves';

export const CHUNK_CELLS = 64;

export interface TerrainGeometry {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint32Array;
}

const golden = 0xc6b26a,
  dryGreen = 0x8f9a55,
  shadyGreen = 0x5d7d45,
  clearing = 0x597438,
  understory = 0x203f34,
  scrubColor = 0x7a8550,
  lawn = 0x86a85c,
  park = 0x78a956,
  marsh = 0x8b9b6e,
  pickleweed = 0x58703a,
  rustyPickleweed = 0x8a4a34,
  mud = 0x6b5e48,
  sand = 0xd8c9a1,
  rock = 0x9b968a,
  shore = 0xcdbf98,
  wetSand = 0x868579,
  seabed = 0x6f8c86,
  serpentine = 0x8b9878;
const developed = mix(lawn, dryGreen, 0.35);

/** Within this many grid points of a building, unclassified ground is settled, fading out over `settledFade` more. */
export const settledReach = 4,
  settledFade = 3;

/** Blocks of grid points, 8 on a side: whether each holds any building (2), none (1), or isn't looked at yet (0). */
const BLOCK = 8;
const blocks = new WeakMap<Terrain, Uint8Array>();

/** Whether any grid point from (c0, r0) to (c1, r1) might be a building's, by the blocks they're in. */
function buildingsNear(t: Terrain, c0: number, r0: number, c1: number, r1: number) {
  const across = Math.ceil(t.cols / BLOCK),
    down = Math.ceil(t.rows / BLOCK);
  let known = blocks.get(t);
  if (!known) blocks.set(t, (known = new Uint8Array(across * down)));
  const bi0 = Math.max(0, Math.floor(c0 / BLOCK)),
    bi1 = Math.min(across - 1, Math.floor(c1 / BLOCK)),
    bj0 = Math.max(0, Math.floor(r0 / BLOCK)),
    bj1 = Math.min(down - 1, Math.floor(r1 / BLOCK));
  for (let bj = bj0; bj <= bj1; bj++)
    for (let bi = bi0; bi <= bi1; bi++) {
      const k = bj * across + bi;
      if (!known[k]) {
        known[k] = 1;
        for (let rr = bj * BLOCK; rr < Math.min(t.rows, (bj + 1) * BLOCK) && known[k] === 1; rr++)
          for (let cc = bi * BLOCK; cc < Math.min(t.cols, (bi + 1) * BLOCK); cc++)
            if (t.cover[rr * t.cols + cc] & BUILDING_BIT) {
              known[k] = 2;
              break;
            }
      }
      if (known[k] === 2) return true;
    }
  return false;
}

/**
 * How settled unclassified ground at grid point (c, r) is, 0–1, from its nearest building:
 * fully within `settledReach` points, easing to none `settledFade` points further.
 */
export function settledness(t: Terrain, c: number, r: number) {
  const reach = settledReach + settledFade;
  if (!buildingsNear(t, c - reach, r - reach, c + reach, r + reach)) return 0;
  let best = Infinity;
  const r0 = Math.max(0, r - reach),
    r1 = Math.min(t.rows - 1, r + reach),
    c0 = Math.max(0, c - reach),
    c1 = Math.min(t.cols - 1, c + reach);
  for (let rr = r0; rr <= r1; rr++) {
    const dr = (rr - r) * (rr - r);
    if (dr >= best) continue;
    const row = rr * t.cols;
    for (let cc = c0; cc <= c1; cc++) {
      if (!(t.cover[row + cc] & BUILDING_BIT)) continue;
      const d = dr + (cc - c) * (cc - c);
      if (d < best) best = d;
    }
  }
  if (best === Infinity) return 0;
  return Math.max(0, Math.min(1, (reach - Math.sqrt(best)) / settledFade));
}

// The beach polygons leave gaps between sand and the tide. Search only
// low, unsettled ground, nearest first. The source grid is 5 m on every LOD.
const beachOffsets: { dc: number; dr: number; share: number }[] = [];
for (let dr = -7; dr <= 7; dr++) {
  for (let dc = -7; dc <= 7; dc++) {
    const d = Math.hypot(dc, dr);
    if (d > 0 && d < 8) beachOffsets.push({ dc, dr, share: Math.min(1, (8 - d) / 5) });
  }
}
beachOffsets.sort((a, b) => b.share - a.share);

function beachShare(t: Terrain, c: number, r: number) {
  for (const { dc, dr, share } of beachOffsets) {
    const col = c + dc, row = r + dr;
    if (col < 0 || col >= t.cols || row < 0 || row >= t.rows) continue;
    const i = row * t.cols + col;
    if ((t.cover[i] & 15) === Cover.sand || t.height(i) < 0) return share;
  }
  return 0;
}

/** Color of the ground at a grid point (dry autumn palette in autumn; summer & winter identical). */
export function groundColor(t: Terrain, c: number, r: number, season: Season = 'summer'): Color {
  const i = r * t.cols + c;
  const h = t.height(i);
  const cover = t.cover[i];
  if (h < 0) {
    const shelf = mix(seabed, 0x4d6f78, Math.min(1, -h / 3));
    return h > -2.5 ? mix(wetSand, shelf, -h / 2.5) : shelf;
  }
  const x = t.minX + c * t.cell,
    z = t.minZ + r * t.cell;
  const n = t.normalAt(x, z);
  const steep = Math.sqrt(Math.max(0, 1 - n.y * n.y));
  const north = steep > 0.02 ? -n.z / steep : 0;
  const autumn = season === 'autumn';
  const tanPatch = autumn ? hash(c, r, 19) : 0;
  const autumnLawn = autumn ? mix(0xa2a65e, 0xb8a46c, tanPatch * 0.45) : lawn;
  const autumnPark = autumn ? mix(0x98a258, 0xb29f66, tanPatch * 0.4) : park;
  const autumnDev = autumn ? mix(autumnLawn, 0xaba064, 0.4) : developed;
  let color: Color;
  let settled = 0;
  const kind = cover & 15;
  switch (kind) {
    case Cover.wood: {
      // Keep a sense of shade under stands beyond the shadow cascades. Shared
      // world coordinates keep this continuous across chunk and detail changes.
      const cover = standCover(x, z);
      color = mix(clearing, understory, cover);
      // Broken carpets of needles in the shade. Rotate the smaller field
      // across the long grain of the stands. No extra terrain layers.
      if (cover > 0.24) {
        const litter = patch((x - 0.48 * z) / 24, (z + 0.48 * x) / 19, 87);
        const share = Math.min(1, (cover - 0.24) * 4) * Math.max(0, Math.min(0.74, (litter - 0.48) * 2.9));
        color = mix(color, 0x795333, share);
      }
      break;
    }
    case Cover.scrub:
      color = autumn ? 0x8c875a : scrubColor;
      break;
    case Cover.grass:
      color = autumnLawn;
      break;
    case Cover.park:
      color = autumnPark;
      break;
    case Cover.wetland: {
      // Salt marsh: pickleweed green, reddening in rusty patches, flecked with the paler
      // grasses, and shading to mud beside the channels.
      // Broad drifts about 140 m across, broken up by smaller ones about 35 m across.
      const broad = Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * Math.cos(z * 0.05 - x * 0.012);
      const fine = Math.sin(x * 0.18 + Math.sin(z * 0.12) * 1.5) * Math.cos(z * 0.2 - x * 0.07);
      const rust = Math.max(0, Math.min(1, (broad * 0.6 + fine * 0.5 - 0.2) * 2.5));
      color = mix(mix(pickleweed, rustyPickleweed, rust), marsh, hash(c, r, 7) * 0.5);
      const wet = [i - 1, i + 1, i - t.cols, i + t.cols].some((k) => k >= 0 && k < t.heights.length && t.height(k) < 0);
      if (wet) color = mix(color, mud, 0.55);
      break;
    }
    case Cover.sand:
      color = sand;
      break;
    case Cover.rock:
      color = rock;
      break;
    case Cover.water:
      color = 0x5d8b96;
      break;
    case Cover.developed:
      color = autumnDev;
      break;
    default: {
      // Wild hills: golden grass on sunny slopes, green in the shady canyons.
      // In autumn the straw-colored grass turns paler and spreads further into shady canyons.
      const shade = Math.max(0, Math.min(1, (north * steep) / 0.25 + (autumn ? 0.05 : 0.15)));
      color = mix(autumn ? 0xd6c380 : golden, autumn ? 0x6f7c4a : shadyGreen, shade);
      if (h > 480) color = mix(color, serpentine, Math.min(1, (h - 480) / 200));
      // Downtown and many neighborhoods have no land use on the map: near buildings it's
      // settled ground, easing back to the hills over 15 m.
      settled = settledness(t, c, r);
      if (settled > 0) color = mix(color, autumnDev, settled);
      if (h < 4.5 && settled < 1 && !(cover & (ROAD_BIT | BUILDING_BIT))) {
        const beach = beachShare(t, c, r);
        if (beach > 0) {
          // Let the dunes meet the grass at slightly different elevations.
          const top = 3.9 + 0.6 * standCover(x, z);
          const dry = Math.max(0, Math.min(1, (top - h) / 1.45));
          color = mix(color, sand, beach * dry * (1 - settled));
        }
      }
    }
  }
  // Continue the surrounding groves into open country as broad variations
  // of grass and exposed earth. Sample in world space at mesh build time so
  // adjacent chunks and different grid strides meet at identical colors.
  if (h > 1.6 && !(cover & (ROAD_BIT | BUILDING_BIT)) &&
      (kind === Cover.scrub || kind === Cover.rock || (kind === Cover.wild && h > 12 && settled < 1))) {
    const patch = standCover(x, z) - 0.5;
    const stone = kind === Cover.rock;
    const shade = stone ? 0x615e59 : autumn ? 0x73683c : 0x476238;
    const light = stone ? 0xcfc3a5 : autumn ? 0xe2cb8d : 0xd8bc76;
    const strength = kind === Cover.wild ? (1 - settled) * Math.min(1, (h - 12) / 24) : 1;
    color = mix(color, patch > 0 ? shade : light, Math.abs(patch) * 0.52 * strength);
  }
  if (cover & ROAD_BIT) color = mix(color, 0x9c9278, 0.35);
  if (cover & BUILDING_BIT) color = mix(color, 0x8f8a78, 0.3);
  // Low ground fades to the sandy shore, except marsh, which grows right down to the water.
  if (h < 1.6 && (cover & 15) !== Cover.wetland) color = mix(color, shore, 1 - Math.max(0, h) / 1.6);
  // Damp sand softens the edge where the five-metre grid steps down into
  // the breakers. Follow the height contours across gaps in the beach mask.
  if (h < 1.6 && !(cover & (ROAD_BIT | BUILDING_BIT)) && (kind === Cover.sand || kind === Cover.wild)) {
    // Vary the run-up between the fixed tide line and the dry upper beach.
    // The warp vanishes at both ends and stays monotone with elevation.
    const u = h / 1.6;
    const dry = u + u * (1 - u) * (patch(x / 32, z / 32, 59) - 0.5) * 1.12;
    const wet = 1 - dry * dry * (3 - 2 * dry);
    color = mix(color, wetSand, wet * (1 - settled));
  }
  // Steep ground turns earthy, plus a little speckle so the hills don't look flat.
  color = mix(color, 0x8a7656, Math.min(0.45, Math.max(0, steep - 0.45)));
  const speckle = (hash(c, r, 9) - 0.5) * 0.12;
  return mix(color, speckle > 0 ? 0xffffff : 0x000000, Math.abs(speckle));
}

/**
 * The ground's color at (x, z), 0-1 a channel, between its corners' as the terrain draws it;
 * `corner` gives a corner's (kept by whoever asks often). Null off the map.
 */
export function groundColorAt(t: Terrain, x: number, z: number, corner: (c: number, r: number) => Color): [number, number, number] | null {
  const gx = (x - t.minX) / t.cell,
    gz = (z - t.minZ) / t.cell;
  const c = Math.floor(gx),
    r = Math.floor(gz);
  if (c < 0 || r < 0 || c >= t.cols - 1 || r >= t.rows - 1) return null;
  const fx = gx - c,
    fz = gz - r;
  const at = [corner(c, r), corner(c + 1, r), corner(c, r + 1), corner(c + 1, r + 1)];
  const share = [(1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz];
  const channel = (shift: number) => at.reduce((s, color, k) => s + ((color >> shift) & 255) * share[k], 0) / 255;
  return [channel(16), channel(8), channel(0)];
}

/**
 * Geometry for chunk (ci, cj) sampled every `step` grid points. Lower detail chunks add a
 * skirt around their edges so no gaps show next to finer neighbors.
 */
export function terrainChunk(t: Terrain, ci: number, cj: number, step = 1, season: Season = 'summer'): TerrainGeometry {
  const c0 = ci * CHUNK_CELLS,
    r0 = cj * CHUNK_CELLS;
  const c1 = Math.min(t.cols - 1, c0 + CHUNK_CELLS),
    r1 = Math.min(t.rows - 1, r0 + CHUNK_CELLS);
  const colsIdx: number[] = [],
    rowsIdx: number[] = [];
  for (let c = c0; c < c1; c += step) colsIdx.push(c);
  colsIdx.push(c1);
  for (let r = r0; r < r1; r += step) rowsIdx.push(r);
  rowsIdx.push(r1);
  const w = colsIdx.length,
    hgt = rowsIdx.length;
  const skirt = step > 1;
  const count = w * hgt + (skirt ? 2 * (w + hgt) : 0);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 4);
  const indices: number[] = [];
  let v = 0;
  const put = (c: number, r: number, drop: number) => {
    const x = t.minX + c * t.cell,
      z = t.minZ + r * t.cell;
    const y = t.height(r * t.cols + c) - drop;
    positions.set([x, y, z], v * 3);
    // Smooth normal from central differences.
    const hl = t.height(r * t.cols + Math.max(0, c - 1)),
      hr = t.height(r * t.cols + Math.min(t.cols - 1, c + 1));
    const hu = t.height(Math.max(0, r - 1) * t.cols + c),
      hd = t.height(Math.min(t.rows - 1, r + 1) * t.cols + c);
    const nx = hl - hr,
      nz = hu - hd,
      ny = 2 * t.cell;
    const l = Math.hypot(nx, ny, nz);
    normals.set([nx / l, ny / l, nz / l], v * 3);
    const color = groundColor(t, c, r, season);
    // The alpha carries the snow share (specs/48-seasons.md#how-it-looks): the terrain is always depth layer 0.
    colors.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, Math.round(gridShare(t, c, r) * 255)], v * 4);
    return v++;
  };
  for (const r of rowsIdx) for (const c of colsIdx) put(c, r, 0);
  const at = (i: number, j: number) => j * w + i;
  for (let j = 0; j + 1 < hgt; j++)
    for (let i = 0; i + 1 < w; i++) {
      const nw = at(i, j),
        ne = at(i + 1, j),
        sw = at(i, j + 1),
        se = at(i + 1, j + 1);
      // Counter-clockwise seen from above (+y), north-west to south-east split.
      indices.push(nw, se, ne, nw, sw, se);
    }
  if (skirt) {
    const edge = (list: [number, number][], ids: number[], reverse: boolean) => {
      const low = list.map(([c, r]) => put(c, r, 12));
      for (let k = 0; k + 1 < ids.length; k++) {
        const a = ids[k],
          b = ids[k + 1],
          la = low[k],
          lb = low[k + 1];
        if (reverse) indices.push(a, la, lb, a, lb, b);
        else indices.push(a, lb, la, a, b, lb);
      }
    };
    edge(colsIdx.map((c) => [c, r0]), colsIdx.map((_, i) => at(i, 0)), false);
    edge(colsIdx.map((c) => [c, r1]), colsIdx.map((_, i) => at(i, hgt - 1)), true);
    edge(rowsIdx.map((r) => [c0, r]), rowsIdx.map((_, j) => at(0, j)), true);
    edge(rowsIdx.map((r) => [c1, r]), rowsIdx.map((_, j) => at(w - 1, j)), false);
  }
  return { positions, normals, colors, indices: new Uint32Array(indices) };
}

/** Several pieces of terrain as one, each piece's triangles kept as they were (for one draw instead of several). */
export function joinGeometry(pieces: readonly TerrainGeometry[]): TerrainGeometry {
  let vertices = 0,
    triangles = 0;
  for (const g of pieces) (vertices += g.positions.length / 3), (triangles += g.indices.length);
  const out: TerrainGeometry = {
    positions: new Float32Array(vertices * 3),
    normals: new Float32Array(vertices * 3),
    colors: new Uint8Array(vertices * 4),
    indices: new Uint32Array(triangles),
  };
  let v = 0,
    k = 0;
  for (const g of pieces) {
    out.positions.set(g.positions, v * 3);
    out.normals.set(g.normals, v * 3);
    out.colors.set(g.colors, v * 4);
    for (let i = 0; i < g.indices.length; i++) out.indices[k + i] = g.indices[i] + v;
    v += g.positions.length / 3;
    k += g.indices.length;
  }
  return out;
}

export function chunkCount(t: Terrain) {
  return {
    across: Math.ceil((t.cols - 1) / CHUNK_CELLS),
    down: Math.ceil((t.rows - 1) / CHUNK_CELLS),
  };
}
