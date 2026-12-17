import { readFileSync } from 'node:fs';
import type { Trails } from '../../src/lab/bench';
import { steepestDescents } from '../../src/lab/trails';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

export function labTrails(): Trails {
  // The real map's steepest fire roads and trails (specs/67-dynamics-lab.md#real-trails).
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const height = (x: number, z: number) => world.ground(x, z, 1e4).y;
  const pick = (kind: Kind, name: string) =>
    steepestDescents(world.edges, height, { kinds: [kind], length: 150, count: 3, most: 0.35, turning: 240 }).map((d, i) => ({
      ...d,
      label: `${name} ${i + 1}: ${Math.round(d.grade * 100)}%, ${Math.round(d.turning)}° of bends`,
    }));
  const trails: Trails = { world, descents: [...pick(Kind.Track, 'Fire road'), ...pick(Kind.Path, 'Trail')] };
  return trails;
}
