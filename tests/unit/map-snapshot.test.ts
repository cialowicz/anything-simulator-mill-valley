import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script without types.
import { checkSnapshot, digestElements, pinned, snapshot } from '../../scripts/map-snapshot.mjs';

describe('the map snapshot', () => {
  it('pins every OpenStreetMap download to the moment the committed map was fetched', () => {
    expect(Object.keys(snapshot.osm).sort()).toEqual(['controls', 'osm', 'parks', 'pois']);
    for (const source of Object.values(snapshot.osm) as { date: string; elements: number; digest: string }[]) {
      expect(new Date(source.date).toISOString().replace('.000', '')).toBe(source.date);
      expect(source.elements).toBeGreaterThan(0);
      expect(source.digest).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('asks Overpass for the map as it was on that date', () => {
    expect(pinned('[out:json][timeout:120];node(1,2,3,4);out;', '2026-11-26T06:20:48Z')).toBe(
      '[out:json][timeout:120][date:"2026-11-26T06:20:48Z"];node(1,2,3,4);out;',
    );
  });

  it('digests the elements alone, so the server header and its timestamp do not matter', () => {
    const a = { osm3s: { timestamp_osm_base: '2026-11-26T06:20:48Z' }, elements: [{ type: 'node', id: 1, lat: 37.9, lon: -122.5 }] };
    const b = { ...a, osm3s: { timestamp_osm_base: '2027-01-01T00:00:00Z' } };
    const c = { ...a, elements: [{ type: 'node', id: 1, lat: 37.9, lon: -122.6 }] };
    expect(digestElements(a)).toBe(digestElements(b));
    expect(digestElements(a)).not.toBe(digestElements(c));
  });

  it('says which downloads differ from the snapshot', () => {
    const data = { elements: [{ type: 'node', id: 1 }] };
    const record = { osm: { date: '2026-11-26T06:20:48Z', elements: 1, digest: digestElements(data) } };
    expect(checkSnapshot('osm', data, record)).toBeNull();
    expect(checkSnapshot('osm', { elements: [] }, record)).toMatch(/osm: 0 elements .*snapshot has 1/);
  });
});
