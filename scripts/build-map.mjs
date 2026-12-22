// Converts the cached OpenStreetMap extract and elevation tiles into the compact map the
// game loads: public/data/mill-valley.json (roads, buildings, water, places) and
// public/data/mill-valley.pack.bin (terrain heights, land cover and trees, packed and gzipped).
//
// Usage: node scripts/build-map.mjs [--preview path.png] [--fast] [--out dir] [--no-cache]
//   --fast      gzip the terrain file at level 1, not 9 (bigger, for trying changes out)
//   --out dir   write the two files to dir instead of public/data/
//   --no-cache  work everything out from the raw sources, and cache it again
// What comes from the raw sources alone is cached in .cache/map/stages/ (see scripts/map-stages.mjs
// and specs/03-mill-valley-map.md#rebuilding-quickly).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { packTerrain } from '../src/world/map-pack.ts';
import { decodeLaz, lidarShift, nodeBox } from './lidar.mjs';
import { fitRoof } from './roofs.mjs';
import { findTrees, thinTrees, treeKind, vegetationRules } from './vegetation.mjs';
import { area, project, rawDir } from './map-area.mjs';
import { decodePng, encodePng } from './png.mjs';
import { airfield, grading, sites } from './airfield.mjs';
import { deadEndProfiles, edgesBetween, gradeChain, gradeRoads, gradedKinds, gradingState, rankOf } from './road-grading.mjs';
import { bridgeRuns, hugShore, lighthousePad, madeDirt, madePads, madeRoads, madeRules, madeSplits, profileRoad, routeRoad } from './made-roads.mjs';
import { stagePlan, stageRules } from '../src/gameplay/rally.ts';
import { heroHQLegs, heroHQRules } from '../src/world/hero-hq-site.ts';
import { carveFjords, coastStreets, fjordLakes, holdFloor, riaRules, riaWater, shapeCoast, shoreIsland, spanWater, valleyChannel, watershedRia } from './coastline.mjs';
import { cutThrough } from './cuts.mjs';
import { shapeShore } from './shoreline.mjs';
import { cutOutPonds, insideRing as inPond, liftOverWater, pondLevel } from './ponds.mjs';
import { crossings, overRoads, raiseDecks, rampLength } from './bridge-decks.mjs';
import { readStage, ringKey, stageKey, writeStage } from './map-stages.mjs';

// A 5 m grid from zoom 15 elevation tiles (about 3.8 m per pixel here).
const CELL = 5;
const previewIndex = process.argv.indexOf('--preview');
const previewPath = previewIndex > 0 ? process.argv[previewIndex + 1] : null;
const fast = process.argv.includes('--fast');
const outIndex = process.argv.indexOf('--out');
const outDir = outIndex > 0 ? pathToFileURL(`${resolve(process.argv[outIndex + 1])}/`) : new URL('../public/data/', import.meta.url);
const stagesDir = process.argv.includes('--no-cache') ? null : new URL('stages/', rawDir);
const started = Date.now();
/** Seconds since the build started, for the stages' timings. */
const elapsed = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;

// ---------------------------------------------------------------------------------------
// Terrain grid
const corner0 = project(area.north, area.west);
const corner1 = project(area.south, area.east);
const minX = Math.ceil(corner0.x / CELL) * CELL;
const minZ = Math.ceil(corner0.z / CELL) * CELL;
const cols = Math.floor((corner1.x - minX) / CELL) + 1;
const rows = Math.floor((corner1.z - minZ) / CELL) + 1;
const heights = new Float32Array(cols * rows);
const rad = Math.PI / 180;
const earth = 6378137;
const unproject = (x, z) => ({
  lat: area.origin.lat - z / earth / rad,
  lon: area.origin.lon + x / (earth * Math.cos(area.origin.lat * rad)) / rad,
});

// The elevation tiles, resampled to the grid and smoothed: a cached stage.
const demText = await readFile(new URL('terrain/tiles.json', rawDir), 'utf8');
const demKey = stageKey('dem', 1, demText, { minX, minZ, cols, rows, CELL }, area.origin);
const demStage = stagesDir && (await readStage(stagesDir, 'dem', demKey));
if (demStage) heights.set(demStage.arrays.heights);
else {
  const { zoom, tiles } = JSON.parse(demText);
  const xs = tiles.map((t) => t[0]),
    ys = tiles.map((t) => t[1]);
  const tx0 = Math.min(...xs),
    ty0 = Math.min(...ys);
  const mosaicW = (Math.max(...xs) - tx0 + 1) * 256,
    mosaicH = (Math.max(...ys) - ty0 + 1) * 256;
  const mosaic = new Float32Array(mosaicW * mosaicH);
  for (const [tx, ty] of tiles) {
    const png = decodePng(await readFile(new URL(`terrain/${zoom}-${tx}-${ty}.png`, rawDir)));
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * png.channels;
        const h = png.pixels[i] * 256 + png.pixels[i + 1] + png.pixels[i + 2] / 256 - 32768;
        mosaic[((ty - ty0) * 256 + y) * mosaicW + (tx - tx0) * 256 + x] = h;
      }
  }
  const scale = 2 ** zoom * 256;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const { lat, lon } = unproject(minX + c * CELL, minZ + r * CELL);
      const px = ((lon + 180) / 360) * scale - tx0 * 256 - 0.5;
      const s = Math.log(Math.tan(lat * rad) + 1 / Math.cos(lat * rad));
      const py = ((1 - s / Math.PI) / 2) * scale - ty0 * 256 - 0.5;
      const x0 = Math.floor(px),
        y0 = Math.floor(py),
        fx = px - x0,
        fy = py - y0;
      const at = (x, y) => mosaic[y * mosaicW + x];
      heights[r * cols + c] =
        (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
        (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    }
  // Smooth out pixel-level noise in the elevation data: two passes of a small blur.
  for (let pass = 0; pass < 2; pass++) {
    const src = heights.slice();
    for (let r = 1; r < rows - 1; r++)
      for (let c = 1; c < cols - 1; c++) {
        const k = r * cols + c;
        heights[k] =
          (src[k] * 4 + (src[k - 1] + src[k + 1] + src[k - cols] + src[k + cols]) * 2 + src[k - cols - 1] + src[k - cols + 1] + src[k + cols - 1] + src[k + cols + 1]) / 16;
      }
  }
  if (stagesDir) await writeStage(stagesDir, 'dem', demKey, {}, { heights });
}
console.log(`Elevation ${demStage ? 'from the cache' : 'from the tiles'}: ${elapsed()}`);
// The ground as it was, for the drowned valleys to follow (see coastline.mjs).
const natural = heights.slice();
// The island: a made-up coast where the real land runs off the map (see coastline.mjs).
const coast = shapeCoast({ heights, cols, rows, minX, minZ, cell: CELL });

// Same split as the runtime terrain: each cell is two triangles divided from the
// north-west corner to the south-east corner.
function heightAt(x, z, grid = heights) {
  const gx = Math.min(Math.max((x - minX) / CELL, 0), cols - 1.001);
  const gz = Math.min(Math.max((z - minZ) / CELL, 0), rows - 1.001);
  const c = Math.floor(gx),
    r = Math.floor(gz),
    fx = gx - c,
    fz = gz - r;
  const h00 = grid[r * cols + c],
    h10 = grid[r * cols + c + 1],
    h01 = grid[(r + 1) * cols + c],
    h11 = grid[(r + 1) * cols + c + 1];
  return fx >= fz
    ? h00 + (h10 - h00) * fx + (h11 - h10) * fz
    : h00 + (h11 - h01) * fx + (h01 - h00) * fz;
}

// ---------------------------------------------------------------------------------------
// OpenStreetMap features
const osm = JSON.parse(await readFile(new URL('osm.json', rawDir)));
console.log(`OpenStreetMap read: ${elapsed()}`);
const ways = osm.elements.filter((e) => e.type === 'way' && e.geometry);
const toPoints = (geometry) => geometry.map(({ lat, lon }) => project(lat, lon));

// Bridges named over the new water (`watershedRia.holdSpans`): the road's mapped line between
// the two points goes, and the bridge runs across instead, straight or, given a `bend`, on a
// curve leaving and meeting the road the way it runs at each end, a point every 5 m. Done before
// the fjords, so their shores don't hold the ground under it, and the held roads' bridges
// (below) find it.
const spanLines = [];
for (const h of watershedRia.holdSpans) {
  const near = (pts, [x, z]) => pts.reduce((best, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(pts[best].x - x, pts[best].z - z) ? i : best), 0);
  const w = ways.find((w) => {
    if (!w.tags?.highway || w.tags.name !== h.road) return false;
    const pts = toPoints(w.geometry);
    return [h.from, h.to].every(([x, z]) => pts.some((p) => Math.hypot(p.x - x, p.z - z) < 2));
  });
  if (!w) throw new Error(`${h.road} has no way with both ends of its bridge`);
  const own = toPoints(w.geometry);
  const [a, b] = [near(own, h.from), near(own, h.to)].sort((m, n) => m - n);
  const A = own[a],
    B = own[b];
  let line = [A, B];
  if (h.bend) {
    // Which way the road runs at each end, over the 30 m beyond it.
    const heading = (from, step) => {
      let i = from;
      while (i + step >= 0 && i + step < own.length && Math.hypot(own[i].x - own[from].x, own[i].z - own[from].z) < 30) i += step;
      const l = Math.hypot(own[from].x - own[i].x, own[from].z - own[i].z);
      return { x: (own[from].x - own[i].x) / l, z: (own[from].z - own[i].z) / l };
    };
    const ta = heading(a, -1),
      tb = heading(b, 1);
    const pull = Math.hypot(B.x - A.x, B.z - A.z) * h.bend;
    const P1 = { x: A.x + ta.x * pull, z: A.z + ta.z * pull },
      P2 = { x: B.x + tb.x * pull, z: B.z + tb.z * pull };
    const at = (t) => {
      const u = 1 - t;
      return { x: u * u * u * A.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * B.x, z: u * u * u * A.z + 3 * u * u * t * P1.z + 3 * u * t * t * P2.z + t * t * t * B.z };
    };
    let length = 0;
    for (let k = 1; k <= 200; k++) length += Math.hypot(at(k / 200).x - at((k - 1) / 200).x, at(k / 200).z - at((k - 1) / 200).z);
    const n = Math.ceil(length / 5);
    line = Array.from({ length: n + 1 }, (_, k) => at(k / n));
    line[0] = A;
    line[n] = B;
  }
  const inner = line.slice(1, -1);
  w.nodes = [...w.nodes.slice(0, a + 1), ...inner.map((_, k) => `span:${w.id}:${k}`), ...w.nodes.slice(b)];
  w.geometry = [...w.geometry.slice(0, a + 1), ...inner.map((p) => unproject(p.x, p.z)), ...w.geometry.slice(b)];
  spanLines.push(line);
  console.log(`Bridge on ${h.road}: ${Math.round(line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.z - line[i].z), 0))} m, in place of ${b - a - 1} points of its mapped line`);
}

// Where the fjords, the drowned valleys and the island reshaped the ground (1), so the LiDAR
// scan, in the ground's real heights, is measured there against the ground as it was.
const riaShaped = new Uint8Array(cols * rows);
// The watershed's lakes, open to the sea: drowned into fjords, joined down their chain and out
// to the sea, and the sea come in up the valleys round them (see coastline.mjs).
{
  const lakeRing = (name) => {
    const found = ways.filter((w) => w.tags?.name === name && (w.tags.natural === 'water' || w.tags.landuse === 'reservoir'));
    if (!found.length) throw new Error(`Fjord lake ${name} is missing from OpenStreetMap`);
    return toPoints(found.sort((a, b) => b.geometry.length - a.geometry.length)[0].geometry);
  };
  const rings = new Map([...fjordLakes.chain, ...fjordLakes.open, ...Object.keys(fjordLakes.outlets)].map((name) => [name, lakeRing(name)]));
  const inRing = (ring, x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
    }
    return inside;
  };
  // The lakes' water, but for the parts left dry.
  const lakeWater = new Uint8Array(cols * rows);
  for (const [name, ring] of rings) {
    const dry = (fjordLakes.dry[name] ?? []).length ? [fjordLakes.dry[name].map(([x, z]) => ({ x, z }))] : [];
    const xs = ring.map((p) => p.x),
      zs = ring.map((p) => p.z);
    for (let r = Math.max(0, Math.floor((Math.min(...zs) - minZ) / CELL)); r <= Math.min(rows - 1, Math.ceil((Math.max(...zs) - minZ) / CELL)); r++)
      for (let c = Math.max(0, Math.floor((Math.min(...xs) - minX) / CELL)); c <= Math.min(cols - 1, Math.ceil((Math.max(...xs) - minX) / CELL)); c++) {
        const x = minX + c * CELL,
          z = minZ + r * CELL;
        if (inRing(ring, x, z) && !dry.some((d) => inRing(d, x, z))) lakeWater[r * cols + c] = 1;
      }
  }
  const channels = Object.values(fjordLakes.outlets).map((line) => line.map(([x, z]) => ({ x, z })));
  // The drowned valleys, from the ground as it was, kept clear of the roads and the golf course.
  const keepClear = ways.filter((w) => w.tags?.highway && watershedRia.keepRoads.includes(w.tags.name)).map((w) => toPoints(w.geometry));
  const keepRings = ways.filter((w) => watershedRia.keepLeisure.includes(w.tags?.leisure)).map((w) => toPoints(w.geometry));
  for (const name of new Set([...watershedRia.keepRoads, ...watershedRia.holdRoads]))
    if (!ways.some((w) => w.tags?.highway && w.tags.name === name)) throw new Error(`${name} is missing from OpenStreetMap`);
  // The roads the shores hold to their height, as grid points.
  const hold = new Uint8Array(cols * rows);
  for (const w of ways.filter((w) => w.tags?.highway && watershedRia.holdRoads.includes(w.tags.name))) {
    const line = toPoints(w.geometry);
    // Not under a named bridge: the ground there falls away as the shores do.
    const spanned = w.nodes.map((n) => typeof n === 'string' && n.startsWith('span:'));
    for (let i = 1; i < line.length; i++) {
      if (spanned[i - 1] || spanned[i]) continue;
      const a = line[i - 1],
        b = line[i];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 2));
      for (let s = 0; s <= steps; s++) {
        const c = Math.round((a.x + ((b.x - a.x) * s) / steps - minX) / CELL),
          r = Math.round((a.z + ((b.z - a.z) * s) / steps - minZ) / CELL);
        if (c >= 0 && r >= 0 && c < cols && r < rows) hold[r * cols + c] = 1;
      }
    }
  }
  const grid = { heights, cols, rows, minX, minZ, cell: CELL };
  // North of the Meadow Club the made-up coast doesn't cut the hills away under the roads.
  {
    const { roads, box, shoulder, drop, feather } = watershedRia.northOfTheClub.hold;
    const lines = ways.filter((w) => w.tags?.highway && roads.includes(w.tags.name)).map((w) => toPoints(w.geometry));
    const raised = holdFloor(grid, natural, lines, { box, shoulder, drop, feather });
    console.log(`North of the Meadow Club: ${((raised * CELL * CELL) / 1e6).toFixed(2)} km² of hillside kept under ${roads.join(' and ')}`);
  }
  const sea = Uint8Array.from(coast.inland, (u) => (u < 0 ? 1 : 0));
  const before = heights.slice();
  const ria = riaWater(grid, natural, { guide: watershedRia.guide, sea, keepClear, keepRings, island: watershedRia.island });
  // The island stands where the made-up coast had cut it: its ground is its own again.
  let isle = 0;
  for (let k = 0; k < ria.island.length; k++)
    if (ria.island[k]) (coast.inland[k] = 1e4), (coast.lowered[k] = 0), (coast.face[k] = 0), (sea[k] = 0), isle++;
  // The channels flood up to no held road, nor within 10 m of one, but where they cross it.
  const holdWall = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (!hold[r * cols + c]) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) if (r + dr >= 0 && c + dc >= 0 && r + dr < rows && c + dc < cols && dr * dr + dc * dc <= 4) holdWall[(r + dr) * cols + c + dc] = 1;
    }
  // Each lake joins the next down the valley between them, from the nearest points of their shores.
  const naturalGrid = { heights: natural, cols, rows, minX, minZ, cell: CELL };
  for (let i = 1; i < fjordLakes.chain.length; i++) {
    const a = rings.get(fjordLakes.chain[i - 1]),
      b = rings.get(fjordLakes.chain[i]);
    let best = null;
    for (const p of a) for (const q of b) if (!best || Math.hypot(p.x - q.x, p.z - q.z) < best.d) best = { d: Math.hypot(p.x - q.x, p.z - q.z), p, q };
    const { water, path } = valleyChannel(naturalGrid, best.p, best.q, { ...fjordLakes.links[fjordLakes.chain[i]], wall: holdWall });
    for (let k = 0; k < water.length; k++) if (water[k]) lakeWater[k] = 1;
    const length = path.slice(1).reduce((sum, p, j) => sum + Math.hypot(p.x - path[j].x, p.z - path[j].z), 0);
    console.log(`Channel ${fjordLakes.chain[i - 1]} to ${fjordLakes.chain[i]}: ${Math.round(length)} m down its valley (${Math.round(best.d)} m straight)`);
  }
  const newWater = Uint8Array.from(ria.water, (v, k) => (v || lakeWater[k] ? 1 : 0));
  const carved = carveFjords(grid, coast, { channels, water: newWater, sea, cliff: ria.cliff, slope: riaRules.slope, beach: riaRules.beach, keep: hold, band: riaRules.band, pocket: riaRules.pocket });
  shoreIsland(grid, coast, ria.island, { rim: watershedRia.island.rim });
  for (let k = 0; k < heights.length; k++) if (heights[k] !== before[k] || ria.island[k]) riaShaped[k] = 1;
  console.log(`Fjords: ${[...rings.keys()].join(', ')} drowned, ${((carved * CELL * CELL) / 1e6).toFixed(2)} km² below the sea; ${watershedRia.island.name} an island of ${((isle * CELL * CELL) / 1e6).toFixed(2)} km²`);
}
const inGrid = (p) =>
  p.x > minX + 1 && p.z > minZ + 1 && p.x < minX + (cols - 2) * CELL && p.z < minZ + (rows - 2) * CELL;
// On the island: not within 15 m of the made-up coastline, nor on ground it sank into the sea.
const ashore = (p) => {
  const k = Math.round((p.z - minZ) / CELL) * cols + Math.round((p.x - minX) / CELL);
  return coast.inland[k] >= 15 && !(coast.lowered[k] && original[k] < 0.5);
};
// North of Bolinas–Fairfax Road by the Meadow Club: hills only (see coastline.mjs).
const northRing = watershedRia.northOfTheClub.clear.map(([x, z]) => ({ x, z }));
const clearedNorth = (p) => {
  let inRing = false;
  for (let i = 0, j = northRing.length - 1; i < northRing.length; j = i++) {
    const a = northRing[i],
      b = northRing[j];
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x)) inRing = !inRing;
  }
  return inRing;
};
const inside = (p) => inGrid(p) && ashore(p) && !clearedNorth(p);

// Motorway tunnels (the Waldo Tunnel) become open cuts through the hill, so US 101 runs on.
const cutTunnel = (t) => t.tunnel && t.tunnel !== 'no' && (t.highway === 'motorway' || t.highway === 'trunk');
const cuts = [];
for (const w of ways) {
  if (!w.tags?.highway || !cutTunnel(w.tags)) continue;
  const points = toPoints(w.geometry);
  if (!points.every(inGrid)) continue;
  // The road's height just outside each portal, where it runs in the open.
  const beyond = (end, next) => {
    const d = Math.hypot(end.x - next.x, end.z - next.z) || 1;
    return heightAt(end.x + ((end.x - next.x) / d) * 30, end.z + ((end.z - next.z) / d) * 30);
  };
  const n = points.length;
  cuts.push({ points, from: beyond(points[0], points[1]), to: beyond(points[n - 1], points[n - 2]), half: 9, name: w.tags.name ?? '' });
}
const cut = cutThrough({ heights, cols, rows, minX, minZ, cell: CELL }, cuts, { bank: 1.2 });
// The shore as the map shows it (see shoreline.mjs): the bay reaches OpenStreetMap's
// coastline, salt marsh lies level just above the water, and tidal channels and flats are water.
const shore = (() => {
  const t = (e) => e.tags ?? {};
  const ringsOf = (e) =>
    e.type === 'way' ? (e.geometry?.length > 3 ? [toPoints(e.geometry)] : []) : (e.members ?? []).filter((m) => m.role === 'outer' && m.geometry?.length > 3).map((m) => toPoints(m.geometry));
  // Coastline ways joined end to end into chains, so corners between ways are judged whole.
  const pieces = ways.filter((w) => t(w).natural === 'coastline').map((w) => ({ nodes: w.nodes, points: toPoints(w.geometry) }));
  const byStart = new Map(pieces.map((p) => [p.nodes[0], p]));
  const hasPrev = new Set(pieces.map((p) => p.nodes[p.nodes.length - 1]));
  const used = new Set();
  const chains = [];
  for (const first of [...pieces.filter((p) => !hasPrev.has(p.nodes[0])), ...pieces]) {
    if (used.has(first)) continue;
    const chain = [...first.points];
    used.add(first);
    for (let next = byStart.get(first.nodes[first.nodes.length - 1]); next && !used.has(next); next = byStart.get(next.nodes[next.nodes.length - 1])) {
      used.add(next);
      chain.push(...next.points.slice(1));
    }
    chains.push(chain);
  }
  const beaches = [],
    marshes = [],
    tidalWater = [];
  for (const e of osm.elements) {
    const tags = t(e);
    if (tags.natural === 'beach' || tags.natural === 'sand') beaches.push(...ringsOf(e));
    else if (tags.natural === 'wetland' && (tags.wetland === 'saltmarsh' || (tags.wetland === 'marsh' && tags.tidal === 'yes'))) marshes.push(...ringsOf(e));
    else if ((tags.natural === 'wetland' && tags.wetland === 'tidalflat') || (tags.natural === 'water' && (tags.tidal === 'yes' || tags.water === 'tidal_channel'))) tidalWater.push(...ringsOf(e));
  }
  // Ground within 8 m of a road (off bridges) or a building (not a houseboat), and inside a
  // building, stays dry: more than a grid cell, so nothing drawn between grid points dips in.
  const G = 20;
  const near = new Map();
  const put = (x0, z0, x1, z1, item) => {
    for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++)
      for (let gz = Math.floor(z0 / G); gz <= Math.floor(z1 / G); gz++) {
        const key = gx * 100000 + gz;
        if (!near.has(key)) near.set(key, []);
        near.get(key).push(item);
      }
  };
  for (const w of ways) {
    const tags = t(w);
    const road = tags.highway && tags.area !== 'yes' && !(tags.bridge && tags.bridge !== 'no') && !tags.tunnel;
    const building = tags.building && tags.building !== 'houseboat';
    if (!road && !building) continue;
    const pts = toPoints(w.geometry);
    // Half the road's width (generously, by class), plus 3 m.
    const half = /^(motorway|trunk)/.test(tags.highway) ? 7 : /^(primary|secondary|tertiary)/.test(tags.highway) ? 5 : tags.highway === 'residential' ? 4 : 2;
    const reach = road ? half + 8 : 8;
    if (building && pts.length > 3) {
      const xs = pts.map((p) => p.x),
        zs = pts.map((p) => p.z);
      put(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), { ring: pts });
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      put(Math.min(a.x, b.x) - reach, Math.min(a.z, b.z) - reach, Math.max(a.x, b.x) + reach, Math.max(a.z, b.z) + reach, { a, b, reach });
    }
  }
  const dry = (x, z) =>
    (near.get(Math.floor(x / G) * 100000 + Math.floor(z / G)) ?? []).some(({ a, b, reach, ring }) => {
      if (ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
          if (ring[i].z > z !== ring[j].z > z && x < ring[i].x + ((z - ring[i].z) / (ring[j].z - ring[i].z)) * (ring[j].x - ring[i].x)) inside = !inside;
        return inside;
      }
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a.x - dx * u, z - a.z - dz * u) < reach;
    });
  const result = shapeShore({ heights, cols, rows, minX, minZ, cell: CELL }, { coastlines: chains, beaches, marshes, tidalWater, dry });
  let flooded = 0,
    marsh = 0;
  for (let k = 0; k < result.flooded.length; k++) (flooded += result.flooded[k]), (marsh += result.marsh[k]);
  console.log(`Shore: ${chains.length} coastline chains, ${((flooded * CELL * CELL) / 1e6).toFixed(2)} km² of flats flooded, ${((marsh * CELL * CELL) / 1e6).toFixed(2)} km² of salt marsh`);
  return result;
})();
if (cuts.length) console.log(`Open cuts: ${cuts.length} tunnel bores (${[...new Set(cuts.map((c) => c.name))].join(', ')})`);
// Ground the coast or a cut reshaped: no scanned trees stand there.
const reshaped = (x, z) => {
  const k = Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL);
  return (coast.lowered[k] || cut.lowered[k]) === 1;
};
const original = heights.slice();
// The ground as it was before the fjords and drowned valleys reshaped it, for the LiDAR scan's trees.
const asWas = original.slice();
for (let k = 0; k < asWas.length; k++) if (riaShaped[k]) asWas[k] = natural[k];

// Road kinds, in the order the runtime expects (see src/world/map-data.ts).
const kinds = [
  'motorway',
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'service',
  'track',
  'path',
  'footway',
  'link',
  'runway',
];
const kindOf = (t) => {
  const h = t.highway;
  if (h === 'motorway' || h === 'trunk') return 0;
  if (h === 'primary') return 1;
  if (h === 'secondary') return 2;
  if (h === 'tertiary') return 3;
  if (['residential', 'unclassified', 'living_street', 'road'].includes(h)) return 4;
  if (h === 'service') return 5;
  if (h === 'track') return 6;
  if (h === 'path' || h === 'bridleway') return 7;
  if (['footway', 'pedestrian', 'steps', 'cycleway'].includes(h)) return 8;
  if (h.endsWith('_link')) return 9;
  return -1;
};
export const widths = [0, 10, 9, 8, 6.5, 4, 3.6, 1.6, 2.2, 5.5, 30];
/** Lanes forward, backward and in all from the way's tags, or null to leave the default. */
function lanesOf(tags, oneway) {
  const n = (v) => {
    const x = parseInt(v, 10);
    return x > 0 && x < 12 ? x : 0;
  };
  const total = n(tags.lanes);
  if (oneway) return total ? [total, 0, total] : null;
  let f = n(tags['lanes:forward']),
    b = n(tags['lanes:backward']);
  if (!total && !f && !b) return null;
  if (f && !b) b = Math.max(1, total - f);
  if (b && !f) f = Math.max(1, total - b);
  if (!f && !b) f = b = Math.max(1, Math.floor(total / 2));
  return [f, b, Math.max(total, f + b)];
}
/** A `maxspeed` tag in m/s: "25 mph", or a bare number in km/h. */
function limitOf(tags) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?\s*$/.exec(tags.maxspeed ?? '');
  if (!m) return null;
  const v = Number(m[1]) * (m[2] === 'mph' ? 0.44704 : 1 / 3.6);
  return v > 1 ? v : null;
}
/** Motorways are as wide as their lanes; others widen past their class's width at three lanes or more. */
const roadWidth = (kind, tags, lanes) =>
  kind === 0
    ? Math.max(2, Number(tags.lanes) || 3) * 3.6 + 1.5
    : lanes && lanes[2] >= 3
      ? Math.max(widths[kind], lanes[2] * 3.3 + 1)
      : widths[kind];

let roadWays = ways.filter((w) => {
  const t = w.tags;
  if (!t.highway || t.area === 'yes' || ((t.tunnel || Number(t.layer) < 0) && !cutTunnel(t))) return false;
  if (t.access === 'private' && t.highway === 'service') return false;
  if (t.service === 'driveway' || t.service === 'parking_aisle') return false;
  return kindOf(t) >= 0;
});

// A bridge that would leave the island (the Golden Gate Bridge, out past the map's edge) goes
// whole: every deck piece joined to one that leaves. Then the motorway and ramp stubs that led
// only onto it go too, so US 101 forks onto its last exits rather than dead-ending.
const isBridge = (t) => Boolean(t.bridge && t.bridge !== 'no');
const leaving = new Set(roadWays.filter((w) => isBridge(w.tags) && (w.tags.name === 'Golden Gate Bridge' || !toPoints(w.geometry).every(inGrid))));
for (let grew = true; grew; ) {
  grew = false;
  const deckNodes = new Set([...leaving].flatMap((w) => w.nodes));
  for (const w of roadWays)
    if (!leaving.has(w) && isBridge(w.tags) && w.nodes.some((n) => deckNodes.has(n))) leaving.add(w), (grew = true);
}
const removedDecks = [...leaving].flatMap((w) => toPoints(w.geometry).filter(inGrid));
// The scan sees a removed bridge's towers and deck as tall trees: none stand within 40 m.
const deckSegments = [...leaving].flatMap((w) => {
  const pts = toPoints(w.geometry);
  return pts.slice(1).map((b, i) => [pts[i], b]).filter(([a, b]) => inGrid(a) || inGrid(b));
});
const deckBox = deckSegments.length
  ? deckSegments.flat().reduce((box, p) => ({ x0: Math.min(box.x0, p.x - 40), x1: Math.max(box.x1, p.x + 40), z0: Math.min(box.z0, p.z - 40), z1: Math.max(box.z1, p.z + 40) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity })
  : null;
const byRemovedDeck = (x, z) => {
  if (!deckBox || x < deckBox.x0 || x > deckBox.x1 || z < deckBox.z0 || z > deckBox.z1) return false;
  return deckSegments.some(([a, b]) => {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 40;
  });
};
if (leaving.size) console.log(`Bridges leaving the map: ${[...new Set([...leaving].map((w) => w.tags.name ?? w.id))].join(', ')} (${leaving.size} ways)`);
roadWays = roadWays.filter((w) => !leaving.has(w));
// A bridge the made-up coast cuts would end in mid-air: it goes, and its road stops at the shore.
// Its ends are remembered, so the roads that led onto it are trimmed back like any cut road.
const cutBridgeEnds = new Set();
roadWays = roadWays.filter((w) => {
  if (!isBridge(w.tags) || toPoints(w.geometry).every(inside)) return true;
  cutBridgeEnds.add(w.nodes[0]).add(w.nodes[w.nodes.length - 1]);
  return false;
});

// `oneway=-1` ways run against the way they're drawn: turn them around.
for (const w of roadWays)
  if (w.tags.oneway === '-1') {
    w.nodes = [...w.nodes].reverse();
    w.geometry = [...w.geometry].reverse();
  }

// The roads the drowned valleys' shores hold (see coastline.mjs) keep every point on dry ground,
// even right by the water, and cross the new water where a dam stood on bridges: their lines get
// points every 5 m, and each stretch over water (or named in `holdSpans`) with land at both ends,
// up to 700 m, is a bridge of its own between two new nodes on the banks.
const held = new Map();
for (const w of roadWays) {
  if (!watershedRia.holdRoads.includes(w.tags.name)) continue;
  const own = toPoints(w.geometry);
  // Over water, or along a named bridge (over Alpine Dam's gorge: see `spanLines`, above).
  const onSpan = (x, z) =>
    spanLines.some((line) => {
      if (Math.hypot(x - line[0].x, z - line[0].z) < 1 || Math.hypot(x - line[line.length - 1].x, z - line[line.length - 1].z) < 1) return false;
      return line.slice(1).some((b, i) => {
        const a = line[i];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 0.5;
      });
    });
  const pts = spanWater(own, (x, z) => heightAt(x, z) < 0.5 || onSpan(x, z), { step: 5, maxSpan: 750 });
  const nodes = [],
    geometry = [];
  let last = 0;
  for (const p of pts) {
    if (p.own >= 0) {
      last = p.own;
      nodes.push(w.nodes[p.own]);
      geometry.push(w.geometry[p.own]);
      continue;
    }
    const a = own[last],
      b = own[last + 1];
    const t = Math.hypot(p.x - a.x, p.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z);
    const ga = w.geometry[last],
      gb = w.geometry[last + 1];
    nodes.push(`held:${w.id}:${nodes.length}`);
    geometry.push({ lat: ga.lat + (gb.lat - ga.lat) * t, lon: ga.lon + (gb.lon - ga.lon) * t });
  }
  // A bank: a point on land beside one over water that stays.
  const bank = pts.map((p, i) => !p.wet && p.keep && [pts[i - 1], pts[i + 1]].some((q) => q?.wet && q.keep));
  w.nodes = nodes;
  w.geometry = geometry;
  held.set(w, { pts, bank });
}

// Split ways into graph edges at shared nodes.
const uses = new Map();
for (const w of roadWays) for (const n of w.nodes) uses.set(n, (uses.get(n) ?? 0) + 1);
// Where a made road leaves a street partway along, the street splits, so there's a node to leave from.
for (const { street, at } of madeSplits) {
  const found = roadWays.flatMap((w) => (w.tags.name === street ? toPoints(w.geometry).map((p, i) => ({ id: w.nodes[i], d: Math.hypot(p.x - at[0], p.z - at[1]) })) : []));
  const best = found.reduce((a, b) => (b.d < a.d ? b : a), { d: Infinity });
  if (best.d > 2) throw new Error(`No point of ${street} at ${at}`);
  uses.set(best.id, Math.max(2, uses.get(best.id) ?? 0));
}
const nodeIndex = new Map();
const nodes = [];
const edges = [];
/** Which stretch of which OSM way each edge came from, to place traffic controls. */
const wayEdges = [];
function graphNode(id, p) {
  let i = nodeIndex.get(id);
  if (i === undefined) {
    i = nodes.length;
    nodeIndex.set(id, i);
    nodes.push(p);
  }
  return i;
}
for (const w of roadWays) {
  const points = toPoints(w.geometry);
  const kind = kindOf(w.tags);
  const oneway = ['yes', '-1'].includes(w.tags.oneway) || (kind === 0 && w.tags.oneway !== 'no') || w.tags.junction === 'roundabout';
  const lanes = lanesOf(w.tags, oneway);
  const width = roadWidth(kind, w.tags, lanes);
  const limit = limitOf(w.tags);
  let start = 0;
  const line = held.get(w);
  const on = line ? line.pts.map((p) => p.keep && inGrid(p)) : points.map(inside);
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - 1 && uses.get(w.nodes[i]) < 2 && !line?.bank[i]) continue;
    // The stretches of this piece on the island. A road that reaches the coast stops there,
    // at a node of its own.
    for (let j = start; j <= i; ) {
      if (!on[j]) {
        j++;
        continue;
      }
      let end = j;
      while (end < i && on[end + 1]) end++;
      if (end > j) {
        const node = (k) => (k === start || k === i ? graphNode(w.nodes[k], points[k]) : graphNode(`coast:${w.id}:${k}`, points[k]));
        wayEdges.push({ way: w, from: j, to: end, edge: edges.length });
        edges.push({
          a: node(j),
          b: node(end),
          kind,
          width,
          points: points.slice(j, end + 1),
          oneway,
          lanes,
          limit,
          bridge: isBridge(w.tags) || Boolean(line?.pts.slice(j, end + 1).some((p) => p.wet)),
          name: w.tags.name ?? w.tags.ref ?? '',
          surface: w.tags.surface ?? '',
        });
      }
      j = end + 1;
    }
    start = i;
  }
}
// One-way motorway and ramp pieces near a removed bridge that no longer lead anywhere (or
// that nothing leads onto) go, until every one left joins the rest of the roads.
if (removedDecks.length) {
  const nearDeck = (e) => e.points.some((p) => removedDecks.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 800));
  let pruned = 0;
  for (let changed = true; changed; ) {
    changed = false;
    const ins = new Map(),
      outs = new Map();
    const add = (m, n) => m.set(n, (m.get(n) ?? 0) + 1);
    for (const e of edges) {
      add(outs, e.a), add(ins, e.b);
      if (!e.oneway) add(outs, e.b), add(ins, e.a);
    }
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i];
      if (!e.oneway || (e.kind !== 0 && e.kind !== 9) || !nearDeck(e)) continue;
      if ((outs.get(e.b) ?? 0) > 0 && (ins.get(e.a) ?? 0) > 0) continue;
      edges.splice(i, 1);
      const at = wayEdges.findIndex((we) => we.edge === i);
      if (at >= 0) wayEdges.splice(at, 1);
      for (const we of wayEdges) if (we.edge > i) we.edge--;
      pruned++;
      changed = true;
      break;
    }
  }
  if (pruned) console.log(`Pruned ${pruned} motorway and ramp stubs that led onto the removed bridge`);
}

// Roads the made-up coast cuts end at its shore. A driveable one that now leads nowhere goes,
// back to its last junction, so no road runs into the sea: US 101 ends at its Greenbrae
// interchange, Shoreline Highway where Bolinas–Fairfax Road turns off. Trails may still end at a beach.
{
  const ends = new Set([...nodeIndex].filter(([id]) => (typeof id === 'string' && id.startsWith('coast:')) || cutBridgeEnds.has(id)).map(([, i]) => i));
  const degree = new Map();
  const count = (n, by) => degree.set(n, (degree.get(n) ?? 0) + by);
  for (const e of edges) count(e.a, 1), count(e.b, 1);
  // A road that stopped where a cut-off bridge began ends beside the made-up sea too.
  const bySea = (p) => {
    for (const r of [30, 80, 150])
      for (let a = 0; a < 8; a++) {
        const x = p.x + Math.cos((a * Math.PI) / 4) * r,
          z = p.z + Math.sin((a * Math.PI) / 4) * r;
        const k = Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL);
        if (k >= 0 && k < coast.inland.length && coast.inland[k] < 0) return true;
      }
    return false;
  };
  // Not a road that holds (`watershedRia.holdRoads`): it keeps to its dry ground by the water on
  // purpose, as Sky Oaks Road does down its spur to the car park above Lake Lagunitas.
  for (const e of edges)
    if ((e.kind <= 6 || e.kind === 9) && !watershedRia.holdRoads.includes(e.name))
      for (const [n, p] of [
        [e.a, e.points[0]],
        [e.b, e.points[e.points.length - 1]],
      ])
        if (degree.get(n) === 1 && bySea(p)) ends.add(n);
  let trimmed = 0;
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i];
      if (e.kind > 6 && e.kind !== 9) continue;
      const loose = (n) => ends.has(n) && degree.get(n) === 1;
      if (!loose(e.a) && !loose(e.b)) continue;
      edges.splice(i, 1);
      for (let k = wayEdges.length - 1; k >= 0; k--) {
        if (wayEdges[k].edge === i) wayEdges.splice(k, 1);
        else if (wayEdges[k].edge > i) wayEdges[k].edge--;
      }
      count(e.a, -1), count(e.b, -1);
      ends.add(e.a), ends.add(e.b);
      trimmed++;
      changed = true;
    }
  }
  if (trimmed) console.log(`Trimmed ${trimmed} road pieces back from the made-up coast`);
}

// ---------------------------------------------------------------------------------------
// Traffic signals and stop signs. OSM tags them on nodes: at the junction itself, or a few
// meters up an approach with a direction relative to the way. Each becomes a junction with
// signals, or a stop on one approach (junction node + the edge arriving there).
const controls = { signals: new Set(), stops: new Map() };
{
  let raw = { elements: [] };
  try {
    raw = JSON.parse(await readFile(new URL('controls.json', rawDir)));
  } catch {
    console.warn('No traffic controls cached; run npm run map:fetch');
  }
  const degree = new Map();
  for (const e of edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
  const junction = (n) => (degree.get(n) ?? 0) >= 3;
  const stop = (node, edge) => controls.stops.set(`${node}:${edge}`, [node, edge]);
  const byNode = new Map();
  for (const we of wayEdges)
    for (let k = we.from; k <= we.to; k++) {
      const id = we.way.nodes[k];
      if (!byNode.has(id)) byNode.set(id, []);
      byNode.get(id).push({ ...we, k });
    }
  const lengthBetween = (we, k0, k1) => {
    const pts = toPoints(we.way.geometry.slice(Math.min(k0, k1), Math.max(k0, k1) + 1));
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return d;
  };
  for (const el of raw.elements) {
    const kind = el.tags.highway === 'traffic_signals' ? 'signal' : 'stop';
    const direction = el.tags.direction ?? el.tags['traffic_signals:direction'] ?? '';
    const all = el.tags.stop === 'all';
    for (const we of byNode.get(el.id) ?? []) {
      const e = edges[we.edge];
      // At a junction node: the whole junction (signals, all-way stops) or this way's approach.
      const atEnd = we.k === we.from ? e.a : we.k === we.to ? e.b : -1;
      if (atEnd >= 0 && junction(atEnd)) {
        if (kind === 'signal') controls.signals.add(atEnd);
        else if (all || !direction) {
          for (let i = 0; i < edges.length; i++) if (edges[i].a === atEnd || edges[i].b === atEnd) stop(atEnd, i);
        } else if ((direction === 'forward') === (atEnd === e.b)) stop(atEnd, we.edge);
        continue;
      }
      // Up an approach: the junction it faces, within 40 m.
      const targets = [];
      if (direction !== 'backward') targets.push([e.b, we.to]);
      if (direction !== 'forward') targets.push([e.a, we.from]);
      for (const [node, k] of targets) {
        if (!junction(node) || lengthBetween(we, we.k, k) > 40) continue;
        if (kind === 'signal') controls.signals.add(node);
        else if (all) {
          for (let i = 0; i < edges.length; i++) if (edges[i].a === node || edges[i].b === node) stop(node, i);
        } else stop(node, we.edge);
      }
    }
  }
  // A junction with signals doesn't also need stop signs.
  for (const [key, [node]] of controls.stops) if (controls.signals.has(node)) controls.stops.delete(key);
}

// ---------------------------------------------------------------------------------------
// Rasterize land cover on the terrain grid. Low nibble: cover class.
const cover = new Uint8Array(cols * rows);
const COVER = { wild: 0, wood: 1, scrub: 2, grass: 3, wetland: 4, sand: 5, developed: 6, water: 7, rock: 8, park: 9 };
const ROAD_BIT = 16,
  BUILDING_BIT = 32,
  LIDAR_BIT = 64;
function fillPolygon(points, apply) {
  let z0 = Infinity,
    z1 = -Infinity;
  for (const p of points) {
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const r0 = Math.max(0, Math.ceil((z0 - minZ) / CELL)),
    r1 = Math.min(rows - 1, Math.floor((z1 - minZ) / CELL));
  for (let r = r0; r <= r1; r++) {
    const z = minZ + r * CELL;
    const crossings = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i],
        b = points[j];
      if (a.z > z !== b.z > z) crossings.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x));
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((crossings[k] - minX) / CELL));
      const c1 = Math.min(cols - 1, Math.floor((crossings[k + 1] - minX) / CELL));
      for (let c = c0; c <= c1; c++) apply(r * cols + c);
    }
  }
}
const coverOf = (t) => {
  if (t.natural === 'wood' || t.landuse === 'forest') return COVER.wood;
  if (t.natural === 'scrub' || t.natural === 'heath') return COVER.scrub;
  if (t.natural === 'wetland') return COVER.wetland;
  if (t.natural === 'beach' || t.natural === 'sand') return COVER.sand;
  if (t.natural === 'bare_rock' || t.natural === 'cliff') return COVER.rock;
  if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin') return COVER.water;
  if (t.natural === 'grassland' || ['grass', 'meadow', 'recreation_ground', 'cemetery', 'village_green'].includes(t.landuse))
    return COVER.grass;
  if (['park', 'golf_course', 'pitch', 'playground', 'garden', 'common'].includes(t.leisure)) return COVER.park;
  if (['residential', 'commercial', 'retail', 'industrial', 'education', 'religious'].includes(t.landuse))
    return COVER.developed;
  return -1;
};
// Paint broad classes first so small parks and ponds win over the land use around them.
const priority = [COVER.developed, COVER.wood, COVER.scrub, COVER.grass, COVER.park, COVER.wetland, COVER.sand, COVER.rock, COVER.water];
const coverAreas = [];
for (const e of osm.elements) {
  const t = e.tags ?? {};
  const cls = coverOf(t);
  if (cls < 0 || t.leisure === 'swimming_pool') continue;
  if (e.type === 'way' && e.geometry && e.geometry.length > 3) coverAreas.push({ cls, rings: [toPoints(e.geometry)] });
  else if (e.type === 'relation')
    coverAreas.push({
      cls,
      rings: e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => toPoints(m.geometry)),
    });
}
for (const cls of priority)
  for (const a of coverAreas)
    if (a.cls === cls) for (const ring of a.rings) fillPolygon(ring, (i) => (cover[i] = (cover[i] & 0xf0) | cls));
// The made-up coast's beaches are sand and its cliffs rock; so are the banks of an open cut.
for (let r = 1; r < rows - 1; r++)
  for (let c = 1; c < cols - 1; c++) {
    const k = r * cols + c;
    if (!(coast.lowered[k] || cut.lowered[k]) || heights[k] <= 0) continue;
    const dx = (heights[k + 1] - heights[k - 1]) / (2 * CELL),
      dz = (heights[k + cols] - heights[k - cols]) / (2 * CELL);
    const slope = Math.hypot(dx, dz);
    if (cut.lowered[k] && slope > Math.tan((40 * Math.PI) / 180)) cover[k] = (cover[k] & 0xf0) | COVER.rock;
    else if (coast.face[k] && slope > Math.tan((50 * Math.PI) / 180)) cover[k] = (cover[k] & 0xf0) | COVER.rock;
    else if (coast.lowered[k] && heights[k] <= 3) cover[k] = (cover[k] & 0xf0) | COVER.sand;
  }

// ---------------------------------------------------------------------------------------
// Airfields: Richardson Bay Airfield on fill along the bay shore (the main one), and
// Stinson Beach Airport carved into the coast.
const fields = sites.map((site) => airfield(site, { heightAt: (x, z) => heightAt(x, z, original) }));
const runway = fields[0];
const carved = fields.filter((f) => f.kind === 'graded');

// ---------------------------------------------------------------------------------------
// Grade drivable roads into the hillside so cars ride level across the road.
function resample(points, step) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}
// The airfield pad's level fill, blended into the ground around it.
const sumW = new Float32Array(cols * rows),
  sumWH = new Float32Array(cols * rows),
  maxW = new Float32Array(cols * rows);
const terrainGrid = { heights, cols, rows, minX, minZ, cell: CELL };
// The airfield is fictional, so it must not sit on anything real.
{
  const pad = runway.pad;
  const inPad = (p) => {
    let hit = false;
    for (let i = 0, j = pad.length - 1; i < pad.length; j = i++) {
      const a = pad[i],
        b = pad[j];
      if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x)) hit = !hit;
    }
    return hit;
  };
  const roads = edges.filter((e) => e.points.some(inPad)).map((e) => e.name || e.kind);
  const homes = ways.filter((w) => w.tags?.building && toPoints(w.geometry).some(inPad)).length;
  if (roads.length || homes) throw new Error(`Airfield pad overlaps ${homes} buildings and roads ${roads.join(', ')}`);
}

// Write the runway, taxiways and causeway into the road graph so NPCs and the map use them.
function addPath(points, kind, width, name, joinTo = -1) {
  const a = nodes.length;
  nodes.push(points[0]);
  let b = joinTo;
  if (b < 0) {
    b = nodes.length;
    nodes.push(points[points.length - 1]);
  }
  edges.push({ a, b, kind, width, points, oneway: false, bridge: false, name, surface: 'asphalt', made: true });
}
addPath(runway.centerline, 10, runway.width, runway.runway);
for (const taxi of runway.taxiways) addPath(taxi, 9, 12, 'Taxiway');

/** Takes edges out of the graph, keeping the stop signs on the rest pointing at their edges. */
function removeEdges(drop) {
  const remap = new Map();
  const kept = [];
  edges.forEach((e, i) => {
    if (drop.has(e)) return;
    remap.set(i, kept.length);
    kept.push(e);
  });
  const stops = [...controls.stops.values()];
  controls.stops.clear();
  for (const [node, edge] of stops) if (remap.has(edge)) controls.stops.set(`${node}:${remap.get(edge)}`, [node, remap.get(edge)]);
  edges.length = 0;
  edges.push(...kept);
}
// A carved airfield: footpaths and trails across its pad go (and on a site that takes over
// what stands there, its roads too), then its runway and taxiway.
for (const f of carved) {
  const drop = new Set();
  for (const e of edges) {
    if (e.kind < 7 && !f.clears) continue;
    if (resample(e.points, 3).some((p) => f.padAt(p.x, p.z).distance < 3)) drop.add(e);
  }
  removeEdges(drop);
  f.removedPaths = drop.size;
  addPath(f.centerline, 10, f.width, f.runway);
  for (const taxi of f.taxiways) addPath(taxi, 9, 12, 'Taxiway');
}
{
  const end = runway.causeway[runway.causeway.length - 1];
  let best = -1,
    bestD = Infinity;
  const drivableNodes = new Set();
  for (const e of edges) if (e.kind >= 1 && e.kind <= 4) drivableNodes.add(e.a).add(e.b);
  for (const i of drivableNodes) {
    const d = Math.hypot(nodes[i].x - end.x, nodes[i].z - end.z);
    if (d < bestD) (best = i), (bestD = d);
  }
  runway.causeway.push(nodes[best]);
  runway.causewayJoin = { node: best, distance: Math.round(bestD) };
}

// Dead-end streets the made-up coast left too steep (coastStreets in coastline.mjs): the ground
// under them graded no steeper than their grade first, so the roads graded over it keep to it.
// (Grading them again after the rest steepens a small loop's inside instead: its two sides'
// slopes meet.)
for (const { streets, from, grade } of coastStreets) {
  const cluster = edges.filter((e) => streets.includes(e.name));
  const ours = new Set(cluster.flatMap((e) => [e.a, e.b]));
  const root = edges.find((e) => e.name === from && (ours.has(e.a) || ours.has(e.b)));
  if (!cluster.length || !root) throw new Error(`${streets.join(' and ')} don't leave ${from}`);
  const rootNode = ours.has(root.a) ? root.a : root.b;
  for (const e of edges)
    if (!cluster.includes(e) && e !== root && ((ours.has(e.a) && e.a !== rootNode) || (ours.has(e.b) && e.b !== rootNode)))
      throw new Error(`${streets.join(' and ')} aren't a dead end: ${e.name || e.kind} meets them`);
  const profiles = deadEndProfiles(cluster, rootNode, (x, z) => heightAt(x, z), grade);
  let most = 0;
  for (const e of cluster) {
    const y = profiles.get(e);
    e.points.forEach((p, i) => (most = Math.max(most, Math.abs(y[i] - heightAt(p.x, p.z)))));
    const yAt = (q) => {
      let best = 0,
        near = Infinity;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const d = (q.x - a.x - dx * t) ** 2 + (q.z - a.z - dz * t) ** 2;
        if (d < near) (near = d), (best = y[i - 1] + (y[i] - y[i - 1]) * t);
      }
      return best;
    };
    gradeChain(terrainGrid, { points: e.points, halfWidths: e.points.slice(1).map(() => e.width / 2 + 2) }, gradingState(terrainGrid), { profileOf: yAt });
  }
  console.log(`${streets.join(' and ')}: the ground under them graded at most ${Math.round(grade * 100)}% from ${from}, moved by up to ${most.toFixed(1)} m`);
}

// The rally stages' roads are level farther out, so driving them flat out doesn't rock the car.
for (const leg of stagePlan.flatMap((s) => s.legs)) for (const e of edgesBetween(edges, nodes, leg)) e.level = stageRules.level;

// Whole roads, bigger ones first (see road-grading.mjs). Runways and taxiways sit on their pads.
const { state: graded, chains: gradedChains } = gradeRoads(
  terrainGrid,
  edges.filter((e) => !e.bridge && !e.made && gradedKinds.has(e.kind)),
);

// The airfield sits on level fill. The causeway ramps from the apron to the shore road.
// Level the whole airfield pad, blending its edges down to the bay floor.
{
  const pad = runway.pad;
  const blend = 30;
  const xs = pad.map((p) => p.x),
    zs = pad.map((p) => p.z);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - blend - minX) / CELL)),
    c1 = Math.min(cols - 1, Math.ceil((Math.max(...xs) + blend - minX) / CELL));
  const r0 = Math.max(0, Math.floor((Math.min(...zs) - blend - minZ) / CELL)),
    r1 = Math.min(rows - 1, Math.ceil((Math.max(...zs) + blend - minZ) / CELL));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const x = minX + c * CELL,
        z = minZ + r * CELL;
      let d = 0;
      let inside = false;
      for (let i = 0, j = pad.length - 1; i < pad.length; j = i++) {
        const a = pad[i],
          b = pad[j];
        if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
      }
      if (!inside) {
        d = Infinity;
        for (let i = 0, j = pad.length - 1; i < pad.length; j = i++) {
          const a = pad[j],
            b = pad[i];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
          d = Math.min(d, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
        }
      }
      if (d >= blend) continue;
      const w = 1 - d / blend;
      const k = r * cols + c;
      sumW[k] += w * w * 50;
      sumWH[k] += w * w * 50 * runway.elevation;
      maxW[k] = Math.max(maxW[k], w);
    }
  // Over the ground as graded so far, leaving the roads' level cores as they are.
  for (let k = 0; k < heights.length; k++)
    if (sumW[k] > 0 && !graded.core[k]) heights[k] = heights[k] * (1 - maxW[k]) + (sumWH[k] / sumW[k]) * maxW[k];
}
/** Grades a made road to a profile, after the real ones, meeting them without disturbing them. */
const gradeMade = (points, halfWidth, blend, profileOf) =>
  gradeChain(terrainGrid, { points, halfWidths: points.slice(1).map(() => halfWidth) }, graded, { blend, profileOf });
{
  const path = runway.causeway;
  const first = path[0],
    last = path[path.length - 1];
  const shore = Math.max(runway.elevation, heightAt(last.x, last.z));
  const total = Math.hypot(last.x - first.x, last.z - first.z);
  gradeMade(path, 6, 12, (p) => {
    const t = Math.min(1, Math.hypot(p.x - first.x, p.z - first.z) / total);
    return runway.elevation + (shore - runway.elevation) * t * t;
  });
  addPath(path, 4, 7, runway.road, runway.causewayJoin.node);
}
// A carved airfield's road climbs (or drops) from its apron's gate to the nearest street, or
// along its own route (a base's: along the shelf by its runway, then down the shore) to the
// nearest point of the street it's meant to meet.
for (const f of carved) {
  const from = f.route[f.route.length - 1];
  let best = -1,
    bestD = Infinity;
  for (const e of edges) {
    if (e.kind < 1 || e.kind > 4 || e.bridge || e.name === f.road || (f.street && e.name !== f.street)) continue;
    for (const i of [e.a, e.b]) {
      const d = Math.hypot(nodes[i].x - from.x, nodes[i].z - from.z);
      if (d < bestD) (best = i), (bestD = d);
    }
  }
  if (best < 0) throw new Error(`${f.road} found no street to join`);
  const end = nodes[best];
  const street = heightAt(end.x, end.z);
  const route = [...f.route, end];
  // Distance along the route at each corner; the first leg of a base's route is its level shelf.
  const at = [0];
  for (let i = 1; i < route.length; i++) at.push(at[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z));
  const level = f.route.length > 1 ? at[1] : 0;
  const total = at[at.length - 1];
  const along = (p) => {
    let bestAt = 0,
      near = Infinity;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
      if (d < near) (near = d), (bestAt = at[i - 1] + (at[i] - at[i - 1]) * t);
    }
    return bestAt;
  };
  const path = resample(route, 20);
  gradeMade(path, 4, 10, (p) => {
    const t = Math.min(1, Math.max(0, (along(p) - level) / (total - level || 1)));
    // Level away from the apron, then an even climb, easing onto the street.
    const ease = t * t * (3 - 2 * t);
    return f.apronElevation + (street - f.apronElevation) * ease;
  });
  addPath(path, 4, 7, f.road, best);
  f.join = { node: best, distance: Math.round(bestD), street: f.street ?? edges.find((e) => e.a === best || e.b === best)?.name };
}
// Made-up roads the drowned coast needs (made-roads.mjs): routed over the ground as it now is,
// graded to an even profile, on bridges over water and deep hollows. First the pads they end on:
// the lighthouse's and Phoenix Landing's car park.
/** Cells a made road or pad moved, for clearing trees. */
const madeCells = new Uint8Array(cols * rows);
/** Buildings and roads the made roads took the place of. */
const madeCleared = new Set();
const seawalls = [];
/** Each pad as leveled, by name. */
const pads = new Map();
for (const madePad of madePads) {
  const { x, z, radius, blend } = madePad;
  const c0 = Math.floor((x - radius - blend - minX) / CELL),
    c1 = Math.ceil((x + radius + blend - minX) / CELL);
  const r0 = Math.floor((z - radius - blend - minZ) / CELL),
    r1 = Math.ceil((z + radius + blend - minZ) / CELL);
  let sum = 0,
    count = 0;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) if (Math.hypot(minX + c * CELL - x, minZ + r * CELL - z) <= radius) (sum += heights[r * cols + c]), count++;
  const y = madePad.y ?? sum / count;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const d = Math.hypot(minX + c * CELL - x, minZ + r * CELL - z);
      if (d > radius + blend) continue;
      const k = r * cols + c;
      const t = d <= radius ? 1 : 1 - (d - radius) / blend;
      heights[k] = heights[k] + (y - heights[k]) * t * t * (3 - 2 * t);
      cover[k] = (cover[k] & 0xf0) | COVER.grass;
      madeCells[k] = 1;
    }
  pads.set(madePad.name, { name: madePad.name, x, z, y, radius });
}
const lighthouse = pads.get(lighthousePad.name);
for (const road of madeRoads) {
  const endOf = (end) => {
    if (end.pad) {
      const pad = pads.get(end.pad);
      if (!pad) throw new Error(`${road.name}: no pad ${end.pad}`);
      return { node: -1, x: pad.x, z: pad.z };
    }
    let best = -1,
      near = Infinity;
    for (const e of edges)
      if (e.name === end.street)
        for (const n of [e.a, e.b]) {
          const d = Math.hypot(nodes[n].x - end.near[0], nodes[n].z - end.near[1]);
          if (d < near) (near = d), (best = n);
        }
    if (best < 0 || near > 150) throw new Error(`${road.name}: no end of ${end.street} within 150 m of ${end.near}`);
    return { node: best, x: nodes[best].x, z: nodes[best].z };
  };
  const from = endOf(road.from);
  let to = endOf(road.to);
  // A road ends on its pad 4 m in from the edge, toward where it comes from: its other end, or
  // the last point of its own line.
  const pad = road.to.pad ? pads.get(road.to.pad) : null;
  if (pad) {
    const [cx, cz] = road.line ? road.line[road.line.length - 1] : [from.x, from.z];
    const d = Math.hypot(cx - to.x, cz - to.z);
    to = { node: -1, x: to.x + ((cx - to.x) * (pad.radius - 4)) / d, z: to.z + ((cz - to.z) * (pad.radius - 4)) / d };
  }
  const via = [...(road.hug ? hugShore(road.hug.along, (x, z) => heightAt(x, z), road.hug) : []), ...(road.via ?? []).map(([x, z]) => ({ x, z }))];
  const start = (road.start ?? []).map(([x, z]) => ({ x, z }));
  const pts = routeRoad(terrainGrid, from, to, { via, line: road.line?.map(([x, z]) => ({ x, z })) ?? null, start, climb: road.climb ?? null });
  const wet = pts.map((p) => heightAt(p.x, p.z) < 0.5);
  const ground = pts.map((p) => heightAt(p.x, p.z));
  const y = profileRoad(pts, (x, z) => heightAt(x, z), {
    grade: madeRules.grade,
    start: heightAt(from.x, from.z),
    end: pad ? pad.y : heightAt(to.x, to.z),
    wet: (x, z) => heightAt(x, z) < 0.5,
  });
  const runs = bridgeRuns(pts, y, ground, wet, { over: madeRules.bridgeOver });
  // Where its start of its own ends, a node, so another road can meet it there.
  if (start.length) {
    const last = start[start.length - 1];
    const m = pts.reduce((best, p, i) => (Math.hypot(p.x - last.x, p.z - last.z) < Math.hypot(pts[best].x - last.x, pts[best].z - last.z) ? i : best), 0);
    const k = runs.findIndex((r) => r.from < m && r.to > m);
    if (k >= 0) runs.splice(k, 1, { ...runs[k], to: m }, { ...runs[k], from: m });
  }
  // Grade the runs on the ground to the profile, between its points along the nearest stretch.
  const yAt = (p) => {
    let best = 0,
      near = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = (p.x - a.x - dx * t) ** 2 + (p.z - a.z - dz * t) ** 2;
      if (d < near) (near = d), (best = y[i - 1] + (y[i] - y[i - 1]) * t);
    }
    return best;
  };
  // It crosses the trails and drives it meets, so their graded beds give way under it, and any
  // smaller road's across its whole slope either side (a fire road beside it would otherwise
  // keep its own bed in the middle of the slope, a step of meters); all but the first 15 m from
  // each end, where it meets its streets as they are. A bigger road's bed, and the shoulder
  // beside it, stay.
  {
    const under = road.width / 2 + 1,
      reach = under + madeRules.blend;
    const bigger = (k) => graded.core[k] && (graded.owner[k] < 0 || rankOf[gradedChains[graded.owner[k]].kind] <= rankOf[road.kind]);
    for (const p of resample(pts, 2)) {
      if (Math.hypot(p.x - from.x, p.z - from.z) < 15 || Math.hypot(p.x - to.x, p.z - to.z) < 15) continue;
      for (let r = Math.floor((p.z - reach - minZ) / CELL); r <= Math.ceil((p.z + reach - minZ) / CELL); r++)
        for (let c = Math.floor((p.x - reach - minX) / CELL); c <= Math.ceil((p.x + reach - minX) / CELL); c++) {
          const d = Math.hypot(minX + c * CELL - p.x, minZ + r * CELL - p.z);
          if (d > reach) continue;
          const k = r * cols + c;
          if (d > under && (bigger(k) || (graded.shoulder[k] && [k - 1, k + 1, k - cols, k + cols].some(bigger)))) continue;
          graded.core[k] = 0;
          graded.shoulder[k] = 0;
          graded.owner[k] = -1;
        }
    }
  }
  for (const run of runs) if (!run.bridge) gradeMade(pts.slice(run.from, run.to + 1), road.width / 2 + 1, madeRules.blend, yAt);
  // The graph: a node between each run, the ends joined to their streets.
  const nodeAt = (i) => {
    if (i === 0 && from.node >= 0) return from.node;
    if (i === pts.length - 1 && to.node >= 0) return to.node;
    nodes.push(pts[i]);
    return nodes.length - 1;
  };
  let a = nodeAt(0);
  for (const run of runs) {
    const b = nodeAt(run.to);
    edges.push({ a, b, kind: road.kind, width: road.width, points: pts.slice(run.from, run.to + 1), oneway: false, bridge: run.bridge, name: road.name, surface: road.kind === 6 ? 'dirt' : 'asphalt', made: true });
    a = b;
  }
  // Nothing stays in its way, nor between it and the sea it walls off.
  const sideOf = (q) => {
    let best = 0,
      near = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const d = (pts[i].x - q.x) ** 2 + (pts[i].z - q.z) ** 2;
      if (d < near) (near = d), (best = i);
    }
    const i = Math.max(1, best),
      p = pts[i - 1],
      n = pts[i];
    const dx = n.x - p.x,
      dz = n.z - p.z;
    // Positive on the left, as the road runs.
    return { distance: Math.sqrt(near), left: ((q.x - p.x) * dz - (q.z - p.z) * dx) / Math.hypot(dx, dz), end: best === 0 || best === pts.length - 1 };
  };
  const inWay = (q) => {
    const s = sideOf(q);
    return s.distance < road.width / 2 + 3 || (road.seawall && !s.end && s.left > 0 && s.distance < 200);
  };
  let homes = 0;
  for (const w of ways)
    if (w.tags?.building && !madeCleared.has(w.id)) {
      const ring = toPoints(w.geometry);
      if (Math.hypot(ring[0].x - pts[0].x, ring[0].z - pts[0].z) > 6000) continue;
      if (ring.some(inWay)) madeCleared.add(w.id), homes++;
    }
  const own = new Set([from.node, to.node].filter((n) => n >= 0));
  // Behind a seawall, the streets and drives that led to the houses go too; elsewhere a made
  // road just crosses the trails and fire roads it meets.
  const under = new Set(road.seawall ? edges.filter((e) => !e.made && e.kind >= 4 && e.kind !== 9 && !own.has(e.a) && !own.has(e.b) && resample(e.points, 5).some(inWay)) : []);
  if (under.size) removeEdges(under);
  // The seawall: along its seaward edge, past the junctions at its ends.
  if (road.seawall) {
    const wall = [];
    let run = 0;
    const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
    for (let i = 0; i < pts.length; i++) {
      if (i) run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (run < 30 || run > total - 30) continue;
      const p = pts[Math.max(0, i - 1)],
        n = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(n.x - p.x, n.z - p.z);
      const off = road.width / 2 + 0.4;
      wall.push({ x: pts[i].x + ((n.z - p.z) / l) * off, z: pts[i].z - ((n.x - p.x) / l) * off, y: Math.max(y[i], heightAt(pts[i].x, pts[i].z)) + 0.14 + madeRules.seawall });
    }
    seawalls.push(wall);
  }
  for (const p of resample(pts, 4)) madeCells[Math.round((p.z - minZ) / CELL) * cols + Math.round((p.x - minX) / CELL)] = 1;
  const length = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
  const bridged = runs.filter((r) => r.bridge);
  console.log(
    `Made road ${road.name}: ${(length / 1000).toFixed(2)} km, ${bridged.length} bridges, ${homes} buildings and ${under.size} roads in its way` +
      (bridged.length ? ` (${bridged.map((r) => `${Math.round(pts[r.from].x)},${Math.round(pts[r.from].z)}`).join('; ')})` : ''),
  );
}
// The stretches of street a made road now bypasses become unnamed dirt track.
for (const { street, from, to } of madeDirt) {
  const nodeNear = ([x, z]) => edges.filter((e) => e.name === street).flatMap((e) => [e.a, e.b]).find((n) => Math.hypot(nodes[n].x - x, nodes[n].z - z) < 5);
  const a = nodeNear(from),
    b = nodeNear(to);
  const stretch = edges.filter((e) => e.name === street && ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
  if (a === undefined || b === undefined || stretch.length !== 1) throw new Error(`No stretch of ${street} from ${from} to ${to}`);
  Object.assign(stretch[0], { kind: 6, width: widths[6], name: '', surface: 'dirt', lanes: undefined, limit: undefined });
  console.log(`${street}: ${Math.round(stretch[0].points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - stretch[0].points[i].x, p.z - stretch[0].points[i].z), 0))} m now dirt track`);
}
// Hero Headquarters (specs/53-hero-headquarters.md#the-site), built into the hill at the paved
// Meadow Club Road's end: the forecourt leveled just under its paving, level with the road; the
// ground inside the podium cut under the garage floor; and the dirt track's stretch through the
// site taken out, so it ends on its bench south of the tower. Nothing else moves.
const hqSite = (() => {
  const { site, forecourt, podium, trackEnd } = heroHQRules;
  const F = site.plaza + forecourt.y;
  const at = (x, z) => ({ x: site.x + x, z: site.z + z });
  const box = { x0: forecourt.x[0], x1: podium.x[1], z0: Math.min(forecourt.z[0], podium.z[0]), z1: Math.max(forecourt.z[1], podium.z[1]) };
  const inBox = (p, pad) => p.x >= site.x + box.x0 - pad && p.x <= site.x + box.x1 + pad && p.z >= site.z + box.z0 - pad && p.z <= site.z + box.z1 + pad;
  // The track: from the grid's end of it, cut back to the vertex nearest its new end.
  const track = edges.filter((e) => e.kind === 6 && e.points.some((p) => inBox(p, 3)));
  if (track.length !== 1) throw new Error(`Hero Headquarters: expected one track through the site, found ${track.length}`);
  const [t] = track;
  if (inBox(nodes[t.b], 3)) {
    t.points.reverse();
    [t.a, t.b] = [t.b, t.a];
  }
  const end = at(...trackEnd);
  const cut = t.points.reduce((best, p, i) => (Math.hypot(p.x - end.x, p.z - end.z) < Math.hypot(t.points[best].x - end.x, t.points[best].z - end.z) ? i : best), 0);
  if (Math.hypot(t.points[cut].x - end.x, t.points[cut].z - end.z) > 6) throw new Error('Hero Headquarters: no track vertex near its new end');
  const removed = t.points.slice(0, cut + 1);
  nodes.push(t.points[cut]);
  t.a = nodes.length - 1;
  t.points = t.points.slice(cut);
  if (t.points.some((p) => inBox(p, 3))) throw new Error('Hero Headquarters: the track still crosses the site');
  // The old stretch's road bed is no longer road.
  for (const p of resample(removed, 2))
    for (let r = Math.floor((p.z - 4 - minZ) / CELL); r <= Math.ceil((p.z + 4 - minZ) / CELL); r++)
      for (let c = Math.floor((p.x - 4 - minX) / CELL); c <= Math.ceil((p.x + 4 - minX) / CELL); c++)
        if (Math.hypot(minX + c * CELL - p.x, minZ + r * CELL - p.z) <= t.width / 2 + 2) graded.road[r * cols + c] = 0;
  // Nothing else may be in the way: no building, and no road but the paved one it meets.
  for (const e of edges) {
    if (e === t || (e.name === 'Meadow Club Road' && e.kind !== 6)) continue;
    if (e.points.some((p) => inBox(p, 5))) throw new Error(`Hero Headquarters: ${e.name || 'a road'} (kind ${e.kind}) runs through the site`);
  }
  // The earthworks, on the grid's points: the podium's edges are on its lines.
  const between = (v, [a, b]) => v >= a - 1e-6 && v <= b + 1e-6;
  let moved = 0;
  for (let r = Math.floor((site.z + box.z0 - minZ) / CELL); r <= Math.ceil((site.z + box.z1 - minZ) / CELL); r++)
    for (let c = Math.floor((site.x + box.x0 - minX) / CELL); c <= Math.ceil((site.x + box.x1 - minX) / CELL); c++) {
      const x = minX + c * CELL - site.x,
        z = minZ + r * CELL - site.z;
      const k = r * cols + c;
      let y = null;
      if (between(x, podium.x) && between(z, podium.z)) y = F - 0.5;
      else if (between(x, forecourt.x) && between(z, forecourt.z)) y = F - 0.1;
      if (y === null) continue;
      moved++;
      heights[k] = y;
      cover[k] = (cover[k] & 0xf0) | COVER.developed;
      graded.road[k] = 0;
      madeCells[k] = 1;
    }
  // Its footings, on the ground as it stands.
  const feet = heroHQLegs((x, z) => heightAt(site.x + x, site.z + z) - site.plaza).map((l) => at(l.foot[0], l.foot[2]));
  console.log(`Hero Headquarters: ${moved} grid points leveled or cut, track ended at ${trackEnd}, ${removed.length} points of it removed`);
  return { site, feet, inBox, clears: (x, z) => inBox({ x, z }, 5) || feet.some((f) => Math.hypot(x - f.x, z - f.z) < 10.5) };
})();
for (let k = 0; k < heights.length; k++) {
  if (graded.road[k]) cover[k] |= ROAD_BIT;
  // Fill raised out of the bay becomes mown grass.
  if (original[k] < 0.3 && heights[k] >= 0.5) cover[k] = (cover[k] & 0xf0) | COVER.grass;
}
// Carved airfields: the pad on its plane, then cut and fill slopes out to the natural ground.
// `carvedCells` marks the pad, its edge, and everywhere the ground moved, for clearing trees.
const carvedCells = new Uint8Array(cols * rows);
/** Buildings an airfield took over (see a site's `clears`). */
const cleared = new Set();
for (const f of carved) {
  const { x: bx, z: bz, reach } = f.box;
  const c0 = Math.max(0, Math.floor((bx - reach - minX) / CELL)),
    c1 = Math.min(cols - 1, Math.ceil((bx + reach - minX) / CELL));
  const r0 = Math.max(0, Math.floor((bz - reach - minZ) / CELL)),
    r1 = Math.min(rows - 1, Math.ceil((bz + reach - minZ) / CELL));
  const moved = new Map();
  let cut = 0,
    fill = 0,
    deepest = 0;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const k = r * cols + c;
      const pad = f.padAt(minX + c * CELL, minZ + r * CELL);
      const o = heights[k];
      const want = pad.distance === 0 ? pad.height : Math.min(pad.height + grading.cut * pad.distance, Math.max(pad.height - f.fill * pad.distance, o));
      const diff = want - o;
      // Trees stay 20 m clear of the pad, so wingtips can't clip them.
      if (pad.distance <= 20 || Math.abs(diff) > 0.3) carvedCells[k] = 1;
      if (Math.abs(diff) > 0.3) moved.set(k, diff);
      heights[k] = want;
      // Fill that slopes gently into the sea is beach where it meets the water.
      if (f.beach && pad.distance > 0 && diff > 0.5 && want < 2.5) cover[k] = (cover[k] & 0xf0) | COVER.sand;
      else if (pad.distance === 0 || diff > 0.5) cover[k] = (cover[k] & 0xf0) | COVER.grass;
      // A road the site took over leaves no mark on its pad.
      if (f.clears && pad.distance === 0) cover[k] &= ~ROAD_BIT;
      else if (diff < -1) cover[k] = (cover[k] & 0xf0) | COVER.rock;
      if (diff > 0) fill += diff * CELL * CELL;
      else cut -= diff * CELL * CELL;
      deepest = Math.max(deepest, -diff);
    }
  // Nothing real may stand on the pad or on ground that moved.
  const cellAt = (x, z) => Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL);
  const touches = (x, z) => f.padAt(x, z).distance === 0 || moved.has(cellAt(x, z));
  const near = (p) => Math.abs(p.x - bx) < reach && Math.abs(p.z - bz) < reach;
  const hit = ways.filter((w) => w.tags?.building && toPoints(w.geometry).some((p) => near(p) && touches(p.x, p.z)));
  const homes = hit.length;
  for (const w of hit) {
    const p = toPoints(w.geometry)[0];
    console.warn(`  ${f.name}: building ${w.tags.building} ${w.tags.name ?? ''} at (${Math.round(p.x)}, ${Math.round(p.z)}), pad ${f.padAt(p.x, p.z).distance.toFixed(1)} m away, ground moved ${(moved.get(cellAt(p.x, p.z)) ?? 0).toFixed(1)} m`);
  }
  const own = new Set([f.runway, 'Taxiway', f.road]);
  const roads = new Set();
  const under = new Set();
  for (const e of edges) {
    if (e.kind > 6 || own.has(e.name)) continue;
    // The street its road joins stays, whatever moves beside it.
    if (f.clears && (e.a === f.join.node || e.b === f.join.node)) continue;
    if (resample(e.points, 2).some((p) => near(p) && touches(p.x, p.z))) roads.add(e.name || 'unnamed ' + kinds[e.kind]), under.add(e);
  }
  // Its road may not run through a building either.
  const road = edges.find((e) => e.name === f.road);
  const blocked = ways.filter((w) => w.tags?.building && toPoints(w.geometry).some((p) => resample(road.points, 2).some((q) => Math.hypot(p.x - q.x, p.z - q.z) < road.width / 2 + 2)));
  if (f.clears) {
    // A site that takes over what stands there: those buildings and roads go.
    for (const w of [...hit, ...blocked]) cleared.add(w.id);
    removeEdges(under);
    f.cleared = { buildings: new Set([...hit, ...blocked].map((w) => w.id)).size, roads: [...roads] };
  } else {
    if (homes || roads.size) throw new Error(`${f.name} would move the ground under ${homes} buildings and roads ${[...roads].join(', ')}`);
    if (blocked.length) throw new Error(`${f.road} runs through ${blocked.length} buildings`);
  }
  f.earthworks = { cut: Math.round(cut), fill: Math.round(fill), deepest: +deepest.toFixed(1) };
}

// ---------------------------------------------------------------------------------------
// Buildings
const simplify = (points, tolerance) => {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const a = points[s],
      b = points[e];
    let worst = -1,
      dmax = tolerance;
    for (let i = s + 1; i < e; i++) {
      const p = points[i];
      // Distance to the chord as a segment, so closed rings (a === b) still simplify.
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
      if (d > dmax) (dmax = d), (worst = i);
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
};
const signedArea = (ring) => {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j].x - ring[i].x) * (ring[j].z + ring[i].z);
  return s / 2;
};
const buildingTypes = ['house', 'shed', 'commercial', 'apartments', 'school', 'houseboat', 'garage', 'civic'];
const buildingTypeOf = (t, footprint) => {
  const b = t.building;
  if (b === 'houseboat') return 5;
  if (['garage', 'garages', 'carport', 'roof'].includes(b)) return 6;
  if (['commercial', 'retail', 'office', 'industrial', 'supermarket', 'hotel'].includes(b)) return 2;
  if (['apartments', 'dormitory'].includes(b)) return 3;
  if (['school', 'university', 'kindergarten'].includes(b)) return 4;
  if (['church', 'civic', 'public', 'fire_station', 'government', 'hospital'].includes(b)) return 7;
  if (footprint < 35) return 1;
  if (footprint > 600) return 2;
  return 0;
};
// Building heights from Microsoft's footprints, estimated from imagery: an average roof
// height for each of their footprints, matched to the OpenStreetMap ones below.
const measuredFootprints = [];
{
  const msDir = new URL('ms-buildings/', rawDir);
  let files = [];
  try {
    files = JSON.parse(await readFile(new URL('files.json', msDir), 'utf8'));
  } catch {
    console.warn('No building heights cached; run npm run map:fetch. Using estimates by type.');
  }
  for (const name of files)
    for (const line of gunzipSync(await readFile(new URL(name, msDir))).toString('utf8').split('\n')) {
      if (!line) continue;
      const f = JSON.parse(line);
      const h = f.properties?.height;
      if (!(h > 0)) continue;
      const coords = f.geometry.coordinates[0];
      let lon = 0,
        lat = 0;
      for (const [x, y] of coords) (lon += x), (lat += y);
      lon /= coords.length;
      lat /= coords.length;
      if (lon < area.west || lon > area.east || lat < area.south || lat > area.north) continue;
      const ring = coords.map(([x, y]) => project(y, x));
      const c = project(lat, lon);
      measuredFootprints.push({ x: c.x, z: c.z, ring, height: h, area: Math.abs(signedArea(ring)) });
    }
}
const footprintGrid = new Map();
for (const f of measuredFootprints) {
  const key = `${Math.floor(f.x / 25)},${Math.floor(f.z / 25)}`;
  if (!footprintGrid.has(key)) footprintGrid.set(key, []);
  footprintGrid.get(key).push(f);
}
const ringContains = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
};
/** The area-weighted estimate of the footprints inside this ring, or the one it sits in. */
function measuredHeight(ring) {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity,
    cx = 0,
    cz = 0;
  for (const p of ring) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
    cx += p.x / ring.length;
    cz += p.z / ring.length;
  }
  let sum = 0,
    weight = 0,
    around = null;
  for (let i = Math.floor((minX - 40) / 25); i <= Math.floor((maxX + 40) / 25); i++)
    for (let j = Math.floor((minZ - 40) / 25); j <= Math.floor((maxZ + 40) / 25); j++)
      for (const f of footprintGrid.get(`${i},${j}`) ?? []) {
        if (f.x >= minX && f.x <= maxX && f.z >= minZ && f.z <= maxZ && ringContains(ring, f.x, f.z)) {
          sum += f.height * f.area;
          weight += f.area;
        } else if (!around && ringContains(f.ring, cx, cz)) around = f;
      }
  if (weight > 0) return sum / weight;
  return around ? around.height : null;
}

/** A footprint's width across its main direction (its shorter side, for a box). */
function footprintWidth(ring) {
  let C = 0,
    S = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z),
      phi = Math.atan2(b.z - a.z, b.x - a.x);
    C += l * Math.cos(4 * phi);
    S += l * Math.sin(4 * phi);
  }
  const t = Math.atan2(S, C) / 4;
  const us = ring.map((p) => p.x * Math.cos(t) + p.z * Math.sin(t)),
    vs = ring.map((p) => -p.x * Math.sin(t) + p.z * Math.cos(t));
  return Math.min(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
}

const pitched = new Set([0, 1, 5, 6]);
let measuredCount = 0;
const buildings = [];
for (const w of ways) {
  const t = w.tags;
  if (!t?.building || w.geometry.length < 4 || cleared.has(w.id) || madeCleared.has(w.id)) continue;
  let ring = toPoints(w.geometry).slice(0, -1);
  // A removed bridge's towers are mapped as buildings: they go with it.
  if (!ring.every(inside) || ring.some((p) => byRemovedDeck(p.x, p.z))) continue;
  ring = simplify([...ring, ring[0]], 0.4).slice(0, -1);
  if (ring.length < 3) continue;
  let a = signedArea(ring);
  if (Math.abs(a) < 8) continue;
  // Store counter-clockwise seen from above (+y), i.e. clockwise in x/z with +z south.
  if (a < 0) ring = ring.reverse();
  a = Math.abs(a);
  const type = buildingTypeOf(t, a);
  const levels = Number(t['building:levels']);
  let height =
    Number.parseFloat(t.height) ||
    (levels ? levels * 3.1 + 0.6 : [6.2, 2.8, 7.5, 10.5, 7, 3.6, 3, 8][type] + (a > 250 && type === 0 ? 1.5 : 0));
  let rise = null;
  const estimate = Number.parseFloat(t.height) ? null : measuredHeight(ring);
  if (estimate !== null) {
    measuredCount++;
    const roofTop = Math.min(40, Math.max(2.6, estimate));
    if (pitched.has(type)) {
      // The estimate is an average over the roof: eaves sit half the roof's rise below it.
      rise = Math.min(5, Math.max(0.8, (footprintWidth(ring) / 2) * Math.tan((28 * Math.PI) / 180)));
      height = Math.max(2.4, roofTop - rise / 2);
    } else height = roofTop;
  }
  buildings.push({ ring, type, height, rise, measured: estimate !== null });
  fillPolygon(ring, (i) => (cover[i] |= BUILDING_BIT));
}
// Every building stands clear of Hero Headquarters' forecourt and podium (the clubhouse's stay).
for (const b of buildings) if (b.ring.some((p) => hqSite.inBox(p, 5))) throw new Error(`Hero Headquarters: a building stands on the site at ${Math.round(b.ring[0].x)}, ${Math.round(b.ring[0].z)}`);

// Roofs from LiDAR: shape, eaves, rise and ridge direction, wherever the scan shows the
// building clearly. Points inside a footprint (0.5 m in from its walls) are the roof; ground
// points within 12 m around it set the ground level.
let lidarRoofs = 0;
// The canopy for trees: per 2 m cell, the highest point that isn't ground and the lowest that is.
const VC = vegetationRules.cell;
const vCols = Math.floor(((cols - 1) * CELL) / VC) + 1,
  vRows = Math.floor(((rows - 1) * CELL) / VC) + 1;
const canopyTop = new Float32Array(vCols * vRows).fill(-Infinity);
const canopyGround = new Float32Array(vCols * vRows).fill(Infinity);
const scanned = new Uint8Array(vCols * vRows);
const vIndex = (x, z) => {
  const c = Math.round((x - minX) / VC),
    r = Math.round((z - minZ) / VC);
  return c < 0 || r < 0 || c >= vCols || r >= vRows ? -1 : r * vCols + c;
};
let scannedNodes = 0;
let nearWallOf = null;
{
  const lidarDir = new URL('lidar/', rawDir);
  let nodes = [];
  try {
    nodes = JSON.parse(await readFile(new URL('nodes.json', lidarDir), 'utf8'));
  } catch {
    console.warn('No LiDAR cached; run npm run map:fetch. Roofs use their estimates.');
  }
  if (nodes.length) {
    const margin = 12;
    const nearWall = (ring, x, z, d) => {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j],
          b = ring[i];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < d) return true;
      }
      return false;
    };
    // What the scan gives, cached (specs/03-mill-valley-map.md#rebuilding-quickly): the canopy,
    // and each footprint's roof and ground points, by its exact corners. Bump the 1 when what's
    // taken from the points changes.
    const lidarKey = stageKey('lidar', 1, nodes, { minX, minZ, vCols, vRows, VC, margin, wall: 0.5 }, lidarShift, area.origin);
    const cached = stagesDir && (await readStage(stagesDir, 'lidar', lidarKey));
    const keys = buildings.map((b) => ringKey(b.ring));
    const roofPoints = buildings.map(() => []);
    const groundPoints = buildings.map(() => []);
    const missing = [];
    keys.forEach((key, i) => {
      const at = cached?.meta.rings[key];
      if (!at) return missing.push(i);
      const [offset, roof, ground] = at;
      roofPoints[i] = Array.from(cached.arrays.points.subarray(offset, offset + roof));
      groundPoints[i] = Array.from(cached.arrays.points.subarray(offset + roof, offset + roof + ground));
    });
    if (cached) canopyTop.set(cached.arrays.top), canopyGround.set(cached.arrays.ground), scanned.set(cached.arrays.scanned);
    const grid = new Map();
    const boxes = buildings.map((b) => {
      const xs = b.ring.map((p) => p.x),
        zs = b.ring.map((p) => p.z);
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    });
    // Only the footprints the cache hasn't got take points.
    for (const i of missing) {
      const box = boxes[i];
      for (let gx = Math.floor((box.minX - margin) / 20); gx <= Math.floor((box.maxX + margin) / 20); gx++)
        for (let gz = Math.floor((box.minZ - margin) / 20); gz <= Math.floor((box.maxZ + margin) / 20); gz++) {
          const key = gx * 100000 + gz;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(i);
        }
    }
    // With the canopy cached, only the nodes under a footprint it hasn't got.
    const decode = cached
      ? nodes.filter((key) => {
          const n = nodeBox(key);
          return missing.some((i) => boxes[i].maxX + margin >= n.minX && boxes[i].minX - margin <= n.maxX && boxes[i].maxZ + margin >= n.minZ && boxes[i].minZ - margin <= n.maxZ);
        })
      : nodes;
    for (const key of decode) {
      const bytes = new Uint8Array(await readFile(new URL(`${key}.laz`, lidarDir)));
      await decodeLaz(
        bytes,
        () => true,
        (x, z, e, cls) => {
          if (cls === 7 || cls === 18) return;
          if (!cached) {
            const v = vIndex(x, z);
            if (v >= 0) {
              scanned[v] = 1;
              if (cls === 2) {
                if (e < canopyGround[v]) canopyGround[v] = e;
              } else if (e > canopyTop[v]) canopyTop[v] = e;
            }
          }
          const near = grid.get(Math.floor(x / 20) * 100000 + Math.floor(z / 20));
          if (!near) return;
          for (const i of near) {
            const box = boxes[i];
            if (x < box.minX - margin || x > box.maxX + margin || z < box.minZ - margin || z > box.maxZ + margin) continue;
            const ring = buildings[i].ring;
            const inside = x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && ringContains(ring, x, z);
            if (inside) {
              if (cls !== 2 && !nearWall(ring, x, z, 0.5)) roofPoints[i].push(x, z, e);
            } else if (cls === 2) groundPoints[i].push(x, z, e);
          }
        },
      );
    }
    console.log(
      `LiDAR: ${cached ? `canopy and ${buildings.length - missing.length} footprints from the cache, ` : ''}${decode.length} of ${nodes.length} nodes decoded for ${missing.length} footprints: ${elapsed()}`,
    );
    if (stagesDir && (!cached || missing.length)) {
      // Every footprint's points, the cached ones still wanted kept too.
      const rings = {};
      let size = 0;
      keys.forEach((key, i) => {
        if (rings[key]) return;
        rings[key] = [size, roofPoints[i].length, groundPoints[i].length];
        size += roofPoints[i].length + groundPoints[i].length;
      });
      const points = new Float64Array(size);
      keys.forEach((key, i) => {
        const [offset, roof] = rings[key];
        points.set(roofPoints[i], offset);
        points.set(groundPoints[i], offset + roof);
      });
      await writeStage(stagesDir, 'lidar', lidarKey, { rings }, { top: canopyTop, ground: canopyGround, scanned, points });
    }
    buildings.forEach((b, i) => {
      if (b.type === 5) return; // Houseboats float; the 2010 scan doesn't know where they are now.
      // Heights count from the uphill side of the footprint, as the game stands buildings on
      // slopes: a plane through the ground points around it, at its highest corner.
      const g = groundPoints[i];
      const cx = b.ring.reduce((t, p) => t + p.x, 0) / b.ring.length,
        cz = b.ring.reduce((t, p) => t + p.z, 0) / b.ring.length;
      let groundAt = (x, z) => heightAt(x, z, original);
      if (g.length >= 18) {
        // Least squares e = c0 + c1·(x − cx) + c2·(z − cz), by the 3×3 normal equations.
        const m = [
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ];
        for (let k = 0; k < g.length; k += 3) {
          const row = [1, g[k] - cx, g[k + 1] - cz];
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) m[r][c] += row[r] * row[c];
            m[r][3] += row[r] * g[k + 2];
          }
        }
        for (let r = 0; r < 3; r++) {
          const pivot = m[r][r] || 1e-9;
          for (let c = r; c < 4; c++) m[r][c] /= pivot;
          for (let o = 0; o < 3; o++) if (o !== r) for (let c = 3, f = m[o][r]; c >= r; c--) m[o][c] -= f * m[r][c];
        }
        const [c0, c1, c2] = [m[0][3], m[1][3], m[2][3]];
        if (Number.isFinite(c0) && Math.hypot(c1, c2) < 1.5) groundAt = (x, z) => c0 + c1 * (x - cx) + c2 * (z - cz);
      }
      const level = Math.max(...b.ring.map((p) => groundAt(p.x, p.z)));
      const flat = roofPoints[i];
      const points = [];
      for (let k = 0; k < flat.length; k += 3) points.push({ x: flat[k], z: flat[k + 1], h: flat[k + 2] - level });
      const fit = fitRoof(points, b.ring);
      if (!fit) return;
      b.height = Math.min(45, Math.max(2.2, fit.eave));
      b.rise = fit.shape === 'flat' ? null : Math.min(6, Math.max(0.5, fit.rise));
      b.roof = fit.shape;
      b.ridge = fit.ridge;
      b.measured = 'lidar';
      lidarRoofs++;
    });
    scannedNodes = nodes.length;
    nearWallOf = nearWall;
  }
}

// Trees and bushes from the canopy (see scripts/vegetation.mjs).
let scanTrees = [];
if (scannedNodes) {
  const n = vCols * vRows;
  // The loops over the canopy's 2 m grid are small functions of their own: V8 never optimizes
  // this script's top level (it's too big), so loops there run many times slower.
  /** One pass filling holes in the scan's ground from around them; how many are left. */
  const fillPass = (ground, next) => {
    let missing = 0;
    for (let r = 0; r < vRows; r++)
      for (let c = 0; c < vCols; c++) {
        const k = r * vCols + c;
        if (ground[k] !== Infinity) continue;
        let sum = 0,
          count = 0;
        if (c > 0 && ground[k - 1] !== Infinity) (sum += ground[k - 1]), count++;
        if (c < vCols - 1 && ground[k + 1] !== Infinity) (sum += ground[k + 1]), count++;
        if (r > 0 && ground[k - vCols] !== Infinity) (sum += ground[k - vCols]), count++;
        if (r < vRows - 1 && ground[k + vCols] !== Infinity) (sum += ground[k + vCols]), count++;
        if (count >= 2) next[k] = sum / count;
        else missing++;
      }
    return missing;
  };
  // Ground: the scan's, with holes under dense crowns filled from around them, else the DEM.
  let ground = canopyGround;
  for (let pass = 0; pass < 8; pass++) {
    const next = ground.slice();
    const missing = fillPass(ground, next);
    ground = next;
    if (!missing) break;
  }
  /** The canopy's height over the ground, NaN where the scan didn't reach. */
  const canopyHeights = (chm) => {
    for (let r = 0; r < vRows; r++)
      for (let c = 0; c < vCols; c++) {
        const k = r * vCols + c;
        const x = minX + c * VC,
          z = minZ + r * VC;
        if (!scanned[k]) {
          chm[k] = NaN;
          continue;
        }
        const dem = heightAt(x, z, original);
        if (dem < 0.3) continue;
        const g = ground[k] === Infinity ? heightAt(x, z, asWas) : ground[k];
        chm[k] = canopyTop[k] === -Infinity ? 0 : Math.min(90, Math.max(0, canopyTop[k] - g));
      }
  };
  const chm = new Float32Array(n);
  canopyHeights(chm);
  // Not inside buildings (or within 1 m of their walls): those points are roofs.
  for (const b of buildings) {
    const xs = b.ring.map((p) => p.x),
      zs = b.ring.map((p) => p.z);
    const c0 = Math.max(0, Math.floor((Math.min(...xs) - 1 - minX) / VC)),
      c1 = Math.min(vCols - 1, Math.ceil((Math.max(...xs) + 1 - minX) / VC));
    const r0 = Math.max(0, Math.floor((Math.min(...zs) - 1 - minZ) / VC)),
      r1 = Math.min(vRows - 1, Math.ceil((Math.max(...zs) + 1 - minZ) / VC));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const x = minX + c * VC,
          z = minZ + r * VC;
        if (ringContains(b.ring, x, z) || nearWallOf(b.ring, x, z, 1)) chm[r * vCols + c] = 0;
      }
  }
  // Lone unscanned cells take their neighbors' average.
  const fillLone = () => {
    for (let k = 0; k < n; k++) {
      if (!Number.isNaN(chm[k])) continue;
      let sum = 0,
        count = 0;
      for (const o of [k - 1, k + 1, k - vCols, k + vCols])
        if (o >= 0 && o < n && !Number.isNaN(chm[o])) (sum += chm[o]), count++;
      chm[k] = count ? sum / count : 0;
    }
  };
  fillLone();
  const { trees, bushes } = findTrees(chm, vCols, vRows, VC);
  const hash = (x, z) => {
    let h = Math.imul(Math.round(x * 8), 374761393) ^ Math.imul(Math.round(z * 8), 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  for (const t of [...thinTrees(trees), ...thinTrees(bushes, vegetationRules.bushSpacing)]) {
    const x = minX + t.x,
      z = minZ + t.z;
    // The ground it grew on, as it was (on the island and the new shores too), for its kind.
    const y = heightAt(x, z, asWas);
    // The ground's slope and aspect, and whether it lies well below its surroundings.
    const dx = (heightAt(x + 6, z, asWas) - heightAt(x - 6, z, asWas)) / 12,
      dz = (heightAt(x, z + 6, asWas) - heightAt(x, z - 6, asWas)) / 12;
    const slope = Math.hypot(dx, dz);
    const steep = slope / Math.sqrt(1 + slope * slope);
    // Uphill toward +z means the ground faces north (−z).
    const north = slope > 0.05 ? dz / slope : 0;
    let around = 0;
    for (let a = 0; a < 8; a++) {
      const ax = x + Math.cos((a * Math.PI) / 4) * 120,
        az = z + Math.sin((a * Math.PI) / 4) * 120;
      around += heightAt(ax, az, asWas);
    }
    const canyon = around / 8 - y > 18;
    scanTrees.push({ x, z, h: t.h, crown: t.crown, kind: treeKind({ h: t.h, crown: t.crown, y, north, steep, canyon, roll: hash(x, z) }) });
  }
  // The scan's coverage, and woods and scrub where the canopy shows them on open land.
  const coverFromCanopy = () => {
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        const vc = Math.round((c * CELL) / VC),
          vr = Math.round((r * CELL) / VC);
        if (!scanned[vr * vCols + vc]) continue;
        cover[k] |= LIDAR_BIT;
        const cls = cover[k] & 15;
        if (cls !== COVER.wild && cls !== COVER.grass && cls !== COVER.scrub) continue;
        let tall = 0,
          low = 0,
          all = 0;
        for (let dr = -2; dr <= 2; dr++)
          for (let dc = -2; dc <= 2; dc++) {
            const rr = vr + dr,
              cc = vc + dc;
            if (rr < 0 || cc < 0 || rr >= vRows || cc >= vCols) continue;
            const h = chm[rr * vCols + cc];
            all++;
            if (h > 4) tall++;
            else if (h > 0.8) low++;
          }
        if (tall >= all * 0.5) cover[k] = (cover[k] & 0xf0) | COVER.wood;
        else if (tall + low >= all * 0.5 && cls !== COVER.grass) cover[k] = (cover[k] & 0xf0) | COVER.scrub;
      }
  };
  coverFromCanopy();
  console.log(`Trees from the canopy: ${scanTrees.length}: ${elapsed()}`);
}

// Small water bodies such as ponds and swimming pools.
const pools = [];
for (const w of ways) {
  const t = w.tags;
  if (!t || w.geometry.length < 4) continue;
  if (t.leisure !== 'swimming_pool' && t.natural !== 'water') continue;
  const ring = toPoints(w.geometry).slice(0, -1);
  if (!ring.every(inside) || Math.abs(signedArea(ring)) < 6) continue;
  pools.push(simplify([...ring, ring[0]], 0.3).slice(0, -1));
}

const streams = [];
for (const w of ways) {
  const t = w.tags;
  if (!t?.waterway || !['stream', 'river', 'canal', 'tidal_channel'].includes(t.waterway) || t.tunnel) continue;
  const points = toPoints(w.geometry).filter(inside);
  if (points.length > 1) streams.push(simplify(points, 1));
}

// ---------------------------------------------------------------------------------------
// Deepen Richardson Bay away from its shores, for swimming, diving and boats. The real bay
// is mostly mud flats under half a meter of water; the floor now sinks from the waterline to
// as much as 14 m, 1 + 13 × (1 − e^(−d/250)) m at a distance d from the shore. Anywhere
// already deeper stays as it was, and roads are left alone.
{
  // Distance to the nearest dry ground over 8 neighbours: two raster passes, forward and back.
  // The shortest way from water to the nearest shore never crosses land, so this is exact.
  const distance = new Float32Array(cols * rows).fill(Infinity);
  for (let k = 0; k < cols * rows; k++) if (heights[k] >= 0) distance[k] = 0;
  const D = CELL,
    D2 = CELL * Math.SQRT2;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      let d = distance[k];
      if (c > 0) d = Math.min(d, distance[k - 1] + D);
      if (r > 0) {
        d = Math.min(d, distance[k - cols] + D);
        if (c > 0) d = Math.min(d, distance[k - cols - 1] + D2);
        if (c < cols - 1) d = Math.min(d, distance[k - cols + 1] + D2);
      }
      distance[k] = d;
    }
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--) {
      const k = r * cols + c;
      let d = distance[k];
      if (c < cols - 1) d = Math.min(d, distance[k + 1] + D);
      if (r < rows - 1) {
        d = Math.min(d, distance[k + cols] + D);
        if (c < cols - 1) d = Math.min(d, distance[k + cols + 1] + D2);
        if (c > 0) d = Math.min(d, distance[k + cols - 1] + D2);
      }
      distance[k] = d;
    }
  let deepest = 0;
  for (let k = 0; k < cols * rows; k++) {
    if (heights[k] >= 0 || cover[k] & ROAD_BIT) continue;
    const floor = -(1 + 13 * (1 - Math.exp(-distance[k] / 250)));
    if (floor < heights[k]) heights[k] = floor;
    deepest = Math.min(deepest, heights[k]);
  }
  console.log(`Bay floor deepened to ${(-deepest).toFixed(1)} m`);
}

// The sea floor goes no deeper than 26 m: the Golden Gate's 110 m channel is filled to that,
// so the heights keep their 1.25 cm steps.
for (let k = 0; k < heights.length; k++) heights[k] = Math.max(heights[k], -26);
// The game stores heights as 16-bit steps up from the lowest point (1.25 cm here); round now
// so the decks below match exactly.
let heightBase = Infinity,
  heightTop = -Infinity;
for (const h of heights) (heightBase = Math.min(heightBase, h)), (heightTop = Math.max(heightTop, h));
heightBase = Math.floor(heightBase);
const heightStep = Math.ceil(((heightTop - heightBase) / 65000) * 8000) / 8000;
for (let k = 0; k < heights.length; k++) heights[k] = heightBase + Math.round((heights[k] - heightBase) / heightStep) * heightStep;

// Ponds' water levels, now the terrain is final (see ponds.mjs). A pond the sea already covers
// isn't drawn again, and a creek mapped down a pond's middle isn't drawn on top of its water.
const poolLevels = [];
{
  const kept = [];
  for (const ring of pools) {
    const level = pondLevel(ring, heightAt, CELL);
    if (level === null) continue;
    kept.push(ring);
    poolLevels.push(level);
  }
  const dropped = pools.length - kept.length;
  pools.splice(0, pools.length, ...kept);
  const before = streams.length;
  const cut = streams.flatMap((s) => cutOutPonds(s, pools).map((run) => (run === s ? s : simplify(run, 1))));
  streams.splice(0, streams.length, ...cut);
  console.log(`Ponds: ${dropped} left to the sea; creeks ${before} -> ${streams.length} pieces once cut out of ponds`);
}
const pondBoxes = pools.map((ring, i) => ({
  ring,
  level: poolLevels[i],
  minX: Math.min(...ring.map((p) => p.x)),
  maxX: Math.max(...ring.map((p) => p.x)),
  minZ: Math.min(...ring.map((p) => p.z)),
  maxZ: Math.max(...ring.map((p) => p.z)),
}));
// The water surface at (x, z): a pond's, the sea's, or -Infinity on dry ground.
const waterAt = (x, z) => {
  let level = heightAt(x, z) < 0 ? 0 : -Infinity;
  for (const b of pondBoxes)
    if (b.level > level && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPond(b.ring, x, z)) level = b.level;
  return level;
};

// Bridge decks. Connected deck edges form one bridge. Where a bridge meets an ordinary
// road (an abutment) its deck sits exactly on that road's drawn surface; in between, the
// height blends between the abutments by distance along the bridge, and it lifts clear of
// the ground or water below, more so away from the ends.
const roadLift = [0.16, 0.15, 0.145, 0.14, 0.135, 0.12, 0.11, 0.1, 0.105, 0.15, 0.2];
const decks = [];
const liftedDecks = [];
const raisedBridges = [];
let unbridged = 0,
  redecked = 0;
{
  const bridges = edges.filter((e) => e.bridge);
  const byNode = new Map();
  for (const e of edges)
    for (const n of [e.a, e.b]) {
      if (!byNode.has(n)) byNode.set(n, []);
      byNode.get(n).push(e);
    }
  const lengthOf = (e) => {
    let total = 0;
    for (let i = 1; i < e.points.length; i++) total += Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].z - e.points[i - 1].z);
    return total;
  };
  // Streets, freeways and ramps on the ground, which a bridge over them has to clear.
  const streets = edges
    .filter((e) => !e.bridge && (e.kind <= 5 || e.kind === 9))
    .map((e) => ({
      e,
      minX: Math.min(...e.points.map((p) => p.x)),
      maxX: Math.max(...e.points.map((p) => p.x)),
      minZ: Math.min(...e.points.map((p) => p.z)),
      maxZ: Math.max(...e.points.map((p) => p.z)),
    }));
  // Where `group` (a bridge's pieces) crosses them: each with the road's height there.
  const roadsUnder = (group, nodes) => {
    const under = [];
    group.forEach((e, piece) => {
      const xs = e.points.map((p) => p.x),
        zs = e.points.map((p) => p.z);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      for (const street of streets) {
        const o = street.e;
        if (street.maxX < x0 || street.minX > x1 || street.maxZ < z0 || street.minZ > z1 || nodes.has(o.a) || nodes.has(o.b)) continue;
        const sidewalk = e.kind >= 1 && e.kind <= 5 ? 2 : 0;
        for (const c of crossings({ points: e.points, half: e.width / 2 + sidewalk }, o)) under.push({ ...c, piece, road: o, y: heightAt(c.x, c.z) + roadLift[o.kind] });
      }
    });
    return under;
  };
  const deckAlong = (e, s) => {
    let run = 0;
    for (let i = 1; i < e.points.length; i++) {
      const len = Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].z - e.points[i - 1].z);
      if (s <= run + len || i === e.points.length - 1) return e.deck[i - 1] + (e.deck[i] - e.deck[i - 1]) * (len ? Math.min(1, (s - run) / len) : 0);
      run += len;
    }
    return e.deck[0];
  };
  const seen = new Set();
  for (const first of bridges) {
    if (seen.has(first)) continue;
    // The connected group of deck edges.
    const group = [];
    const stack = [first];
    seen.add(first);
    while (stack.length) {
      const e = stack.pop();
      group.push(e);
      for (const n of [e.a, e.b])
        for (const o of byNode.get(n))
          if (o.bridge && !seen.has(o)) {
            seen.add(o);
            stack.push(o);
          }
    }
    const nodes = new Set(group.flatMap((e) => [e.a, e.b]));
    // Abutments: nodes where an ordinary road joins, or where the bridge just ends.
    const abutments = [...nodes].filter((n) => {
      const all = byNode.get(n);
      return all.some((o) => !o.bridge) || all.length === 1;
    });
    const trails = group.every((e) => e.kind >= 6 && e.kind <= 8);
    // How far over the lowest street it crosses the bridge stands, once raised; Infinity over none.
    let overStreets = Infinity;
    const deckGroup = () => {
      // Distances along the bridge from each abutment to every node (Dijkstra).
      const lengths = new Map(group.map((e) => [e, lengthOf(e)]));
      const distances = abutments.map((start) => {
        const dist = new Map([[start, 0]]);
        const open = [start];
        while (open.length) {
          open.sort((a, b) => dist.get(a) - dist.get(b));
          const n = open.shift();
          for (const e of group) {
            if (e.a !== n && e.b !== n) continue;
            const m = e.a === n ? e.b : e.a;
            const d = dist.get(n) + lengths.get(e);
            if (d < (dist.get(m) ?? Infinity)) {
              dist.set(m, d);
              open.push(m);
            }
          }
        }
        return dist;
      });
      const abutmentY = abutments.map((n) => {
        const e = group.find((g) => g.a === n || g.b === n);
        const p = e.a === n ? e.points[0] : e.points[e.points.length - 1];
        return heightAt(p.x, p.z) + roadLift[e.kind];
      });
      for (const e of group) {
        const p = e.points;
        const L = lengths.get(e);
        let run = 0;
        e.deck = p.map((q, i) => {
          if (i) run += Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z);
          const h = heightAt(q.x, q.z);
          if (!abutments.length) return Math.max(h, 0) + 1.2;
          // Inverse-distance blend of the abutments (linear between two of them).
          let weight = 0,
            sum = 0,
            nearest = Infinity,
            second = Infinity;
          abutments.forEach((_, k) => {
            const d = Math.min((distances[k].get(e.a) ?? Infinity) + run, (distances[k].get(e.b) ?? Infinity) + L - run);
            if (d < nearest) (second = nearest), (nearest = d);
            else second = Math.min(second, d);
            if (d < 1e-3) {
              weight += 1e9;
              sum += abutmentY[k] * 1e9;
            } else if (Number.isFinite(d)) {
              weight += 1 / d;
              sum += abutmentY[k] / d;
            }
          });
          const y = weight ? sum / weight : Math.max(h, 0) + 1.2;
          // Clearance over the ground, or over the water once out over it, grows from
          // nothing at an abutment to full a little way out.
          const trail = e.kind === 7 || e.kind === 8;
          const full = trail ? 0.4 : 1.2,
            ramp = rampLength(Number.isFinite(second) ? nearest + second : 0, trail);
          const k = Math.min(1, nearest / ramp);
          const below = h + (Math.max(h, 0) - h) * k;
          return Math.max(y, below + full * k);
        });
      }
      // Over a street it stands high enough to drive under (see bridge-decks.mjs).
      const under = abutments.length ? roadsUnder(group, nodes) : [];
      const clearance = () => Math.min(...under.map((c) => deckAlong(group[c.piece], c.s) - c.y));
      const before = clearance();
      if (before < overRoads.low) {
        const pieces = trails ? group : group.map((e) => ({ a: e.a, b: e.b, points: e.points, deck: e.deck, half: e.width / 2 + (e.kind >= 1 && e.kind <= 5 ? 2 : 0), rank: e.kind }));
        const raised = raiseDecks(pieces, {
          ends: new Map(abutments.map((n, k) => [n, abutmentY[k]])),
          over: under.map((c) => ({ piece: c.piece, from: c.from, to: c.to, height: c.y + overRoads.clear })),
          grade: trails ? overRoads.grade.trail : overRoads.grade.road,
          smooth: !trails,
        });
        group.forEach((e, k) => Object.assign(e, raised[k]));
        overStreets = clearance();
        const c = under[0];
        raisedBridges.push(`${group[0].name || (trails ? 'footbridge' : 'ramp')} over ${c.road.name || 'a street'} at ${Math.round(c.x)},${Math.round(c.z)}: ${before.toFixed(1)} -> ${overStreets.toFixed(1)} m`);
      }
      for (const e of group) {
        const p = e.points;
        // Over a pond or the sea, the deck clears the water: a short bridge low over a canal
        // humps up over it on steep ramps (see liftOverWater). Sampled every 2 m, and the deck
        // keeps those points only where it had to rise.
        const trail = e.kind === 7 || e.kind === 8;
        const samples = [];
        let s0 = 0;
        for (let i = 0; i < p.length; i++) {
          if (i) {
            const a = p[i - 1],
              b = p[i];
            const len = Math.hypot(b.x - a.x, b.z - a.z);
            const n = Math.max(1, Math.ceil(len / 2));
            for (let j = 1; j <= n; j++) {
              const f = j / n;
              const q = j === n ? b : { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
              samples.push({ q, s: s0 + len * f, base: e.deck[i - 1] + (e.deck[i] - e.deck[i - 1]) * f, original: j === n });
            }
            s0 += len;
          } else samples.push({ q: p[0], s: 0, base: e.deck[0], original: true });
        }
        for (const sample of samples) sample.water = waterAt(sample.q.x, sample.q.z);
        const lifted = liftOverWater(samples, { full: trail ? 0.4 : 2.2, grade: trail ? 0.2 : 0.12 });
        if (lifted.some((y, i) => y > samples[i].base + 0.01)) {
          const keep = samples.map((sample, i) => sample.original || lifted[i] > sample.base + 0.01 || lifted[i - 1] > samples[i - 1]?.base + 0.01 || lifted[i + 1] > samples[i + 1]?.base + 0.01);
          e.points = samples.filter((_, i) => keep[i]).map((sample) => sample.q);
          e.deck = lifted.filter((_, i) => keep[i]);
          liftedDecks.push(e);
        }
        decks.push(e);
      }
    };
    deckGroup();
    // A track, trail or footway bridge over dry land whose deck passes under the ground somewhere
    // along it (a footbridge mapped across a bump, with no points between its ends) isn't a
    // bridge: up to 40 m it runs on the ground; longer, its deck gets a point every 4 m, each
    // clearing the ground as any deck point does.
    // Nor is one still too low over a street to drive under: its railings would wall the street off.
    if (trails) {
      let buried = false,
        dry = true,
        total = 0;
      for (const e of group) {
        const p = e.points;
        const L = lengthOf(e);
        let run = 0;
        for (let i = 1; i < p.length; i++) {
          const len = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
          for (let d = 0; d <= len; d += 1) {
            const f = len ? d / len : 0;
            const x = p[i - 1].x + (p[i].x - p[i - 1].x) * f,
              z = p[i - 1].z + (p[i].z - p[i - 1].z) * f;
            if (waterAt(x, z) > -Infinity || heightAt(x, z) < 0) dry = false;
            // Not within 2 m of where it meets the ground.
            if ((abutments.includes(e.a) && run + d < 2) || (abutments.includes(e.b) && L - run - d < 2)) continue;
            if (e.deck[i - 1] + (e.deck[i] - e.deck[i - 1]) * f < heightAt(x, z) - 0.05) buried = true;
          }
          run += len;
        }
        total += L;
      }
      const blocking = overStreets < overRoads.low;
      if ((buried || blocking) && dry) {
        decks.length -= group.length;
        if (total <= 40 || blocking) {
          for (const e of group) (e.bridge = false), delete e.deck;
          unbridged++;
        } else {
          for (const e of group) e.points = resample(e.points, 4).map(({ x, z }) => ({ x, z }));
          deckGroup();
          redecked++;
        }
      }
    }
  }
}

// Ground that comes up through a road bridge's deck (a bank beside it, or the median between two
// carriageways: grading leaves bridges out) is cut down under it, 5 m or more from where it meets
// the ground. Graded roads beside it keep their height, and so does the ground every bridge ends on.
{
  let cut = 0,
    most = 0;
  const cellAt = (x, z) => {
    const k = Math.floor((z - minZ) / CELL) * cols + Math.floor((x - minX) / CELL);
    return [k, k + 1, k + cols, k + cols + 1];
  };
  const ends = new Set();
  for (const e of decks)
    for (const i of [0, e.points.length - 1]) {
      const p = e.points[i];
      if (Math.abs(e.deck[i] - heightAt(p.x, p.z) - roadLift[e.kind]) < 0.05) for (const k of cellAt(p.x, p.z)) ends.add(k);
    }
  for (const e of decks) {
    if (e.kind > 5 && e.kind !== 9) continue;
    const half = e.width / 2 + (e.kind >= 1 && e.kind <= 5 ? 2 : 0);
    let total = 0;
    for (let i = 1; i < e.points.length; i++) total += Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].z - e.points[i - 1].z);
    let run = 0;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = 0; d < len; d += 1) {
        if (run + d < CELL || total - run - d < CELL) continue;
        const y = e.deck[i - 1] + ((e.deck[i] - e.deck[i - 1]) * d) / len;
        for (let o = -half; o <= half; o += half / Math.ceil(half)) {
          const x = a.x + ((b.x - a.x) * d - (b.z - a.z) * o) / len,
            z = a.z + ((b.z - a.z) * d + (b.x - a.x) * o) / len;
          if (heightAt(x, z) < y - 0.05) continue;
          const level = heightBase + Math.floor((y - 0.2 - heightBase) / heightStep) * heightStep;
          for (const k of cellAt(x, z)) {
            if (graded.core[k] || ends.has(k) || heights[k] <= level) continue;
            most = Math.max(most, heights[k] - level);
            heights[k] = level;
            cut++;
          }
        }
      }
      run += len;
    }
  }
  console.log(`Ground cut down under road bridges' decks: ${cut} grid points, by up to ${most.toFixed(1)} m`);
}
console.log(`Bridges under the ground: ${unbridged} short ones now run on it, ${redecked} longer ones with a deck point every 4 m`);
if (raisedBridges.length) console.log(`Bridges raised over the streets they cross: ${raisedBridges.length}\n  ${raisedBridges.join('\n  ')}`);
if (liftedDecks.length) console.log(`Bridge decks lifted clear of the water: ${liftedDecks.length} (${[...new Set(liftedDecks.map((e) => e.name || 'unnamed'))].join(', ')})`);

// ---------------------------------------------------------------------------------------
// Old Railroad Grade time trial: chain the fire road from its lowest end uphill.
function chainNamed(name) {
  const parts = edges.filter((e) => e.name === name);
  const adjacency = new Map();
  for (const e of parts) {
    for (const [n, other] of [
      [e.a, e.b],
      [e.b, e.a],
    ]) {
      if (!adjacency.has(n)) adjacency.set(n, []);
      adjacency.get(n).push({ e, other });
    }
  }
  let start = [...adjacency.keys()].sort((m, n) => heightAt(nodes[m].x, nodes[m].z) - heightAt(nodes[n].x, nodes[n].z))[0];
  const used = new Set();
  const path = [nodes[start]];
  for (;;) {
    const next = (adjacency.get(start) ?? []).find((x) => !used.has(x.e));
    if (!next) break;
    used.add(next.e);
    const pts = next.e.a === start ? next.e.points : next.e.points.slice().reverse();
    path.push(...pts.slice(1));
    start = next.other;
  }
  return path;
}
const grade0 = chainNamed('Old Railroad Grade Fire Road');
const raceLength = 2600;
const race = [grade0[0]];
{
  let run = 0;
  for (let i = 1; i < grade0.length && run < raceLength; i++) {
    run += Math.hypot(grade0[i].x - grade0[i - 1].x, grade0[i].z - grade0[i - 1].z);
    race.push(grade0[i]);
  }
}

// ---------------------------------------------------------------------------------------
// Places: the start, curbside parking downtown, the trailhead and the apron.
const insideRing = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) hit = !hit;
  }
  return hit;
};
const nearBuilding = (x, z, margin) =>
  buildings.some((b) => {
    if (insideRing(b.ring, x, z)) return true;
    for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) {
      const a = b.ring[i],
        c = b.ring[j];
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < margin) return true;
    }
    return false;
  });
// Yaw convention: 0 faces north (-z), positive turns toward the west.
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);
function curbSpots(maxCount, spacing) {
  const spots = [];
  const candidates = edges
    .filter((e) => (e.kind === 3 || e.kind === 4) && !e.bridge)
    .map((e) => ({ e, d: Math.hypot(...[e.points[0].x, e.points[0].z]) }))
    .sort((a, b) => a.d - b.d);
  for (const { e } of candidates) {
    if (spots.length >= maxCount) break;
    const p = e.points;
    for (let i = 1; i < p.length && spots.length < maxCount; i++) {
      const a = p[i - 1],
        b = p[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 22) continue;
      const dx = (b.x - a.x) / len,
        dz = (b.z - a.z) / len;
      // Park on the right-hand curb, facing the direction of travel.
      const offset = e.width / 2 - 1.15;
      const x = (a.x + b.x) / 2 - dz * offset,
        z = (a.z + b.z) / 2 + dx * offset;
      const grade = Math.abs(heightAt(b.x, b.z) - heightAt(a.x, a.z)) / len;
      if (grade > 0.08) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < spacing)) continue;
      if (nearBuilding(x, z, 1.4)) continue;
      // The walker stands on the sidewalk beside the car.
      const wx = x - dz * 2.6,
        wz = z + dx * 2.6;
      spots.push({ x, z, yaw: yawOf(dx, dz), side: { x: wx, z: wz }, sideClear: !nearBuilding(wx, wz, 0.6), street: e.name });
    }
  }
  return spots;
}
const curbs = curbSpots(14, 22);
const startIndex = curbs.findIndex((s) => s.sideClear);
const startSpot = curbs.splice(startIndex, 1)[0];
const raceYaw = yawOf(race[1].x - race[0].x, race[1].z - race[0].z);
const apronMid = {
  x: (runway.apron[0].x + runway.apron[2].x) / 2,
  z: (runway.apron[0].z + runway.apron[2].z) / 2,
};
// Aircraft park side by side on the apron, noses toward the runway.
const toRunway = yawOf(-Math.cos(runway.heading) * 0 + Math.sin(runway.heading + Math.PI / 2) * -1, Math.cos(runway.heading + Math.PI / 2));
const along = { x: Math.sin(runway.heading), z: -Math.cos(runway.heading) };
// Points of interest from OpenStreetMap: schools, shops and landmarks, by kind.
let pois = [];
try {
  const raw = JSON.parse(await readFile(new URL('pois.json', rawDir)));
  pois = raw.elements
    .map((e) => {
      const t = e.tags ?? {};
      const at = e.type === 'node' ? e : e.center;
      if (!at) return null;
      const p = project(at.lat, at.lon);
      // Pizza places are their own kind, for deliveries.
      const pizza = /pizza/.test(t.cuisine ?? '') && ['restaurant', 'cafe', 'fast_food'].includes(t.amenity);
      return { k: pizza ? 'pizza' : (t.amenity ?? t.shop ?? t.leisure ?? t.tourism), n: t.name ?? '', x: p.x, z: p.z };
    })
    .filter((p) => p && p.k && inside(p));
} catch {
  console.warn('No points of interest cached; run npm run map:fetch');
}
/** A sidewalk spot on the nearest street to a point (or on the named street), facing it. */
function curbsideOf(target, street = null) {
  let best = null;
  for (const e of edges) {
    if (e.kind < 1 || e.kind > 5 || e.bridge || (street && e.name !== street)) continue;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const x = a.x + dx * t,
        z = a.z + dz * t;
      const d = Math.hypot(target.x - x, target.z - z);
      if (!best || d < best.d) best = { d, x, z, e };
    }
  }
  // Step from the road edge toward the target onto the sidewalk.
  const ux = (target.x - best.x) / (best.d || 1),
    uz = (target.z - best.z) / (best.d || 1);
  for (let off = best.e.width / 2 + 2; off > 0; off -= 0.5) {
    const x = best.x + ux * off,
      z = best.z + uz * off;
    if (!nearBuilding(x, z, 0.6)) return { x, z, yaw: yawOf(ux, uz), street: best.e.name };
  }
  return { x: best.x, z: best.z, yaw: yawOf(ux, uz), street: best.e.name };
}
const school = pois.find((p) => p.k === 'school' && /Tamalpais Valley Elementary/.test(p.n));
if (!school) throw new Error('Tamalpais Valley Elementary School is missing from the points of interest');

// The towns over the hill and across the bay, each a fast-travel spot on its main street.
const towns = [
  { name: 'Stinson Beach', lat: 37.90055, lon: -122.64435, street: 'Shoreline Highway' },
  { name: 'Muir Beach', lat: 37.8609, lon: -122.5768, street: 'Pacific Way' },
  { name: 'Sausalito', lat: 37.8566, lon: -122.4782, street: 'Bridgeway' },
  { name: 'Tiburon', lat: 37.8735, lon: -122.4566, street: 'Tiburon Boulevard' },
  { name: 'Bolinas', lat: 37.9094, lon: -122.6862, street: 'Wharf Road' },
].map(({ name, lat, lon, street }) => ({ name, ...curbsideOf(project(lat, lon), street) }));

const places = {
  school: curbsideOf(school),
  towns,
  start: { x: startSpot.side.x, z: startSpot.side.z, yaw: startSpot.yaw, street: startSpot.street },
  maluch: { x: startSpot.x, z: startSpot.z, yaw: startSpot.yaw },
  parking: curbs.slice(0, 9).map(({ x, z, yaw, street }) => ({ x, z, yaw, street })),
  trailhead: { x: race[0].x, z: race[0].z, yaw: raceYaw },
  aircraft: [-25, 25].map((t) => ({ x: apronMid.x + along.x * t, z: apronMid.z + along.z * t, yaw: toRunway })),
  airfield: { x: apronMid.x - along.x * 60, z: apronMid.z - along.z * 60, yaw: toRunway },
  // The carved airfields: a Cessna on each apron, and where you arrive, by the gate.
  airstrips: carved.map((f) => {
    const [p0, p1, p2, p3] = f.apron;
    const near = { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 },
      far = { x: (p2.x + p3.x) / 2, z: (p2.z + p3.z) / 2 };
    const depth = Math.hypot(far.x - near.x, far.z - near.z);
    const out = { x: (far.x - near.x) / depth, z: (far.z - near.z) / depth };
    const u = { x: (p1.x - p0.x) / Math.hypot(p1.x - p0.x, p1.z - p0.z), z: (p1.z - p0.z) / Math.hypot(p1.x - p0.x, p1.z - p0.z) };
    const facing = yawOf(-out.x, -out.z);
    const mid = { x: (near.x + far.x) / 2, z: (near.z + far.z) / 2 };
    // A base's arrival is by the gate at the back of its grounds; civilian aircraft park only at the others.
    if (f.military) return { name: f.name, aircraft: [], arrival: { ...f.arrival, yaw: facing } };
    return {
      name: f.name,
      aircraft: [{ x: mid.x - u.x * 25, z: mid.z - u.z * 25, yaw: facing }],
      arrival: { x: far.x - out.x * 10 + u.x * 40, z: far.z - out.z * 10 + u.z * 40, yaw: facing },
    };
  }),
};

// ---------------------------------------------------------------------------------------
// Anywhere the finished ground steps more than 20 m from one grid point to the next (a fjord's
// wall under a held road), both points are bare rock, and no tree stands in a cell touching them.
const sheer = new Uint8Array(cols * rows);
{
  let rock = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      for (const o of [c + 1 < cols ? k + 1 : -1, r + 1 < rows ? k + cols : -1])
        if (o >= 0 && Math.max(heights[k], heights[o]) >= 0 && Math.abs(heights[k] - heights[o]) > 20) sheer[k] = sheer[o] = 1;
    }
  for (let k = 0; k < sheer.length; k++)
    if (sheer[k] && heights[k] > 0 && !(cover[k] & (ROAD_BIT | BUILDING_BIT)) && (cover[k] & 15) !== COVER.rock) (cover[k] = (cover[k] & 0xf0) | COVER.rock), rock++;
  console.log(`Sheer ground: ${rock} more grid points bare rock beside steps of over 20 m`);
}
// (Half a meter either way: the scan's trees stand on whole meters, so many on a cell's edge,
// and their positions are stored to an eighth of a meter.)
const bySheer = (x, z) => {
  for (let r = Math.floor((z - 0.5 - minZ) / CELL); r <= Math.floor((z + 0.5 - minZ) / CELL) + 1; r++)
    for (let c = Math.floor((x - 0.5 - minX) / CELL); c <= Math.floor((x + 0.5 - minX) / CELL) + 1; c++) if (sheer[r * cols + c]) return true;
  return false;
};

// ---------------------------------------------------------------------------------------
// Trees: off roads and out of buildings, plus mapped street trees the 2010 scan predates.
const treeKinds = ['redwood', 'oak', 'bay', 'eucalyptus', 'bush'];
const parkData = await readFile(new URL('parks.json', rawDir), 'utf8')
  .then((text) => JSON.parse(text).elements ?? [])
  .catch(() => {
    console.warn('No park details cached; run npm run map:fetch.');
    return [];
  });
const placedTrees = [];
{
  const G = 20;
  const segments = new Map();
  const put = (grid, gx, gz, v) => {
    const key = gx * 100000 + gz;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(v);
  };
  for (const e of edges)
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const pad = e.width / 2 + 3;
      for (let gx = Math.floor((Math.min(a.x, b.x) - pad) / G); gx <= Math.floor((Math.max(a.x, b.x) + pad) / G); gx++)
        for (let gz = Math.floor((Math.min(a.z, b.z) - pad) / G); gz <= Math.floor((Math.max(a.z, b.z) + pad) / G); gz++) put(segments, gx, gz, { a, b, half: e.width / 2 });
    }
  const blocks = new Map();
  buildings.forEach((b) => {
    const xs = b.ring.map((p) => p.x),
      zs = b.ring.map((p) => p.z);
    for (let gx = Math.floor((Math.min(...xs) - 3) / G); gx <= Math.floor((Math.max(...xs) + 3) / G); gx++)
      for (let gz = Math.floor((Math.min(...zs) - 3) / G); gz <= Math.floor((Math.max(...zs) + 3) / G); gz++) put(blocks, gx, gz, b);
  });
  const segmentDistance = (x, z, a, b) => {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  const onRoad = (x, z, margin) =>
    (segments.get(Math.floor(x / G) * 100000 + Math.floor(z / G)) ?? []).some((s) => segmentDistance(x, z, s.a, s.b) < s.half + margin);
  const inBuilding = (x, z, margin) =>
    (blocks.get(Math.floor(x / G) * 100000 + Math.floor(z / G)) ?? []).some((b) => {
      if (insideRing(b.ring, x, z)) return true;
      for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) if (segmentDistance(x, z, b.ring[j], b.ring[i]) < margin) return true;
      return false;
    });
  const [r0, r1] = runway.centerline;
  const clear = (x, z) =>
    heightAt(x, z) >= 0.8 &&
    !reshaped(x, z) &&
    !byRemovedDeck(x, z) &&
    x > minX + 2 &&
    z > minZ + 2 &&
    x < minX + (cols - 1) * CELL - 2 &&
    z < minZ + (rows - 1) * CELL - 2 &&
    segmentDistance(x, z, r0, r1) >= 220 &&
    !carvedCells[Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL)] &&
    !madeCells[Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL)] &&
    !hqSite.clears(x, z) &&
    !bySheer(x, z) &&
    !onRoad(x, z, 2.5) &&
    !inBuilding(x, z, 2);
  const offsets = [[0, 0]];
  for (const d of [1.5, 3, 4]) for (let a = 0; a < 8; a++) offsets.push([Math.cos((a * Math.PI) / 4) * d, Math.sin((a * Math.PI) / 4) * d]);
  let moved = 0,
    dropped = 0;
  for (const t of scanTrees) {
    const spot = offsets.find(([dx, dz]) => clear(t.x + dx, t.z + dz));
    if (!spot) {
      dropped++;
      continue;
    }
    if (spot[0] || spot[1]) moved++;
    placedTrees.push({ ...t, x: t.x + spot[0], z: t.z + spot[1] });
  }
  // Mapped street trees with no scanned tree beside them.
  const near = new Map();
  for (const t of placedTrees) put(near, Math.floor(t.x / G), Math.floor(t.z / G), t);
  let added = 0;
  for (const el of parkData) {
    if (el.type !== 'node' || el.tags?.natural !== 'tree') continue;
    const p = project(el.lat, el.lon);
    if (!clear(p.x, p.z)) continue;
    const close = [];
    for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) close.push(...(near.get((Math.floor(p.x / G) + gx) * 100000 + Math.floor(p.z / G) + gz) ?? []));
    if (close.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 3)) continue;
    placedTrees.push({ x: p.x, z: p.z, h: 8, crown: 3, kind: 'oak' });
    added++;
  }
  const counts = {};
  for (const t of placedTrees) counts[t.kind] = (counts[t.kind] ?? 0) + 1;
  if (placedTrees.length)
    console.log(
      `Trees: ${placedTrees.length} (${Object.entries(counts)
        .map(([k, v]) => `${v} ${k}`)
        .join(', ')}), ${moved} moved off roads or buildings, ${dropped} dropped, ${added} street trees added`,
    );
}
// Named hilltops, for the view.
for (const el of parkData) {
  if (el.type !== 'node' || el.tags?.natural !== 'peak' || !el.tags.name) continue;
  const p = project(el.lat, el.lon);
  if (inside(p)) pois.push({ k: 'peak', n: el.tags.name, x: p.x, z: p.z });
}

// Parks: sports pitches, playgrounds and park areas from the extract; benches, tables,
// fountains and playground equipment from the park details.
const equipmentKinds = {
  swing: 'swings',
  basketswing: 'swings',
  slide: 'slide',
  structure: 'playStructure',
  springy: 'springRider',
  seesaw: 'seesaw',
  sandpit: 'sandbox',
  climbingframe: 'climbingDome',
  roundabout: 'merryGoRound',
};
const parks = { pitches: [], playgrounds: [], areas: [], items: [] };
for (const w of ways) {
  const t = w.tags;
  if (!t || w.geometry.length < 4) continue;
  if (!['pitch', 'playground', 'park', 'garden'].includes(t.leisure)) continue;
  const ring = simplify(toPoints(w.geometry), 0.3).slice(0, -1);
  if (ring.length < 3 || !ring.every(inside) || Math.abs(signedArea(ring)) < 8) continue;
  if (t.leisure === 'pitch') parks.pitches.push({ s: (t.sport ?? '').split(';')[0], p: ring });
  else if (t.leisure === 'playground') parks.playgrounds.push({ n: t.name ?? '', p: ring });
  else parks.areas.push({ n: t.name ?? '', p: ring });
}
for (const el of parkData) {
  if (el.type !== 'node') continue;
  const t = el.tags ?? {};
  const kind = t.amenity === 'bench' ? 'bench' : t.amenity === 'picnic_table' || t.leisure === 'picnic_table' ? 'picnicTable' : t.amenity === 'drinking_water' ? 'fountain' : equipmentKinds[t.playground];
  if (!kind) continue;
  const p = project(el.lat, el.lon);
  if (inside(p)) parks.items.push({ k: kind, x: p.x, z: p.z });
}
// No pitch or playground on a driveable road or within 2 m of its edge: its fences would stand
// across the road (Kentfield's tennis and pickleball courts across Shore Drive).
let offRoads = 0;
{
  const G = 50;
  const cells = new Map();
  for (const e of edges) {
    if (!(e.kind <= 6 || e.kind === 9)) continue;
    const m = e.width / 2 + 2;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      for (let gx = Math.floor((Math.min(a.x, b.x) - m) / G); gx <= Math.floor((Math.max(a.x, b.x) + m) / G); gx++)
        for (let gz = Math.floor((Math.min(a.z, b.z) - m) / G); gz <= Math.floor((Math.max(a.z, b.z) + m) / G); gz++) {
          const key = gx * 100000 + gz;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push({ a, b, m });
        }
    }
  }
  const segDist = (p, a, b) => {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
  };
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  const crosses = (a, b, c, d) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
  const onRoad = (ring) => {
    const xs = ring.map((p) => p.x),
      zs = ring.map((p) => p.z);
    for (let gx = Math.floor(Math.min(...xs) / G); gx <= Math.floor(Math.max(...xs) / G); gx++)
      for (let gz = Math.floor(Math.min(...zs) / G); gz <= Math.floor(Math.max(...zs) / G); gz++)
        for (const { a, b, m } of cells.get(gx * 100000 + gz) ?? []) {
          if (insideRing(ring, a.x, a.z) || insideRing(ring, b.x, b.z)) return true;
          for (let j = 0; j < ring.length; j++) {
            const p = ring[j],
              q = ring[(j + 1) % ring.length];
            if (crosses(p, q, a, b) || segDist(p, a, b) < m || segDist(a, p, q) < m || segDist(b, p, q) < m) return true;
          }
        }
    return false;
  };
  for (const list of [parks.pitches, parks.playgrounds])
    for (let i = list.length - 1; i >= 0; i--) if (onRoad(list[i].p)) list.splice(i, 1), offRoads++;
}
console.log(`Parks: ${parks.pitches.length} pitches, ${parks.playgrounds.length} playgrounds, ${parks.areas.length} park areas, ${parks.items.length} mapped benches, tables and equipment; ${offRoads} pitches and playgrounds on roads left out`);

// Sorted into rows for locality when loading.
placedTrees.sort((a, b) => Math.floor(a.z / 64) - Math.floor(b.z / 64) || a.x - b.x);

// ---------------------------------------------------------------------------------------
// Output
const treeOffset = cols * rows * 3 + ((8 - ((cols * rows * 3) % 8)) % 8);
const q = (v) => Math.round(v * 10);
const flat = (points) => points.flatMap((p) => [q(p.x), q(p.z)]);
const json = {
  version: 1,
  attribution: '© OpenStreetMap contributors (ODbL). Elevation: Terrain Tiles on AWS (USGS 3DEP and others).',
  origin: area.origin,
  units: 'Coordinates are decimeters; bridge deck heights (d) and pool water levels (poolLevels) are centimeters. Heights in the binary are Uint16 steps of terrain.heightStep meters up from terrain.heightBase; trees are 8 bytes each: x, z (low 16 bits of eighths of a meter from minX, minZ), height (1/3 m), crown radius (dm), kind, then the high 4 bits of x (low nibble) and z (high nibble).',
  terrain: { minX, minZ, cols, rows, cell: CELL, heightBase, heightStep },
  kinds,
  buildingTypes,
  coverClasses: Object.keys(COVER),
  trees: { offset: treeOffset, count: placedTrees.length, kinds: treeKinds },
  nodes: nodes.flatMap((p) => [q(p.x), q(p.z)]),
  edges: edges.map((e) => {
    const out = { a: e.a, b: e.b, k: e.kind, w: q(e.width), p: flat(e.points.slice(1, -1)) };
    if (e.oneway) out.o = 1;
    if (e.lanes) {
      const n = Math.max(1, Math.round((e.width - 1.5) / 3.6));
      const plain = e.oneway ? [n, 0, n] : [1, 1, 2];
      if (e.lanes.some((v, i) => v !== plain[i])) out.l = e.lanes;
    }
    if (e.limit) out.s = Math.round(e.limit * 10);
    if (e.name) out.n = e.name;
    if (e.deck) out.d = e.deck.map((v) => Math.round(v * 100));
    if (['dirt', 'ground', 'unpaved', 'gravel', 'grass', 'mud', 'earth'].includes(e.surface)) out.u = 1;
    return out;
  }),
  buildings: buildings.map((b) => ({
    t: b.type,
    h: q(b.height),
    p: flat(b.ring),
    ...(b.measured ? { m: b.measured === 'lidar' ? 2 : 1 } : {}),
    ...(b.rise !== null && b.rise !== undefined ? { r: q(b.rise) } : {}),
    ...(b.roof ? { s: ['flat', 'gable', 'hip'].indexOf(b.roof) + 1, d: Math.round((b.ridge * 180) / Math.PI) % 180 } : {}),
  })),
  pools: pools.map(flat),
  poolLevels: poolLevels.map((v) => Math.round(v * 100)),
  streams: streams.map(flat),
  race: flat(race),
  places,
  controls: { signals: [...controls.signals], stops: [...controls.stops.values()].flat() },
  pois: pois.map((p) => ({ k: p.k, n: p.n, x: q(p.x), z: q(p.z) })),
  parks: {
    pitches: parks.pitches.map((p) => ({ s: p.s, p: flat(p.p) })),
    playgrounds: parks.playgrounds.map((p) => ({ n: p.n, p: flat(p.p) })),
    areas: parks.areas.map((p) => ({ n: p.n, p: flat(p.p) })),
    items: parks.items.map((i) => ({ k: i.k, x: q(i.x), z: q(i.z) })),
  },
  airfield: {
    centerline: flat(runway.centerline),
    width: q(runway.width),
    elevation: q(runway.elevation),
    apron: flat(runway.apron),
    taxiways: runway.taxiways.map(flat),
  },
  // Every airfield, the main one first. Grades are rise per meter toward the second end, × 10⁵.
  airfields: fields.map((f) => ({
    name: f.name,
    centerline: flat(f.centerline),
    width: q(f.width),
    elevation: q(f.elevation),
    grade: Math.round(f.grade * 1e5),
    apron: flat(f.apron),
    taxiways: f.taxiways.map(flat),
    ...(f.military && { military: true, grounds: flat(f.grounds) }),
  })),
  // Low walls along made roads' seaward sides: points, and their tops in centimeters.
  seawalls: seawalls.map((w) => ({ p: flat(w), t: w.map((p) => Math.round(p.y * 100)) })),
  lighthouse: { n: lighthouse.name, x: q(lighthouse.x), z: q(lighthouse.z), y: Math.round(lighthouse.y * 100), r: q(lighthouse.radius) },
  hq: { x: hqSite.site.x, z: hqSite.site.z, plaza: hqSite.site.plaza },
};
const binary = Buffer.alloc(treeOffset + placedTrees.length * 8);
for (let k = 0; k < cols * rows; k++) {
  binary.writeUInt16LE(Math.round((heights[k] - heightBase) / heightStep), k * 2);
  binary[cols * rows * 2 + k] = cover[k];
}
placedTrees.forEach((t, i) => {
  const o = treeOffset + i * 8;
  // Eighths of a meter from the corner, 20 bits each: the low 16 here, the high 4 in byte 7.
  const x8 = Math.round((t.x - minX) * 8),
    z8 = Math.round((t.z - minZ) * 8);
  binary.writeUInt16LE(x8 & 0xffff, o);
  binary.writeUInt16LE(z8 & 0xffff, o + 2);
  binary[o + 7] = (x8 >> 16) | ((z8 >> 16) << 4);
  binary[o + 4] = Math.min(255, Math.round(t.h * 3));
  binary[o + 5] = Math.min(255, Math.round(t.crown * 10));
  binary[o + 6] = treeKinds.indexOf(t.kind);
});
await mkdir(outDir, { recursive: true });
await writeFile(new URL('mill-valley.json', outDir), JSON.stringify(json));
// Rearranged and gzipped (specs/03-mill-valley-map.md#the-terrain-file): a fifth of the size.
// --fast trades a third more bytes for seconds less, for trying a change out.
const layout = { cols, rows, treeOffset, treeCount: placedTrees.length };
await writeFile(new URL('mill-valley.pack.bin', outDir), gzipSync(packTerrain(binary, layout), { level: fast ? 1 : 9 }));
console.log(`Written to ${outDir.pathname}${fast ? ' (--fast: not for committing)' : ''}: ${elapsed()}`);
console.log(
  `Terrain ${cols}×${rows} @ ${CELL} m (x ${minX}…${minX + (cols - 1) * CELL}, z ${minZ}…${minZ + (rows - 1) * CELL}), ` +
    `heights ${heights.reduce((a, b) => Math.min(a, b)).toFixed(1)}…${heights.reduce((a, b) => Math.max(a, b)).toFixed(1)} m`,
);
console.log(
  `${controls.signals.size} signalized junctions, ${controls.stops.size} stop-sign approaches, ` +
  `${nodes.length} nodes, ${edges.length} edges, ${buildings.length} buildings (${measuredCount} with heights from imagery, ${lidarRoofs} with LiDAR roofs), ${pools.length} pools, ` +
    `${streams.length} streams, ${decks.length} bridges, race ${race.length} points, ` +
    `runway at ${runway.centerline.map((p) => `(${Math.round(p.x)}, ${Math.round(p.z)})`).join('–')} elev ${runway.elevation.toFixed(1)} m, ` +
    `causeway joins node ${runway.causewayJoin.node} after ${runway.causewayJoin.distance} m`,
);
for (const f of carved)
  console.log(
    `${f.name}: ${f.runway} at ${f.centerline.map((p) => `(${Math.round(p.x)}, ${Math.round(p.z)})`).join('–')}, ` +
      `elev ${f.elevation.toFixed(1)} m, grade ${(f.grade * 100).toFixed(2)}%, cut ${f.earthworks.cut} m³ (deepest ${f.earthworks.deepest} m), ` +
      `fill ${f.earthworks.fill} m³, ${f.removedPaths} paths removed, ${f.road} joins ${f.join.street} (node ${f.join.node}) after ${f.join.distance} m`,
);

// ---------------------------------------------------------------------------------------
if (previewPath) {
  const scale = 2; // pixels per cell
  const W = cols * scale,
    H = rows * scale;
  const rgb = new Uint8Array(W * H * 3);
  const put = (px, py, [r, g, b]) => {
    if (px < 0 || py < 0 || px >= W || py >= H) return;
    const i = (py * W + px) * 3;
    rgb[i] = r;
    rgb[i + 1] = g;
    rgb[i + 2] = b;
  };
  const palette = [[150, 160, 110], [70, 110, 60], [130, 140, 90], [170, 180, 110], [120, 140, 120], [220, 210, 170], [175, 170, 160], [90, 130, 170], [150, 150, 150], [120, 170, 100]];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const h = heights[k];
      const shade = 0.75 + 0.25 * Math.max(-1, Math.min(1, (heights[k] - heights[Math.max(0, k - cols - 1)]) / 6));
      let col = h < 0.2 ? [70, 110, 160] : palette[cover[k] & 15];
      if (cover[k] & BUILDING_BIT) col = [200, 120, 90];
      col = col.map((v) => Math.min(255, v * shade + Math.min(h, 400) * 0.1));
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) put(c * scale + dx, r * scale + dy, col);
    }
  const line = (points, color) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n,
          z = a.z + ((b.z - a.z) * k) / n;
        put(Math.round(((x - minX) / CELL) * scale), Math.round(((z - minZ) / CELL) * scale), color);
      }
    }
  };
  for (const e of edges)
    line(e.points, e.bridge ? [255, 0, 255] : e.kind <= 4 || e.kind === 9 ? [40, 40, 40] : e.kind === 6 ? [160, 90, 30] : [230, 230, 210]);
  line(race, [255, 60, 0]);
  for (const f of fields) line(f.centerline, [255, 255, 0]);
  line(runway.causeway, [255, 255, 0]);
  await writeFile(previewPath, encodePng(W, H, rgb));
  console.log('Preview written to', previewPath);
}
