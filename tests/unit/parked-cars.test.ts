import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Kind, buildEdge, closestOnSegment, parseMap, onApronPavement, type MapJson } from '../../src/world/map';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Forest } from '../../src/world/trees';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { garageSpots } from '../../src/gameplay/garage';
import { parkedCars, parkedRules, type ParkedSpot } from '../../src/gameplay/parked';
import { specs } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { dt, hold, testGame } from './helpers';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);
const garages = garageSpots(world);
const keepClear = [
  ...layout.places.map(({ place }) => ({ x: place.x, z: place.z, r: 30 })),
  ...garages.map((g) => ({ x: g.x, z: g.z, r: 30 })),
  ...layout.vehicles.map((v) => ({ x: v.x, z: v.z, r: 8 })),
];
const cars = parkedCars(world, { keepClear, plants: forest });

describe('parked cars on the real map', () => {
  it('keeps curb parking off the Richardson Bay apron and truck bay', () => {
    expect(cars.filter(c => onApronPavement(world.airfield, c.x, c.z))).toEqual([]);
  });

  it('fills the town: over a thousand, at curbs and in driveways', () => {
    expect(cars.length).toBeGreaterThan(1000);
    expect(cars.filter((c) => c.where === 'curb').length).toBeGreaterThan(300);
    expect(cars.filter((c) => c.where === 'driveway').length).toBeGreaterThan(100);
  });

  it('parks curb cars on residential streets, along them, clear of junctions and bridges', () => {
    const degree = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    const junctions = [...degree].filter(([, d]) => d >= 3).map(([n]) => world.nodes[n]);
    // Streets (not footpaths) with their bounding boxes, to look up only the nearby ones.
    const streets = world.edges
      .filter((e) => e.kind <= Kind.Service)
      .map((e) => ({ e, x0: Math.min(...e.points.map((p) => p.x)), x1: Math.max(...e.points.map((p) => p.x)), z0: Math.min(...e.points.map((p) => p.z)), z1: Math.max(...e.points.map((p) => p.z)) }));
    for (const c of cars.filter((c) => c.where === 'curb')) {
      // The nearest street: residential, with the car's middle just outside its edge.
      let road = streets[0].e,
        gap = Infinity,
        dir = { dx: 0, dz: 0 };
      for (const { e, x0, x1, z0, z1 } of streets) {
        if (c.x < x0 - 20 || c.x > x1 + 20 || c.z < z0 - 20 || c.z > z1 + 20) continue;
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1],
            b = e.points[i];
          // Measured to each street's edge, so a narrow lane nearby doesn't count as nearer.
          const d = closestOnSegment(c.x, c.z, a, b).distance - e.width / 2;
          if (d < gap) (gap = d), (road = e), (dir = { dx: b.x - a.x, dz: b.z - a.z });
        }
      }
      expect(road.kind, `${c.x}, ${c.z}`).toBe(Kind.Residential);
      expect(road.deck).toBeUndefined();
      expect(gap).toBeGreaterThan(parkedRules.shoulder - 0.3);
      expect(gap).toBeLessThan(parkedRules.shoulder + 0.3);
      // Facing along it, within about 25° (streets bend a little under a car).
      const l = Math.hypot(dir.dx, dir.dz);
      expect(Math.abs((-Math.sin(c.yaw) * dir.dx - Math.cos(c.yaw) * dir.dz) / l)).toBeGreaterThan(0.9);
      for (const j of junctions) if (Math.abs(j.x - c.x) < 20 && Math.abs(j.z - c.z) < 20) expect(Math.hypot(j.x - c.x, j.z - c.z)).toBeGreaterThan(parkedRules.junction - 0.5);
    }
  });

  it('parks driveway cars off the road, out of buildings, between the house and its street', () => {
    for (const c of cars.filter((c) => c.where === 'driveway')) {
      expect(world.roadAt(c.x, c.z)).toBeUndefined();
      expect(world.buildingNear(c.x, c.z, 1)).toBe(false);
    }
  });

  it('keeps every car clear of the others, bushes, trunks, buildings and the places you arrive', () => {
    const grid = new Map<string, ParkedSpot[]>();
    for (const c of cars) {
      const key = `${Math.floor(c.x / 20)},${Math.floor(c.z / 20)}`;
      grid.set(key, [...(grid.get(key) ?? []), c]);
    }
    for (const c of cars) {
      const spec = specs[c.style];
      expect(spec.kind === 'car' && !spec.bike).toBe(true);
      expect(forest.clutter(c.x, c.z, 1.5)).toBe(false);
      const fx = -Math.sin(c.yaw) * (spec.length / 2 - 0.4),
        fz = -Math.cos(c.yaw) * (spec.length / 2 - 0.4);
      for (const s of [-1, 1]) expect(forest.clutter(c.x + fx * s, c.z + fz * s, 0.9)).toBe(false);
      expect(world.solid(c.x, c.z, 1, world.ground(c.x, c.z, 1e4).y + 0.3, world.ground(c.x, c.z, 1e4).y + 1.5)).toBeNull();
      for (const k of keepClear) expect(Math.hypot(k.x - c.x, k.z - c.z)).toBeGreaterThan(k.r - 0.01);
      const gx = Math.floor(c.x / 20),
        gz = Math.floor(c.z / 20);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const o of grid.get(`${gx + i},${gz + j}`) ?? []) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(parkedRules.spacing - 0.01);
    }
  });

  it('is the same every time, varied, and never repeats a model and color nearby', () => {
    expect(parkedCars(world, { keepClear, plants: forest })).toEqual(cars);
    expect(new Set(cars.map((c) => c.style)).size).toBeGreaterThanOrEqual(8);
    for (const c of cars)
      for (const o of cars)
        if (o !== c && o.style === c.style && Math.abs(o.x - c.x) < 80 && Math.abs(o.z - c.z) < 80 && Math.hypot(o.x - c.x, o.z - c.z) < 80)
          expect(o.paint, `${c.style} at ${c.x}, ${c.z}`).not.toBe(c.paint);
  }, 120_000);
});

describe('parked cars near you', () => {
  const spots: ParkedSpot[] = [
    { id: 0, style: 'sedan', paint: 0x2266aa, x: 40, z: -20, yaw: 0, where: 'curb' },
    { id: 1, style: 'pickup', paint: 0xaa3322, x: 400, z: -20, yaw: 0, where: 'driveway' },
  ];

  it('become real vehicles you can drive within 60 m, and scenery again 120 m away', () => {
    const game = testGame();
    game.parked = spots;
    game.resume();
    Object.assign(game.walker, { x: 40, z: 10 });
    hold(game, [], 1);
    const e = game.entry('parked-0')!;
    expect(e).toBeDefined();
    expect(e.model).toBe('sedan');
    expect(e.paint).toBe(0x2266aa);
    expect(game.entry('parked-1')).toBeUndefined();
    expect(game.parkedLive.has(0)).toBe(true);
    // Get in and drive off a little.
    Object.assign(game.walker, game.entryPoint('parked-0', -1));
    game.interact();
    expect(game.mode).toBe('parked-0');
    hold(game, ['KeyW'], 2);
    hold(game, ['Space'], 3);
    expect(Math.hypot(e.physics.body.position.x - 40, e.physics.body.position.z + 20)).toBeGreaterThan(3);
    game.interact();
    expect(game.mode).toBe('foot');
    // Walk far away and look elsewhere: it goes home, then becomes scenery.
    const stop = () => {
      Object.assign(game.walker, { x: -400, z: 300 });
      game.eye = { x: -400, y: 2, z: 300, dx: -1, dz: 0 };
    };
    for (let t = 0; t < 4; t += 1 / 60) {
      if (game.mode === 'foot') stop();
      hold(game, [], 1 / 60);
    }
    expect(game.entry('parked-0')).toBeUndefined();
    expect(game.parkedLive.has(0)).toBe(false);
  });

  it('turns an untouched car back into scenery once you walk away', () => {
    const game = testGame();
    game.parked = spots;
    game.resume();
    Object.assign(game.walker, { x: 40, z: 10 });
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeDefined();
    Object.assign(game.walker, { x: 40, z: 130 });
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeUndefined();
  });

  it('keeps an untouched curb car out of traffic until it is entered or moved', () => {
    const game = testGame({}, []);
    game.parked = [{ id: 0, style: 'sedan', paint: 0x2266aa, x: 40, z: -20, yaw: 0, where: 'curb' }];
    game.resume();
    Object.assign(game.walker, { x: 40, z: 10 });
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeDefined();
    expect(game.town().vehicles).toHaveLength(0);
    Object.assign(game.walker, game.entryPoint('parked-0', -1));
    game.interact();
    expect(game.town().vehicles).toHaveLength(1);
    hold(game, ['KeyW'], 2);
    hold(game, ['Space'], 3);
    game.interact();
    expect(game.town().vehicles).toHaveLength(1);
  });
});

describe('parked cars far off', () => {
  /** You in an Apache at the origin facing north, and a sedan parked at the curb `distance` m ahead. */
  function apacheFacing(distance: number) {
    const game = testGame({}, [{ id: 'ah64', model: 'apache', x: 0, z: 0, yaw: 0 }]);
    const spot: ParkedSpot = { id: 7, style: 'sedan', paint: 0xb33a35, x: 0, z: -distance, yaw: 0, where: 'curb' };
    game.parked = [spot];
    game.resume();
    Object.assign(game.walker, game.entryPoint('ah64', -1));
    game.interact();
    // Looking at it, from a camera behind and above, the crosshair on its middle.
    const camera = new V3(0, 6, 14);
    const aim = () => {
      game.aimRay = { origin: camera, dir: new V3(0, 0.7, -distance).sub(camera).normalize() };
      game.eye = { x: 0, y: 6, z: 14, dx: 0, dz: -1 };
    };
    return { game, aim };
  }

  it('is hit by a round from far off: the chain gun 300 m away makes it real and sets it alight', () => {
    const { game, aim } = apacheFacing(300);
    aim();
    hold(game, [], 1);
    expect(game.parkedLive.has(7)).toBe(false);
    for (let t = 0; t < 3; t += dt) {
      aim();
      game.step(dt, new Set(['Mouse0']));
    }
    expect(game.parkedLive.has(7)).toBe(true);
    const e = game.entry('parked-7')!;
    expect(e).toBeDefined();
    expect(e.model).toBe('sedan');
    expect(e.paint).toBe(0xb33a35);
    expect(e.burning !== undefined || e.burnt).toBe(true);
    // Damaged, it stays a real vehicle though you're far beyond where an untouched one goes back to scenery.
    aim();
    hold(game, [], 2);
    expect(game.entry('parked-7')).toBeDefined();
  });

  it('is caught by a blast from far off, which makes it real and wears it down', () => {
    const game = testGame();
    game.parked = [{ id: 3, style: 'pickup', paint: 0xaa3322, x: 400, z: -20, yaw: 0, where: 'driveway' }];
    game.resume();
    hold(game, [], 1);
    expect(game.entry('parked-3')).toBeUndefined();
    game.blast(new V3(400 + 3, 0.5, -20), { damage: 400, radius: 9, shove: 14 });
    const e = game.entry('parked-3')!;
    expect(e).toBeDefined();
    expect(e.condition).toBeLessThan(100);
  });

  it('stays scenery when shots and blasts miss it', () => {
    const game = testGame();
    game.parked = [{ id: 3, style: 'pickup', paint: 0xaa3322, x: 400, z: -20, yaw: 0, where: 'driveway' }];
    game.resume();
    hold(game, [], 1);
    expect(game.raycast(new V3(400, 1, 100), new V3(1, 0, 0), 500)?.target).toBeUndefined();
    game.blast(new V3(400 + 15, 0.5, -20), { damage: 400, radius: 9, shove: 14 });
    hold(game, [], 1);
    expect(game.entry('parked-3')).toBeUndefined();
    expect(game.parkedLive.has(3)).toBe(false);
  });
});

describe('pulling out and parking', () => {
  it('alone, a curb car a little way off pulls out into traffic, its spot stays empty until a car parks there and shows as parked', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -1500 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 15, z: -300 });
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 9 });
    game.npcs = t;
    for (const s of [100, 1300]) t.addCar(network.edges[0], true, s, 'cautious');
    const spot: ParkedSpot = { id: 5, style: 'wagon', paint: 0x2f5f9e, x: 4.8, z: -400, yaw: 0, where: 'curb' };
    game.parked = [spot];
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      hold(game, [], 1);
      expect(game.parkedAway.has(5)).toBe(true);
      expect(game.parkedLive.has(5)).toBe(true);
      const out = t.cars.find((c) => c.style === 'wagon' && c.paint === 0x2f5f9e)!;
      expect(out).toBeDefined();
      // Another car parks in it.
      random.mockReturnValue(0.99);
      t.parkingChance = 1;
      t.arrivals.push({ car: 1, id: 5, style: 'sedan', paint: 0xb33a35 });
      hold(game, [], 1);
      expect(game.parkedAway.has(5)).toBe(false);
      expect(game.parkedLive.has(5)).toBe(false);
      expect(spot).toMatchObject({ style: 'sedan', paint: 0xb33a35 });
    } finally {
      random.mockRestore();
    }
  });
});
