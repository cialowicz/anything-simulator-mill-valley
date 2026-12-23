import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { namesKeys, touchSpeech } from '../../src/controls/touch-layout';
import { Activities, activityRules, loadActivityProgress, type ActivityHost, type TailRunner } from '../../src/gameplay/activities';
import { activityMap } from '../../src/gameplay/activity-map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { findRoute } from '../../src/gameplay/navigation';
import { Guest, isEarned, jobRewards, quoted, regularAt, regularRules, regulars, rewardStatus, smallTalk, spoken, storyRides, tailRules, type RegularJob } from '../../src/gameplay/regulars';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { RouteBot } from './route-bot';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const map = activityMap(world, millValleyLayout(world));
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const jobs: RegularJob[] = ['taxi', 'pizza'];

class Memory {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
}

class Host implements ActivityHost {
  mode = 'car';
  time = 0;
  helpless = false;
  car: unknown = {};
  plane: unknown = undefined;
  seats = 3;
  honks = 0;
  active = { x: 0, z: 0, yaw: 0, speed: 0 };
  messages: string[] = [];
  home: string[] = [];
  message(text: string) { this.messages.push(text); }
  placeVehicle() { return true; }
  bringHome(id: string) { this.home.push(id); }
  at(p: { x: number; z: number }, speed = 0) { this.active = { ...this.active, x: p.x, z: p.z, speed }; }
  said(what: RegExp) { return this.messages.some((m) => what.test(m)); }
}

/** A car to follow that does as it's told. */
class Tail implements TailRunner {
  road = true;
  now = { gap: 50, parked: false, lost: false, share: 1 };
  stopped = 0;
  start() { return this.road; }
  at() { return { x: 500, z: 500 }; }
  stop() { this.stopped++; }
  tidy() {}
  step() { return this.now; }
}

const giver = { taxi: 'lou', pizza: 'gio' } as const;

/** A shift with `had` rides with regulars behind you, taken up to its second run: the first regular's. */
function shift(job: RegularJob, had: number, o: { stars?: number } = {}) {
  const storage = new Memory();
  const host = new Host();
  const tail = new Tail();
  const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
  a.tail = tail;
  a.progress.regulars = { taxi: 0, pizza: 0, [job]: had };
  if (o.stars) (job === 'taxi' ? a.progress.taxi : a.progress.pizzas).stars = o.stars;
  host.at({ x: map[giver[job]].x + 1, z: map[giver[job]].z });
  a.finishTalk(giver[job], host, true);
  const run = (seconds: number, dt = 0.1) => {
    for (let t = 0; t < seconds; t += dt) {
      host.time += dt;
      a.step(dt, host);
    }
  };
  const goal = () => a.objective(host)!;
  /** Stopped at the goal. */
  const arrive = () => { host.at(goal().target!); run(0.2); };
  arrive();
  if (job === 'taxi') arrive();
  host.messages.length = 0;
  return { a, host, tail, storage, run, goal, arrive };
}
const who = (job: RegularJob, id: string) => regulars[job].findIndex((r) => r.id === id);

describe('the regulars', () => {
  it('each have a name, a look, an odd request and a story in three parts', () => {
    const all = jobs.flatMap((j) => regulars[j]);
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    expect(new Set(all.map((r) => r.name)).size).toBe(all.length);
    for (const job of jobs) {
      for (const r of regulars[job]) {
        expect(r.job).toBe(job);
        expect(r.story.length).toBe(3);
        expect(r.ask === 'gentle').toBe(!!r.cargo);
        for (const ride of [...r.story, r.usual]) {
          // A fare says where to, unless they want a car followed; a stop on the way is named.
          expect(ride.hello.includes('{place}'), ride.hello).toBe(job === 'taxi' && r.ask !== 'follow');
          expect(ride.hello.includes('{stop}'), ride.hello).toBe(r.ask === 'via');
          expect(!!ride.way).toBe(job === 'taxi');
        }
      }
      expect(storyRides(job)).toBe(regulars[job].length * 3);
    }
  });

  it('say things short enough to read, that make sense on a touch screen', () => {
    const lines = [...smallTalk, ...jobRewards.map((r) => r.news)];
    for (const r of jobs.flatMap((j) => regulars[j])) for (const ride of [...r.story, r.usual]) lines.push(...[ride.hello, ride.way ?? '', ride.bye].map((t) => quoted(r.name, spoken(t, 'Depot Cafe', 'the library'))));
    for (const line of lines) {
      expect(line).not.toMatch(/[{}]/);
      expect(line.length, line).toBeLessThanOrEqual(165);
      expect(namesKeys(touchSpeech(line)), line).toBe(false);
    }
  });

  it('take turns, and keep coming once their stories are told', () => {
    const n = regulars.taxi.length;
    expect(regularAt('taxi', 0).who).toBe(regulars.taxi[0]);
    expect(regularAt('taxi', n).ride).toBe(regulars.taxi[0].story[1]);
    expect(regularAt('taxi', n * 3 - 1)).toMatchObject({ who: regulars.taxi[n - 1], ride: regulars.taxi[n - 1].story[2], story: true });
    expect(regularAt('taxi', n * 3 + 1)).toMatchObject({ who: regulars.taxi[1], ride: regulars.taxi[1].usual, story: false });
  });
});

describe('a shift with regulars', () => {
  it.each(jobs)('has them on its second, third and fifth %s run', (job) => {
    const { a, goal, arrive, host, run } = shift(job, who(job, job === 'taxi' ? 'quill' : 'treehouse'));
    // Follow gives up its turn here: no road for it.
    (a.tail as Tail).road = false;
    const names = regulars[job].map((r) => r.name);
    const seen: boolean[] = [];
    for (let i = 1; i < activityRules.taxi.shift; i++) {
      seen.push(names.some((n) => goal().text.includes(n)));
      const before = a.progress[job === 'taxi' ? 'taxi' : 'pizzas'].stars;
      for (let k = 0; k < 6 && a.running && a.progress[job === 'taxi' ? 'taxi' : 'pizzas'].stars === before; k++) {
        arrive();
        host.honks += 2;
        run(0.2);
      }
    }
    expect(seen).toEqual([true, true, false, true]);
    expect(a.running).toBeNull();
  });

  it("asks Lou's driver not to spill the cake: gently driven it earns a tip, and the story moves on", () => {
    const { a, host, goal, arrive, run, storage } = shift('taxi', 0);
    expect(goal().text).toMatch(/^Pick up Mrs\. Abernathy · .* · 2 \/ 5/);
    arrive();
    expect(host.said(/^Mrs\. Abernathy: “To .*birthday cake/)).toBe(true);
    expect(goal().text).toMatch(/cake 100%/);
    expect(a.passengers(host).map((p) => p.name)).toEqual(['Mrs. Abernathy']);
    // Up to 15 m/s and back down at 4 m/s²: not a crumb.
    for (let v = 0; v < 15; v += 0.4) { host.active.speed = v; run(0.1); }
    for (let v = 15; v > 0; v -= 0.4) { host.active.speed = v; run(0.1); }
    expect(goal().text).toMatch(/cake 100%/);
    run(10);
    expect(host.said(/I have never forgotten a cake/)).toBe(true);
    const before = a.progress.taxi.stars;
    arrive();
    expect(host.said(/She cried!.*3 stars \+ 2 tip/)).toBe(true);
    expect(a.progress.taxi.stars).toBe(before + 5);
    expect(loadActivityProgress(storage).regulars).toEqual({ taxi: 1, pizza: 0 });
  });

  it('spills the cake in a crash: no tip, but the ride still counts', () => {
    const { a, host, goal, arrive, run } = shift('taxi', 0);
    arrive();
    // Into a wall, twice.
    for (const speed of [30, 0, 30, 0]) {
      host.active.speed = speed;
      run(1, 1 / 60);
    }
    expect(Number(/cake (\d+)%/.exec(goal().text)![1])).toBeLessThan(60);
    expect(host.said(/Oh! The cake!/)).toBe(true);
    arrive();
    expect(host.said(/tip/)).toBe(false);
    expect(a.progress.regulars!.taxi).toBe(1);
  });

  it('follows that car: keep your distance till it parks, then stop near by', () => {
    const { a, host, tail, goal, arrive, run } = shift('taxi', who('taxi', 'dex'));
    arrive();
    expect(host.said(/^Dex: “Follow that car!/)).toBe(true);
    expect(goal().text).toMatch(/^Follow that car/);
    expect(goal().target).toMatchObject(tail.at());
    tail.now = { ...tail.now, gap: 4 };
    run(0.2);
    expect(goal().text).toMatch(/too close/);
    tail.now = { ...tail.now, gap: 200 };
    run(0.2);
    expect(goal().text).toMatch(/catch up/);
    // No clock on it, however long it takes.
    run(600);
    expect(a.running).not.toBeNull();
    tail.now = { gap: 20, parked: true, lost: false, share: 0.9 };
    host.active.speed = 5;
    run(0.2);
    expect(goal().text).toMatch(/^Stop by the car/);
    host.active.speed = 0;
    run(0.2);
    expect(host.said(/gnome on a doorstep.*3 stars \+ 2 tip/)).toBe(true);
    expect(tail.stopped).toBeGreaterThan(0);
    expect(a.progress.regulars!.taxi).toBe(who('taxi', 'dex') + 1);
  });

  it('loses that car: one star, and the same part of the story next time', () => {
    const { a, host, tail, arrive, run } = shift('taxi', who('taxi', 'dex'));
    arrive();
    const before = a.progress.taxi.stars;
    tail.now = { gap: 400, parked: false, lost: true, share: 0.9 };
    run(0.2);
    expect(a.progress.taxi.stars).toBe(before + 1);
    expect(host.said(/lost/i)).toBe(true);
    expect(a.progress.regulars!.taxi).toBe(who('taxi', 'dex'));
  });

  it('takes an ordinary ride with no road for the car, and stops the car when you quit', () => {
    const none = shift('taxi', who('taxi', 'dex'));
    none.tail.road = false;
    none.arrive();
    expect(none.goal().text).toMatch(/^Drive Dex to /);
    none.arrive();
    expect(none.a.progress.regulars!.taxi).toBe(who('taxi', 'dex'));
    const quit = shift('taxi', who('taxi', 'dex'));
    quit.arrive();
    const before = quit.tail.stopped;
    quit.a.quit(quit.host);
    expect(quit.tail.stopped).toBe(before + 1);
  });

  it('makes a stop on the way, with the time for the second leg added', () => {
    const { a, host, goal, arrive } = shift('taxi', who('taxi', 'quill'));
    arrive();
    expect(goal().text).toMatch(/^Stop at .* for Professor Quill/);
    const stop = goal().target!;
    const r = () => a.running as Extract<NonNullable<Activities['running']>, { kind: 'fare' }>;
    const left = r().left;
    arrive();
    expect(host.said(/my other hat/)).toBe(true);
    expect(r().left).toBeGreaterThan(left);
    expect(goal().text).toMatch(/^Drive Professor Quill to /);
    expect(dist(goal().target!, stop)).toBeGreaterThan(100);
    arrive();
    expect(host.said(/3 stars \+ 2 tip/)).toBe(true);
  });

  it('gives Zip a shorter clock', () => {
    const { a, goal, arrive } = shift('taxi', who('taxi', 'zip'));
    arrive();
    const r = a.running as Extract<NonNullable<Activities['running']>, { kind: 'fare' }>;
    const usual = (dist(r.pick, r.drop) * 1.3) / activityRules.taxi.speed + activityRules.taxi.extra;
    expect(r.limit).toBeLessThan(usual * 0.75 + 11);
    expect(goal().text).toMatch(/hurry!/);
  });

  it('wants the password at the treehouse: two honks, or a knock on foot', () => {
    const { a, host, goal, arrive, run } = shift('pizza', who('pizza', 'treehouse'));
    expect(goal().text).toMatch(/^Deliver to The Treehouse Club/);
    host.honks = 5;
    arrive();
    expect(a.progress.pizzas.delivered).toBe(1);
    expect(goal().text).toMatch(/sound the horn twice/);
    host.honks++;
    run(0.2);
    expect(a.progress.pizzas.delivered).toBe(1);
    host.honks++;
    run(0.2);
    expect(a.progress.pizzas.delivered).toBe(2);
    expect(host.said(/You may pass!.*3 stars \+ 2 tip/)).toBe(true);
    const walk = shift('pizza', who('pizza', 'treehouse'));
    walk.host.mode = 'foot';
    walk.arrive();
    expect(walk.a.progress.pizzas.delivered).toBe(2);
  });

  it("wakes Mr. Pell's baby with speed or the horn near the house, and nowhere else", () => {
    const { a, host, goal, arrive, run } = shift('pizza', who('pizza', 'pell'));
    const house = goal().target!;
    host.at({ x: house.x + 200, z: house.z }, 25);
    host.honks++;
    run(0.2);
    host.at({ x: house.x + 40, z: house.z }, 6);
    run(0.2);
    expect(goal().text).toMatch(/slow and quiet/);
    arrive();
    expect(host.said(/\+ 2 tip/)).toBe(true);
    for (const wake of [(h: Host) => (h.active.speed = 12), (h: Host) => h.honks++]) {
      const loud = shift('pizza', who('pizza', 'pell'));
      const at = loud.goal().target!;
      loud.host.at({ x: at.x + 40, z: at.z }, 5);
      loud.run(0.2);
      wake(loud.host);
      loud.run(0.2);
      expect(loud.goal().text).toMatch(/awake/);
      loud.arrive();
      expect(loud.host.said(/tip/)).toBe(false);
      expect(loud.a.progress.regulars!.pizza).toBe(who('pizza', 'pell') + 1);
    }
    expect(a.progress.regulars!.pizza).toBe(who('pizza', 'pell') + 1);
  });

  it('leaves them waving where they got out for a while', () => {
    const { a, arrive, run } = shift('taxi', 0);
    arrive();
    arrive();
    expect(a.seenOff?.who?.id).toBe('abernathy');
    run(regularRules.wave + 1);
    expect(a.seenOff).toBeNull();
  });
});

describe('a cake on real streets', () => {
  const sedan = specs.sedan as CarSpec;
  const town = map.houses.filter((h) => dist(h, map.lou) < 1800);
  /** What's left of it after a drive of the first fares' rides at `lateral` m/s² in the bends. */
  const drives = (lateral: number, most: number) =>
    [3, 90, 200].map((i) => {
      const from = town[i], to = [...map.places].sort((p, q) => Math.abs(dist(p, from) - 1200) - Math.abs(dist(q, from) - 1200))[0];
      const route = findRoute(world, from, to, 'drive')!.points;
      const bot = new RouteBot(world, route, sedan, { lateral, most });
      const guest = new Guest('taxi', 0);
      const host = { mode: 'car', active: { x: 0, z: 0, yaw: 0, speed: 0 } };
      for (let t = 0, n = 0; t < 400; t += 1 / 120, n++) {
        const done = bot.step();
        const p = bot.car.body.position;
        if (n % 2 === 0) {
          host.active = { x: p.x, z: p.z, yaw: bot.car.body.yaw, speed: bot.car.speed };
          guest.step(1 / 60, host, to);
        }
        if (done) break;
      }
      return guest.kept;
    });

  it('survives a careful drive and not a wild one', () => {
    const careful = drives(3.5, 16), wild = drives(9, 45);
    for (const kept of careful) expect(kept).toBeGreaterThanOrEqual(regularRules.gentle.keep);
    for (const kept of wild) expect(kept).toBeLessThan(regularRules.gentle.keep);
  });
});

describe('what stars earn', () => {
  it('a sign, then the big one, for each job, by its stars alone', () => {
    const p = { taxi: { stars: 14 }, pizzas: { stars: 0 } };
    expect(isEarned(p, 'taxi')).toBe(false);
    expect(rewardStatus(p, 'taxi')).toBe('taxi sign at 15 stars');
    p.taxi.stars = 15;
    expect(isEarned(p, 'taxi')).toBe(true);
    expect(isEarned(p, 'checker')).toBe(false);
    expect(rewardStatus(p, 'taxi')).toBe('checker cab at 40 stars');
    p.taxi.stars = 99;
    expect(rewardStatus(p, 'taxi')).toBe('checker cab earned');
    expect(rewardStatus(p, 'pizza')).toBe('pizza sign at 15 stars');
  });

  it('tells you when you earn one, once', () => {
    const { host, arrive, run } = shift('taxi', 0, { stars: 9 });
    arrive();
    arrive();
    run(12);
    expect(host.messages.filter((m) => /earned a taxi sign/.test(m)).length).toBe(1);
  });

  it('brings the pizza scooter back when a shift starts, and parks it by Gio', () => {
    const { host } = shift('pizza', 0);
    expect(host.home).toContain('pizza-scooter');
    expect(dist(map.scooter, map.gio)).toBeGreaterThan(2);
    expect(dist(map.scooter, map.gio)).toBeLessThan(15);
    expect(world.roadAt(map.scooter.x, map.scooter.z)).toBeUndefined();
  });

  it('keeps saved rides with regulars, and drops nonsense', () => {
    const storage = new Memory();
    storage.setItem(activityRules.storageKey, JSON.stringify({ regulars: { taxi: 4, pizza: 2 } }));
    expect(loadActivityProgress(storage).regulars).toEqual({ taxi: 4, pizza: 2 });
    storage.setItem(activityRules.storageKey, JSON.stringify({ regulars: { taxi: -4, pizza: 'x' } }));
    expect(loadActivityProgress(storage).regulars).toBeUndefined();
  });
});

it('the followed car waits farther back than it loses you', () => {
  expect(tailRules.wait).toBeLessThan(tailRules.lose);
  expect(tailRules.keep[1]).toBeGreaterThan(tailRules.clear);
});
