// USGS 3DEP LiDAR for Mill Valley: the ARRA Golden Gate survey (2010), public domain, served
// as an Entwine Point Tile octree on AWS. We fetch the octree down to a fixed depth (about
// one point per square meter) wherever there are buildings, and decode it with laz-perf.
import { createRequire } from 'node:module';
import { project } from './map-area.mjs';

export const lidarSource = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ARRA-CA_GoldenGate_2010/';
/** Octree depth to fetch: nodes about 420 m across, about 0.8 points per m² each. */
export const lidarDepth = 8;
// The octree's cube, in Web Mercator (EPSG:3857) with elevations in meters.
const cube = [-13720506, 4498165, -67129, -13585440, 4633231, 67937];
const span = cube[3] - cube[0];
const R = 6378137;

export const toMercator = (lat, lon) => ({
  x: ((lon * Math.PI) / 180) * R,
  y: Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * R,
});
const fromMercator = (x, y) => ({
  lon: (x / R) * (180 / Math.PI),
  lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI),
});

/** The octree cell (x, y) at `depth` holding a lat/lon. */
export function cellOf(lat, lon, depth) {
  const m = toMercator(lat, lon);
  const size = span / 2 ** depth;
  return {
    x: Math.floor((m.x - cube[0]) / size),
    y: Math.floor((m.y - cube[1]) / size),
  };
}

/**
 * Every octree node down to `depth` over the given cells (a set of "x-y" keys at that depth),
 * from the hierarchy, as "d-x-y-z" keys.
 */
export async function lidarNodes(cells, depth, fetchJson) {
  const hierarchy = new Map();
  const load = async (key) => {
    for (const [k, v] of Object.entries(await fetchJson(`${lidarSource}ept-hierarchy/${key}.json`))) hierarchy.set(k, v);
  };
  await load('0-0-0-0');
  const out = [];
  // Walk down from the root, keeping nodes whose footprint covers a wanted cell.
  let level = [[0, 0, 0, 0]];
  for (let d = 0; d <= depth; d++) {
    const next = [];
    for (const [dd, x, y, z] of level) {
      const key = `${dd}-${x}-${y}-${z}`;
      let count = hierarchy.get(key);
      if (count === -1) {
        await load(key);
        count = hierarchy.get(key);
      }
      if (!count) continue;
      // Does this node cover any wanted cell? Cells are at `depth`; this node spans 2^(depth−d).
      const shift = depth - dd;
      let covers = false;
      for (const c of cells) {
        const [cx, cy] = c.split('-').map(Number);
        if (cx >> shift === x && cy >> shift === y) {
          covers = true;
          break;
        }
      }
      if (!covers) continue;
      out.push(key);
      if (dd < depth) for (let i = 0; i < 8; i++) next.push([dd + 1, x * 2 + (i & 1), y * 2 + ((i >> 1) & 1), z * 2 + ((i >> 2) & 1)]);
    }
    level = next;
  }
  return out;
}

/**
 * The scan sits about 1.5 m east and 1 m south of OpenStreetMap's footprints (measured by
 * sliding footprints over the points in four neighborhoods); points are moved back by this.
 */
export const lidarShift = { x: -1.5, z: -1 };

/** The ground an octree node ("d-x-y-z") covers, in local map meters: { minX, maxX, minZ, maxZ }. */
export function nodeBox(key) {
  const [d, x, y] = key.split('-').map(Number);
  const size = span / 2 ** d;
  const xs = [],
    zs = [];
  for (const [mx, my] of [
    [x, y],
    [x + 1, y],
    [x, y + 1],
    [x + 1, y + 1],
  ]) {
    const { lat, lon } = fromMercator(cube[0] + mx * size, cube[1] + my * size);
    const local = project(lat, lon);
    xs.push(local.x + lidarShift.x), zs.push(local.z + lidarShift.z);
  }
  // Mercator's lines of latitude bow a little against the map's grid: a meter's slack covers it.
  return { minX: Math.min(...xs) - 1, maxX: Math.max(...xs) + 1, minZ: Math.min(...zs) - 1, maxZ: Math.max(...zs) + 1 };
}

let lazPerf = null;
async function laz() {
  if (!lazPerf) {
    const { createLazPerf } = createRequire(import.meta.url)('laz-perf');
    lazPerf = await createLazPerf();
  }
  return lazPerf;
}

/**
 * Decodes one LAZ node, calling `each(x, z, elevation, classification)` with local map
 * coordinates for every point that `keep(x, z)` accepts.
 */
export async function decodeLaz(bytes, keep, each) {
  const L = await laz();
  const file = L._malloc(bytes.length);
  L.HEAPU8.set(bytes, file);
  const reader = new L.LASZip();
  try {
    reader.open(file, bytes.length);
    const count = reader.getCount(),
      length = reader.getPointLength(),
      format = reader.getPointFormat();
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const scale = [header.getFloat64(131, true), header.getFloat64(139, true), header.getFloat64(147, true)];
    const offset = [header.getFloat64(155, true), header.getFloat64(163, true), header.getFloat64(171, true)];
    const point = L._malloc(length);
    try {
      for (let i = 0; i < count; i++) {
        reader.getPoint(point);
        const p = new DataView(L.HEAPU8.buffer, point, length);
        const mx = p.getInt32(0, true) * scale[0] + offset[0],
          my = p.getInt32(4, true) * scale[1] + offset[1];
        // Through latitude and longitude into the map's own projection.
        const { lat, lon } = fromMercator(mx, my);
        const local = project(lat, lon);
        const x = local.x + lidarShift.x,
          z = local.z + lidarShift.z;
        if (!keep(x, z)) continue;
        const c = format >= 6 ? p.getUint8(16) : p.getUint8(15) & 31;
        each(x, z, p.getInt32(8, true) * scale[2] + offset[2], c);
      }
    } finally {
      L._free(point);
    }
  } finally {
    reader.delete();
    L._free(file);
  }
}
