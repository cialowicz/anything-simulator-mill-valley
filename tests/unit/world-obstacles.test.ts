import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TownHost } from '../../src/net/town-host';
import { parseMap, type MapJson } from '../../src/world/map';
import { fixedObstacles, installWorldObstacles } from '../../src/world/obstacle-sources';
import type { Obstacle } from '../../src/physics/world';
import { readTerrain } from './map-files';

const post = (x: number, z: number): Obstacle => ({ x, z, radius: 0.5, height: 2 });

// Audit A2: world.obstacles was wrapped seven times over, each copying every list into a new one,
// and the home network's server wired only the trunks and the parks, so its townspeople walked
// through what stops them on every device.
describe('the world’s obstacles', () => {
  it('are every source’s near a point, in the order they were added, in one list', () => {
    const world = { obstacles: (_x: number, _z: number, _r: number): Obstacle[] => [] };
    const sources = installWorldObstacles(world);
    expect(world.obstacles(0, 0, 10)).toEqual([]);
    sources.add((x, z, r, out) => {
      if (Math.hypot(x - 5, z) < r) out.push(post(5, 0));
    });
    sources.add((_x, _z, _r, out) => out.push(post(100, 100)));
    expect(world.obstacles(0, 0, 10)).toEqual([post(5, 0), post(100, 100)]);
    expect(world.obstacles(50, 50, 10)).toEqual([post(100, 100)]);
  });

  it('are the same fixed solids on the home network’s server as on a device', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const fixed = fixedObstacles(world);
    // Duxbury Point Light's tower, which the server's townspeople walked through.
    expect(world.lighthouse).toBeTruthy();
    const light = world.lighthouse!;
    const here = fixed.near(light.x, light.z, 30);
    expect(here.length).toBeGreaterThan(0);
    new TownHost(world);
    const served = world.obstacles(light.x, light.z, 30);
    for (const o of here) expect(served).toContainEqual(o);
  });
});
