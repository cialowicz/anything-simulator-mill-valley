// Downloads the raw map sources into .cache/map/. Run `npm run map:fetch`, then
// `npm run map:build` to regenerate public/data/. The raw cache is not committed.
//
// - Roads, trails, buildings and land cover: OpenStreetMap via the Overpass API (ODbL).
// - Elevation: Terrain Tiles on AWS Open Data (Terrarium encoding, zoom 15).
// - Building heights: Microsoft Global ML Building Footprints (ODbL), estimated from imagery.
// - Roof shapes and heights: USGS 3DEP LiDAR (ARRA Golden Gate 2010, public domain).
import { mkdir, writeFile, access, readFile } from 'node:fs/promises';
import { area, rawDir } from './map-area.mjs';
import { cellOf, lidarDepth, lidarNodes, lidarSource } from './lidar.mjs';
import { checkSnapshot, pinned, snapshot } from './map-snapshot.mjs';

const userAgent = 'anything-simulator-map-builder/1.0';
const bbox = `${area.south},${area.west},${area.north},${area.east}`;
const query = `[out:json][timeout:240];
(
  way["highway"](${bbox});
  way["building"](${bbox});
  way["natural"](${bbox});
  way["landuse"](${bbox});
  way["leisure"](${bbox});
  way["waterway"](${bbox});
  relation["natural"](${bbox});
  relation["landuse"](${bbox});
  relation["leisure"](${bbox});
);
out geom;`;

async function exists(url) {
  try {
    await access(url);
    return true;
  } catch {
    return false;
  }
}

async function fetchWithRetry(url, init, label) {
  for (let attempt = 0, wait = 5; attempt < 7; attempt++, wait *= 2) {
    const response = await fetch(url, init).catch((error) => ({ ok: false, status: error.message }));
    if (response.ok) return response;
    console.warn(`${label}: ${response.status}, retrying in ${wait} s`);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
  throw new Error(`${label}: giving up`);
}

await mkdir(rawDir, { recursive: true });

const osmFile = new URL('osm.json', rawDir);
if (await exists(osmFile)) console.log('OpenStreetMap extract already cached');
else {
  console.log('Downloading the OpenStreetMap extract…');
  const response = await fetchWithRetry(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: { 'User-Agent': userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: pinned(query, snapshot.osm.osm.date) }),
    },
    'Overpass',
  );
  await writeFile(osmFile, Buffer.from(await response.arrayBuffer()));
}

// Traffic signals and stop signs are tagged on nodes, not ways.
const controlFile = new URL('controls.json', rawDir);
if (await exists(controlFile)) console.log('Traffic controls already cached');
else {
  console.log('Downloading traffic signals and stop signs…');
  const response = await fetchWithRetry(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: { 'User-Agent': userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        data: pinned(`[out:json][timeout:120];node["highway"~"^(traffic_signals|stop|give_way)$"](${bbox});out;`, snapshot.osm.controls.date),
      }),
    },
    'Overpass controls',
  );
  await writeFile(controlFile, Buffer.from(await response.arrayBuffer()));
}

// Points of interest: schools, barbers, clothes and repair shops, and other landmarks.
const poiFile = new URL('pois.json', rawDir);
if (await exists(poiFile)) console.log('Points of interest already cached');
else {
  console.log('Downloading points of interest…');
  const response = await fetchWithRetry(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: { 'User-Agent': userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        data: pinned(`[out:json][timeout:120];(
  nwr["amenity"~"^(school|library|townhall|fire_station|police|cafe|restaurant|fuel|post_office)$"](${bbox});
  nwr["shop"~"^(hairdresser|barber|clothes|shoes|car_repair|car|tyres|bicycle|motorcycle|hardware)$"](${bbox});
  nwr["leisure"~"^(park|playground)$"]["name"](${bbox});
  nwr["tourism"~"^(viewpoint|attraction|museum)$"](${bbox});
);out center tags;`, snapshot.osm.pois.date),
      }),
    },
    'Overpass points of interest',
  );
  await writeFile(poiFile, Buffer.from(await response.arrayBuffer()));
}

// Park details: street trees, hedges, benches, picnic tables, playground equipment and peaks.
const parkFile = new URL('parks.json', rawDir);
if (await exists(parkFile)) console.log('Park details already cached');
else {
  console.log('Downloading park details…');
  const response = await fetchWithRetry(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: { 'User-Agent': userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        data: pinned(`[out:json][timeout:180];(
  node["natural"~"^(tree|peak)$"](${bbox});
  way["natural"="tree_row"](${bbox});
  way["barrier"="hedge"](${bbox});
  node["amenity"~"^(bench|picnic_table|drinking_water)$"](${bbox});
  node["leisure"~"^(picnic_table|fitness_station)$"](${bbox});
  nwr["playground"](${bbox});
);out geom tags;`, snapshot.osm.parks.date),
      }),
    },
    'Overpass park details',
  );
  await writeFile(parkFile, Buffer.from(await response.arrayBuffer()));
}

// Each download should be the snapshot the committed map came from (scripts/map-snapshot.mjs).
const differ = [];
for (const [name, file] of [['osm', osmFile], ['controls', controlFile], ['pois', poiFile], ['parks', parkFile]]) {
  const problem = checkSnapshot(name, JSON.parse(await readFile(file, 'utf8')));
  if (problem) differ.push(problem);
}
if (differ.length)
  console.warn(`These OpenStreetMap files differ from the snapshot the committed map was built from:\n  ${differ.join('\n  ')}`);
else console.log('The OpenStreetMap files match the snapshot the committed map was built from');

const zoom = 15;
const tileX = (lon) => Math.floor(((lon + 180) / 360) * 2 ** zoom);
const tileY = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** zoom);
};
const tiles = [];
for (let x = tileX(area.west); x <= tileX(area.east); x++)
  for (let y = tileY(area.north); y <= tileY(area.south); y++) tiles.push([x, y]);
await mkdir(new URL('terrain/', rawDir), { recursive: true });
for (const [x, y] of tiles) {
  const file = new URL(`terrain/${zoom}-${x}-${y}.png`, rawDir);
  if (await exists(file)) continue;
  const response = await fetchWithRetry(
    `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`,
    { headers: { 'User-Agent': userAgent } },
    `Tile ${x},${y}`,
  );
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
}
await writeFile(
  new URL('terrain/tiles.json', rawDir),
  JSON.stringify({ zoom, tiles }, null, 1),
);
// Building heights: Microsoft's footprints come in zoom-9 quadkey files listed in an index.
const quadkey = (x, y, z) => {
  let q = '';
  for (let i = z; i > 0; i--) {
    const m = 1 << (i - 1);
    q += String((x & m ? 1 : 0) + (y & m ? 2 : 0));
  }
  return q;
};
const keys = new Set();
const at9 = (lon, lat) => {
  const n = 2 ** 9;
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
};
const [x0, y0] = at9(area.west, area.north),
  [x1, y1] = at9(area.east, area.south);
for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.add(quadkey(x, y, 9));
const msDir = new URL('ms-buildings/', rawDir);
await mkdir(msDir, { recursive: true });
const indexFile = new URL('dataset-links.csv', msDir);
if (!(await exists(indexFile))) {
  const response = await fetchWithRetry(
    'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv',
    { headers: { 'User-Agent': userAgent } },
    'Building footprint index',
  );
  await writeFile(indexFile, Buffer.from(await response.arrayBuffer()));
}
const parts = (await readFile(indexFile, 'utf8'))
  .split('\n')
  .map((line) => line.split(','))
  .filter((row) => row[0] === 'UnitedStates' && keys.has(row[1]));
const files = [];
for (const [, key, url] of parts) {
  const name = `${key}-${files.length}.csv.gz`;
  files.push(name);
  const file = new URL(name, msDir);
  if (await exists(file)) continue;
  const response = await fetchWithRetry(url, { headers: { 'User-Agent': userAgent } }, `Building heights ${key}`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
}
await writeFile(new URL('files.json', msDir), JSON.stringify(files));
// LiDAR: the octree down to `lidarDepth` over the whole map, for roofs and for every tree.
const lidarDir = new URL('lidar/', rawDir);
await mkdir(lidarDir, { recursive: true });
const cells = new Set();
const corner0 = cellOf(area.south, area.west, lidarDepth),
  corner1 = cellOf(area.north, area.east, lidarDepth);
for (let x = Math.min(corner0.x, corner1.x); x <= Math.max(corner0.x, corner1.x); x++)
  for (let y = Math.min(corner0.y, corner1.y); y <= Math.max(corner0.y, corner1.y); y++) cells.add(`${x}-${y}`);
const nodes = await lidarNodes(cells, lidarDepth, async (url) => (await fetchWithRetry(url, { headers: { 'User-Agent': userAgent } }, 'LiDAR hierarchy')).json());
let fetched = 0,
  lidarBytes = 0;
for (let i = 0; i < nodes.length; i += 8)
  await Promise.all(
    nodes.slice(i, i + 8).map(async (key) => {
      const file = new URL(`${key}.laz`, lidarDir);
      if (await exists(file)) return;
      const response = await fetchWithRetry(`${lidarSource}ept-data/${key}.laz`, { headers: { 'User-Agent': userAgent } }, `LiDAR ${key}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(file, bytes);
      fetched++;
      lidarBytes += bytes.length;
    }),
  );
await writeFile(new URL('nodes.json', lidarDir), JSON.stringify(nodes));
console.log(`LiDAR: ${nodes.length} octree nodes over ${cells.size} cells (${fetched} new, ${(lidarBytes / 1e6).toFixed(0)} MB)`);
console.log(`Cached the OSM extract, ${tiles.length} elevation tiles and ${files.length} building height files in .cache/map/`);
