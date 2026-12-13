// Racing the Dipsea together (specs/60-dipsea.md#together): the server's one race, and what each
// player's device makes of it, with the snapshots going between them as they do on the network.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { dipseaRules, headStart, runnerById, traceDipsea, type RunnerId } from '../../src/gameplay/dipsea';
import { DipseaLink, TownDipsea, togetherRules, type SharedRace, type TownRunner } from '../../src/gameplay/dipsea-together';
import { dipseaKinds, dipseaMirrors } from '../../src/net/dipsea-kind';
import { TownFeed, emptySnapshot, parseTownEvent, townNetRules, type EntityNet, type TownEvent, type TownSnapshot } from '../../src/net/town-net';
import { EventBuffer, EventLog } from '../../src/net/objects';
import type { Season } from '../../src/net/town-clock';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const course = traceDipsea(world, (x, z, r) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
})!;
const dt = 1 / 30;

interface Device {
  id: string;
  link: DipseaLink;
  feed: TownFeed;
  mirrors: ReturnType<typeof dipseaMirrors>;
  log: EventLog;
  /** Where they are, and whether they run when they may. */
  at: { x: number; z: number };
  speed: number;
  runs: boolean;
  foot: boolean;
  here: boolean;
  pushing: boolean;
  lane: number;
  /** The server has their pose this late, s. */
  past: { x: number; z: number; speed: number }[];
}

/** A server and some devices, a moment apart as on a home network. */
function town(names: string[], day: Partial<{ season: Season; hour: number; match: boolean }> = {}) {
  const now = { season: 'summer' as Season, hour: 8, match: false, ...day };
  let time = 100,
    n = 0;
  const server = new TownDipsea({ course: () => course, day: () => now, seed: () => 7 });
  const kinds = dipseaKinds(server);
  const events = new EventBuffer(0.5);
  const told: string[] = [];
  const apply = (id: string, e: TownEvent) => {
    // As it comes off the wire.
    const heard = parseTownEvent(JSON.parse(JSON.stringify(e)));
    if (heard?.k === 'dipsea') server.heard(id, heard);
  };
  const devices: Device[] = names.map((id, i) => {
    const link = new DipseaLink({ course: () => course, me: () => id, name: (p) => p, send: (e) => apply(id, e) });
    return { id, link, feed: new TownFeed(), mirrors: dipseaMirrors(link), log: new EventLog(), at: { x: 300 + i * 4, z: 300 }, speed: 0, runs: true, foot: true, here: true, pushing: false, lane: 0.3, past: [] };
  });
  const race = (d: Device) => d.link.race as SharedRace | null;
  const step = () => {
    time += dt;
    n++;
    for (const d of devices) d.past.push({ ...d.at, speed: d.speed });
    const runners: TownRunner[] = devices.filter((d) => d.here).map((d) => ({ id: d.id, ...d.past[Math.max(0, d.past.length - 3)], foot: d.foot }));
    server.step(dt, runners);
    told.push(...server.news.splice(0).map((x) => `${x.id} ${x.did}`));
    for (const k of kinds) for (const e of k.drain?.() ?? []) events.push(e.k, e.i, e.e, time, e);
    if (n % 3 === 0)
      for (const d of devices) {
        if (!d.here) continue;
        const s: TownSnapshot = { ...emptySnapshot(), t: time };
        for (const k of kinds) s[k.name] = k.pack((a) => Math.hypot(a.x - d.at.x, a.z - d.at.z) <= k.range);
        s.ev = events.recent(time);
        d.feed.add(time, JSON.parse(JSON.stringify(s)) as TownSnapshot);
      }
    for (const d of devices) {
      // Drawn a moment after a snapshot's time, so it's blended from nearly all the older one to nearly all the newer.
      const s = d.feed.at(time + 0.0217);
      if (s) for (const k of d.mirrors) k.mirror((s[k.name] ?? []) as EntityNet[], { dt, time, clock: s.t, boom: () => {} });
      d.log.add(d.feed.takeEvents());
      for (const e of d.log.due(time - townNetRules.delay)) d.mirrors.find((k) => k.on.includes(e.k))?.heard?.(e, time);
      const r = race(d);
      if (!r) continue;
      if (r.joined && !d.link.lined) {
        d.link.lined = true;
        const spot = r.spot();
        d.at = { x: spot.x, z: spot.z };
      }
      if (r.joined && r.going && d.runs) {
        // Steers as the scripted runner does alone: round whoever's in the way, calling to them.
        const you = r.you,
          line = r.lineOf(you),
          at = r.along(you);
        const blocker = r.others.filter((o) => o.finished === null && r.sameLine(o, you) && r.gap(you, o) > 0 && r.gap(you, o) < 9 && Math.abs(o.off - you.off) < 0.75).sort((a, b) => r.gap(you, a) - r.gap(you, b))[0];
        if (blocker && r.gap(you, blocker) > 2.6) r.call();
        const room = line.use(at);
        if (blocker) d.lane = blocker.off > -0.1 ? Math.max(-room, blocker.off - 0.95) : Math.min(room, blocker.off + 0.95);
        else d.lane += (0.2 - d.lane) * Math.min(1, dt);
        if (you.legs < 0.12) d.pushing = false;
        else if (you.legs > 0.75) d.pushing = true;
        const steep = line.grade(at) < -dipseaRules.footing.from;
        let v = r.pace(dt, true, d.pushing && !steep, 0, true);
        // Nobody runs through anybody.
        for (const o of r.others) if (!o.runner && o.finished === null && r.sameLine(o, you) && Math.abs(o.off - you.off) < 0.55) if (r.gap(you, o) > 0 && r.gap(you, o) < 0.9) v = Math.min(v, o.v);
        const off = you.off + Math.max(-3 * dt, Math.min(3 * dt, d.lane - you.off));
        d.at = at + v * dt >= line.length ? r.course.main.at(you.s + v * dt, off) : line.at(at + v * dt, off);
        d.speed = v;
      } else d.speed = 0;
      r.step(dt, d.at);
    }
  };
  const run = (seconds: number, every?: () => void) => {
    for (let t = 0; t < seconds; t += dt) {
      step();
      every?.();
    }
  };
  return { now, server, devices, told, step, run, race, apply };
}

/** The race put on to `s` m along for everybody who's running, to save running there. */
function skip(t: ReturnType<typeof town>, s: number) {
  const r = t.server.race!;
  for (const e of r.entrants.values()) {
    const p = course.main.at(s, e.racer.off);
    e.racer.s = s;
    const d = t.devices.find((q) => q.id === e.id)!;
    d.at = p;
    d.past = [];
    t.race(d)!.you.s = s;
  }
}

describe('lining up together', () => {
  it('holds everybody till their own group goes, the first runner of all too, whatever the clock did as it was called', () => {
    for (const picks of [['winnie'], ['cole', 'winnie'], ['nora', 'theo']] as RunnerId[][]) {
      const t = town(['Leo', 'Sam'].slice(0, picks.length));
      t.run(0.5);
      picks.forEach((as, i) => {
        t.devices[i].link.enter(as, 0, null);
        t.run(1);
      });
      const went = new Map<string, number>();
      t.run(togetherRules.call + 1, () => {
        for (const d of t.devices) if (t.race(d)!.going && !went.has(d.id)) went.set(d.id, t.server.race!.until(t.race(d)!.you.minutes));
      });
      expect(went.size, picks.join()).toBeGreaterThan(0);
      for (const [id, left] of went) expect(Math.abs(left), `${id} of ${picks}`).toBeLessThan(0.3);
    }
  });

  it('whoever picks first calls it, everyone hears, and it goes when the time is up', () => {
    const t = town(['Leo', 'Sam', 'Mom']);
    t.run(1);
    expect(t.server.race).toBeNull();
    t.devices[0].link.enter('nora', 0, null);
    t.run(1);
    expect(t.told.join('|')).toMatch(/Leo called the Dipsea as Nora Quinn/);
    for (const d of t.devices) expect(t.race(d), d.id).not.toBeNull();
    expect(t.race(t.devices[0])!.joined).toBe(true);
    expect(t.race(t.devices[1])!.joined).toBe(false);
    // Nobody else comes: 45 s.
    expect(t.race(t.devices[0])!.wait).toBeGreaterThan(togetherRules.call - 3);
    t.run(togetherRules.call - 3);
    expect(t.race(t.devices[0])!.going).toBe(false);
    t.run(3);
    expect(t.race(t.devices[0])!.going).toBe(true);
  });

  it('goes soon once everyone in town is in, each in a place of their own', () => {
    const t = town(['Leo', 'Sam']);
    t.run(0.5);
    t.devices[0].link.enter('gus', 0, null);
    t.run(3);
    t.devices[1].link.enter('gus', 0, 12);
    t.run(0.5);
    const [a, b] = t.devices.map((d) => t.race(d)!);
    expect(a.wait).toBeLessThan(togetherRules.soon);
    expect(Math.hypot(a.spot().x - b.spot().x, a.spot().z - b.spot().z)).toBeGreaterThan(0.7);
    // Each sees who the other is, and their black shirt.
    expect(a.friends.map((f) => [f.player, f.runner!.id])).toEqual([['Sam', 'gus']]);
    expect(a.shirtOf('Sam')).toBe(12);
    expect(b.shirtOf('Leo')).toBeNull();
    t.run(togetherRules.soon);
    expect([a.going, b.going]).toEqual([true, true]);
  });

  it('only in the morning, in summer, and not during a match', () => {
    for (const day of [{ hour: 5.9 }, { hour: 11 }, { season: 'autumn' as const }, { season: 'winter' as const }, { match: true }]) {
      const t = town(['Leo'], day);
      t.devices[0].link.enter('nora', 0, null);
      t.run(1);
      expect(t.server.race, JSON.stringify(day)).toBeNull();
    }
    // Called in time, it's still joined after 11.
    const t = town(['Leo', 'Sam'], { hour: 10.99 });
    t.devices[0].link.enter('nora', 0, null);
    t.run(1);
    t.now.hour = 11.05;
    t.devices[1].link.enter('lena', 0, null);
    t.run(1);
    expect(t.server.race!.entrants.size).toBe(2);
  });

  it('lets latecomers in until their runner has gone', () => {
    const t = town(['Leo', 'Sam', 'Mom']);
    t.devices[0].link.enter('gus', 0, null);
    t.run(togetherRules.call + 5);
    expect(t.race(t.devices[1])!.gone('winnie')).toBe(true);
    expect(t.race(t.devices[1])!.gone('gus')).toBe(true);
    expect(t.race(t.devices[1])!.gone('cole')).toBe(false);
    t.devices[1].link.enter('winnie', 0, null);
    t.devices[2].link.enter('cole', 0, null);
    t.run(1);
    expect([...t.server.race!.entrants.keys()]).toEqual(['Leo', 'Mom']);
    expect(t.race(t.devices[2])!.wait).toBeGreaterThan(60);
  });
});

describe('each on their own time', () => {
  const minute = dipseaRules.minute;
  it('goes by the runner’s minutes, less those lost for winning, the same on the server and the device', () => {
    const t = town(['Leo', 'Sam', 'Mom']);
    const picks: [RunnerId, number][] = [['winnie', 0], ['nora', 2], ['lena', 0]];
    t.run(0.5);
    picks.forEach(([id, lost], i) => t.devices[i].link.enter(id, lost, null));
    const left = new Map<string, { server?: number; device?: number }>(t.devices.map((d) => [d.id, {}]));
    let time = 0;
    t.run(140, () => {
      time += dt;
      for (const d of t.devices) {
        const at = left.get(d.id)!;
        if (at.server === undefined && t.server.race?.entrants.get(d.id)?.racer.waiting === false) at.server = time;
        if (at.device === undefined && t.race(d)?.going) at.device = time;
      }
    });
    const first = left.get('Leo')!.server!;
    expect(first).toBeLessThan(togetherRules.soon + 1);
    picks.forEach(([id, lost], i) => {
      const r = runnerById.get(id)!,
        due = (25 - (headStart(r.sex, r.age) - lost)) * minute;
      const at = left.get(t.devices[i].id)!;
      expect(at.server! - first, id).toBeCloseTo(due, 0);
      expect(Math.abs(at.device! - at.server!), id).toBeLessThan(0.3);
    });
  });
});

describe('one race on every device', () => {
  const t = town(['Leo', 'Sam', 'Watcher']);
  t.devices[0].link.enter('winnie', 0, null);
  t.run(0.5);
  t.devices[1].link.enter('gus', 1, null);
  t.run(togetherRules.call);
  let samples = 0,
    off = 0,
    through = 0;
  const company = new Map<string, number>(),
    ran = new Map<string, number>();
  const called: string[] = [];
  t.run(300, () => {
    const server = t.server.race!;
    for (const d of t.devices) {
      const r = t.race(d)!;
      if (r.joined && r.going) {
        ran.set(d.id, (ran.get(d.id) ?? 0) + 1);
        if (server.field.some((o) => o.finished === null && !o.waiting && Math.abs(o.s - r.you.s) < 45)) company.set(d.id, (company.get(d.id) ?? 0) + 1);
        for (const e of r.events.splice(0)) if (e.kind === 'yield' || e.kind === 'theirCall') called.push(`${d.id} ${e.kind}`);
        const e = server.entrants.get(d.id)!.racer;
        for (const o of server.field) if (o.finished === null && !o.waiting && server.sameLine(o, e) && Math.hypot((o.s - e.s) / 1.4, o.off - e.off) < 0.25) through++;
      }
      for (const o of r.field) {
        if (!o.near || o.waiting) continue;
        const real = server.field.find((q) => q.bib === o.bib)!;
        samples++;
        if (Math.abs(real.s - o.s) > 1 || Math.abs(real.off - o.off) > 1) off++;
        expect(o.name).toBe(real.name);
        expect(o.age).toBe(real.age);
      }
    }
  });

  it('has the same runners in the same places as the server', () => {
    expect(samples).toBeGreaterThan(5000);
    expect(off / samples).toBeLessThan(0.01);
    // A watcher has them too, where they are.
    const w = t.race(t.devices[2])!;
    expect(w.joined).toBe(false);
  });

  it('gives each player company, who step aside for them and aren’t run through', () => {
    for (const id of ['Leo', 'Sam']) expect(company.get(id)! / ran.get(id)!, id).toBeGreaterThan(0.8);
    for (const id of ['Leo', 'Sam']) expect(called.filter((c) => c === `${id} yield`).length, id).toBeGreaterThan(0);
    expect(through / (ran.get('Leo')! + ran.get('Sam')!)).toBeLessThan(0.03);
    const rivals = t.server.race!.field.filter((r) => r.rival);
    for (const e of t.server.race!.entrants.values()) expect(rivals.filter((r) => r.rival === e.racer)).toHaveLength(dipseaRules.packs.rivals);
  });

  it('knows how far off a friend is, and hears their call', () => {
    const [leo, sam] = t.devices.map((d) => t.race(d)!);
    const near = leo.nearFriends();
    expect((near.ahead ?? near.behind)!.racer.player).toBe('Sam');
    const real = t.server.race!.entrants.get('Sam')!.racer.s - t.server.race!.entrants.get('Leo')!.racer.s;
    expect(near.ahead ? near.ahead.gap : -near.behind!.gap).toBeCloseTo(real, -1);
    // Sam stands just behind Leo, and calls.
    skip(t, 600);
    const s = t.race(t.devices[0])!.you.s;
    t.devices[0].runs = t.devices[1].runs = false;
    t.devices[0].at = course.main.at(s + 5, 0);
    t.devices[1].at = course.main.at(s, 0);
    t.run(1.5);
    leo.events.length = 0;
    // Whoever's nearest is called to; clear the field off this bit of the course first.
    for (const r of t.server.race!.field) if (Math.abs(r.s - s) < 30) r.s = s + 400;
    t.run(1.2);
    expect(sam.inTheWay()?.player).toBe('Leo');
    sam.call();
    t.run(0.6);
    const heard = leo.events.find((e) => e.kind === 'theirCall');
    expect(heard && 'racer' in heard && heard.racer.player).toBe('Sam');
  });
});

describe('places', () => {
  it('are the server’s, and nobody shares one', () => {
    const t = town(['Leo', 'Sam']);
    t.run(0.5);
    t.devices[0].link.enter('nora', 0, null);
    t.devices[1].link.enter('nora', 0, null);
    t.run(togetherRules.soon + 1);
    skip(t, course.length - 30);
    t.run(8);
    const results = t.devices.map((d) => t.race(d)!.result!);
    expect(results.map((r) => r?.place).sort()).toEqual([1, 2]);
    t.devices.forEach((d, i) => expect(t.server.race!.entrants.get(d.id)!.racer.finished !== null && results[i].place).toBe(t.server.race!.entrants.get(d.id)!.place));
    const first = t.devices[results[0].place === 1 ? 0 : 1].id;
    expect(t.told.some((x) => x === `${first} won the Dipsea as Nora Quinn`)).toBe(true);
    expect(t.race(t.devices[0])!.champion).toBe(first);
    // The others' places are on the card.
    expect(t.race(t.devices[0])!.friends[0].finished).not.toBeNull();
    expect(t.race(t.devices[0])!.placeHome('Sam')).toBe(results[1].place);
    // Half a minute on it's over, for everyone.
    t.run(togetherRules.after + 2);
    expect(t.server.race).toBeNull();
    for (const d of t.devices) expect(t.race(d)).toBeNull();
  }, 60_000);
});

describe('dropping out', () => {
  it('finds you again after a lost connection, wherever on the course you’ve run to meanwhile', () => {
    const t = town(['Leo', 'Sam']);
    for (const d of t.devices) d.link.enter('winnie', 0, null);
    t.run(togetherRules.soon + 2);
    // At a few places along it, down the stairs and the switchbacks too.
    for (const s of [700, 2500, 4300, 6100, 8400, 10200]) {
      skip(t, s);
      t.run(1);
      const leo = t.devices[0];
      leo.here = false;
      t.run(12);
      leo.here = true;
      t.run(3);
      const server = t.server.race!.entrants.get('Leo');
      expect(server, String(s)).toBeDefined();
      expect(t.race(leo)!.you.s, String(s)).toBeGreaterThan(s + 60);
      expect(Math.abs(server!.racer.s - t.race(leo)!.you.s), String(s)).toBeLessThan(6);
    }
  });

  const going = () => {
    const t = town(['Leo', 'Sam']);
    t.run(0.5);
    t.devices[0].link.enter('gus', 0, null);
    t.devices[1].link.enter('gus', 0, null);
    t.run(togetherRules.soon + 3);
    return t;
  };

  it('one quitting leaves the other racing, and the last one ends it', () => {
    const t = going();
    t.devices[0].link.quit();
    expect(t.race(t.devices[0])!.joined).toBe(false);
    t.run(1.5);
    expect([...t.server.race!.entrants.keys()]).toEqual(['Sam']);
    expect(t.server.race!.field.some((r) => r.rival?.player === 'Leo')).toBe(false);
    expect(t.race(t.devices[0])!.joined).toBe(false);
    expect(t.race(t.devices[1])!.friends).toEqual([]);
    expect(t.race(t.devices[1])!.going).toBe(true);
    t.devices[1].link.quit();
    t.run(2);
    expect(t.server.race).toBeNull();
    expect(t.race(t.devices[1])).toBeNull();
  });

  it('standing still too long, gone too long or in a vehicle is out; a moment away isn’t', () => {
    const t = going();
    t.devices[1].here = false;
    t.run(togetherRules.gone - 3);
    expect(t.server.race!.entrants.has('Sam')).toBe(true);
    t.devices[1].here = true;
    t.run(1);
    t.devices[1].here = false;
    t.run(togetherRules.gone + 1);
    expect(t.server.race!.entrants.has('Sam')).toBe(false);
    t.devices[0].runs = false;
    t.run(togetherRules.idle.for - 10);
    expect(t.server.race!.entrants.has('Leo')).toBe(true);
    t.run(12);
    expect(t.server.race).toBeNull();
    const u = going();
    u.devices[0].foot = false;
    u.run(3);
    expect([...u.server.race!.entrants.keys()]).toEqual(['Sam']);
  }, 60_000);

  it('ends for everybody when a match starts or summer’s over', () => {
    for (const change of [{ match: true }, { season: 'winter' as const }]) {
      const t = going();
      Object.assign(t.now, change);
      t.run(2);
      expect(t.server.race).toBeNull();
      expect(t.race(t.devices[0])).toBeNull();
    }
  });
});

describe('on the wire', () => {
  it('takes only known runners, whole minutes lost and real shirts', () => {
    expect(parseTownEvent({ k: 'dipsea', do: 'enter', as: 'nora', lost: 2, shirt: 7, more: 1 })).toEqual({ k: 'dipsea', do: 'enter', as: 'nora', lost: 2, shirt: 7 });
    expect(parseTownEvent({ k: 'dipsea', do: 'enter', as: 'nora', lost: 0 })).toEqual({ k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    for (const bad of [{ as: 'nobody', lost: 0 }, { as: 'nora', lost: 4 }, { as: 'nora', lost: 0.5 }, { as: 'nora', lost: 0, shirt: 36 }, { as: 'nora', lost: 0, shirt: 0 }, { as: 'nora' }]) expect(parseTownEvent({ k: 'dipsea', do: 'enter', ...bad }), JSON.stringify(bad)).toBeNull();
    expect(parseTownEvent({ k: 'dipsea', do: 'quit' })).toEqual({ k: 'dipsea', do: 'quit' });
    expect(parseTownEvent({ k: 'dipsea', do: 'call', to: 88, late: true })).toEqual({ k: 'dipsea', do: 'call', to: 88, late: true });
    expect(parseTownEvent({ k: 'dipsea', do: 'heels', to: 3 })).toEqual({ k: 'dipsea', do: 'heels', to: 3 });
    for (const bad of [{ do: 'call', to: -40, late: true }, { do: 'call', to: 2 }, { do: 'fly' }, { do: 'heels', to: 1.5 }]) expect(parseTownEvent({ k: 'dipsea', ...bad })).toBeNull();
  });
});
