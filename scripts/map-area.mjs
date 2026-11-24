// The playable area: Mill Valley, the east flank of Mt. Tamalpais, and the west shore of
// Richardson Bay. World coordinates are meters from the origin in downtown Mill Valley,
// with +x east, +y up and +z south.
export const area = {
  south: 37.872,
  west: -122.585,
  north: 37.935,
  east: -122.495,
  // Lytton Square, downtown Mill Valley.
  origin: { lat: 37.90649, lon: -122.54801 },
};

const earthRadius = 6378137;

export function project(lat, lon) {
  const rad = Math.PI / 180;
  return {
    x: (lon - area.origin.lon) * rad * earthRadius * Math.cos(area.origin.lat * rad),
    z: -(lat - area.origin.lat) * rad * earthRadius,
  };
}

export const rawDir = new URL('../.cache/map/', import.meta.url);
