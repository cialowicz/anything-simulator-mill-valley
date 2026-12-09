// The park's tour (specs/45-mesozoic-mountain.md#the-tour, #lights): exhibit signs by the road,
// Parasaur Hollow seen from it, and the lamps along the road and the fences.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closestOnSegment, Kind, parseMap, pointInRing, type MapJson, type Point } from '../../src/world/map';
import { fenceSegments, inParkClearing, onIsland } from '../../src/world/mesozoic';
import { lampSpacing, parkLamps } from '../../src/world/park-tour';
import { exhibitSign, exhibitSignColliders, signGlyphs } from '../../src/world/models/mesozoic';
import { Forest } from '../../src/world/trees';
import { readTerrain } from './map-files';
import { parkStorySpots } from '../../src/gameplay/park-story';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const park = world.mesozoic!;
const exhibits = park.exhibits!;
const ground = (x: number, z: number) => world.terrain.heightAt(x, z);
/** Off the edge of the nearest way, m. */
const offRoad = (p: Point, kinds: (k: Kind) => boolean = () => true) =>
  world.edges.reduce(
    (m, e) => (kinds(e.kind) ? e.points.slice(1).reduce((mm, b, i) => Math.min(mm, closestOnSegment(p.x, p.z, e.points[i], b).distance - e.width / 2), m) : m),
    Infinity,
  );

describe('the exhibit signs', () => {
  it('name every paddock and the two empty exhibits, beside the road', () => {
    expect(exhibits.map((e) => e.name).sort()).toEqual(
      ['Ankylosaur Glen', 'Brachiosaur Valley', 'Iguanodon Grove', 'Parasaur Hollow', 'Raptor Pen', 'Rex Paddock', 'Stegosaur Ridge', 'Triceratops Flats'].sort(),
    );
    for (const e of exhibits) {
      expect(onIsland(e.x, e.z), e.name).toBe(true);
      expect(offRoad(e, (k) => k <= Kind.Track), e.name).toBeGreaterThan(0.8);
      expect(offRoad(e, (k) => k <= Kind.Track), e.name).toBeLessThan(4);
      expect(ground(e.x, e.z), e.name).toBeGreaterThan(1);
      for (const run of park.fences.flat()) expect(closestOnSegment(e.x, e.z, run.a, run.b).distance, e.name).toBeGreaterThan(2);
      expect(inParkClearing(park, e.x, e.z), e.name).toBe(true);
    }
    // The two empty ones are on the road out of the landing.
    expect(exhibits.filter((e) => e.paddock === null).map((e) => e.name)).toEqual(['Ankylosaur Glen', 'Iguanodon Grove']);
  });

  it('shows Parasaur Hollow from the road, clear of trees', () => {
    const hollow = exhibits.find((e) => e.name === 'Parasaur Hollow')!;
    const pen = park.paddocks[hollow.paddock!];
    expect(Math.hypot(pen.x - hollow.road.x, pen.z - hollow.road.z)).toBeLessThan(pen.radius + 20);
    const eye = ground(hollow.road.x, hollow.road.z) + 1.8;
    const top = ground(pen.x, pen.z) + 3;
    for (let t = 0.05; t < 1; t += 0.05)
      expect(ground(hollow.road.x + (pen.x - hollow.road.x) * t, hollow.road.z + (pen.z - hollow.road.z) * t)).toBeLessThan(eye + (top - eye) * t);
    const forest = new Forest(world);
    expect(forest.trunks((hollow.road.x + pen.x) / 2, (hollow.road.z + pen.z) / 2, 6)).toEqual([]);
  });

  it('are well formed, readable and in budget', () => {
    for (const e of exhibits) {
      for (const c of e.name.toUpperCase().replace(/ /g, '')) expect(signGlyphs[c], c).toBeDefined();
      const mesh = exhibitSign(e.name);
      expect(mesh.vertexCount).toBeGreaterThan(100);
      expect(mesh.positions.length / 9).toBeLessThan(2500);
    }
    // Solid, on two posts.
    expect(exhibitSignColliders()).toHaveLength(2);
  });
});

describe('the lamps', () => {
  const lamps = parkLamps(world, park);
  const of = (zone: string) => lamps.filter((l) => l.zone === zone);

  it('line Perimeter Road, Fire Road and the road up from the landing, off the road and out of the pens', () => {
    const road = of('road');
    expect(road.length).toBeGreaterThan(150);
    expect(road.length).toBeLessThan(400);
    for (const l of road) {
      expect(onIsland(l.x, l.z)).toBe(true);
      expect(ground(l.x, l.z)).toBeGreaterThan(world.waterLevel + 0.3);
      expect(offRoad(l), `${l.x}, ${l.z}`).toBeGreaterThan(0.3);
      for (const [i, p] of park.paddocks.entries()) if (Math.hypot(l.x - p.x, l.z - p.z) < p.radius * 1.2) expect(pointInRing(fenceSegments(p).map((s) => s.a), l.x, l.z), `pen ${i}`).toBe(false);
    }
    // Every stretch of Perimeter Road has one within a few spacings.
    for (const e of world.edges.filter((e) => e.name === 'Perimeter Road'))
      for (const p of e.points) if (onIsland(p.x, p.z)) expect(Math.min(...road.map((l) => Math.hypot(l.x - p.x, l.z - p.z)))).toBeLessThan(lampSpacing * 2);
    // And Fire Road, past the last tour stop, so you see them die when the power goes.
    const last = parkStorySpots(park).tour.at(-1)!;
    expect(road.filter((l) => Math.hypot(l.x - last.x, l.z - last.z) < 60).length).toBeGreaterThanOrEqual(2);
    // And the way out of the landing.
    expect(road.some((l) => Math.hypot(l.x - park.gate.x, l.z - park.gate.z) < lampSpacing * 2)).toBe(true);
  });

  it('top every third fence post, and light each exhibit and hut', () => {
    const fence = of('fence');
    const posts = park.fences.reduce((n, runs) => n + Math.ceil(runs.length / 3), 0);
    expect(fence).toHaveLength(posts);
    for (const l of fence) expect(l.y - ground(l.x, l.z)).toBeGreaterThan(3.9);
    const show = of('exhibit');
    expect(show.length).toBe(exhibits.length * 2 + park.huts.length);
  });
});
