import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closestOnSegment, Kind, parseMap, pointInRing, type MapJson, type Point } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { fenceObstacles, fenceSegments, forkBranch, island, mesozoicRules, onIsland, storySpots, type Paddock } from '../../src/world/mesozoic';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { townSystems } from '../../src/gameplay/town-setup';
import { townSafeAreas, storyMap } from '../../src/gameplay/story-map';
import { garageSpots } from '../../src/gameplay/garage';
import { parkedCars } from '../../src/gameplay/parked';
import { groupPlaces } from '../../src/gameplay/travel';
import { marinas } from '../../src/gameplay/marinas';
import { ObstacleGrid, mesozoicProps } from '../../src/world/solids';
import { specs } from '../../src/gameplay/vehicles';
import { parkPaint } from '../../src/world/models/liveries';
import { parkSign, signGlyphs, blockText, helipadMesh } from '../../src/world/models/mesozoic';
import { obstacleContact, placeColliders, type Obstacle } from '../../src/physics/world';
import { propColliders } from '../../src/world/models/props';
import { hold, testGame } from './helpers';
import { readTerrain } from './map-files';
import { parkStorySpots } from '../../src/gameplay/park-story';
import { findRoute } from '../../src/gameplay/navigation';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);
const park = world.mesozoic!;
const ground = (x: number, z: number) => world.terrain.heightAt(x, z);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const vehicle = (id: string) => layout.vehicles.find((v) => v.id === id)!;
const onTheIsland = layout.vehicles.filter((v) => onIsland(v.x, v.z));
/** Every stretch of road, track, path and trail on or by the island. */
const stretches = world.edges.flatMap((e) =>
  e.points.slice(1).flatMap((b, i) => (dist(b, island) < island.radius + 200 ? [{ a: e.points[i], b, half: e.width / 2, name: e.name || `way kind ${e.kind}` }] : [])),
);
/** The ways passing within `within` m of q's edge. */
const waysNear = (q: Point, within: number) => stretches.filter((s) => closestOnSegment(q.x, q.z, s.a, s.b).distance - s.half < within).map((s) => s.name);
/** Paved roads (and the like) near the island, as segments. */
const paved = world.edges.filter((e) => e.kind <= Kind.Service && e.points.some((p) => onIsland(p.x, p.z)));
const fromPaved = (p: Point) => Math.min(...paved.flatMap((e) => e.points.slice(1).map((b, i) => closestOnSegment(p.x, p.z, e.points[i], b).distance - e.width / 2)));
/** Whether (x, z) is flat within `rise` m over `radius` m around it. */
const level = (p: Point, radius: number, rise: number) =>
  [0, 1, 2, 3, 4, 5, 6, 7].every((k) => Math.abs(ground(p.x + Math.cos((k * Math.PI) / 4) * radius, p.z + Math.sin((k * Math.PI) / 4) * radius) - ground(p.x, p.z)) <= rise);
const ringOf = (p: Paddock) => fenceSegments(p).map((s) => s.a);

describe('the island', () => {
  it('keeps every building off the roads you can drive, splitting the one at Fort McDowell the service road ran through', () => {
    const drivable = world.edges.filter((e) => (e.kind <= Kind.Track || e.kind === Kind.Link) && !e.deck && e.points.some((p) => onIsland(p.x, p.z)));
    let checked = 0;
    for (const b of world.buildings) {
      if (!onIsland((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)) continue;
      checked++;
      for (const e of drivable)
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1],
            c = e.points[i];
          if (Math.max(a.x, c.x) + e.width < b.minX || Math.min(a.x, c.x) - e.width > b.maxX || Math.max(a.z, c.z) + e.width < b.minZ || Math.min(a.z, c.z) - e.width > b.maxZ) continue;
          for (const p of b.ring) expect(closestOnSegment(p.x, p.z, a, c).distance, `${b.type} at ${b.minX.toFixed(0)},${b.minZ.toFixed(0)}`).toBeGreaterThan(e.width / 2);
          for (let t = 0; t <= 1; t += 0.05) expect(pointInRing(b.ring, a.x + (c.x - a.x) * t, a.z + (c.z - a.z) * t)).toBe(false);
        }
    }
    expect(checked).toBeGreaterThan(20);
    // Both halves of the building by the fort's service road still stand, one either side of it.
    const there = world.buildings.filter((b) => b.maxX > 10964 && b.minX < 11009 && b.maxZ > 4763 && b.minZ < 4827 && b.type === 'commercial');
    expect(there.some((b) => b.maxX < 10983)).toBe(true);
    expect(there.some((b) => b.minX > 10986.5)).toBe(true);
  });

  it('covers Angel Island and stops short of Tiburon', () => {
    expect(onIsland(island.x, island.z)).toBe(true);
    for (const poi of world.pois.filter((q) => /Angel Island|Mount Caroline Livermore|SF-91L|Point Stuart/.test(q.name))) expect(onIsland(poi.x, poi.z), poi.name).toBe(true);
    const tiburon = marinas.find((m) => m.name === 'Corinthian Yacht Club')!.anchor;
    expect(onIsland(tiburon.x, tiburon.z)).toBe(false);
  });

  it('has no town traffic, townspeople or parked cars, and no monsters', () => {
    const town = townSystems(world, { cars: 50, people: 80, benches: [], night: () => false });
    const landing = layout.places.find((p) => p.name === 'Mesozoic Mountain Landing')!.place;
    town.traffic.spawnAll({ x: landing.x, z: landing.z, yaw: 0, speed: 0 } as never, 25, 1500);
    expect([...town.traffic.cars, ...town.traffic.people].filter((c) => onIsland(c.x, c.z))).toEqual([]);
    expect(parkedCars(world).filter((c) => onIsland(c.x, c.z))).toEqual([]);
    const safe = townSafeAreas(world);
    // Every bit of the island's dry land is in a safe area.
    for (let x = island.x - island.radius; x <= island.x + island.radius; x += 100)
      for (let z = island.z - island.radius; z <= island.z + island.radius; z += 100)
        if (onIsland(x, z) && ground(x, z) > 1) expect(safe.some((a) => Math.hypot(x - a.x, z - a.z) <= a.radius), `${x}, ${z}`).toBe(true);
  });
});

describe('getting there', () => {
  const places = layout.places.filter((p) => onIsland(p.place.x, p.place.z));
  const marina = world.docks.find((d) => onIsland(d.a.x, d.a.z))!;

  it('has one fast-travel place, the landing by the dock', () => {
    expect(places.map((p) => p.name)).toEqual(['Mesozoic Mountain Landing']);
    const at = places[0].place;
    expect(ground(at.x, at.z)).toBeGreaterThan(world.waterLevel + 0.5);
    expect(level(at, 1.5, 0.4)).toBe(true);
    expect(dist(at, marina.a)).toBeLessThan(150);
    const groups = groupPlaces(layout.places, (layout.marinas ?? []).map((m) => m.name));
    expect(groups.find((g) => g.places.some((p) => p.name === 'Mesozoic Mountain Landing'))!.group).toBe('Around Marin');
    expect(layout.places.map((p) => p.name)).not.toContain('Angel Island Barracks');
  });

  it('moors a speedboat, bowrider and jet ski at Ayala Cove, with one Apache kept back', () => {
    expect((layout.marinas ?? []).map((m) => m.name)).toContain('Ayala Cove Marina');
    expect(onTheIsland.filter((v) => specs[v.model].kind === 'boat').map((v) => v.model).sort()).toEqual(['jetski', 'runabout', 'speedboat']);
    expect(onTheIsland.filter((v) => v.model === 'apache').map((v) => v.id)).toEqual(['park-apache']);
    const game = testGame({}, [{ id: 'park-apache', model: 'apache', x: 0, z: 0, yaw: 0 }]);
    game.lock('park-apache', true);
    expect(game.vehicles).toEqual([]);
    game.lock('park-apache', false);
    expect(game.vehicles.map((v) => v.id)).toEqual(['park-apache']);
  });

  it('waits two tour cars and a ranger truck by the arrival', () => {
    const at = places[0].place;
    const near = onTheIsland.filter((v) => dist(v, at) < 60 && specs[v.model].kind === 'car');
    expect(near.filter((v) => v.model === 'suv' && v.paint === parkPaint.tour)).toHaveLength(2);
    expect(near.filter((v) => v.model === 'offroad' && v.paint === parkPaint.ranger)).toHaveLength(1);
    const game = testGame({}, [{ id: 'car', model: 'suv', x: 0, z: 0, yaw: 0, paint: parkPaint.tour }]);
    expect(game.vehicles[0].paint).toBe(parkPaint.tour);
  });
});

describe('the story’s directions (specs/45-mesozoic-mountain.md#directions)', () => {
  it('can drive from each step of the story to the next', () => {
    const s = parkStorySpots(park);
    const landing = layout.places.find((p) => p.name === 'Mesozoic Mountain Landing')!.place;
    // Driven up to, apart from the fuel can (by the generator) and the radio mast on the summit, walked the last stretch.
    const steps: [string, Point, number][] = [
      ['ranger post', s.ranger, 30],
      ...s.tour.map((p, i): [string, Point, number] => [`tour stop ${i + 1}`, p, 30]),
      ['generator', s.generator, 30],
      ['radio', s.radio, 160],
      ['camp', s.camp, 30],
      ['Apache', s.apache, 30],
    ];
    let from: Point = landing;
    for (const [name, p, near] of steps) {
      const route = findRoute(world, from, p, 'drive');
      expect(route, name).not.toBeNull();
      expect(dist(route!.points.at(-1)!, p), name).toBeLessThan(near);
      from = p;
    }
  });
});

/**
 * The widest thing that can get along a strip of ground past `obstacles`: the strip runs `along`
 * m each way from `at` in direction `u`, and from `from` to `to` m across it (along `n`). Ground
 * rising or falling more than `steep` m a meter blocks, as do the strip's sides.
 */
function passage(at: Point, u: Point, n: Point, obstacles: Obstacle[], { along = 16, from = -10, to = 14, step = 0.25, steep = 0.55 } = {}) {
  const A = Math.round((2 * along) / step) + 1,
    S = Math.round((to - from) / step) + 1;
  const pos = (i: number, j: number) => ({ x: at.x + u.x * (-along + i * step) + n.x * (from + j * step), z: at.z + u.z * (-along + i * step) + n.z * (from + j * step) });
  const g = new Float64Array(A * S);
  for (let i = 0; i < A; i++)
    for (let j = 0; j < S; j++) {
      const p = pos(i, j);
      g[i * S + j] = world.ground(p.x, p.z, 1e4).y;
    }
  const blocked: [number, number][] = [];
  for (let i = 0; i < A; i++)
    for (let j = 0; j < S; j++) {
      const p = pos(i, j);
      const k = i * S + j;
      const solid = obstacles.some((o) => obstacleContact(o, p.x, p.z, 0.01));
      const rise = (i > 0 && Math.abs(g[k] - g[k - S]) / step > steep) || (j > 0 && Math.abs(g[k] - g[k - 1]) / step > steep);
      if (solid || rise) blocked.push([i, j]);
    }
  // Each cell's clearance, then the most clearance any way through keeps the whole way.
  const clear = new Float64Array(A * S);
  for (let i = 0; i < A; i++)
    for (let j = 0; j < S; j++) {
      let d = Math.min(j, S - 1 - j) * step;
      for (const [bi, bj] of blocked) d = Math.min(d, Math.hypot(bi - i, bj - j) * step);
      clear[i * S + j] = d;
    }
  const best = new Float64Array(A * S).fill(-1);
  const queue: number[] = [];
  for (let j = 0; j < S; j++) {
    best[j] = clear[j];
    queue.push(j);
  }
  while (queue.length) {
    const k = queue.pop()!;
    const i = Math.floor(k / S),
      j = k % S;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di,
        b = j + dj;
      if (a < 0 || a >= A || b < 0 || b >= S) continue;
      const v = Math.min(best[k], clear[a * S + b]);
      if (v > best[a * S + b] + 1e-9) {
        best[a * S + b] = v;
        queue.push(a * S + b);
      }
    }
  }
  let widest = 0;
  for (let j = 0; j < S; j++) widest = Math.max(widest, best[(A - 1) * S + j]);
  return 2 * widest;
}

describe('the fork (specs/45-mesozoic-mountain.md#the-fork)', () => {
  const s = parkStorySpots(park);
  const fork = storySpots.fork;
  const route = findRoute(world, s.tour[s.tour.length - 1], s.generator, 'drive')!;
  const near = (r: typeof route, q: Point) => Math.min(...r.points.slice(1).map((b, i) => closestOnSegment(q.x, q.z, r.points[i], b).distance));
  const branch = forkBranch(world);

  it('is a narrow fork on the drive from the last stop to the fort, the directions first down the T. rex’s branch', () => {
    expect(route).not.toBeNull();
    expect(near(route, fork)).toBeLessThan(8);
    expect(near(route, fork.rex)).toBeLessThan(4);
    expect(branch.length).toBeGreaterThan(0);
    for (const e of branch) expect(e.points.some((p) => dist(p, fork) < 3)).toBe(true);
  });

  it('has another way to the fort, not much longer, that keeps away from the T. rex', () => {
    const round = findRoute(world, s.tour[s.tour.length - 1], s.generator, 'drive', new Set(branch))!;
    expect(round).not.toBeNull();
    expect(dist(round.points.at(-1)!, s.generator)).toBeLessThan(30);
    expect(near(round, fork)).toBeLessThan(8);
    expect(near(round, fork.rex)).toBeGreaterThan(15);
    expect(round.length).toBeLessThan(route.length + 150);
  });

  it('opens so narrow that both ways lie ahead as you drive up to it, the T. rex in view', () => {
    // Where the drive comes from, 40 m before the junction, and the way each branch leaves it.
    const i = route.points.findIndex((p) => dist(p, fork) < 3);
    let back = route.points[i];
    for (let k = i; k >= 0 && dist(route.points[k], fork) < 40; k--) back = route.points[k];
    const heading = Math.atan2(fork.x - back.x, fork.z - back.z);
    const round = findRoute(world, s.tour[s.tour.length - 1], s.generator, 'drive', new Set(branch))!;
    // The first point past the junction 25 m along a route.
    const away = (r: typeof route) => r.points.slice(r.points.findIndex((p) => dist(p, fork) < 3)).find((p) => dist(p, fork) > 25)!;
    const turn = (p: Point) => Math.abs(((Math.atan2(p.x - fork.x, p.z - fork.z) - heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    expect(turn(fork.rex)).toBeLessThan(0.6);
    expect(turn(away(round))).toBeLessThan(0.9);
    expect(dist(fork.rex, fork)).toBeGreaterThan(20);
    expect(dist(fork.rex, fork)).toBeLessThan(40);
  });

  it('stands the T. rex in the road, a little way down its branch', () => {
    expect(fromPaved(fork.rex)).toBeLessThan(0);
    expect(onIsland(fork.rex.x, fork.rex.z)).toBe(true);
    // Far enough from the fort that the generator stays out of it.
    expect(dist(fork, s.generator)).toBeGreaterThan(250);
  });
});

describe('the escape (specs/45-mesozoic-mountain.md#the-chase)', () => {
  const s = parkStorySpots(park);
  const route = findRoute(world, s.generator, s.ranger, 'drive')!;
  const tree = storySpots.tree;

  it('drives from the generator back to the landing, past the fallen tree', () => {
    expect(route).not.toBeNull();
    expect(dist(route.points.at(-1)!, s.ranger)).toBeLessThan(30);
    const near = Math.min(...route.points.slice(1).map((b, i) => closestOnSegment(tree.x, tree.z, route.points[i], b).distance));
    expect(near).toBeLessThan(4);
  });

  it('leaves a gap about one and a half cars wide past the tree, and no way round its root end', { timeout: 120_000 }, () => {
    // The road's way at the tree, and across it toward the tree's crown.
    const i = route.points.findIndex((p, k) => k > 0 && closestOnSegment(tree.x, tree.z, route.points[k - 1], p).distance < 4);
    const a = route.points[i - 1],
      b = route.points[i];
    const l = dist(a, b);
    const u = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
    const crown = { x: Math.cos(tree.yaw), z: -Math.sin(tree.yaw) };
    // n points away from the crown: the crown's side is the negative one.
    const side = Math.sign(-(crown.x * -u.z + crown.z * u.x)) || 1;
    const n = { x: -u.z * side, z: u.x * side };
    const c = closestOnSegment(tree.x, tree.z, a, b);
    const at = { x: c.x, z: c.z };
    const base = world.ground(at.x, at.z, 1e4).y;
    const solids = placeColliders(propColliders('fallenTree'), tree.x, tree.z, tree.yaw, base);
    const wide = passage(at, u, n, solids);
    // A Humvee is the widest car about; a tour car fits easily.
    expect(specs.humvee.width * 1.3).toBeLessThan(wide);
    expect(wide).toBeGreaterThan(3);
    expect(wide).toBeLessThan(3.6);
    // Walled off on the crown's side, nothing gets by.
    const wall = Array.from({ length: 41 }, (_, k) => ({ x: at.x + u.x * (-16 + k * 0.8) - n.x * 6, z: at.z + u.z * (-16 + k * 0.8) - n.z * 6, radius: 5, height: base + 10 }));
    expect(passage(at, u, n, [...solids, ...wall])).toBeLessThan(1);
    // Without it, the road is wide open.
    expect(passage(at, u, n, [])).toBeGreaterThan(8);
  });

  it('lays the dead deer by the walk from the generator to the fuel can, clear of everything', () => {
    const solids = ObstacleGrid.ofProps(mesozoicProps(park, ground));
    expect(storySpots.deer.length).toBe(2);
    for (const d of storySpots.deer) {
      const name = `${d.kind} at ${d.x}, ${d.z}`;
      expect(world.ground(d.x, d.z, 1e4).y, name).toBeGreaterThan(world.waterLevel + 1);
      expect(fromPaved(d), name).toBeGreaterThan(1);
      expect(closestOnSegment(d.x, d.z, s.generator, s.fuel).distance, name).toBeLessThan(12);
      expect(dist(d, s.generator), name).toBeGreaterThan(5);
      expect(dist(d, s.fuel), name).toBeGreaterThan(5);
      expect(solids.near(d.x, d.z, 4).filter((o) => obstacleContact(o, d.x, d.z, 1.2)), name).toEqual([]);
      // Off the helipad, and clear of the garrison's helicopter and trucks.
      for (const pad of park.helipads) expect(dist(d, pad), name).toBeGreaterThan(12);
      for (const v of onTheIsland) expect(dist(d, v), `${name} by ${v.id}`).toBeGreaterThan(7);
      expect(level(d, 1.2, 0.5), name).toBe(true);
    }
  });

  it('keeps every tree and bush back from the fuel can and the hut doors, so nothing hides or blocks them', () => {
    const near = (q: Point, r: number) => [...forest.within(q.x - r, q.z - r, q.x + r, q.z + r)].filter((t) => dist(t, q) < r);
    // A bush's drawn crown reaches out about 3 m, a tree's further overhead.
    expect(near(s.fuel, 6.5).map((t) => `${t.kind} at ${t.x}, ${t.z}`)).toEqual([]);
    for (const h of park.huts) expect(near(h, mesozoicRules.hutClear).length, `hut at ${h.x}, ${h.z}`).toBe(0);
  });
});

describe('the gate and garrisons', () => {
  const solids = ObstacleGrid.ofProps(mesozoicProps(park, ground));

  it('stands the gate across the road up from the cove, wide enough to drive through', () => {
    const { gate } = park;
    const road = world.roadAt(gate.x, gate.z)!;
    expect(road).toBeTruthy();
    // Its two pillars are off the road, and a Humvee fits between them.
    const pillars = solids.near(gate.x, gate.z, 10);
    expect(pillars).toHaveLength(2);
    expect(dist(pillars[0], pillars[1]) - pillars[0].box!.hx * 2).toBeGreaterThan(specs.humvee.width + 2);
    for (const p of pillars) expect(fromPaved(p) - p.box!.hx).toBeGreaterThan(0);
    // Driving along the road, the way through is clear.
    const fx = -Math.sin(gate.yaw),
      fz = -Math.cos(gate.yaw);
    for (let s = -8; s <= 8; s += 1)
      for (const side of [-1.6, 0, 1.6]) {
        const x = gate.x + fx * s - fz * side,
          z = gate.z + fz * s + fx * side;
        expect(solids.near(x, z, 0.3).filter((o) => obstacleContact(o, x, z, 0.3))).toEqual([]);
      }
  });

  it('lays each helipad over the ground, never under it', () => {
    const mesh = helipadMesh(park.helipads, ground);
    const p = mesh.positions;
    expect(mesh.vertexCount).toBeGreaterThan(0);
    for (let i = 0; i < p.length; i += 9) {
      // Corners and the middle of each face, a little above the terrain.
      const points = [0, 3, 6].map((k) => [p[i + k], p[i + k + 1], p[i + k + 2]]);
      points.push([0, 1, 2].map((k) => (points[0][k] + points[1][k] + points[2][k]) / 3));
      for (const [x, y, z] of points) {
        expect(y - ground(x, z)).toBeGreaterThan(0.01);
        expect(y - ground(x, z)).toBeLessThan(0.25);
      }
    }
  });

  it('gives each garrison a helipad with a park helicopter, a tower, and both trucks', () => {
    expect(park.helipads.map((h) => h.garrison)).toEqual(['Fort McDowell', 'Camp Reynolds']);
    park.helipads.forEach((pad, i) => {
      expect(level(pad, 7, 0.3), pad.garrison).toBe(true);
      expect(world.solid(pad.x, pad.z, 8, ground(pad.x, pad.z) + 0.3, ground(pad.x, pad.z) + 3), pad.garrison).toBeFalsy();
      const heli = vehicle(`park-heli-${i}`);
      expect(heli.model).toBe('md500');
      expect(dist(heli, pad)).toBeLessThan(0.5);
      const near = onTheIsland.filter((v) => dist(v, pad) < 70);
      expect(near.filter((v) => v.model === 'offroad' && v.paint === parkPaint.ranger).length, pad.garrison).toBeGreaterThanOrEqual(1);
      expect(near.filter((v) => v.model === 'humvee' && v.paint === parkPaint.ranger).length, pad.garrison).toBeGreaterThanOrEqual(1);
      const tower = park.watchtowers[i];
      expect(dist(tower, pad)).toBeGreaterThan(11);
      expect(dist(tower, pad)).toBeLessThan(70);
      expect(level(tower, 2, 0.6), pad.garrison).toBe(true);
      expect(world.solid(tower.x, tower.z, 2, ground(tower.x, tower.z) + 0.5, ground(tower.x, tower.z) + 5), pad.garrison).toBeFalsy();
      for (const v of near) expect(dist(v, tower), v.id).toBeGreaterThan(3);
    });
  });
});

describe('spare cars (specs/45-mesozoic-mountain.md#vehicles)', () => {
  const cars = onTheIsland.filter((v) => specs[v.model].kind === 'car');
  const spares = cars.filter((v) => v.id.startsWith('park-spare'));
  const nearest = (q: Point) => Math.min(...cars.map((v) => dist(v, q)));

  it('waits a park vehicle within 150 m of every ranger hut', () => {
    for (const h of park.huts) expect(nearest(h), `hut at ${h.x}, ${h.z}`).toBeLessThan(150);
  });

  it('pulls one over beside Perimeter Road wherever none is within 400 m', () => {
    const road = world.edges.filter((e) => e.name === 'Perimeter Road' && e.points.some((q) => onIsland(q.x, q.z)));
    expect(road.length).toBeGreaterThan(0);
    let checked = 0;
    for (const e of road)
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const n = Math.ceil(dist(a, b) / 20);
        for (let k = 0; k <= n; k++) {
          const q = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
          if (!onIsland(q.x, q.z)) continue;
          checked++;
          expect(nearest(q), `Perimeter Road at ${q.x.toFixed(0)}, ${q.z.toFixed(0)}`).toBeLessThan(500);
        }
      }
    expect(checked).toBeGreaterThan(100);
    expect(spares.length).toBeGreaterThanOrEqual(5);
  });

  it('keeps them off the road, out of the paddocks and clear of the story’s set pieces', () => {
    const story = parkStorySpots(park);
    const pieces = [storySpots.tree, storySpots.fork, storySpots.kill, park.gate, story.generator, story.fuel];
    for (const v of spares) {
      expect(v.paint === parkPaint.tour || v.paint === parkPaint.ranger, v.id).toBe(true);
      expect(world.roadAt(v.x, v.z), v.id).toBeFalsy();
      expect(ground(v.x, v.z), v.id).toBeGreaterThan(world.waterLevel + 0.5);
      for (const q of park.paddocks) expect(dist(v, q), `${v.id} in ${q.name}`).toBeGreaterThan(q.radius * 1.08 + 6);
      for (const q of pieces) expect(dist(v, q), v.id).toBeGreaterThan(60);
      for (const h of park.huts) expect(dist(v, h), v.id).toBeGreaterThan(5);
      for (const o of onTheIsland) if (o !== v) expect(dist(v, o), `${v.id} and ${o.id}`).toBeGreaterThan(4.4);
    }
  });
});

describe('paddocks and fences', () => {
  it('has six, dry and apart, clear of roads, buildings and the things you visit', () => {
    expect(park.paddocks.map((p) => p.name)).toEqual(['Brachiosaur Valley', 'Triceratops Flats', 'Stegosaur Ridge', 'Rex Paddock', 'Raptor Pen', 'Parasaur Hollow']);
    const story = storyMap(world, layout, garageSpots(world), townSafeAreas(world));
    const visits = [
      ...world.pois.filter((q) => (q.kind === 'viewpoint' || q.kind === 'peak') && onIsland(q.x, q.z)),
      ...story.acorns.filter((a) => onIsland(a.x, a.z)),
      ...(layout.jetpackRacks ?? []).filter((r) => onIsland(r.x, r.z)),
    ];
    expect(visits.length).toBeGreaterThan(3);
    for (const p of park.paddocks) {
      const ring = ringOf(p);
      expect(pointInRing(ring, p.x, p.z), p.name).toBe(true);
      for (const q of [p, ...ring]) {
        expect(onIsland(q.x, q.z), p.name).toBe(true);
        expect(ground(q.x, q.z), p.name).toBeGreaterThan(2);
      }
      for (const q of ring) {
        expect(fromPaved(q), `${p.name} at ${q.x.toFixed(0)}, ${q.z.toFixed(0)}`).toBeGreaterThan(3);
        expect(world.buildingNear(q.x, q.z, 3), p.name).toBeFalsy();
      }
      // Nothing to visit inside, or right against the fence.
      for (const v of visits) expect(pointInRing(ring, v.x, v.z) || Math.min(...ring.map((q) => dist(q, v))) < 10, `${p.name} and a visit at ${v.x.toFixed(0)}, ${v.z.toFixed(0)}`).toBe(false);
      // No paved road or building inside.
      for (const e of paved) for (const q of e.points) expect(pointInRing(ring, q.x, q.z), `${p.name} holds ${e.name || 'a road'}`).toBe(false);
      for (let x = p.x - p.radius; x <= p.x + p.radius; x += 10)
        for (let z = p.z - p.radius; z <= p.z + p.radius; z += 10) if (pointInRing(ring, x, z)) expect(world.buildingNear(x, z, 1), p.name).toBeFalsy();
      for (const other of park.paddocks) if (other !== p) expect(dist(p, other), `${p.name} and ${other.name}`).toBeGreaterThan(p.radius + other.radius + 20);
    }
  });

  it('crosses no road, track, path or trail, so they can all be travelled past the pens', () => {
    for (const p of park.paddocks) {
      const ring = ringOf(p);
      // All along the fence, every metre or so.
      for (const run of fenceSegments(p))
        for (let k = 0; k < 6; k++) {
          const q = { x: run.a.x + ((run.b.x - run.a.x) * k) / 6, z: run.a.z + ((run.b.z - run.a.z) * k) / 6 };
          expect(waysNear(q, 5), `${p.name} at ${q.x.toFixed(0)}, ${q.z.toFixed(0)}`).toEqual([]);
        }
      for (const s of stretches) expect(pointInRing(ring, s.b.x, s.b.z), `${p.name} holds ${s.name}`).toBe(false);
    }
  });

  it('has no hut inside a pen, on a path or on a steep slope', () => {
    park.huts.forEach((h, i) => {
      for (const p of park.paddocks) expect(pointInRing(ringOf(p), h.x, h.z), `hut ${i} in ${p.name}`).toBe(false);
      expect(waysNear(h, 2), `hut ${i}`).toEqual([]);
      // Level enough that the hillside doesn't bury its door.
      const around = [-3, -1.5, 0, 1.5, 3].flatMap((dx) => [-3, -1.5, 0, 1.5, 3].map((dz) => ground(h.x + dx, h.z + dz)));
      expect(Math.max(...around) - Math.min(...around), `hut ${i}`).toBeLessThan(1.8);
    });
  });

  it('closes each fence into a ring of short runs, with no trees close by', () => {
    for (const p of park.paddocks) {
      const runs = fenceSegments(p);
      runs.forEach((s, i) => {
        expect(dist(s.a, s.b)).toBeLessThanOrEqual(mesozoicRules.run);
        expect(s.b).toEqual(runs[(i + 1) % runs.length].a);
      });
      const trees = world.trees!;
      let near = 0;
      for (let i = 0; i < trees.count; i++) {
        const t = { x: trees.x[i], z: trees.z[i] };
        if (dist(t, p) > p.radius * 1.3) continue;
        if (runs.some((s) => closestOnSegment(t.x, t.z, s.a, s.b).distance < 3)) near++;
      }
      expect(near, p.name).toBe(0);
    }
  });

  it('is solid to a car and to someone on foot', () => {
    // A fence across the way north, 20 m ahead.
    const runs = Array.from({ length: 6 }, (_, k) => ({ a: { x: -15 + k * 5, z: -20 }, b: { x: -10 + k * 5, z: -20 } }));
    const grid = new ObstacleGrid(fenceObstacles(runs, () => 0));
    for (const x of [-14, -0.1, 7.3]) expect(grid.near(x, -20, 0.4).some((o) => obstacleContact(o, x, -20, 0.4))).toBe(true);
    for (const on of ['car', 'foot'] as const) {
      const game = testGame({ obstacles: (x, z, r) => grid.near(x, z, r) }, [{ id: 'car', model: 'suv', x: 0, z: 0, yaw: 0 }]);
      game.resume();
      if (on === 'car') {
        Object.assign(game.walker, { x: -1.6, z: 0 });
        game.interact();
        expect(game.mode).toBe('car');
      } else Object.assign(game.walker, { x: 6, z: -10, yaw: 0 });
      hold(game, ['KeyW'], 12);
      expect(game.active.z, on).toBeGreaterThan(-20);
      expect(game.active.z, on).toBeLessThan(-14);
    }
  });
});

describe('the gate sign', () => {
  it('reads MESOZOIC MOUNTAIN', () => {
    expect(parkSign).toEqual(['MESOZOIC', 'MOUNTAIN']);
    for (const letter of parkSign.join('')) {
      const glyph = signGlyphs[letter];
      expect(glyph, letter).toHaveLength(7);
      for (const row of glyph) expect(row).toMatch(/^[#.]{5}$/);
    }
    // Merged runs cover every lit dot once.
    const runs = blockText('MO');
    const dots = runs.reduce((n, r) => n + r.length, 0);
    expect(dots).toBe([...signGlyphs.M, ...signGlyphs.O].join('').split('#').length - 1);
    expect(runs.length).toBeLessThan(dots);
  });
});
