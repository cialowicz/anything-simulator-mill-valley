// The OpenStreetMap snapshot the committed map was built from. `npm run map:fetch` asks
// Overpass for the map as it was at each `date` (OSM keeps every past version), so a fresh
// clone downloads the same streets and buildings, not today's; it then checks what came back
// against the element count and digest here. See specs/03-mill-valley-map.md#rebuilding-from-a-clone.
//
// To move the map to newer data: move .cache/map/*.json aside, set each date to the new
// moment, fetch, and copy the counts and digests the fetch prints into this table.
import { createHash } from 'node:crypto';

export const snapshot = {
  osm: {
    osm: {
      date: '2026-11-26T06:20:48Z',
      elements: 77911,
      digest: '362939bc29e63f252cd5f6d3b92e0e038682fd5a23fe301e0c39f19bf8ffe52f',
    },
    controls: {
      date: '2026-11-26T06:21:47Z',
      elements: 1491,
      digest: '4a8d69a7c31b9f1b934e97e7989ecf8d8917e85cbe1e5101031ce4b0a10a163e',
    },
    pois: {
      date: '2026-11-26T06:22:44Z',
      elements: 888,
      digest: '66c1c6747a75981792db64256976622f4a7ed11e7903b373a5a508ce481f3470',
    },
    parks: {
      date: '2026-11-26T06:22:44Z',
      elements: 757,
      digest: '5342a6ce17786403db151f0416c550a4d0746e47dd33c1692ea714f471456730',
    },
  },
};

/** An Overpass query `[out:json]…;` made to return the map as it was at `date`. */
export function pinned(query, date) {
  return query.replace(/^(\[out:json\][^;]*?);/, `$1[date:"${date}"];`);
}

/** A digest of an Overpass result's elements, one JSON line each, ignoring its header. */
export function digestElements(data) {
  const hash = createHash('sha256');
  for (const element of data.elements) hash.update(JSON.stringify(element) + '\n');
  return hash.digest('hex');
}

/** Why the `name` download `data` differs from its snapshot record, or null when it matches. */
export function checkSnapshot(name, data, record = snapshot.osm) {
  const want = record[name];
  const digest = digestElements(data);
  if (data.elements.length === want.elements && digest === want.digest) return null;
  return `${name}: ${data.elements.length} elements (digest ${digest}), the snapshot has ${want.elements} (${want.digest.slice(0, 12)})`;
}
