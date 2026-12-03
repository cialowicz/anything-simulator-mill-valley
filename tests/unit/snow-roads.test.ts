// Snow on the roads (specs/48-seasons.md#snow-on-the-roads).
import { describe, expect, it } from 'vitest';
import { PlowedRoads, cellKey, roadSnow, roadSnowRules, type RoadCell, type RoadWeather } from '../../src/gameplay/snow-roads';
import { Weather } from '../../src/gameplay/weather';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';

/** A 3 × 3 grid of streets, 100 m apart: nodes 0–8, row by row from the north-west. */
function grid() {
  const nodes: Point[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) nodes.push({ x: c * 100, z: r * 100 });
  const links: [number, number][] = [
    [0, 1],
    [1, 2],
    [3, 4],
    [4, 5],
    [6, 7],
    [7, 8],
    [0, 3],
    [3, 6],
    [1, 4],
    [4, 7],
    [2, 5],
    [5, 8],
  ];
  const edges: Edge[] = links.map(([a, b], i) => buildEdge(i, a, b, [nodes[a], nodes[b]], Kind.Residential, 7));
  return { nodes, edges };
}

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

  it('lies 12 cm deep in a plow run’s storm, even on low streets, and clear where the run has plowed', () => {
    const storm = { ...fair, falling: 1, since: 0, deep: 12 };
    const low = { ...up, share: 0.05 };
    expect(roadSnow(low, storm)).toEqual({ condition: 'powder', depth: 0.12 });
    expect(roadSnow({ ...low, share: 0 }, storm)).toEqual({ condition: 'powder', depth: 0.12 });
    expect(roadSnow(low, storm, { snowSince: 0 })).toBeNull();
    // Faded out, the rule as before.
    expect(roadSnow(low, { ...storm, deep: 0 })?.condition).toBe('slush');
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

describe('plowed roads in a plow run’s storm', () => {
  it('forgets the cells from before the run, and counts the run’s as plowed when its storm ends', () => {
    const plowed = new PlowedRoads();
    plowed.plow(0, 0, 0, 0, 0, 3, () => true);
    plowed.plow(50, 0, 50, 0, 0, 6, () => true);
    const v = plowed.version;
    plowed.forgetBefore(5);
    expect(plowed.at(0, 0)).toBeNull();
    expect(plowed.at(50, 0)).toEqual({ at: 6 });
    expect(plowed.version).toBeGreaterThan(v);
    plowed.restamp(5, 9);
    expect(plowed.at(50, 0)).toEqual({ at: 9 });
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
    const { plowSpot } = await import('../../src/gameplay/winter-gear');
    const bin = readTerrain();
    const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const routes = plowRouteDefs.map((d) => plowRoute(d, world, plowSpot(world)!));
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

  it('drives every street of the route once, joined up end to end, from the street nearest the plow', async () => {
    const { plowDrive } = await import('../../src/gameplay/plow-runs');
    // A 3 × 3 grid, 100 m apart; the route is the plus round the middle node (4) and the top row.
    const { nodes, edges } = grid();
    const route = edges.filter((e) => e.a === 4 || e.b === 4 || (e.a <= 2 && e.b <= 2));
    const legs = plowDrive(route, { nodes, edges }, { x: -20, z: 105 });
    // It starts on the street nearest the plow: west of the middle (3 → 4).
    expect(legs[0]).toMatchObject({ clear: true, forward: true });
    expect([legs[0].edge.a, legs[0].edge.b]).toEqual([3, 4]);
    // Each route street driven to clear exactly once, nothing else cleared.
    const cleared = legs.filter((l) => l.clear).map((l) => l.edge.index);
    expect([...cleared].sort((a, b) => a - b)).toEqual(route.map((e) => e.index).sort((a, b) => a - b));
    // Joined up: each leg starts where the last ended.
    const end = (l: (typeof legs)[number]) => (l.forward ? l.edge.b : l.edge.a);
    const begin = (l: (typeof legs)[number]) => (l.forward ? l.edge.a : l.edge.b);
    for (let i = 1; i < legs.length; i++) expect(begin(legs[i])).toBe(end(legs[i - 1]));
    // Crossing over never takes a street still to clear.
    legs.forEach((l, i) => {
      if (!l.clear) expect(legs.slice(i).some((m) => m.clear && m.edge === l.edge)).toBe(false);
    });
    // Straight on where it can: from 3 → 4 it carries on to 5.
    expect([legs[1].edge.a, legs[1].edge.b]).toEqual([4, 5]);
  });

  it('starts ahead of the plow, the way it faces, rather than behind it', async () => {
    const { plowDrive } = await import('../../src/gameplay/plow-runs');
    const { nodes, edges } = grid();
    const route = edges.filter((e) => e.a === 4 || e.b === 4);
    // Parked on 3–4, a little nearer 3, facing east toward 4.
    const east = plowDrive(route, { nodes, edges }, { x: 40, z: 100 }, { x: 1, z: 0 });
    expect(east[0].forward ? east[0].edge.a : east[0].edge.b).toBe(4);
    // Facing west, from 3.
    const west = plowDrive(route, { nodes, edges }, { x: 40, z: 100 }, { x: -1, z: 0 });
    expect(west[0].forward ? west[0].edge.a : west[0].edge.b).toBe(3);
  });

  it('keeps to one-way streets, and leaves off a street it can’t reach', async () => {
    const { plowDrive } = await import('../../src/gameplay/plow-runs');
    const nodes = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 200, z: 0 },
      { x: 100, z: 100 },
      { x: 500, z: 0 },
      { x: 600, z: 0 },
    ];
    const edges = [
      buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 7),
      // One way from 2 back to 1.
      buildEdge(1, 2, 1, [nodes[2], nodes[1]], Kind.Residential, 7, { oneway: true }),
      buildEdge(2, 1, 3, [nodes[1], nodes[3]], Kind.Residential, 7),
      buildEdge(3, 3, 2, [nodes[3], nodes[2]], Kind.Residential, 7),
      // Out on its own.
      buildEdge(4, 4, 5, [nodes[4], nodes[5]], Kind.Residential, 7),
    ];
    const legs = plowDrive([edges[0], edges[1], edges[4]], { nodes, edges }, { x: 0, z: 0 });
    for (const l of legs) if (l.edge.oneway) expect(l.forward).toBe(true);
    expect(legs.filter((l) => l.clear).map((l) => l.edge.index)).toEqual([0, 1]);
    // Round by 3 to come down the one-way street.
    expect(legs.filter((l) => !l.clear).map((l) => l.edge.index)).toEqual([2, 3]);
  });

  it('lays arrows every 15 m along the drive, the way you drive it', async () => {
    const { plowRoute, plowRunRules } = await import('../../src/gameplay/plow-runs');
    // An L of two streets, 100 m east and 60 m south.
    const nodes = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 100, z: 60 },
    ];
    const edges = [buildEdge(0, 0, 1, nodes.slice(0, 2), Kind.Residential, 7), buildEdge(1, 2, 1, [nodes[2], nodes[1]], Kind.Residential, 7)];
    const route = plowRoute({ id: 'morningRun', name: 'Test', around: { x: 50, z: 0 }, reach: 200, most: 1000 }, { nodes, edges }, { x: 0, z: 0 });
    expect(plowRunRules.arrowEvery).toBe(15);
    expect(route.path.length).toBeCloseTo(160, 6);
    // 7.5 m in, then every 15 m to 157.5.
    expect(route.arrows.length).toBe(11);
    for (const a of route.arrows) {
      expect(Math.hypot(a.dx, a.dz)).toBeCloseTo(1, 6);
      // East along the first street, then south down the second, though it was drawn north.
      const way = a.along < 100 ? { dx: 1, dz: 0 } : { dx: 0, dz: 1 };
      expect(a.dx).toBeCloseTo(way.dx, 6);
      expect(a.dz).toBeCloseTo(way.dz, 6);
    }
    expect(route.arrows[0]).toMatchObject({ x: 7.5, z: 0 });
    // Every point to clear, every 5 m.
    expect(route.points.length).toBe(32);
    expect(route.length).toBeCloseTo(160, 6);
    expect(route.par).toBe(Math.round(160 / plowRunRules.parSpeed + plowRunRules.parStart));
  });

  it('follows you along the drive, past what’s plowed, and calls its turns', async () => {
    const { plowRoute, PlowTry } = await import('../../src/gameplay/plow-runs');
    const { nextManeuver } = await import('../../src/gameplay/navigation');
    // East 300 m, then 300 m south onto Elm St.
    const nodes = [
      { x: 0, z: 0 },
      { x: 300, z: 0 },
      { x: 300, z: 300 },
    ];
    const edges = [buildEdge(0, 0, 1, nodes.slice(0, 2), Kind.Residential, 7, { name: 'Oak St' }), buildEdge(1, 1, 2, nodes.slice(1), Kind.Residential, 7, { name: 'Elm St' })];
    const route = plowRoute({ id: 'morningRun', name: 'Test', around: { x: 150, z: 0 }, reach: 400, most: 1000 }, { nodes, edges }, { x: 0, z: 0 });
    const t = new PlowTry(route);
    const none = () => false;
    const east = { x: 1, z: 0 };
    t.guide({ x: 0, z: 0 }, east, none);
    expect(t.along).toBe(0);
    t.guide({ x: 50, z: 1 }, east, none);
    expect(t.along).toBeCloseTo(50, 0);
    // Standing still, it waits; facing back the way you came, it doesn't follow.
    t.guide({ x: 50, z: 1 }, east, none);
    expect(t.along).toBeCloseTo(50, 0);
    t.guide({ x: 60, z: 0 }, { x: -1, z: 0 }, none);
    expect(t.along).toBeCloseTo(50, 0);
    // Too far ahead to have driven there.
    t.guide({ x: 300, z: 50 }, { x: 0, z: 1 }, none);
    expect(t.along).toBeCloseTo(50, 0);
    // Plowed to 200 m: on past it, and the next spot to plow is there.
    const to200 = (x: number, z: number) => z < 1 && x < 200;
    t.guide({ x: 50, z: 1 }, east, to200);
    expect(t.along).toBeCloseTo(200, 0);
    expect(t.target({ x: 50, z: 0 }, to200)).toMatchObject({ x: 200, z: 0 });
    // The way ahead starts at the cursor, runs at most 500 m, and turns right onto Elm St in 100 m.
    const way = t.way();
    expect(way.points[0]).toMatchObject({ x: 200, z: 0 });
    expect(way.length).toBeLessThanOrEqual(500);
    expect(nextManeuver(way, { x: 200, z: 0 }, 'x')).toMatchObject({ arrow: '↱', text: 'Turn right onto Elm St', distance: 100 });
    // The rest of the drive, for the maps.
    expect(t.rest()[0]).toMatchObject({ x: 200, z: 0 });
    expect(t.rest().at(-1)).toMatchObject({ x: 300, z: 300 });
    // All but a stretch near the start plowed: the drive's done, so the nearest left is next.
    const most = (x: number, z: number) => !(z < 1 && x > 20 && x < 40);
    t.guide({ x: 300, z: 300 }, { x: 0, z: 1 }, most);
    expect(t.through).toBe(true);
    const left = t.target({ x: 300, z: 300 }, most)!;
    expect(left.x).toBeGreaterThan(20);
    expect(left.x).toBeLessThan(40);
  });

  it('drives each of Hal’s routes joined up from the plow, over nearly all its streets', async () => {
    const { readFileSync } = await import('node:fs');
    const { parseMap } = await import('../../src/world/map');
    const { readTerrain } = await import('./map-files');
    const { plowRoute, plowRouteDefs, plowStreets } = await import('../../src/gameplay/plow-runs');
    const { plowSpot } = await import('../../src/gameplay/winter-gear');
    const bin = readTerrain();
    const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const spot = plowSpot(world)!;
    for (const d of plowRouteDefs) {
      const route = plowRoute(d, world, spot);
      const streets = plowStreets(d, world.edges);
      const want = streets.reduce((s, e) => s + e.length, 0);
      expect(route.length / want, d.name).toBeGreaterThan(0.9);
      // Joined up: each leg of the drive starts where the last ended.
      for (let i = 1; i < route.path.legs.length; i++) {
        const l = route.path.legs[i - 1],
          m = route.path.legs[i];
        expect(m.forward ? m.edge.a : m.edge.b, d.name).toBe(l.forward ? l.edge.b : l.edge.a);
      }
    }
  });
});
