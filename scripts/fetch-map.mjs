// Downloads the raw map sources into .cache/map/. Run `npm run map:fetch`, then
// `npm run map:build` to regenerate public/data/. The raw cache is not committed.
//
// - Roads, trails, buildings and land cover: OpenStreetMap via the Overpass API (ODbL).
// - Elevation: Terrain Tiles on AWS Open Data (Terrarium encoding, zoom 15).
import { mkdir, writeFile, access } from 'node:fs/promises';
import { area, rawDir } from './map-area.mjs';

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
      body: new URLSearchParams({ data: query }),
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
        data: `[out:json][timeout:120];node["highway"~"^(traffic_signals|stop|give_way)$"](${bbox});out;`,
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
        data: `[out:json][timeout:120];(
  nwr["amenity"~"^(school|library|townhall|fire_station|police|cafe|restaurant|fuel|post_office)$"](${bbox});
  nwr["shop"~"^(hairdresser|barber|clothes|shoes|car_repair|car|tyres|bicycle|motorcycle|hardware)$"](${bbox});
  nwr["leisure"~"^(park|playground)$"]["name"](${bbox});
  nwr["tourism"~"^(viewpoint|attraction|museum)$"](${bbox});
);out center tags;`,
      }),
    },
    'Overpass points of interest',
  );
  await writeFile(poiFile, Buffer.from(await response.arrayBuffer()));
}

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
console.log(`Cached the OSM extract and ${tiles.length} elevation tiles in .cache/map/`);
