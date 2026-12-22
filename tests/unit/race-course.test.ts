// Time trials' and rally stages' roads, cleared for whoever races them (specs/24-activities.md#a-clear-road),
// on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allTrials } from '../../src/gameplay/activity-map';
import { Wildlife } from '../../src/gameplay/animals';
import { CourseKeeper, RaceCourse } from '../../src/gameplay/race-course';
import type { Monsters } from '../../src/gameplay/monsters';
import { Traffic } from '../../src/gameplay/traffic';
import { parseMap } from '../../src/world/map';
import { readTerrain } from './map-files';
import { otherPlayer } from './helpers';

const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer as ArrayBuffer);
const trials = allTrials(world).map((t) => t.trial);
const courses = new Map(trials.map((t) => [t.id, new RaceCourse(world, t.id, t.points)]));
const miller = trials.find((t) => t.id === 'miller')!, road = courses.get('miller')!;
const middle = miller.points[Math.floor(miller.points.length / 2)];
const quiet = () => ({ options: { safe: [], seed: 1, night: () => false, groupsDay: 0, groupsNight: 0 } as Monsters['options'], clear: () => {} });
const town = (p: { x: number; z: number }) => ({ time: 0, players: [otherPlayer('a', p.x, p.z).player], vehicles: [] }) as never;

describe("a race's course", () => {
  it('is its road from end to end, and a block of every street that joins it', () => {
    for (const t of trials) {
      const c = courses.get(t.id)!;
      let length = 0;
      for (const e of c.run) length += e.length;
      expect(length, t.name).toBeGreaterThan(t.length * 0.98);
      expect([...c.run].some((e) => e.name === t.road), t.name).toBe(true);
      expect(c.roads.size, t.name).toBeGreaterThan(c.run.size);
      expect(c.roads.size, t.name).toBeLessThan(150);
      for (const p of t.points) expect(c.onRoad(p.x, p.z)).toBe(true);
    }
    expect(road.onRoad(middle.x + 60, middle.z + 60)).toBe(false);
  });
});

describe('a cleared course', () => {
  it('loses its cars at once, gets none while the race is on, and nobody crosses it', () => {
    const traffic = new Traffic(world, world, { cars: 40, people: 60, seed: 4 });
    traffic.spawnAll(middle, 0, 300);
    const cars = () => traffic.cars.filter((c) => road.roads.has(c.edge)).length;
    expect(cars()).toBeGreaterThan(0);
    const keeper = new CourseKeeper({ traffic, monsters: quiet(), wildlife: { courses: new Map(), clear: () => {} } });
    keeper.hold('you', road, middle);
    expect(cars()).toBe(0);
    const out = () => traffic.people.filter((p) => road.onRoad(p.x, p.z, -1.5)).length;
    expect(out()).toBe(0);
    let on = 0, over = 0, walked = 0;
    for (let t = 0; t < 60; t += 0.1) {
      traffic.step(0.1, town(middle));
      on += cars();
      walked += out();
      // Nor any part of one, a bus's nose say.
      for (const b of traffic.obstacles(middle.x, middle.z, 300)) for (const c of b.circles) over += road.onRoad(c.x, c.z, -1) ? 1 : 0;
    }
    expect({ on, over }).toEqual({ on: 0, over: 0 });
    // Somebody running scared may clip the corner they turn back at: under a second of it in a minute.
    expect(walked).toBeLessThan(10);
    expect(traffic.cars.length).toBeGreaterThan(5);
    expect(traffic.people.length).toBeGreaterThan(5);
    keeper.release('you');
    let back = 0;
    for (let t = 0; t < 120; t += 0.1) {
      traffic.step(0.1, town(middle));
      back += cars();
    }
    expect(back).toBeGreaterThan(0);
  }, 60_000);

  it('has no animals on it, and monsters keep away from whoever is racing', () => {
    const monsters = quiet();
    const wildlife = new Wildlife(world, () => 'open', { herds: 6, packs: 0, lions: 0, seed: 3 });
    const at = miller.start;
    wildlife.addGroup('deer', at.x + 5, at.z, 3);
    const traffic = new Traffic(world, world, { cars: 0, people: 0, seed: 1 });
    const keeper = new CourseKeeper({ traffic, monsters, wildlife });
    keeper.hold('you', road, at);
    expect(wildlife.animals).toHaveLength(0);
    expect(monsters.options.safe).toMatchObject([{ x: at.x, z: at.z, radius: 120 }]);
    wildlife.spawnAll(at);
    expect(wildlife.animals.length).toBeGreaterThan(0);
    expect(wildlife.groups.filter((g) => road.near(g.home.x, g.home.z, 40))).toEqual([]);
    keeper.follow('you', middle);
    expect(monsters.options.safe).toMatchObject([{ x: middle.x, z: middle.z }]);
    keeper.release('you');
    expect([monsters.options.safe.length, wildlife.courses.size, keeper.who().length]).toEqual([0, 0, 0]);
  });

  it('stays clear for one racer when another on it is done', () => {
    const traffic = new Traffic(world, world, { cars: 30, people: 0, seed: 4 });
    const keeper = new CourseKeeper({ traffic, monsters: quiet(), wildlife: { courses: new Map(), clear: () => {} } });
    keeper.hold('sam', road, middle);
    keeper.hold('leo', road, middle);
    keeper.release('sam');
    traffic.spawnAll(middle, 0, 300);
    expect(traffic.cars.filter((c) => road.roads.has(c.edge))).toEqual([]);
    expect(keeper.who()).toEqual(['leo']);
  });
});
