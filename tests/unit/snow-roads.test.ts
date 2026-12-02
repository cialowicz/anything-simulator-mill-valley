// Snow on the roads (specs/48-seasons.md#snow-on-the-roads).
import { describe, expect, it } from 'vitest';
import { PlowedRoads, cellKey, roadSnow, roadSnowRules, type RoadCell, type RoadWeather } from '../../src/gameplay/snow-roads';
import { Weather } from '../../src/gameplay/weather';

const up: RoadCell = { share: 0.5, shaded: false, deck: false, busy: true };
const fair: RoadWeather = { town: 45, falling: 0, since: 10, hour: 13 };

describe('a road cell by the rule', () => {
  it('has nothing in summer', () => {
    expect(roadSnow(up, { ...fair, town: 0 })).toBeNull();
  });

  it('gathers fresh snow while it snows, then traffic packs it, busy roads first', () => {
    expect(roadSnow(up, { ...fair, falling: 1, since: 0 })?.condition).toBe('powder');
    expect(roadSnow(up, { ...fair, since: 0.5 })?.condition).toBe('powder');
    expect(roadSnow(up, { ...fair, since: 1.5 })?.condition).toBe('packed');
    expect(roadSnow({ ...up, busy: false }, { ...fair, since: 1.5 })?.condition).toBe('powder');
    expect(roadSnow(up, fair)!.depth).toBeLessThanOrEqual(roadSnowRules.packed / 100);
  });

  it('ices over in the shade at night, and is slush there by day', () => {
    const shade = { ...up, shaded: true };
    expect(roadSnow(shade, { ...fair, hour: 2 })?.condition).toBe('ice');
    expect(roadSnow(shade, { ...fair, hour: 12 })?.condition).toBe('slush');
    expect(roadSnow(up, { ...fair, hour: 2 })?.condition).toBe('packed');
  });

  it('freezes bridge decks every night', () => {
    expect(roadSnow({ ...up, share: 0, deck: true }, { ...fair, hour: 23 })?.condition).toBe('ice');
    expect(roadSnow({ ...up, share: 0, deck: true }, { ...fair, hour: 14 })).toBeNull();
  });

  it('turns low roads to slush while it snows, draining to wet pavement 2 hours after', () => {
    const low = { ...up, share: 0.12 };
    expect(roadSnow(low, { ...fair, falling: 0.8, since: 0 })?.condition).toBe('slush');
    expect(roadSnow(low, { ...fair, since: 1 })?.condition).toBe('slush');
    expect(roadSnow(low, { ...fair, since: 3 })).toBeNull();
  });

  it('keeps a plowed cell wet until it snows again, then refills it', () => {
    expect(roadSnow(up, fair, { snowSince: 0 })).toBeNull();
    expect(roadSnow(up, { ...fair, falling: 1, since: 0 }, { snowSince: 8 })?.condition).toBe('powder');
    expect(roadSnow(up, fair, { snowSince: 8 })!.depth).toBeCloseTo((8 * 0.5) / 100, 6);
  });
});

describe('plowed roads', () => {
  it('clears the road cells under the blade, and only road', () => {
    const plowed = new PlowedRoads();
    const isRoad = (_x: number, z: number) => Math.abs(z) < 4;
    const keys = plowed.plow(0, 0, 40, 0, 3, 5, isRoad);
    expect(keys.length).toBeGreaterThan(8);
    expect(plowed.at(20, 0)).toEqual({ at: 5 });
    expect(plowed.at(20, 10)).toBeNull();
    // Plowing it again later keeps the later time.
    plowed.plow(0, 0, 40, 0, 3, 7, isRoad);
    expect(plowed.at(20, 0)).toEqual({ at: 7 });
  });

  it('reaches a second client, and forgets cells once snow fills them again', () => {
    const a = new PlowedRoads(),
      b = new PlowedRoads();
    const keys = a.plow(0, 0, 20, 0, 3, 2, () => true);
    b.take(keys, 2);
    expect(b.at(10, 0)).toEqual({ at: 2 });
    b.forget((at) => (at < 3 ? 40 : 0));
    expect(b.at(10, 0)).toBeNull();
    expect(cellKey(10, 0)).toBe(cellKey(11, 1));
  });
});

describe('snow since and snowfall from the schedule', () => {
  it('says how long since it snowed, and how much fell between two times', () => {
    const w = new Weather(31);
    w.season = 'winter';
    w.setting = 'windy';
    expect(w.sinceSnow(10)).toBe(0);
    expect(w.snowfall(2, 4)).toBeCloseTo(16, 0);
    w.setting = 'clear';
    expect(w.sinceSnow(10)).toBe(48);
    expect(w.snowfall(2, 4)).toBe(0);
  });
});

describe('the snowplow (specs/48-seasons.md#the-snowplow)', () => {
  it('waits on the road by the Westamerica Bank', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseMap } = await import('../../src/world/map');
    const { readTerrain } = await import('./map-files');
    const { plowHome, plowSpot } = await import('../../src/gameplay/winter-gear');
    const bin = readTerrain();
    const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const spot = plowSpot(world)!;
    expect(spot.model).toBe('plow');
    expect(Math.hypot(spot.x - plowHome.x, spot.z - plowHome.z)).toBeLessThan(150);
    expect(world.roadAt(spot.x, spot.z)).toBeDefined();
  });

  // The plow moved to a street a block from the bank, and Hal stayed by the bank: 52 m off,
  // across the buildings, where nobody looking for it would see it.
  it('has Hal standing off the road right beside it', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseMap } = await import('../../src/world/map');
    const { readTerrain } = await import('./map-files');
    const { plowSpot, besidePlow } = await import('../../src/gameplay/winter-gear');
    const { SantaQuest } = await import('../../src/gameplay/santa');
    const bin = readTerrain();
    const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const spot = plowSpot(world)!;
    // As the game finds his ground: dry, off the road, clear of buildings.
    const dry = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z);
    const hal = new SantaQuest(dry, undefined, undefined, besidePlow(spot)).places.hal;
    expect(Math.hypot(hal.x - spot.x, hal.z - spot.z)).toBeLessThan(12);
    expect(world.roadAt(hal.x, hal.z)).toBeUndefined();
  });
});

describe("Hal's snowplow routes", () => {
  it('cover downtown, the school hill and the Panoramic, and score a route cleared at par to 100', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseMap } = await import('../../src/world/map');
    const { readTerrain } = await import('./map-files');
    const { PlowTry, loadPlowBests, plowRoute, plowRouteDefs } = await import('../../src/gameplay/plow-runs');
    const bin = readTerrain();
    const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const routes = plowRouteDefs.map((d) => plowRoute(d, world.edges));
    for (const r of routes) {
      expect(r.points.length, r.name).toBeGreaterThan(50);
      for (const p of r.points.filter((_, i) => i % 20 === 0)) expect(world.roadAt(p.x, p.z), r.name).toBeDefined();
    }
    // Plowing every point of the first, then scoring it at par.
    const plowed = new PlowedRoads();
    for (const p of routes[0].points) plowed.plow(p.x, p.z, p.x, p.z, 0, 1, () => true);
    const t = new PlowTry(routes[0]);
    t.step(routes[0].par - 1, (x, z) => !!plowed.at(x, z));
    expect(t.done).toBe(true);
    expect(t.score()).toBeGreaterThanOrEqual(95);
    const half = new PlowTry(routes[0]);
    half.step(10, (x) => x < 0);
    expect(half.done).toBe(false);
    expect(half.score()).toBeLessThan(75);
    expect(loadPlowBests({ getItem: () => '{"morningRun": 77, "panoramic": -3}' })).toEqual({ morningRun: 77 });
  });

  it('marks each route with arrows down its streets, every 20 m, pointing along the street', async () => {
    const { plowRoute, plowRunRules } = await import('../../src/gameplay/plow-runs');
    const { buildEdge, Kind } = await import('../../src/world/map');
    // An L of two streets, 100 m and 60 m.
    const nodes = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 100, z: 60 },
    ];
    const edges = [buildEdge(0, 0, 1, nodes.slice(0, 2), Kind.Residential, 7), buildEdge(1, 1, 2, nodes.slice(1), Kind.Residential, 7)];
    const route = plowRoute({ id: 'morningRun', name: 'Test', around: { x: 50, z: 0 }, reach: 200, most: 1000 }, edges);
    expect(plowRunRules.arrowEvery).toBe(20);
    // 100 m and 60 m at 20 m: 5 and 3, each starting half a gap in.
    expect(route.arrows.length).toBe(8);
    for (const a of route.arrows) {
      expect(Math.hypot(a.dx, a.dz)).toBeCloseTo(1, 6);
      const along = a.z === 0 ? { dx: 1, dz: 0 } : { dx: 0, dz: 1 };
      expect(a.dx).toBeCloseTo(along.dx, 6);
      expect(a.dz).toBeCloseTo(along.dz, 6);
    }
    expect(route.arrows[0]).toMatchObject({ x: 10, z: 0 });
    expect(route.arrows[5]).toMatchObject({ x: 100, z: 10 });
  });
});
