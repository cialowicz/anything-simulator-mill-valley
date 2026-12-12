// Race day (specs/60-dipsea.md): June, starting a race in the real simulation, running it on the
// walker's own feet, ending it every way there is, and getting yourself back.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { courseRoads, dipseaLegs, traceDipsea, type DipseaRace } from '../../src/gameplay/dipsea';
import { DipseaDay, dayRules } from '../../src/gameplay/dipsea-day';
import { Simulation } from '../../src/gameplay/simulation';
import { Traffic } from '../../src/gameplay/traffic';
import { Monsters } from '../../src/gameplay/monsters';
import type { Season } from '../../src/net/town-clock';
import { readTerrain } from './map-files';
import { otherPlayer, testLayout } from './helpers';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const course = traceDipsea(world, (x, z, r) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
})!;
const dt = 1 / 60;

function setup(day: Partial<{ season: Season; hour: number; shared: boolean; busy: string | null }> = {}) {
  const now = { season: 'summer' as Season, hour: 8, shared: false, busy: null as string | null, ...day };
  const game = new Simulation(world, { ...testLayout([{ id: 'maluch', model: 'maluch', x: -4690, z: 1012, yaw: 0 }]), start: { x: -4700, z: 1010, yaw: 0 }, bounds: { minX: -9000, maxX: 9000, minZ: -9000, maxZ: 9000 } });
  game.resume();
  const stored = new Map<string, string>();
  const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) };
  const changes: string[] = [];
  const ended: number[] = [];
  const dipsea = new DipseaDay({
    storage,
    course: () => course,
    day: () => now,
    busy: () => now.busy,
    changed: (runner) => changes.push(runner?.id ?? 'you'),
    ended: (hour) => ended.push(hour),
  });
  const step = (seconds: number, keys: string[] = []) => {
    const set = new Set(keys);
    for (let t = 0; t < seconds; t += dt) {
      game.step(dt, set);
      dipsea.step(dt, game);
    }
  };
  return { game, dipsea, now, stored, changes, ended, step };
}

/** Runs the race on the walker's feet, steering along the trail and round people, to the end or `until` m along. */
function runOn(t: ReturnType<typeof setup>, race: DipseaRace, until = Infinity, seconds = 600) {
  const { game, dipsea } = t;
  for (let s = 0; s < seconds && dipsea.phase === 'run' && race.you.s < until; s += dt) {
    const line = race.lineOf(race.you),
      at = race.along(race.you);
    const ahead = race.field.find((r) => r.finished === null && race.sameLine(r, race.you) && race.gap(race.you, r) > 0 && race.gap(race.you, r) < 8 && Math.abs(r.off - race.you.off) < 0.8);
    if (ahead) race.call();
    const to = line.at(at + 4, ahead ? Math.max(-line.use(at), ahead.off - 1) : 0.2);
    game.walker.yaw = Math.atan2(-(to.x - game.walker.x), -(to.z - game.walker.z));
    game.step(dt, new Set(['KeyW']));
    dipsea.step(dt, game);
  }
}

describe('Marshal June', () => {
  it('stands beside the trail at Cardiac Hill, in the clear and out of the runners’ way', () => {
    const { june } = setup().dipsea;
    expect(june).not.toBeNull();
    const on = course.main.nearest(june!.x, june!.z);
    expect(Math.abs(on.s - course.cardiac)).toBeLessThan(15);
    expect(on.away).toBeGreaterThan(2);
    expect(on.away).toBeLessThan(6);
    const y = world.ground(june!.x, june!.z, 1e4).y;
    expect(world.solid(june!.x, june!.z, 0.4, y + 0.3, y + 1.7)).toBeFalsy();
    expect(forest.clutter(june!.x, june!.z, 0.4)).toBe(false);
  });

  it('is there only in summer, and talks to you within reach on foot', () => {
    const t = setup();
    const go = t.dipsea.beside()!;
    t.game.placeWalker(go);
    expect(t.dipsea.action(t.game)?.label).toContain('June');
    t.now.season = 'winter';
    expect(t.dipsea.here).toBe(false);
    expect(t.dipsea.action(t.game)).toBeNull();
    t.now.season = 'summer';
    t.game.placeWalker({ x: go.x + 30, z: go.z });
    expect(t.dipsea.action(t.game)).toBeNull();
  });

  it('opens the board in the morning, and otherwise says why not', () => {
    const t = setup();
    let boards = 0;
    t.dipsea.openBoard = () => boards++;
    const ask = () => {
      t.game.placeWalker(t.dipsea.beside()!);
      t.dipsea.action(t.game)!.run();
      return t.dipsea.speech()?.text ?? '';
    };
    ask();
    expect(boards).toBe(1);
    t.now.hour = 14;
    expect(ask()).toMatch(/6 to 11/);
    t.now.hour = 8;
    t.now.shared = true;
    expect(ask()).toMatch(/on your own/i);
    t.now.shared = false;
    t.now.busy = 'the pizza shift';
    expect(ask()).toMatch(/the pizza shift/);
    expect(boards).toBe(1);
  });
});

describe('a race', () => {
  it('counts down with everybody held, then goes', () => {
    const t = setup();
    expect(t.dipsea.start('nora', t.game)).toBe(true);
    expect(t.dipsea.phase).toBe('countdown');
    const at = { x: t.game.walker.x, z: t.game.walker.z };
    t.step(dayRules.countdown - 0.2, ['KeyW']);
    expect(Math.hypot(t.game.walker.x - at.x, t.game.walker.z - at.z)).toBeLessThan(0.3);
    expect(t.dipsea.race!.time).toBe(0);
    t.step(0.4);
    expect(t.dipsea.phase).toBe('run');
    const race = t.dipsea.race!;
    runOn(t, race, race.from + 100, 20);
    expect(race.time).toBeLessThan(12);
    expect(race.you.s).toBeGreaterThan(race.from + 95);
  });

  it('won’t start out of hours or in the middle of something', () => {
    for (const day of [{ hour: 12 }, { season: 'autumn' as Season }, { shared: true }, { busy: 'the story' }]) {
      const t = setup(day);
      expect(t.dipsea.start('gus', t.game)).toBe(false);
      expect(t.dipsea.phase).toBe('off');
      expect(t.game.footRace).toBeNull();
    }
  });

  it('puts powers and weapons away, dresses you as the runner, and gives you back yourself', () => {
    const t = setup();
    t.game.hero = 'webshot';
    t.dipsea.start('winnie', t.game);
    expect(t.game.hero).toBeNull();
    expect(t.changes).toEqual(['winnie']);
    // No weapon mid-race, however it's picked.
    t.game.selectWeapon('pistol');
    expect(t.game.armory.current).toBeNull();
    t.game.armory.select('bat');
    t.step(0.1);
    expect(t.game.armory.current).toBeNull();
    t.dipsea.quit(t.game);
    expect(t.changes).toEqual(['winnie', 'you']);
    expect(t.game.hero).toBe('webshot');
    expect(t.game.footRace).toBeNull();
  });

  it('is finished on foot in the real town: a place, a time, saved, with the morning moved on', () => {
    const t = setup();
    t.dipsea.start('lena', t.game);
    t.step(dayRules.countdown + 0.1);
    const race = t.dipsea.race!;
    runOn(t, race);
    expect(t.dipsea.phase).toBe('over');
    expect(race.result!.place).toBeGreaterThanOrEqual(1);
    expect(race.result!.time).toBeGreaterThan(270);
    expect(race.result!.time).toBeLessThan(450);
    expect(t.dipsea.card()!.title).toContain('Cardiac to the Sea');
    expect(JSON.parse(t.stored.get('anything-simulator.dipsea.v1')!).sea.lena.place).toBe(race.result!.place);
    expect(t.ended[0]).toBeGreaterThan(8.3);
    expect(t.ended[0]).toBeLessThan(8.6);
    // You slow to a walk, the rest come in behind, and then you're yourself again.
    t.step(3, ['KeyW']);
    expect(t.game.footRace).toBeNull();
    expect(t.game.walker.speed).toBeLessThanOrEqual(t.game.body.walk + 0.01);
    t.step(dayRules.over);
    expect(t.dipsea.phase).toBe('off');
    expect(t.dipsea.card()).toBeNull();
    expect(t.changes.at(-1)).toBe('you');
  }, 60000);

  it('starts again with the same runner at the same hour, during it or just after', () => {
    const t = setup();
    expect(t.dipsea.canRetry()).toBe(false);
    t.dipsea.start('cole', t.game);
    t.step(dayRules.countdown + 5, ['KeyW']);
    expect(t.dipsea.hour()).toBeGreaterThan(8.005);
    // The hour runs on beneath; racing again doesn't mind.
    t.now.hour = 12;
    expect(t.dipsea.canRetry()).toBe(true);
    expect(t.dipsea.retry(t.game)).toBe(true);
    expect(t.dipsea.phase).toBe('countdown');
    expect(t.dipsea.race!.runner.id).toBe('cole');
    expect(t.dipsea.hour()).toBeCloseTo(8, 3);
    expect(t.changes.filter((c) => c === 'you')).toHaveLength(0);
    t.dipsea.quit(t.game);
    expect(t.dipsea.canRetry()).toBe(false);
  });

  it('ends when you’re knocked out, get in a vehicle, or the season or town changes', () => {
    const ends: ((t: ReturnType<typeof setup>) => void)[] = [
      (t) => (t.game.knockedOut = 3),
      (t) => (t.game.mode = 'maluch'),
      (t) => (t.now.season = 'winter'),
      (t) => (t.now.shared = true),
    ];
    for (const end of ends) {
      const t = setup();
      t.dipsea.start('theo', t.game);
      t.step(dayRules.countdown + 1);
      end(t);
      t.dipsea.step(dt, t.game);
      expect(t.dipsea.phase).toBe('off');
      expect(t.game.footRace).toBeNull();
      expect(t.changes.at(-1)).toBe('you');
    }
  });

  it('can be run down the Swoop: shorter than the trail, and a fall if you push all the way', () => {
    const swoop = course.swoop!;
    const down = (push: boolean, by: 'swoop' | 'trail') => {
      const t = setup();
      t.dipsea.start('cole', t.game);
      t.step(dayRules.countdown + 0.1);
      const race = t.dipsea.race!;
      // Nobody else about.
      for (const r of race.field) r.s = -1000;
      race.resort();
      race.you.s = swoop.from - 12;
      const p = course.main.at(race.you.s, 0);
      t.game.placeWalker({ x: p.x, z: p.z });
      let time = 0,
        fell = false;
      for (; time < 40 && race.you.s < swoop.to + 15; time += dt) {
        const s = race.you.s;
        const w = swoop.line.nearest(t.game.walker.x, t.game.walker.z);
        const to = by === 'trail' || s < swoop.from - 2 || s >= swoop.to - 1 ? course.main.at(s + 3, 0) : swoop.line.at(w.s + 3, 0);
        t.game.walker.yaw = Math.atan2(-(to.x - t.game.walker.x), -(to.z - t.game.walker.z));
        t.step(dt * 0.99, push ? ['KeyW', 'ShiftLeft'] : ['KeyW']);
        fell ||= race.you.stumble > 0;
      }
      return { time, fell };
    };
    const steady = down(false, 'swoop'),
      trail = down(false, 'trail');
    expect(steady.fell).toBe(false);
    expect(trail.time - steady.time).toBeGreaterThan(4);
    expect(down(true, 'swoop').fell).toBe(true);
  });

  it('offers only the call with E while you run', () => {
    const t = setup();
    t.game.extraAction = () => t.dipsea.action(t.game);
    t.dipsea.start('nora', t.game);
    t.step(dayRules.countdown + 0.1);
    const race = t.dipsea.race!;
    const r = race.field.find((q) => q.s > race.you.s)!;
    r.s = race.you.s + 6;
    r.off = race.you.off;
    r.headphones = false;
    race.resort();
    expect(t.game.eAction()).toEqual({ kind: 'extra', label: '“On your left!”' });
    t.game.interact();
    expect(r.yieldTime).toBeGreaterThan(0);
    t.step(0.05);
    expect(t.dipsea.speech()).not.toBeNull();
  });

  it('asks before X or fast travel ends it', () => {
    const t = setup();
    expect(t.dipsea.running(t.game)).toBeNull();
    t.dipsea.start('gus', t.game);
    const running = t.dipsea.running(t.game)!;
    expect(running.name).toBe('the Dipsea');
    running.end();
    expect(t.dipsea.phase).toBe('off');
  });

  it('points the way along the trail to the sea, the beacon running on ahead', () => {
    const t = setup();
    t.dipsea.start('gus', t.game);
    t.step(dayRules.countdown + 0.1);
    const o = t.dipsea.objective()!;
    expect(o.text).toMatch(/to the sea/);
    const way = o.way!;
    expect(way.length).toBeGreaterThan(4500);
    expect(way.points.at(-1)!.x).toBeCloseTo(course.main.at(course.length, 0).x, 0);
    const d = Math.hypot(o.target!.x - t.game.walker.x, o.target!.z - t.game.walker.z);
    expect(d).toBeGreaterThan(30);
    expect(d).toBeLessThan(80);
  });
});

describe('monsters on race day', () => {
  it('are sent off from near the course, but never a mission’s', () => {
    const monsters = new Monsters(world, () => 'grass' as never, { safe: [], seed: 3, night: () => false, groupsDay: 0, groupsNight: 0 });
    const [near] = monsters.addGroup('zombie', -4700, 1000, 2);
    const [far] = monsters.addGroup('zombie', -4000, 1000, 2);
    const [mission] = monsters.addGroup('brute', -4705, 1005, 1);
    mission.tag = 'mission';
    monsters.clear((x) => x < -4500);
    expect(monsters.monsters).not.toContain(near);
    expect(monsters.groups).toEqual([far.group, mission.group]);
  });
});

describe('the roads on race day', () => {
  const leg = dipseaLegs[0];
  const roads = courseRoads(world, course, leg);

  it('are the streets the descent crosses and runs along', () => {
    const names = new Set([...roads].map((e) => e.name));
    expect(names).toContain('Panoramic Highway');
    expect(names).toContain('Shoreline Highway');
    expect(names).toContain('Arenal Avenue');
    expect(roads.size).toBeLessThan(80);
  });

  it('have no cars by the time you could get there, and get them back afterwards', () => {
    const end = course.main.at(course.length - 600, 0);
    const traffic = new Traffic(world, world, { cars: 25, people: 0, seed: 4 });
    const far = { x: end.x + 400, z: end.z - 300 };
    const town = { time: 0, players: [otherPlayer('a', far.x, far.z).player], vehicles: [] } as never;
    traffic.spawnAll(far, 25, 700);
    traffic.held = roads;
    for (let t = 0; t < 60; t += 0.1) traffic.step(0.1, town);
    let on = 0,
      over = 0;
    for (let t = 0; t < 60; t += 0.1) {
      traffic.step(0.1, town);
      on += traffic.cars.filter((c) => roads.has(c.edge)).length;
      // Nor any part of one, a bus's nose say, over the course.
      for (const b of traffic.obstacles(end.x, end.z, 900)) for (const c of b.circles) over += course.main.nearest(c.x, c.z, course.length - 900).away < c.radius + 1 ? 1 : 0;
    }
    expect(traffic.cars.length).toBeGreaterThan(5);
    expect(over).toBe(0);
    expect(on).toBe(0);
    traffic.held = null;
    let back = 0;
    for (let t = 0; t < 120; t += 0.1) {
      traffic.step(0.1, town);
      back += traffic.cars.filter((c) => roads.has(c.edge)).length;
    }
    expect(back).toBeGreaterThan(0);
  });
});
