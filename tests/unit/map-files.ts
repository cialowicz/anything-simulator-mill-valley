// The committed map's terrain, unpacked, for tests that load the real map.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { terrainLayout, unpackTerrain } from '../../src/world/map-pack';

/** The same bytes the game gets after unzipping public/data/mill-valley.pack.bin. */
export function readTerrain() {
  const layout = terrainLayout(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')));
  return unpackTerrain(gunzipSync(readFileSync('public/data/mill-valley.pack.bin')), layout);
}
