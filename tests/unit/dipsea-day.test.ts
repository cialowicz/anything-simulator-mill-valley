// Race day (specs/60-dipsea.md): June, starting a race in the real simulation, running it on the
// walker's own feet, ending it every way there is, and getting yourself back.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { courseRoads, traceDipsea, type DipseaRace } from '../../src/gameplay/dipsea';
import { DipseaDay, dayRules, type DipseaDaySetting } from '../../src/gameplay/dipsea-day';
import { onStreet } from '../../src/world/stairs';
import { DipseaLink, TownDipsea, togetherRules } from '../../src/gameplay/dipsea-together';
import { dipseaKinds, dipseaMirrors } from '../../src/net/dipsea-kind';
import type { EntityNet } from '../../src/net/town-net';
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

function setup(day: Partial<{ season: Season; hour: number; shared: boolean; match: boolean; busy: string | null }> = {}, extra: Partial<DipseaDaySetting> = {}) {
  const now = { season: 'summer' as Season, hour: 8, shared: false, match: false, busy: null as string | null, ...day };
  const game = new Simulation(world, { ...testLayout([{ id: 'maluch', model: 'maluch', x: 12, z: 22, yaw: 0 }]), start: { x: 6, z: 26, yaw: 0 }, bounds: { minX: -9000, maxX: 9000, minZ: -9000, maxZ: 9000 } });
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
    ...extra,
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
function runOn(t: ReturnType<typeof setup>, race: DipseaRace, until = Infinity, seconds = 1300) {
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
  it('stands by the start, in the clear and out of the street, with room for you in front of her', () => {
    const t = setup();
    const june = t.dipsea.june()!;
    const on = course.main.nearest(june.x, june.z, 0, 200);
    expect(Math.abs(on.s - course.gate)).toBeLessThan(20);
    expect(on.away).toBeGreaterThan(4);
    expect(on.away).toBeLessThan(10);
    for (const p of [june, t.dipsea.beside()!]) {
      const y = world.ground(p.x, p.z, 1e4).y;
      expect(world.solid(p.x, p.z, 0.4, y + 0.3, y + 1.7)).toBeFalsy();
      expect(forest.clutter(p.x, p.z, 0.4)).toBe(false);
      expect(world.edges.filter((e) => e.kind < 6 && onStreet(p, e)).map((e) => e.name)).toEqual([]);
    }
  });

  it('is there only in summer, and talks to you within reach on foot', () => {
    const t = setup();
    const go = t.dipsea.beside()!;
    t.game.placeWalker(go);
    expect(t.dipsea.action(t.game)?.label).toContain('June');
    t.now.season = 'winter';
    expect(t.dipsea.june()).toBeNull();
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
    t.now.match = true;
    expect(ask()).toMatch(/match/);
    t.now.match = false;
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
    expect(race.time).toBeLessThan(13);
    expect(race.you.s).toBeGreaterThan(race.from + 95);
  });

  it('won’t start out of hours or in the middle of something', () => {
    for (const day of [{ hour: 12 }, { season: 'autumn' as Season }, { match: true }, { busy: 'the story' }]) {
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
    const said: string[] = [];
    const message = t.game.message.bind(t.game);
    t.game.message = (text: string, ...rest: never[]) => {
      said.push(text);
      return message(text, ...rest);
    };
    t.dipsea.start('lena', t.game);
    t.step(dayRules.countdown + 0.1);
    const race = t.dipsea.race!;
    runOn(t, race);
    expect(t.dipsea.phase, `got to ${Math.round(race.you.s)} m of ${Math.round(race.to)}`).toBe('over');
    expect(race.result!.place).toBeGreaterThanOrEqual(1);
    expect(race.result!.time).toBeGreaterThan(780);
    expect(race.result!.time).toBeLessThan(1020);
    expect(t.dipsea.card()!.title).toBe('The Dipsea');
    expect(t.dipsea.status()).toContain('Lena Ortiz');
    // On the way: the splits, at Muir Woods and at the top.
    for (const name of ['The stairs', 'Muir Woods · on course for', 'Cardiac! Downhill to the sea · on course for']) expect(said.some((line) => line.startsWith(name)), name).toBe(true);
    expect(JSON.parse(t.stored.get('anything-simulator.dipsea.v1')!).lena.place).toBe(race.result!.place);
    // Four minutes of morning to each of racing.
    expect(t.ended[0]).toBeGreaterThan(8.85);
    expect(t.ended[0]).toBeLessThan(9.15);
    // You slow to a walk, the rest come in behind, and then you're yourself again.
    t.step(3, ['KeyW']);
    expect(t.game.footRace).toBeNull();
    expect(t.game.walker.speed).toBeLessThanOrEqual(t.game.body.walk + 0.01);
    t.step(dayRules.over);
    expect(t.dipsea.phase).toBe('off');
    expect(t.dipsea.card()).toBeNull();
    expect(t.changes.at(-1)).toBe('you');
  }, 240_000);

  it('gives the winner the trophy and a black shirt, and a later start next time', () => {
    const t = setup();
    t.dipsea.start('gus', t.game);
    t.step(dayRules.countdown + 0.1);
    let race = t.dipsea.race!;
    expect(race.you.minutes).toBe(17);
    // Everybody else a long way back, and you by the line.
    const home = () => {
      race.field.forEach((r, i) => ((r.waiting = false), (r.s = 100 + i)));
      race.you.s = race.to - 6;
      race.resort();
      t.game.placeWalker({ ...race.course.main.at(race.to - 6, 0), yaw: race.start.yaw });
      runOn(t, race, Infinity, 10);
    };
    expect(t.dipsea.trophy).toBeNull();
    home();
    expect(race.result!.place).toBe(1);
    const rows = Object.fromEntries(t.dipsea.card()!.rows);
    expect(rows['Black shirt']).toBe('No. 1');
    expect(rows['Next start']).toBe('1 minute later');
    expect(t.dipsea.trophy).toBe('you');
    expect(t.dipsea.lost('gus')).toBe(1);
    expect(t.dipsea.lost('nora')).toBe(0);
    expect(t.dipsea.shirt('gus')).toBe(1);
    // Again at once: a minute less.
    t.dipsea.retry(t.game);
    race = t.dipsea.race!;
    expect(race.you.minutes).toBe(16);
    expect(t.dipsea.trophy).toBeNull();
    t.dipsea.quit(t.game);
    // June has it the rest of the time, all summer.
    expect(t.dipsea.trophy).toBe('june');
    t.now.season = 'autumn';
    expect(t.dipsea.trophy).toBeNull();
  }, 60_000);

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

  it('asks before Delete throws away a race well under way', () => {
    const t = setup();
    t.dipsea.start('cole', t.game);
    t.step(dayRules.countdown + 0.1);
    const race = t.dipsea.race!;
    race.time = dayRules.sure.after + 1;
    expect(t.dipsea.retry(t.game)).toBe(false);
    expect(t.dipsea.race).toBe(race);
    // Too late: it asks again.
    t.step(dayRules.sure.again + 0.5);
    expect(t.dipsea.retry(t.game)).toBe(false);
    t.step(1);
    expect(t.dipsea.retry(t.game)).toBe(true);
    expect(t.dipsea.race).not.toBe(race);
    expect(t.dipsea.phase).toBe('countdown');
  });

  it('has the crowd out for as long as it lasts, solid, and clear of you, June and those waiting', () => {
    const t = setup();
    expect(t.dipsea.fans).toEqual([]);
    t.dipsea.start('winnie', t.game);
    const fans = t.dipsea.fans;
    expect(fans.length).toBeGreaterThan(300);
    const june = t.dipsea.june()!;
    const race = t.dipsea.race!;
    const others = [june, race.start, ...race.waitingRunners.map((r) => course.main.at(r.s, r.off))];
    for (const f of fans) for (const p of others) expect(Math.hypot(f.x - p.x, f.z - p.z)).toBeGreaterThan(0.6);
    const f = fans[0];
    expect(t.game.footRace!.bodies(f.x, f.z).some((b) => Math.hypot(b.x - f.x, b.z - f.z) < 0.01)).toBe(true);
    t.dipsea.quit(t.game);
    expect(t.dipsea.fans).toEqual([]);
  });

  it('has its gates up on summer mornings and through a race', () => {
    const t = setup();
    expect(t.dipsea.gateUp()).toBe(true);
    t.now.hour = 14;
    expect(t.dipsea.gateUp()).toBe(false);
    t.now.hour = 10.9;
    t.dipsea.start('gus', t.game);
    t.now.hour = 11.2;
    expect(t.dipsea.gateUp()).toBe(true);
    t.dipsea.quit(t.game);
    expect(t.dipsea.gateUp()).toBe(false);
    t.now.hour = 8;
    t.now.season = 'winter';
    expect(t.dipsea.gateUp()).toBe(false);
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
    const swoop = course.cuts[1];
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
    // Nobody else near.
    for (const q of race.field) if (q !== r) q.s = -1000;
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
    expect(way.length).toBeGreaterThan(11000);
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
  const roads = courseRoads(world, course);

  it('are the streets the course crosses and runs along, both sides of the redwoods', () => {
    const names = new Set([...roads].map((e) => e.name));
    expect(names).toContain('Panoramic Highway');
    expect(names).toContain('Shoreline Highway');
    expect(names).toContain('Arenal Avenue');
    expect(names).toContain('Throckmorton Avenue');
    const shut = (x: number, z: number) => [...roads].some((e) => onStreet({ x, z }, e));
    // Behind the start, the line, beside the redwoods, and down by the park.
    for (const [x, z] of [[33, -17], [3, 9], [-5, 3], [-120, 111], [-300, 171]]) expect(shut(x, z), `${x}, ${z}`).toBe(true);
    expect(roads.size).toBeLessThan(140);
  });

  it('are cleared round the square at once, with whoever was walking where the crowd stands', () => {
    const at = course.main.at(course.gate, 0);
    const traffic = new Traffic(world, world, { cars: 40, people: 60, seed: 4 });
    traffic.spawnAll(at, 0, 300);
    const on = () => traffic.cars.filter((c) => roads.has(c.edge)).length;
    expect(on()).toBeGreaterThan(0);
    const all = traffic.cars.length;
    traffic.held = roads;
    const stands = (x: number, z: number) => course.main.nearest(x, z, 0, course.park).away < 9;
    traffic.clearHeld(at, 400, stands);
    expect(on()).toBe(0);
    expect(traffic.cars.length).toBeGreaterThan(0);
    expect(traffic.cars.length).toBeLessThan(all);
    expect(traffic.people.filter((p) => stands(p.x, p.z)).length).toBe(0);
    expect(traffic.people.length).toBeGreaterThan(0);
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

/** You in a shared town with Sam, who the server only sees run. */
function townsfolk() {
  const days: boolean[] = [];
  let link: DipseaLink | null = null;
  const t = setup({ shared: true }, { town: () => link, raceDay: (on) => days.push(on) });
  const server = new TownDipsea({ course: () => course, day: () => t.now, seed: () => 7 });
  const names: Record<string, string> = { you: 'Leo', sam: 'Sam' };
  const town = (link = new DipseaLink({ course: () => course, me: () => 'you', name: (id) => names[id], send: (e) => server.heard('you', e) }));
  const kinds = dipseaKinds(server),
    mirrors = dipseaMirrors(town);
  const sam = { id: 'sam', ...course.main.at(course.start, 2), speed: 0, foot: true };
  const messages: string[] = [];
  const said = t.game.message.bind(t.game);
  t.game.message = (words, seconds) => {
    messages.push(words);
    said(words, seconds);
  };
  let connected = true;
  const step = (seconds: number, every?: () => void) => {
    for (let s = 0; s < seconds; s += dt) {
      const w = t.game.walker;
      server.step(dt, connected ? [{ id: 'you', x: w.x, z: w.z, speed: w.speed, foot: t.game.mode === 'foot' }, sam] : [sam]);
      if (connected) for (const [i, k] of kinds.entries()) mirrors[i].mirror(k.pack((p) => Math.hypot(p.x - w.x, p.z - w.z) < k.range) as EntityNet[], { dt, time: 0, clock: 0, boom() {} });
      t.game.step(dt, new Set());
      t.dipsea.step(dt, t.game);
      every?.();
    }
  };
  return { ...t, server, town, sam, messages, days, step, connect: (on: boolean) => void (connected = t.now.shared = on) };
}

describe('racing together (specs/60-dipsea.md#together)', () => {
  it('puts you on the line once the server has you, counts down to your own group, and goes', () => {
    const t = townsfolk();
    t.step(0.2);
    t.game.placeWalker(t.dipsea.beside()!);
    expect(t.dipsea.start('nora', t.game)).toBe(true);
    t.step(0.1);
    expect(t.dipsea.phase).toBe('countdown');
    expect(t.changes).toEqual(['nora']);
    expect(t.days).toEqual([true]);
    expect(t.dipsea.view()!.wait).toBeGreaterThan(togetherRules.call - 1);
    expect(t.dipsea.hour()).toBeNull();
    expect(t.dipsea.canRetry()).toBe(false);
    const at = course.main.nearest(t.game.walker.x, t.game.walker.z, 0, 100);
    expect(Math.abs(at.s - course.start)).toBeLessThan(2);
    // Sam's a minute's head start ahead: everyone's in, so 6 s, and then yours.
    t.server.heard('sam', { k: 'dipsea', do: 'enter', as: 'winnie', lost: 0 });
    t.step(0.2);
    expect(t.dipsea.lineup()!.by('winnie')).toEqual(['Sam']);
    expect(t.dipsea.lineup()!.by('nora')).toEqual(['You']);
    expect(t.dipsea.objective()!.note).toMatch(/Sam goes \d+ s before you/);
    const wait = t.dipsea.view()!.wait!;
    expect(wait).toBeGreaterThan(togetherRules.soon);
    t.step(wait - 0.5);
    expect(t.dipsea.phase).toBe('countdown');
    expect(t.messages.slice(-2)).toEqual(['2', '1']);
    t.step(0.8);
    expect(t.dipsea.phase).toBe('run');
    expect(t.messages.at(-1)).toMatch(/^Go!/);
    expect(t.dipsea.view()!.of).toBe(152);
  });

  it('tells you a race is called, and has you look on until it’s over', () => {
    const t = townsfolk();
    t.step(0.2);
    t.server.heard('sam', { k: 'dipsea', do: 'enter', as: 'cole', lost: 0 });
    t.step(0.2);
    expect(t.messages.join()).toMatch(/Sam called the Dipsea/);
    expect(t.dipsea.race).not.toBeNull();
    expect(t.dipsea.phase).toBe('off');
    expect(t.dipsea.fans.length).toBeGreaterThan(50);
    expect([t.dipsea.view(), t.dipsea.objective(), t.dipsea.running(t.game)]).toEqual([null, null, null]);
    t.server.heard('sam', { k: 'dipsea', do: 'quit' });
    t.step(0.2);
    expect(t.dipsea.race).toBeNull();
    expect(t.dipsea.fans).toEqual([]);
    expect(t.days).toEqual([true, false]);
  });

  it('gives you back yourself when you quit, with the race going on for the others', () => {
    const t = townsfolk();
    t.server.heard('sam', { k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    t.step(0.1);
    t.dipsea.start('nora', t.game);
    t.step(togetherRules.soon + 2);
    expect(t.dipsea.phase).toBe('run');
    t.dipsea.quit(t.game);
    t.step(0.5);
    expect(t.dipsea.phase).toBe('off');
    expect(t.game.footRace).toBeNull();
    expect(t.changes).toEqual(['nora', 'you']);
    expect([...t.server.race!.entrants.keys()]).toEqual(['sam']);
    expect(t.dipsea.race).not.toBeNull();
    expect(t.ended).toEqual([]);
  });

  it('keeps your place through a lost connection, but not for long', () => {
    const t = townsfolk();
    t.step(0.1);
    t.dipsea.start('nora', t.game);
    t.server.heard('sam', { k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    t.step(togetherRules.soon + 2);
    t.connect(false);
    // You can run on meanwhile.
    const from = t.dipsea.race!.you.s,
      time = t.dipsea.race!.time;
    let s = from;
    t.step(5, () => {
      const way = course.main.way(s);
      t.game.placeWalker({ ...course.main.at((s += 12 * dt), 0), yaw: Math.atan2(-way.dx, -way.dz) });
    });
    expect(t.dipsea.phase).toBe('run');
    expect(t.dipsea.race!.you.s).toBeGreaterThan(from + 50);
    expect(t.dipsea.race!.time).toBeCloseTo(time + 5, 0);
    t.connect(true);
    t.step(1);
    expect(t.dipsea.phase).toBe('run');
    expect((t.dipsea.race as { joined?: boolean }).joined).toBe(true);
    t.connect(false);
    t.step(dayRules.adrift + 0.5);
    expect(t.dipsea.phase).toBe('off');
    expect(t.dipsea.race).toBeNull();
    expect(t.days).toEqual([true, false]);
  });

  it('home, the card has your place among everybody and the others’ as they come in; June starts no other till they’re done', () => {
    const t = townsfolk();
    t.step(0.1);
    t.dipsea.start('nora', t.game);
    t.server.heard('sam', { k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    t.step(togetherRules.soon + 2);
    // Both nearly there, you first.
    const put = (id: string, s: number) => {
      const p = course.main.at(s, 0);
      t.server.race!.entrants.get(id)!.racer.s = s;
      return p;
    };
    Object.assign(t.sam, put('sam', course.length - 300));
    t.game.placeWalker({ ...put('you', course.length - 4), yaw: 0 });
    t.dipsea.race!.you.s = course.length - 4;
    t.step(0.3);
    t.game.placeWalker({ ...course.main.at(course.length, 0), yaw: 0 });
    t.step(1);
    expect(t.dipsea.phase).toBe('over');
    expect(t.dipsea.card()!.total).toMatch(/^1st of 152/);
    expect(t.dipsea.card()!.rows.at(-1)).toEqual(['Sam', 'Still running']);
    expect(t.dipsea.card()).toBe(t.dipsea.card());
    expect(t.dipsea.card()!.compare).not.toMatch(/Delete/);
    expect(t.dipsea.trophy).toBe('you');
    expect(t.town.kitOf('you')!.won).toBe(true);
    expect(t.dipsea.bests.nora).toMatchObject({ place: 1, wins: 1 });
    Object.assign(t.sam, course.main.at(course.length, 0));
    t.step(1);
    expect(t.dipsea.card()!.rows.at(-1)![1]).toMatch(/^\d+(st|nd|rd|th)$/);
    // You're yourself again once the card's away, and the next race waits for this one to be over.
    t.step(dayRules.over);
    expect(t.dipsea.phase).toBe('off');
    expect(t.town.kitOf('you')).toBeNull();
    t.step(togetherRules.after);
    expect(t.dipsea.race).toBeNull();
  });
});
