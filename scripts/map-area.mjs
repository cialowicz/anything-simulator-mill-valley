// The map: Mill Valley and Mt. Tamalpais, north over the Mt. Tamalpais watershed, west over
// the mountain to Stinson Beach, Bolinas and the Pacific, south over the Marin Headlands to Point Bonita, and east across Richardson Bay to
// Sausalito, Tiburon, Angel Island and Alcatraz. Across the north, where the real land carries on into
// Fairfax, San Rafael and Richmond, the build cuts it off along a made-up coast
// (scripts/coastline.mjs). World
// coordinates are meters from the origin in downtown Mill Valley, with +x east, +y up and
// +z south.
export const area = {
  south: 37.81435,
  west: -122.76433,
  north: 37.99183,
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
