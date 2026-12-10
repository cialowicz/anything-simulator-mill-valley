import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../../src/world/map';
import { localityAt } from '../../src/gameplay/localities';
import { readTerrain } from './map-files';

// Lat/lon to world meters, as the map build projects them.
const at = (lat: number, lon: number) => ({
  x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
  z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
});
const named = (lat: number, lon: number, height = 20) => {
  const p = at(lat, lon);
  return localityAt(p.x, p.z, height);
};

describe('naming the land off the roads', () => {
  it('names the town or neighborhood around you, not always Mill Valley', () => {
    expect(named(37.9065, -122.548)).toBe('Mill Valley');
    expect(named(37.912, -122.553)).toBe('Mill Valley'); // up Blithedale Canyon
    expect(named(37.9346, -122.5352)).toBe('Larkspur');
    expect(named(37.9255, -122.5275)).toBe('Corte Madera');
    expect(named(37.952, -122.557)).toBe('Kentfield');
    expect(named(37.947, -122.524)).toBe('Greenbrae');
    expect(named(37.8591, -122.4853)).toBe('Sausalito');
    expect(named(37.8685, -122.509)).toBe('Marin City');
    expect(named(37.8935, -122.508)).toBe('Strawberry');
    expect(named(37.8735, -122.4566)).toBe('Tiburon');
    expect(named(37.8727, -122.4644)).toBe('Belvedere');
    expect(named(37.879, -122.543)).toBe('Tamalpais Valley');
    expect(named(37.886, -122.555)).toBe('Homestead Valley');
    expect(named(37.9094, -122.6862)).toBe('Bolinas');
    expect(named(37.915, -122.71)).toBe('Bolinas'); // on the mesa
    expect(named(37.9005, -122.6444)).toBe('Stinson Beach');
    expect(named(37.8609, -122.5768)).toBe('Muir Beach');
    expect(named(37.83, -122.51)).toBe('Marin Headlands');
    expect(named(37.845, -122.54)).toBe('Marin Headlands'); // Tennessee Valley
    expect(named(37.835, -122.477)).toBe('Fort Baker');
    expect(named(37.8267, -122.423)).toBe('Alcatraz Island');
    expect(named(37.955, -122.59)).toBe('Mt. Tamalpais Watershed'); // the Meadow Club's peninsula
    expect(named(37.93, -122.665)).toBe('Bolinas Ridge');
    expect(localityAt(-16625, -2440, 30)).toBe('Duxbury Point');
    expect(localityAt(-2840, -6780, 200)).toBe('Bald Hill');
  });

  it("calls high ground near the peak Mt. Tamalpais, but not Bolinas Ridge's", () => {
    expect(named(37.9235, -122.5965, 780)).toBe('Mt. Tamalpais');
    expect(named(37.91, -122.575, 400)).toBe('Mt. Tamalpais'); // above Mill Valley
    expect(named(37.91, -122.575, 200)).not.toBe('Mt. Tamalpais');
    expect(named(37.94, -122.66, 466)).toBe('Bolinas Ridge'); // Dogtown's ridge
  });

  it('calls land far from every named spot just Marin', () => {
    expect(localityAt(-5000, 2900, 100)).toBe('Marin'); // the slopes between Stinson Beach and Muir Beach
    expect(localityAt(-7500, -8500, 100)).toBe('Marin'); // the watershed's far north-west
  });

  it('on the real map, calls nothing over 3.6 km from Lytton Square Mill Valley', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8'));
    const bin = readTerrain();
    const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    let far = 0;
    for (let z = -9500; z <= 10000; z += 100)
      for (let x = -17500; x <= 13000; x += 100) {
        const h = world.terrain.heightAt(x, z);
        if (h >= 0 && localityAt(x, z, h) === 'Mill Valley') far = Math.max(far, Math.hypot(x, z));
      }
    expect(far).toBeGreaterThan(1500);
    expect(far).toBeLessThan(3600);
  });
});
