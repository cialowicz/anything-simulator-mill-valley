// One-off events in the shared town (docs/object-model-design.md): what the server's things do
// once — a hurt cry, a dog's yelp — goes out with the snapshots and plays once on every device.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Kind, type MapJson } from '../../src/world/map';
import { TownHost } from '../../src/net/town-host';
import { TownFeed, townNetRules } from '../../src/net/town-net';
import { SharedTown } from '../../src/net/shared-town';
import { serverMonster } from '../../src/net/town-kinds';
import { hash01 } from '../../src/net/objects';
import { horseHerd, townSystems } from '../../src/gameplay/town-setup';
import type { LobbyClient } from '../../src/net/client';
import type { FootPose } from '../../src/net/presence';
import { V3 } from '../../src/physics/math';
import { testGame } from './helpers';
import { readTerrain } from './map-files';

// Each test builds the server's town on the real map, some of them more than once.
vi.setConfig({ testTimeout: 120_000 });

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const foot = (x: number, z: number, y = 0): FootPose => ({ k: 'foot', x, y, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The server's town with Sam on a street, and a device mirroring it: its feed and the server clock it reads. */
function town(me = 'leo') {
  const h = TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
  const at = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
  const sam = foot(at.x, at.z, h.world.ground(at.x, at.z, 500).y);
  let now = 0;
  const run = (seconds: number, pose = sam) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      now += 1 / 30;
      h.pose('sam', pose, now);
      h.step(1 / 30, now);
    }
  };
  run(20);
  const device = townSystems(h.world, { cars: 50, people: 80, benches: [], night: () => false });
  const feed = new TownFeed();
  const clock = { now: 0 };
  const client = { id: me, town: feed, serverNow: () => clock.now, townEvent: () => {} } as unknown as LobbyClient;
  const sim = testGame();
  const shared = new SharedTown(device, () => client, sim);
  /** The device takes in the server's snapshot for Sam now and draws a frame `later` s on. */
  const sync = (later = 0.3) => {
    feed.add(now, h.snapshot('sam')!);
    clock.now = now + later;
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
  };
  return { h, sam, device, shared, sim, sync, run, now: () => now, feed, clock, client };
}

describe("the server's one-off events", () => {
  it('send a hurt cry with the snapshots, played once on the device, from the person who cried', () => {
    const t = town();
    const victim = t.h.systems.traffic.people.find((p) => dist(p, t.sam) < 300 && !p.doll && p.down <= 0 && !p.dog)!;
    t.h.pose('sam', { ...t.sam, x: victim.x + 2, z: victim.z }, t.now());
    t.h.event('sam', { k: 'hit', on: 'person', id: victim.id, dmg: 20, push: [2, 0], at: [victim.x, victim.y + 1, victim.z], melee: false, w: 'pistol' });
    t.run(0.1, { ...t.sam, x: victim.x + 2, z: victim.z });
    const ev = t.h.snapshot('sam')!.ev ?? [];
    expect(ev).toEqual([expect.objectContaining({ k: 'person', i: victim.id, e: 'hurt' })]);
    // Taken in by the device, it plays once, though the next snapshots carry it too.
    t.device.traffic.cries.length = 0;
    t.sync();
    t.run(0.1, { ...t.sam, x: victim.x + 2, z: victim.z });
    t.sync();
    expect(t.device.traffic.cries).toEqual([expect.objectContaining({ who: 'person', what: 'hurt', id: victim.id })]);
    // The same recording at the same pitch on every device: chosen from the event.
    expect(t.device.traffic.cries[0].choice).toBe(hash01(`person:${victim.id}`, ev[0].n));
    // Half a second on, the server stops sending it.
    t.run(0.6, { ...t.sam, x: victim.x + 2, z: victim.z });
    expect((t.h.snapshot('sam')!.ev ?? []).filter((e) => e.i === victim.id)).toHaveLength(0);
  });

  it("don't play twice for a hit this device already showed", () => {
    const t = town();
    t.sync();
    const victim = t.device.traffic.people.find((p) => dist(p, t.sam) < 300 && !p.doll && p.down <= 0)!;
    // This device's own hit: it falls and cries at once, and the server hears of it.
    t.device.traffic.cries.length = 0;
    t.shared.hit({ on: 'person', id: victim.id }, 20, { x: 2, z: 0 }, new V3(victim.x, victim.y + 1, victim.z), false, 'pistol');
    const server = t.h.systems.traffic.people.find((p) => p.id === victim.id)!;
    t.h.pose('sam', { ...t.sam, x: server.x + 2, z: server.z }, t.now());
    t.h.event('sam', { k: 'hit', on: 'person', id: victim.id, dmg: 20, push: [2, 0], at: [server.x, server.y + 1, server.z], melee: false, w: 'pistol' });
    t.run(0.1, { ...t.sam, x: server.x + 2, z: server.z });
    expect((t.h.snapshot('sam')!.ev ?? []).some((e) => e.i === victim.id)).toBe(true);
    t.sync(0.2);
    expect(t.device.traffic.cries.filter((c) => c.id === victim.id)).toHaveLength(0);
  });

  it('go only to players near enough', () => {
    const t = town();
    const victim = t.h.systems.traffic.people.find((p) => dist(p, t.sam) < 300 && !p.doll && p.down <= 0 && !p.dog)!;
    t.h.pose('sam', { ...t.sam, x: victim.x + 2, z: victim.z }, t.now());
    t.h.event('sam', { k: 'hit', on: 'person', id: victim.id, dmg: 20, push: [2, 0], at: [victim.x, victim.y + 1, victim.z], melee: false, w: 'pistol' });
    t.run(0.05, { ...t.sam, x: victim.x + 2, z: victim.z });
    // Sam walks off far away: it isn't sent to them.
    t.h.pose('sam', { ...t.sam, x: victim.x + townNetRules.ranges.cars + 100, z: victim.z }, t.now());
    expect((t.h.snapshot('sam')!.ev ?? []).some((e) => e.i === victim.id)).toBe(false);
  });
});

describe('dogs in the shared town', () => {
  it("hitting a dog here doesn't hold its owner still", () => {
    const t = town();
    t.sync();
    const owner = t.device.traffic.people.find((p) => p.dog && dist(p, t.sam) < 400 && p.dog.down <= 0 && p.speed > 0.8 && !p.bench)!;
    expect(owner).toBeDefined();
    const from = { x: owner.x, z: owner.z };
    t.shared.hit({ on: 'dog', id: owner.id }, 12, { x: 1, z: 0 }, new V3(owner.dog!.x, owner.dog!.y + 0.3, owner.dog!.z), false, 'pistol');
    // The owner walks on at the server; here they keep up rather than freezing where they were.
    t.run(0.4);
    t.sync(0.15);
    const server = t.h.systems.traffic.people.find((p) => p.id === owner.id)!;
    const here = t.device.traffic.people.find((p) => p.id === owner.id)!;
    expect(dist(server, from)).toBeGreaterThan(0.3);
    expect(dist(here, server)).toBeLessThan(0.15);
  });

  it("carries each dog's gait phase and each person's walk cycle, and the device steps by them", () => {
    const t = town();
    t.run(2);
    const owner = t.h.systems.traffic.people.find((p) => p.dog && dist(p, t.sam) < 400)!;
    const person = t.h.snapshot('sam')!.people.find((n) => n.i === owner.id)!;
    const sent = person.d!;
    expect(sent[7]).toBeCloseTo(owner.dog!.gait!, 2);
    // And their own walk cycle.
    expect(person.gt).toBeCloseTo(owner.gait!, 2);
    t.sync(0.15);
    const here = t.device.traffic.people.find((p) => p.id === owner.id)!;
    expect(here.dog!.gait).toBeGreaterThanOrEqual(0);
    expect(here.dog!.gait).toBeLessThan(1);
    expect(here.gait).toBeGreaterThanOrEqual(0);
    expect(here.gait).toBeLessThan(1);
  });
});

describe('bites', () => {
  /** A T. rex bites Sam on the server. */
  const bite = (t: ReturnType<typeof town>) => {
    const players = (t.h as unknown as { town(now: number): { players: { id: string; bitten?(by: string, n: number): void }[] } }).town(t.now()).players;
    players.find((p) => p.id === 'sam')!.bitten!('rex', 30);
  };

  it("show blood where someone was bitten, for everyone else with gore on, and not twice for the bitten", () => {
    const leo = town('leo');
    leo.sim.gore = true;
    bite(leo);
    expect(leo.h.snapshot('sam')!.ev).toEqual(expect.arrayContaining([expect.objectContaining({ k: 'bite', e: 'rex', p: 'sam' })]));
    leo.sim.bites.length = 0;
    leo.sync();
    expect(leo.sim.bites).toEqual([expect.objectContaining({ by: 'rex', x: Math.round(leo.sam.x), z: Math.round(leo.sam.z) })]);
    const sam = town('sam');
    sam.sim.gore = true;
    bite(sam);
    sam.sim.bites.length = 0;
    sam.sync();
    expect(sam.sim.bites).toHaveLength(0);
    const squeamish = town('leo');
    squeamish.sim.gore = false;
    bite(squeamish);
    squeamish.sync();
    expect(squeamish.sim.bites).toHaveLength(0);
  });
});

describe('wildlife and monsters', () => {
  it("send an animal's hurt cry to every device, once, and not twice for the device that hit it", () => {
    const t = town();
    const [deer] = t.h.systems.wildlife.addGroup('deer', t.sam.x + 25, t.sam.z, 1);
    t.run(0.1);
    t.h.event('sam', { k: 'hit', on: 'animal', id: deer.id, dmg: 20, push: [2, 0], at: [deer.x, deer.y + 1, deer.z], melee: false, w: 'pistol' });
    t.run(0.1);
    expect(t.h.snapshot('sam')!.ev).toEqual(expect.arrayContaining([expect.objectContaining({ k: 'animal', i: deer.id, e: 'hurt' })]));
    t.device.wildlife.calls.length = 0;
    t.sync();
    t.run(0.1);
    t.sync();
    // (Its herd's alarm comes through too.)
    expect(t.device.wildlife.calls.filter((c) => c.what === 'hurt')).toEqual([expect.objectContaining({ id: deer.id, species: deer.species })]);
    // This device's own hit cried here already: the server's cry for it isn't played again.
    const own = town();
    const [doe] = own.h.systems.wildlife.addGroup('deer', own.sam.x + 25, own.sam.z, 1);
    own.run(0.1);
    own.sync();
    own.device.wildlife.calls.length = 0;
    own.shared.hit({ on: 'animal', id: doe.id }, 20, { x: 2, z: 0 }, new V3(doe.x, doe.y + 1, doe.z), false, 'pistol');
    own.h.event('sam', { k: 'hit', on: 'animal', id: doe.id, dmg: 20, push: [2, 0], at: [doe.x, doe.y + 1, doe.z], melee: false, w: 'pistol' });
    own.run(0.1);
    own.sync(0.2);
    expect(own.device.wildlife.calls.filter((c) => c.what === 'hurt')).toHaveLength(0);
  });

  it("send a monster's attack to every device, from the monster as drawn there", () => {
    const t = town();
    const [zombie] = t.h.systems.monsters.addGroup('zombie', t.sam.x + 30, t.sam.z, 1);
    t.run(0.1);
    t.sync();
    // It lunges at someone (as its attack makes it).
    t.h.systems.monsters.events.push({ kind: zombie.kind, x: zombie.x, z: zombie.z, id: zombie.id });
    t.run(0.05);
    expect(t.h.snapshot('sam')!.ev).toEqual(expect.arrayContaining([expect.objectContaining({ k: 'monster', i: zombie.id, e: 'attack' })]));
    t.device.monsters.events.length = 0;
    t.sync();
    expect(t.device.monsters.events).toEqual([expect.objectContaining({ kind: zombie.kind })]);
  });

  it('carry their health, so a hit here counts against the real number', () => {
    const t = town();
    const [coyote] = t.h.systems.wildlife.addGroup('coyote', t.sam.x + 25, t.sam.z, 1);
    const [brute] = t.h.systems.monsters.addGroup('brute', t.sam.x + 40, t.sam.z, 1);
    coyote.health = 12;
    brute.health = 30;
    t.run(0.1);
    t.sync();
    expect(t.device.wildlife.animals.find((a) => a.id === coyote.id)!.health).toBe(12);
    expect(t.device.monsters.monsters.find((m) => m.id === serverMonster + brute.id)!.health).toBe(30);
  });

  it('show a brute’s raised fists, a stagger and the slam on every device', () => {
    const t = town();
    const [brute] = t.h.systems.monsters.addGroup('brute', t.sam.x + 1.5, t.sam.z, 1);
    const here = () => t.device.monsters.monsters.find((m) => m.id === serverMonster + brute.id)!;
    t.run(0.3);
    expect(brute.windup).toBeGreaterThan(0);
    t.sync();
    expect(here().windup).toBeGreaterThan(0);
    t.h.systems.monsters.hit(brute, 70, { x: 1, z: 0 }, false, 'rifle');
    t.run(0.1);
    t.sync();
    expect(here().windup).toBe(0);
    expect(here().flinch).toBeGreaterThan(0);
    // Over it, and the next one lands.
    t.device.monsters.slams.length = 0;
    for (let i = 0; i < 40 && !t.device.monsters.slams.length; i++) {
      t.run(0.1);
      t.sync();
    }
    expect(t.device.monsters.slams).toHaveLength(1);
  });
});

describe('sea life in the shared town', () => {
  /** A spot out in the bay at least 5 m deep, for Sam to swim at. */
  const bay = (t: ReturnType<typeof town>) => {
    for (let x = 1400; x < 4600; x += 50)
      for (let z = 1200; z < 3800; z += 50) if (t.h.world.waterLevel - t.h.world.terrain.heightAt(x, z) > 5) return { x, z };
    throw new Error('no bay');
  };

  it('is the server’s: what swims around a player there is what their device draws', () => {
    const t = town();
    const at = bay(t);
    const swimmer = { ...t.sam, x: at.x, z: at.z, y: t.h.world.waterLevel - 1.25, swim: true };
    t.run(3, swimmer);
    const server = t.h.systems.sealife.creatures;
    expect(server.length).toBeGreaterThan(10);
    t.sync();
    const here = t.device.sealife.creatures;
    expect(here.map((c) => c.id).sort()).toEqual(server.filter((c) => Math.hypot(c.x - at.x, c.z - at.z) <= 260).map((c) => c.id).sort());
    const c = server[0];
    const mine = here.find((q) => q.id === c.id)!;
    expect([mine.kind, Math.round(mine.x), Math.round(mine.z)]).toEqual([c.kind, Math.round(c.x), Math.round(c.z)]);
  });

  it('is knocked out at the server by a hit from a device, and drawn knocked out there', () => {
    const t = town();
    const at = bay(t);
    const swimmer = { ...t.sam, x: at.x, z: at.z, y: t.h.world.waterLevel - 1.25, swim: true };
    t.run(3, swimmer);
    t.sync();
    const shark = t.device.sealife.creatures.find((c) => c.kind !== 'fish')!;
    t.h.pose('sam', { ...swimmer, x: shark.x + 5, z: shark.z }, t.now());
    t.h.event('sam', { k: 'hit', on: 'sea', id: shark.id, dmg: 20, push: [2, 0], at: [shark.x, shark.y + 0.2, shark.z], melee: false, w: 'pistol' });
    expect(t.h.systems.sealife.creatures.find((c) => c.id === shark.id)!.down).toBeGreaterThan(0);
    t.run(0.2, { ...swimmer, x: shark.x + 5, z: shark.z });
    t.sync();
    expect(t.device.sealife.creatures.find((c) => c.id === shark.id)!.down).toBeGreaterThan(0);
  });
});

describe('horses in the shared town', () => {
  /** Sam on foot by Horse Hill's herd, and the device with its own herd taking the server's in. */
  const atTheHerd = () => {
    const t = town();
    const herd = t.h.systems.horses!;
    const first = herd.horses[0];
    const sam = { ...t.sam, x: first.x + 20, z: first.z, y: t.h.world.ground(first.x + 20, first.z, 500).y };
    t.run(2, sam);
    const device = horseHerd(t.h.world)!;
    // A herd of its own, as each browser has, with a horse this player tamed.
    device.horses[3].tamed = true;
    const shared = new SharedTown({ ...t.device, horses: device }, () => t.client, t.sim);
    const sync = () => {
      t.feed.add(t.now(), t.h.snapshot('sam')!);
      t.clock.now = t.now() + 0.3;
      shared.step(1 / 60, { ...t.sim.town(), vehicles: [] });
    };
    return { ...t, herd, device, shared, sam, sync };
  };

  it('is the server’s herd: every device draws the same horses in the same places, keeping its own tamed ones', () => {
    const t = atTheHerd();
    t.sync();
    for (const h of t.herd.horses.filter((q) => Math.hypot(q.x - t.sam.x, q.z - t.sam.z) < 600)) {
      const mine = t.device.horse(h.id)!;
      expect([Math.round(mine.x), Math.round(mine.z), mine.state], h.id).toEqual([Math.round(h.x), Math.round(h.z), h.state]);
    }
    expect(t.device.horses[3].tamed).toBe(true);
  });

  it('is knocked down at the server by a hit from a device, and drawn down there', () => {
    const t = atTheHerd();
    t.sync();
    const h = t.herd.horses[1];
    t.h.pose('sam', { ...t.sam, x: h.x + 4, z: h.z }, t.now());
    t.h.event('sam', { k: 'hit', on: 'horse', id: 1, dmg: 20, push: [2, 0], at: [h.x, h.y + 1, h.z], melee: false, w: 'pistol' });
    expect(h.state).toBe('down');
    t.run(0.2, { ...t.sam, x: h.x + 4, z: h.z });
    t.sync();
    expect(t.device.horses[1].state).toBe('down');
  });

  it('lets a rider have theirs: it follows their updates at the server, bucking too, and is left out of the snapshot', () => {
    const t = atTheHerd();
    const h = t.herd.horses[2];
    const rider = { ...t.sam, x: h.x + 1, z: h.z + 1, yaw: 0.5, hr: [2, 3.5, 1, 0.25] as [number, number, 0 | 1, number] };
    t.run(0.2, rider);
    expect(h.state).toBe('remote');
    expect(h.bucking).toBe(true);
    expect([h.x, h.z]).toEqual([rider.x, rider.z]);
    expect(t.h.snapshot('sam')!.horses as unknown[]).not.toContainEqual(expect.objectContaining({ i: 2 }));
  });

  it("sends each horse's gait, as it steps", () => {
    const t = atTheHerd();
    const sent = (t.h.snapshot('sam')!.horses as { i: number; gt?: number }[])[0];
    expect(sent.gt).toBeCloseTo(t.herd.horses[sent.i].gait!, 2);
  });
});

describe('traffic cars in the shared town', () => {
  it("carry their health once damaged, so a hit here counts against the real number", () => {
    const t = town();
    t.sync();
    const [hurt, whole] = t.h.systems.traffic.cars.filter((c) => dist(c, t.sam) < 800 && !c.disabled);
    t.h.systems.traffic.damageCar(hurt, 40);
    t.run(0.1);
    t.sync();
    const here = (id: number) => t.device.traffic.cars.find((c) => c.id === id)!;
    expect(here(hurt.id).health).toBeCloseTo(hurt.health, 1);
    expect(here(whole.id).health).toBe(whole.health);
    // Only a damaged one's goes out.
    const sent = t.h.snapshot('sam')!.cars;
    expect(sent.find((n) => n.i === hurt.id)!.hp).toBeCloseTo(hurt.health, 1);
    expect(sent.find((n) => n.i === whole.id)!.hp).toBeUndefined();
  });
});

describe('dinosaurs’ calls and wildlife’s steps in the shared town', () => {
  it("send a dinosaur's call made without a change of state (a T. rex roaring at the fence) to every device, once", () => {
    const t = town();
    const rex = t.h.systems.dinos!.dinos.find((d) => d.species === 'rex')!;
    const near = { ...t.sam, x: rex.x + 40, z: rex.z, y: t.h.world.ground(rex.x + 40, rex.z, 500).y };
    t.run(0.5, near);
    t.sync();
    t.h.systems.dinos!.call(rex, 'roar');
    t.run(0.05, near);
    expect(t.h.snapshot('sam')!.ev).toEqual(expect.arrayContaining([expect.objectContaining({ k: 'dino', i: rex.id, e: 'roar' })]));
    t.device.dinos!.calls.length = 0;
    t.sync();
    t.run(0.05, near);
    t.sync();
    expect(t.device.dinos!.calls.filter((c) => c.what === 'roar')).toEqual([expect.objectContaining({ id: rex.id, choice: expect.any(Number) })]);
  });

  it("carry each wild animal's gait, which the device steps by", () => {
    const t = town();
    const [deer] = t.h.systems.wildlife.addGroup('deer', t.sam.x + 25, t.sam.z, 1);
    t.run(1);
    const sent = (t.h.snapshot('sam')!.animals as { i: number; gt?: number }[]).find((n) => n.i === deer.id)!;
    expect(sent.gt).toBeCloseTo(deer.gait!, 2);
    t.sync();
    expect(t.device.wildlife.animals.find((a) => a.id === deer.id)!.gait).toBeCloseTo(sent.gt!, 2);
  });
});
