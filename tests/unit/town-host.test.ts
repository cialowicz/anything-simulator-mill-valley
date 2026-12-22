import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, type MapJson } from '../../src/world/map';
import { allTrials } from '../../src/gameplay/activity-map';
import { RaceCourse } from '../../src/gameplay/race-course';
import { TownHost } from '../../src/net/town-host';
import { TownFeed, townNetRules } from '../../src/net/town-net';
import { SharedTown } from '../../src/net/shared-town';
import { townSystems } from '../../src/gameplay/town-setup';
import type { LobbyClient } from '../../src/net/client';
import { testGame } from './helpers';
import { V3 } from '../../src/physics/math';
import { formulaRaceId } from '../../src/gameplay/vehicles';
import type { FootPose, NetPose } from '../../src/net/presence';
import { readTerrain } from './map-files';
import { poseFootprint } from '../../src/gameplay/town';
import { Forest } from '../../src/world/trees';
import { traceRuns } from '../../src/gameplay/skiing';
import { freshParty } from '../../src/net/party';
import { autumnRelayKinds, onAutumnUse } from '../../src/net/autumn-relay';
import { traceDipsea } from '../../src/gameplay/dipsea';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const host = () => TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);

const foot = (x: number, z: number, y = 0): FootPose => ({ k: 'foot', x, y, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Steps the host for `seconds` with every player standing still, re-sending their poses. */
function run(h: TownHost, poses: Record<string, FootPose>, seconds: number, from = 0) {
  const dt = 1 / 30;
  let now = from;
  for (let t = 0; t < seconds; t += dt) {
    now += dt;
    for (const [id, p] of Object.entries(poses)) h.pose(id, p, now);
    h.step(dt, now);
  }
  return now;
}

describe('the shared town on the server', () => {
  const h = host();
  // Two spots on residential streets about 3 km apart.
  const streets = h.world.edges.filter((e) => e.kind === Kind.Residential).map((e) => e.points[e.points.length >> 1]);
  const a = streets[0];
  const b = streets.find((p) => dist(p, a) > 2500 && dist(p, a) < 3500)!;
  const poses = { sam: foot(a.x, a.z, h.world.ground(a.x, a.z, 500).y), leo: foot(b.x, b.z, h.world.ground(b.x, b.z, 500).y) };
  const now = run(h, poses, 30);

  it('fills the town around both players, and sends each only what is near them', () => {
    for (const [id, p] of Object.entries(poses)) {
      const s = h.snapshot(id)!;
      expect(s.cars.length).toBeGreaterThan(3);
      expect(s.people.length).toBeGreaterThan(3);
      for (const c of s.cars) expect(dist(c, p)).toBeLessThanOrEqual(townNetRules.ranges.cars);
      for (const q of s.people) expect(dist(q, p)).toBeLessThanOrEqual(townNetRules.ranges.people);
    }
    expect(h.snapshot('nobody')).toBeNull();
  });

  it('knocks someone down when a player runs into them nearby, and ignores the rest', () => {
    const person = h.systems.traffic.people.find((p) => dist(p, poses.sam) < 400 && !p.doll && p.down <= 0)!;
    const far = { ...poses.sam, x: person.x + 40, z: person.z };
    h.pose('sam', far, now);
    h.event('sam', { k: 'struck', on: 'person', id: person.id, v: [12, 0, 0] });
    expect(person.doll).toBeNull();
    h.pose('sam', { ...poses.sam, x: person.x + 3, z: person.z }, now);
    h.event('sam', { k: 'struck', on: 'person', id: 999_999, v: [12, 0, 0] });
    expect(person.doll).toBeNull();
    h.event('sam', { k: 'struck', on: 'person', id: person.id, v: [12, 0, 0] });
    expect(person.doll).not.toBeNull();
    const s = h.snapshot('sam')!;
    const sent = s.people.find((q) => q.i === person.id)!;
    expect(sent.rd).toHaveLength(48);
    expect(sent.dc![0]).toBeCloseTo(person.doll!.center.x, 1);
  });

  it('passes autumn’s moments on: a burst leaf pile, a smashed pumpkin, a scare (specs/52-autumn.md)', () => {
    h.pose('sam', poses.sam, now);
    h.event('sam', { k: 'use', on: 'leafpile', id: 7 });
    h.event('sam', { k: 'use', on: 'pumpkin', id: 3 });
    // A knock on a trick-or-treat door, for everyone near to see it open.
    h.event('sam', { k: 'use', on: 'doorstep', id: 12 });
    h.step(1 / 30, now + 1 / 30);
    const ev = h.snapshot('sam')!.ev ?? [];
    expect(ev.some((e) => e.k === 'leafpile' && e.i === 7 && e.e === 'use')).toBe(true);
    expect(ev.some((e) => e.k === 'pumpkin' && e.i === 3)).toBe(true);
    // A device does the same to its own copy.
    const got: string[] = [];
    onAutumnUse((on, id) => got.push(`${on}:${id}`));
    const kinds = autumnRelayKinds();
    for (const e of ev) Object.values(kinds).find((k) => k.on.includes(e.k))?.heard?.(e, now);
    onAutumnUse(null);
    expect(got).toContain('leafpile:7');
    expect(got).toContain('pumpkin:3');
    expect(got).toContain('doorstep:12');
  });

  it('flattens an NPC car a player’s tank drives over nearby, and sends it flat', () => {
    const car = h.systems.traffic.cars.find((c) => dist(c, poses.sam) < 900 && !c.disabled && c.style !== 'bus' && c.style !== 'schoolBus')!;
    h.pose('sam', { ...poses.sam, x: car.x + 3, z: car.z }, now);
    h.event('sam', { k: 'crush', id: car.id });
    expect(car.crushed).toBe(true);
    expect(car.disabled).toBe(true);
    expect(car.fire).toBe(0);
    expect(h.snapshot('sam')!.cars.find((c) => c.i === car.id)?.cr).toBe(1);
  });

  it('takes a shot from as far as the town is sent, and a hand-to-hand hit only within reach', () => {
    const standing = () => h.systems.traffic.people.filter((p) => dist(p, poses.sam) < 400 && !p.doll && p.down <= 0 && !p.officer);
    const hit = (id: number, at: { x: number; y: number; z: number }, melee: boolean, w: string) =>
      h.event('sam', { k: 'hit', on: 'person', id, dmg: 70, push: [3, 0], at: [at.x, at.y + 1, at.z], melee, w });
    const [person, other] = standing();
    // A punch from across the street does nothing; a rifle shot from 200 m knocks them down.
    h.pose('sam', { ...poses.sam, x: person.x + 40, z: person.z }, now);
    hit(person.id, person, true, 'bat');
    expect(person.down).toBe(0);
    h.pose('sam', { ...poses.sam, x: person.x + 200, z: person.z }, now);
    hit(person.id, person, false, 'rifle');
    expect(person.down).toBeGreaterThan(0);
    // Nobody is sent anyone this far off, so nobody can shoot them.
    h.pose('sam', { ...poses.sam, x: other.x + townNetRules.sight + 60, z: other.z }, now);
    hit(other.id, other, false, 'rifle');
    expect(other.down).toBe(0);
  });

  it('applies a blast to everyone it caught, though it reports the blast’s center rather than each of them', () => {
    const person = h.systems.traffic.people.find((p) => dist(p, poses.sam) < 400 && !p.doll && p.down <= 0 && !p.officer)!;
    h.pose('sam', { ...poses.sam, x: person.x + 60, z: person.z }, now);
    // An RPG bursting 5 m from them (its radius is 6 m).
    h.event('sam', { k: 'hit', on: 'person', id: person.id, dmg: 75, push: [-2, 0], at: [person.x + 5, person.y, person.z], melee: false, w: 'rpg' });
    expect(person.down).toBeGreaterThan(0);
  });

  it('takes a shot at an airplane overhead, sends it going down, and then gone', () => {
    const air = h.systems.traffic.air!;
    const i = air.planes.findIndex((p) => p.loop === 'scenic');
    const p = air.planes[i];
    h.pose('sam', { ...poses.sam, x: p.x + 100, z: p.z }, now);
    h.event('sam', { k: 'hit', on: 'plane', id: i, dmg: 200, push: [0, 0], at: [p.x, p.y, p.z], melee: false, w: 'pistol' });
    expect(p.state).toBe('down');
    expect(h.snapshot('sam')!.planes[i].st).toBe(1);
    expect(h.snapshot('sam')!.planes.filter((q) => q.st).length).toBe(1);
    // Down it comes, and the town's explosion goes off.
    let t = now;
    for (let k = 0; k < 120 && p.state === 'down'; k++) t = run(h, { sam: { ...poses.sam, x: p.x + 100, z: p.z } }, 1, t);
    expect(p.state).toBe('gone');
    expect(h.snapshot('sam')!.planes[i].st).toBe(2);
  });

  it('gives an NPC car to the first player who takes it, and nothing to the second', () => {
    const car = h.systems.traffic.cars.find((c) => dist(c, poses.leo) < 900)!;
    h.pose('leo', { ...poses.leo, x: car.x + 2, z: car.z }, now);
    h.pose('sam', { ...poses.sam, x: car.x - 2, z: car.z }, now);
    const first = h.event('leo', { k: 'take', id: car.id, why: 'carjack' });
    const second = h.event('sam', { k: 'take', id: car.id, why: 'carjack' });
    expect(first?.took?.style).toBe(car.style);
    expect(second?.took).toBeNull();
    expect(h.systems.traffic.cars.includes(car)).toBe(false);
  });

  it('keeps no sounds or events piling up, which only a device plays or reads', () => {
    const s = h.systems;
    const at = { x: 0, z: 0 };
    // As a long session would leave them, with nobody on the server to empty them.
    for (let k = 0; k < 500; k++) {
      s.traffic.honks.push({ car: 1, ...at, duration: 0.5 });
      s.monsters.events.push({ kind: 'zombie', ...at, id: 1 });
      s.monsters.defeats.push({ kind: 'zombie', ...at });
      s.monsters.arrivals.push({ kind: 'zombie' });
      s.dinos?.calls.push({ species: 'trex', what: 'roar', ...at } as never);
      s.police.shots.push({ by: 1, from: new V3(0, 0, 0), to: new V3(0, 0, 0), hit: 'world' });
    }
    run(h, poses, 1, now);
    const left = [s.traffic.honks, s.traffic.cries, s.wildlife.calls, s.monsters.events, s.monsters.defeats, s.monsters.arrivals, s.dinos?.calls ?? [], s.police.shots];
    for (const list of left) expect(list.length).toBeLessThan(50);
  });

  it('wins the co-op nest fight when a player’s shot finishes the nest between the town’s steps', () => {
    // A player's shots come in as messages between the steps; the defeat must still reach the
    // story, or the nest fades away and comes back whole, forever.
    const t = host();
    const n = t.story.map.nest;
    const pose = foot(n.x + 20, n.z, t.world.ground(n.x + 20, n.z, 500).y);
    const progress = { ...freshParty(), step: 'nest' as const };
    const dt = 1 / 30;
    let clock = 0;
    const tick = () => {
      clock += dt;
      t.pose('ana', pose, clock);
      t.step(dt, clock);
      return t.storyStep(dt, progress).events;
    };
    tick();
    const nest = t.systems.monsters.monsters.find((m) => m.tag === 'nest')!;
    expect(nest).toBeTruthy();
    t.event('ana', { k: 'hit', on: 'monster', id: nest.id, dmg: 1e7, push: [0, 0], at: [nest.x, nest.y + 1, nest.z], melee: false, w: 'rpg' });
    expect(nest.state).toBe('defeated');
    const events = [];
    for (let k = 0; k < 120; k++) events.push(...tick());
    expect(events.some((e) => e.advance === 'home')).toBe(true);
  });

  it('steers its cars round a vehicle a player left in the road, rather than through it', () => {
    // An NPC car driving along a street near Sam, and a sedan left standing 25 m ahead in its lane.
    const t0 = h.systems.traffic;
    // The nearest such car: the town round Sam is only as busy as its roads, so not always one within 400 m.
    const car = t0.cars
      .filter((c) => dist(c, poses.sam) < 800 && c.speed > 4 && !c.turn && c.edge.length - c.s > 60)
      .sort((a, b) => dist(a, poses.sam) - dist(b, poses.sam))[0];
    expect(car).toBeTruthy();
    const spot = t0.pointAt(car.edge, car.forward, car.s + 25, car.lane);
    const { x, z } = spot;
    const yaw = Math.atan2(-spot.dx, -spot.dz);
    const y = h.world.ground(x, z, 500).y;
    const q: [number, number, number, number] = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    h.standing([{ id: 'parked-1', model: 'sedan', at: [x, y, z, ...q] }]);
    const left = poseFootprint('sedan', x, y, z, yaw);
    let closest = Infinity,
      overlap = -Infinity;
    const dt = 1 / 30;
    let t = now + 1;
    for (let s = 0; s < 8; s += dt) {
      t += dt;
      for (const [id, p] of Object.entries(poses)) h.pose(id, p, t);
      h.step(dt, t);
      if (!h.systems.traffic.cars.includes(car)) break;
      closest = Math.min(closest, Math.hypot(car.x - x, car.z - z));
      const fx = -Math.sin(car.yaw),
        fz = -Math.cos(car.yaw);
      for (let k = -1; k <= 1; k++) {
        const cx = car.x + (fx * k * car.length) / 3,
          cz = car.z + (fz * k * car.length) / 3;
        for (const c of left) overlap = Math.max(overlap, c.radius + car.width / 2 - Math.hypot(cx - c.x, cz - c.z));
      }
    }
    h.standing([]);
    // It came up to the sedan, and never into it.
    expect(closest).toBeLessThan(12);
    expect(overlap).toBeLessThan(0.3);
  });

  it('rests with nobody in it', () => {
    const before = h.time;
    h.step(1, now + 100);
    expect(h.time).toBe(before);
  });
});

describe("the town's own vehicles on the server", () => {
  // Damage players tell of is kept only for these: made-up names filled the lobby's list.
  it('knows the fleet and the parked cars, and nothing made up', () => {
    const h = host();
    for (const vid of ['mine', 'pickup', 'cargo', 'heli', 'parked-0', 'parked-1234']) expect(h.townVehicle(vid), vid).toBe(true);
    for (const vid of ['fake-1', 'parked-', 'parked-x', 'parked-1234567', 'pickup2']) expect(h.townVehicle(vid), vid).toBe(false);
  });
});

describe('the ski runs’ glades on the server', () => {
  it('thins the trunks down the runs in winter, as each device does, and lets them grow back in summer', () => {
    const h = host();
    const forest = new Forest(h.world);
    const west = traceRuns(h.world, (x, z, r) => forest.clutter(x, z, r)).find((r) => r.id === 'westRun')!;
    const mid = west.points[west.points.length >> 1];
    const trunks = () => h.world.obstacles!(mid.x, mid.z, 10).length;
    const summer = trunks();
    const at = { me: foot(mid.x, mid.z, h.world.ground(mid.x, mid.z, 900).y) };
    h.season = 'winter';
    let now = run(h, at, 0.1);
    expect(trunks()).toBeLessThan(summer);
    h.season = 'summer';
    now = run(h, at, 0.1, now);
    expect(trunks()).toBe(summer);
  });
});

describe('a device mirroring the shared town', () => {
  const h = host();
  const at = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
  const sam = foot(at.x, at.z, h.world.ground(at.x, at.z, 500).y);
  const now = run(h, { sam }, 20);
  // Knock someone down, so the snapshot carries a rag doll.
  const victim = h.systems.traffic.people.find((p) => dist(p, sam) < 300 && !p.doll && p.down <= 0)!;
  h.pose('sam', { ...sam, x: victim.x + 2, z: victim.z }, now);
  h.event('sam', { k: 'struck', on: 'person', id: victim.id, v: [14, 0, 0] });

  // The device's own systems, empty, and a stand-in for its connection.
  const device = townSystems(h.world, { cars: 50, people: 80, benches: [], night: () => false });
  const feed = new TownFeed();
  const sent: unknown[] = [];
  const client = { town: feed, serverNow: () => now + 1, townEvent: (e: unknown) => sent.push({ t: 'town', e }) } as unknown as LobbyClient;
  const sim = testGame();
  const shared = new SharedTown(device, () => client, sim);
  const snapshot = h.snapshot('sam')!;
  feed.add(now, snapshot);
  shared.step(1 / 60, { ...sim.town(), vehicles: [] });

  it('draws the same cars and people where the server has them', () => {
    expect(device.traffic.cars.map((c) => c.id).sort()).toEqual(snapshot.cars.map((c) => c.i).sort());
    for (const n of snapshot.cars) {
      const c = device.traffic.cars.find((q) => q.id === n.i)!;
      expect([c.x, c.z, c.style]).toEqual([n.x, n.z, n.s]);
    }
    expect(device.traffic.people.length).toBe(snapshot.people.length);
    const down = device.traffic.people.find((p) => p.id === victim.id)!;
    expect(down.doll).not.toBeNull();
    expect(dist(down.doll!.center, victim.doll!.center)).toBeLessThan(0.05);
    expect(device.traffic.time).toBeCloseTo(h.systems.traffic.time, 2);
  });

  it('flies the airplanes where the server has them: going down, then gone with a bang', () => {
    const planes = device.traffic.air!.planes;
    const n = snapshot.planes[2];
    expect([planes[2].x, planes[2].y, planes[2].z, planes[2].state]).toEqual([n.x, n.y, n.z, 'flying']);
    const feedOf = (st: 1 | 2, t: number) => {
      const next = { ...snapshot, planes: snapshot.planes.map((q, k) => (k === 2 ? { ...q, st } : q)) };
      feed.add(now + t, next);
    };
    const before = shared.explosions.length;
    feedOf(1, 2);
    (client as unknown as { serverNow: () => number }).serverNow = () => now + 2;
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(planes[2].state).toBe('down');
    feedOf(2, 3);
    (client as unknown as { serverNow: () => number }).serverNow = () => now + 3;
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(planes[2].state).toBe('gone');
    expect(shared.explosions.length).toBe(before + 1);
    // A hit on one goes to the server.
    feedOf(undefined as never, 4);
    (client as unknown as { serverNow: () => number }).serverNow = () => now + 4;
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(planes[2].state).toBe('flying');
    sent.length = 0;
    const p = planes[2];
    shared.hit({ on: 'plane', id: 2 }, 30, { x: 0, z: 0 }, new V3(p.x, p.y, p.z), false, 'pistol');
    expect(sent).toEqual([{ t: 'town', e: expect.objectContaining({ k: 'hit', on: 'plane', id: 2, dmg: 30 }) }]);
    (client as unknown as { serverNow: () => number }).serverNow = () => now + 1;
  });

  it('takes a car at once, tells the server, and keeps it out of the mirror', () => {
    const car = device.traffic.cars[0];
    const pose = shared.takeCar(car.id)!;
    expect(pose.style).toBe(car.style);
    expect(sent).toContainEqual({ t: 'town', e: { k: 'take', id: car.id, why: 'carjack' } });
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(device.traffic.cars.some((c) => c.id === car.id)).toBe(false);
  });

  it("keeps a mission's own monsters on this device, apart from the server's", () => {
    const [zombie] = device.monsters.addGroup('zombie', at.x + 60, at.z, 1);
    zombie.tag = 'wave';
    feed.add(now + 0.1, h.snapshot('sam')!);
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(device.monsters.monsters).toContain(zombie);
    for (const m of device.monsters.monsters) if (m !== zombie) expect(m.id).toBeGreaterThanOrEqual(1_000_000);
    // Hitting it tells the server nothing.
    const before = sent.length;
    shared.hit({ on: 'monster', id: zombie.id }, 10, { x: 1, z: 0 }, new V3(zombie.x, 1, zombie.z), false);
    expect(sent.length).toBe(before);
  });

  it('tells the server when your car bumps an NPC car', () => {
    const car = device.traffic.cars[0];
    const box = shared.obstacles(car.x, car.z, 5).find((b) => (b as { car?: { id: number } }).car?.id === car.id)!;
    box.onHit!();
    expect(sent).toContainEqual({ t: 'town', e: { k: 'bump', id: car.id } });
  });

  it('tells the server when your tank drives over an NPC car, and draws it flat from the snapshot', () => {
    const car = device.traffic.cars.find((c) => c.style !== 'bus' && c.style !== 'schoolBus')!;
    const box = shared.obstacles(car.x, car.z, 5).find((b) => (b as { car?: { id: number } }).car?.id === car.id)!;
    box.crush!();
    expect(sent).toContainEqual({ t: 'town', e: { k: 'crush', id: car.id } });
  });
});

describe('your own car in the shared town', () => {
  it('knocks down someone it runs into at once, and tells the server', () => {
    const h = host();
    const at = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
    const sam = foot(at.x, at.z, h.world.ground(at.x, at.z, 500).y);
    const now = run(h, { sam }, 10);
    const device = townSystems(h.world, { cars: 50, people: 80, benches: [], night: () => false });
    const feed = new TownFeed();
    const sent: { t: string; e: { k: string; id: number } }[] = [];
    const client = { town: feed, serverNow: () => now + 1, townEvent: (e: (typeof sent)[number]['e']) => sent.push({ t: 'town', e }) } as unknown as LobbyClient;
    const sim = testGame();
    const shared = new SharedTown(device, () => client, sim);
    feed.add(now, h.snapshot('sam')!);
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    const person = device.traffic.people.find((p) => !p.cycle && !p.doll && !p.bench)!;
    // A car of yours, at 15 m/s, right on them.
    const town = sim.town();
    const v = new V3(15, 0, 0);
    const me = town.players[0];
    town.vehicles = [
      { circles: [{ x: person.x - 0.5, z: person.z, radius: 1, y0: person.y + 0.2, y1: person.y + 1.5 }], position: new V3(person.x - 0.5, person.y + 0.6, person.z), forward: new V3(1, 0, 0), right: new V3(0, 0, 1), velocity: v, speed: 15, sleeping: false, width: 1.8, body: null, driver: me },
    ];
    // Body null stands in for a car the test can't simulate; mark it as this device's own.
    town.vehicles[0].body = sim.vehicles[0].physics.body;
    shared.step(1 / 60, town);
    expect(device.traffic.people.find((p) => p.id === person.id)!.doll).not.toBeNull();
    expect(sent.some((m) => m.e.k === 'struck' && m.e.id === person.id)).toBe(true);
    // It builds a town from the whole map: slow on a busy machine.
  }, 120_000);
});

describe('the Dipsea together, in the server’s town (specs/60-dipsea.md#together)', () => {
  it('holds the roads and keeps the wild away while it’s on, sends the runners, and lets go after', () => {
    const h = host();
    h.hour = 8;
    const at = { sam: foot(20, 20, h.world.ground(20, 20, 500).y) };
    let now = run(h, at, 3);
    expect(h.systems.traffic.held).toBeNull();
    h.event('sam', { k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    const race = h.dipsea.race!;
    expect(race.entrants.size).toBe(1);
    expect(h.dipsea.news.map((n) => n.did)).toEqual(['is running the Dipsea as Nora Quinn']);
    now = run(h, at, 1, now);
    const { traffic, wildlife, monsters } = h.systems;
    expect(traffic.held!.size).toBeGreaterThan(10);
    expect(wildlife.shy).toBe(true);
    const safe = monsters.options.safe.length;
    now = run(h, at, 5, now);
    expect(monsters.options.safe.length).toBe(safe);
    // The cars on Throckmorton are gone, and the runners and the race are sent.
    expect(traffic.cars.filter((c) => traffic.held!.has(c.edge) && race.course.main.nearest(c.x, c.z, 0, race.course.park).away < 5)).toEqual([]);
    const s = h.snapshot('sam')!;
    expect((s.dipsea as unknown[]).length).toBeGreaterThan(60);
    expect(s.racers as { id?: string }[]).toMatchObject([{ i: 0, sg: 1 }, { i: 1, id: 'sam', as: 'nora', m: 14, st: 1 }]);
    // Far off, only the race.
    h.pose('leo', foot(3000, 3000), now);
    const far = h.snapshot('leo')!;
    expect(far.dipsea).toEqual([]);
    expect((far.racers as unknown[]).length).toBe(2);
    h.event('sam', { k: 'dipsea', do: 'quit' });
    run(h, at, 0.2, now);
    expect(h.dipsea.race).toBeNull();
    expect([traffic.held, wildlife.shy, monsters.options.safe.length]).toEqual([null, false, safe - 1]);
  });

  it('the server’s course is the devices’ own: the same shortcuts, tables and bridges', () => {
    const h = host();
    h.hour = 8;
    run(h, { sam: foot(20, 20) }, 0.2);
    h.event('sam', { k: 'dipsea', do: 'enter', as: 'nora', lost: 0 });
    const theirs = h.dipsea.race!.course;
    const forest = new Forest(h.world);
    const ours = traceDipsea(h.world, (x, z, r) => {
      const y = h.world.ground(x, z, 1e4).y;
      return Boolean(h.world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
    })!;
    expect(theirs.length).toBe(ours.length);
    expect(theirs.cuts.map((c) => [c.id, c.from, c.to])).toEqual(ours.cuts.map((c) => [c.id, c.from, c.to]));
    expect(theirs.tables.map((t) => [t.s, t.side])).toEqual(ours.tables.map((t) => [t.s, t.side]));
  });
});

it('shares one Formula grid, rejects a solo LAN start, ignores late entrants and releases after retirement', () => {
  const h = host();
  for (const id of ['a', 'b', 'c']) h.pose(id, foot(0, 0), 1);
  const join = { k: 'formula', do: 'join', paint: 1 } as const;
  const start = { k: 'formula', do: 'start', fill: true } as const;
  h.event('a', join);
  h.event('a', start);
  expect(h.snapshot('a')?.formula?.start).toBeNull();
  h.event('b', join);
  h.event('a', start);
  h.event('c', join);
  const race = h.snapshot('a')!.formula!;
  expect(race.drivers).toHaveLength(8);
  expect(race.drivers[1].number).toBe(1);
  expect(h.snapshot('b')?.formula).toEqual(race);
  for (const id of ['a', 'b']) h.event(id, { k: 'formula', do: 'quit' });
  h.step(0.1, 2);
  h.event('c', join);
  expect(h.snapshot('c')?.formula?.host).toBe('c');
});

it('credits the gates a racer drove through while their updates were held up on the Wi-Fi', () => {
  const h = host(), course = h.world.lagunitas!.lap;
  const ride = (s: number): NetPose => {
    const { x, y, z, yaw } = course.at(s);
    return { k: 'ride', model: formulaRaceId, x, y, z, yaw, pitch: 0, roll: 0, speed: 80 } as unknown as NetPose;
  };
  for (const id of ['a', 'b']) h.pose(id, foot(0, 0), 1);
  h.step(0.1, 1);
  for (const id of ['a', 'b']) h.event(id, { k: 'formula', do: 'join', paint: 0 });
  h.event('a', { k: 'formula', do: 'start', fill: false });
  const me = () => h.snapshot('a')!.formula!.drivers[0], begin = h.snapshot('a')!.formula!.start!;
  // 15 updates a second at 80 m/s into the first bends, all of each second's arriving at its end.
  let sent = 0;
  for (let i = 1; i <= 30 * 20; i++) {
    const now = begin + i / 30, seen = me().missed;
    if (i % 30 === 0) for (; sent < i / 2; sent++) h.pose('a', ride(634 + (80 * sent) / 15), now);
    h.pose('b', ride(625), now);
    h.step(1 / 30, now);
    expect(seen).toBe(false);
  }
  expect(me()).toMatchObject({ lap: 1, missed: false, clean: true });
  expect(me().gate).toBe(Math.floor(((634 + (80 * (sent - 1)) / 15 - 643) * 64) / course.length));
});

it('releases a Formula lobby when the organizer stops sending poses but retains a seat', () => {
  const h = host();
  for (const id of ['a', 'b']) {
    h.pose(id, foot(0, 0), 1);
    h.event(id, { k: 'formula', do: 'join', paint: 0 });
  }
  for (const now of [6, 22]) {
    h.pose('b', foot(0, 0), now);
    h.step(0.1, now);
  }
  expect(h.snapshot('b')!.formula?.host).toBe('b');
});

it('shares a dinosaur roar and lunch with a late joiner without replaying the sound', () => {
  const h = host();
  const at = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
  run(h, { a: foot(at.x, at.z, h.world.ground(at.x, at.z, 500).y) }, 8);
  const p = h.systems.traffic.people.find((q) => !q.down && !q.panic)!;
  const pose = foot(p.x, p.z, p.y);
  pose.dino = { species: 'compy', speed: 0, distance: 0, since: 0 };
  h.pose('a', pose, 0);
  const roar = { k: 'dino', x: p.x, y: p.y, z: p.z, yaw: 0, move: 'roar', species: 'compy' } as const;
  h.event('a', { ...roar, x: p.x + 50 });
  expect(p.panic).toBe(0);
  run(h, { a: pose }, 1 / 30, 8);
  expect(p.panic).toBeGreaterThan(0);
  expect(h.snapshot('a')!.dino?.food ?? []).toHaveLength(0);
  h.event('a', roar);
  expect(p.panic).toBe(8);
  const s = h.snapshot('a')!;
  expect(s.dino?.effects).toHaveLength(1);
  expect(s.dino!.food.length).toBeGreaterThan(0);
  h.pose('b', pose, 0.1);
  const other = h.snapshot('b')!;
  expect(other.dino?.food).toEqual(s.dino?.food);
  expect(other.dino?.effects).toHaveLength(0);
  const feed = new TownFeed();
  feed.add(0, other);
  expect(feed.at(0.5)?.dino?.food).toEqual(s.dino?.food);
  run(h, { a: pose }, 0.1, 8.1);
  const [zombie] = h.systems.monsters.addGroup('zombie', pose.x, pose.z, 1);
  Object.assign(zombie, { x: pose.x, z: pose.z, y: pose.y });
  h.event('a', { ...roar, move: 'stomp' });
  expect(zombie.health).toBe(48);
});

it('resolves companion attacks once on the host and shares the result with both players', () => {
  const h = host();
  const a = h.world.edges.find((e) => e.kind === Kind.Residential && !e.deck)!.points[0];
  const p = foot(a.x, a.z, h.world.ground(a.x, a.z, 1e4).y);
  const poses = { sam: { ...p, pet: 'dog' as const }, leo: foot(p.x + 10, p.z, p.y) };
  const zombie = Object.assign(h.systems.monsters.addGroup('zombie', p.x, p.z, 1)[0], { x: p.x, y: p.y, z: p.z + 1 });
  const t = run(h, poses, 0.5);
  expect(zombie.health).toBe(40);
  const dog = h.snapshot('sam')!.pets;
  expect(dog).toMatchObject([{ id: 'sam', kind: 'dog' }]);
  expect(h.snapshot('leo')!.pets).toEqual(dog);
  run(h, { ...poses, sam: { ...p, pet: 'parrot' } }, 0.3, t);
  expect(zombie.startledUntil).toBeGreaterThan(t + 1.9);
  expect(h.snapshot('leo')!.pets?.[0].action).toBeGreaterThan(0);
  h.leave('sam');
  expect(h.snapshot('leo')!.pets).toBeUndefined();
});

describe('a time trial in the server’s town (specs/24-activities.md#a-clear-road)', () => {
  it('clears the road for whoever starts by its gate, until they are done or gone', () => {
    const h = host();
    const { trial } = allTrials(h.world).find((t) => t.trial.id === 'miller')!;
    const course = new RaceCourse(h.world, trial.id, trial.points);
    const { traffic, wildlife } = h.systems;
    const { x, z } = trial.start;
    const at = { sam: foot(x, z, h.world.ground(x, z, 500).y), leo: foot(x + 5, z, h.world.ground(x + 5, z, 500).y) };
    const cars = () => traffic.cars.filter((c) => course.roads.has(c.edge)).length;
    let now = run(h, at, 1);
    expect(cars()).toBeGreaterThan(0);
    // Not a race that starts somewhere else, or one that isn't.
    h.event('sam', { k: 'course', id: 'alpine' });
    h.event('sam', { k: 'course', id: 'nowhere' });
    expect(wildlife.courses.size).toBe(0);
    h.event('sam', { k: 'course', id: 'miller' });
    h.event('leo', { k: 'course', id: 'miller' });
    now = run(h, at, 5, now);
    expect(cars()).toBe(0);
    h.event('sam', { k: 'course', id: null });
    expect([...wildlife.courses.keys()]).toEqual(['leo']);
    h.leave('leo');
    run(h, { sam: at.sam }, 0.2, now);
    expect(wildlife.courses.size).toBe(0);
  }, 60_000);
});
