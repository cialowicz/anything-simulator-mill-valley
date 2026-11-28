import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { buildingDensity, streetlightRules, streetlightSpots } from '../../src/world/street';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe('streetlights', () => {
  const lights = streetlightSpots(world);
  const density = buildingDensity(world);

  it('line downtown streets and dense neighborhoods, never in a building or on a road', () => {
    expect(lights.filter((l) => Math.hypot(l.x, l.z) < 900).length).toBeGreaterThan(100);
    for (const l of lights) {
      expect(world.buildingNear(l.x, l.z, 0.5)).toBe(false);
      expect(world.roadAt(l.x, l.z)).toBeUndefined();
    }
  });

  it('light residential streets in the neighborhoods and towns away from downtown', () => {
    const away = lights.filter((l) => Math.hypot(l.x, l.z) > 1500);
    expect(away.length).toBeGreaterThan(300);
    for (const l of away) expect(density(l.x, l.z)).toBeGreaterThanOrEqual(streetlightRules.denseMain);
  });

  it('light the main roads through the neighborhoods, like Miller Avenue', () => {
    const miller = world.edges.filter((e) => e.kind <= Kind.Tertiary && e.name === 'Miller Avenue');
    expect(miller.length).toBeGreaterThan(0);
    const near = (l: { x: number; z: number }) => miller.some((e) => e.points.some((p) => Math.hypot(p.x - l.x, p.z - l.z) < 30));
    expect(lights.filter((l) => Math.hypot(l.x, l.z) > 900 && near(l)).length).toBeGreaterThan(10);
  });

  it('leave country roads and trails dark', () => {
    let checked = 0;
    for (const e of world.edges) {
      const mid = e.points[e.points.length >> 1];
      if (e.kind > Kind.Footway || Math.hypot(mid.x, mid.z) < 900 || density(mid.x, mid.z) > 0) continue;
      checked++;
      expect(lights.some((l) => Math.hypot(l.x - mid.x, l.z - mid.z) < 20)).toBe(false);
    }
    expect(checked).toBeGreaterThan(50);
  });
});
