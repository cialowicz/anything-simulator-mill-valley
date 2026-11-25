// The map: Mill Valley and Mt. Tamalpais, west over the mountain to Stinson Beach and the
// Pacific, south over the Marin Headlands to Point Bonita, and east across Richardson Bay to
// Sausalito, Tiburon, Angel Island and Alcatraz. Along the north and north-west edges, where the real
// land carries on, the build gives it a made-up coast (scripts/coastline.mjs). World
// coordinates are meters from the origin in downtown Mill Valley, with +x east, +y up and
// +z south.
export const area = {
  south: 37.81435,
  west: -122.684,
  north: 37.943,
  east: -122.41679,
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
