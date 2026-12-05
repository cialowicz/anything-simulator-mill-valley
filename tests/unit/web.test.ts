// Webshot, phase 2 of specs/37-superheroes.md: webs that tie things up, and swinging.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wildlife } from '../../src/gameplay/animals';
import { Monsters } from '../../src/gameplay/monsters';
import { toughnessOf } from '../../src/gameplay/explosions';
import { anchorFor, webRules } from '../../src/gameplay/web';
import { MatchPlay } from '../../src/gameplay/match-play';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import { Match, matchRules } from '../../src/net/match';
import { parsePose, type FootPose } from '../../src/net/presence';
import { TownHost } from '../../src/net/town-host';
import { TownFeed } from '../../src/net/town-net';
import { SharedTown } from '../../src/net/shared-town';
import { townSystems } from '../../src/gameplay/town-setup';
import type { LobbyClient } from '../../src/net/client';
import { V3 } from '../../src/physics/math';
import { buildEdge, Kind, type MapJson } from '../../src/world/map';
import { dt, testGame } from './helpers';
import { readTerrain } from './map-files';

const trigger = new Set(['Mouse0']);
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};

/** A flat street running north with Webshot at the origin facing north. */
function town() {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 30, z: 0, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'webshot';
  return { game, traffic, edge: network.edges[0] };
}

function bystander(traffic: Traffic, edge: RoadNetwork['edges'][number], ahead: number) {
  const p = traffic.addPerson(edge, true, 200 + ahead);
  p.dog = null;
  p.cycle = null;
  p.side = p.baseSide = 0;
  p.x = 0;
  p.pace = 0.0001;
  return p;
}

describe('webs', () => {
  it('are ready when you become Webshot, and tie up someone ahead without knocking them over', () => {
    const { game, traffic, edge } = town();
    expect(game.powers.current).toBe('web');
    const p = bystander(traffic, edge, 10);
    game.lookPitch = -0.05;
    run(game, dt, trigger);
    expect(p.webbed).toBeCloseTo(webRules.hold.person, 1);
    expect(p.down).toBe(0);
    expect(game.shots.at(-1)).toMatchObject({ weapon: 'web', hit: 'person' });
    // Stuck in place while tied up, then free and running.
    const at = { x: p.x, z: p.z };
    run(game, webRules.hold.person - 0.5);
    expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(0.05);
    expect(p.webbed).toBeGreaterThan(0);
    run(game, 1);
    expect(p.webbed).toBe(0);
    expect(p.panic).toBeGreaterThan(0);
  });

  it('reach 30 m and fire every 0.4 s; aimed up, a click shoots none', () => {
    const { game, traffic, edge } = town();
    const far = bystander(traffic, edge, webRules.range + 3);
    game.lookPitch = -0.02;
    let shots = 0;
    for (let t = 0; t < 1; t += dt) {
      game.step(dt, trigger);
      shots += game.shots.length;
      game.shots.length = 0;
    }
    expect(shots).toBe(3);
    expect(far.webbed).toBe(0);
    const { game: up } = town();
    up.lookPitch = webRules.swingPitch + 0.1;
    run(up, dt, trigger);
    expect(up.shots.filter((s) => s.weapon === 'web')).toHaveLength(0);
  });

  it('stop an NPC car dead without hurting it', () => {
    const { game, traffic, edge } = town();
    const car = traffic.addCar(edge, true, 200 + 15, 'cautious');
    Object.assign(car, { style: 'sedan', health: toughnessOf.sedan });
    run(game, dt);
    // In line with it in its lane.
    game.walker.x = car.x;
    game.lookPitch = -0.03;
    run(game, dt, trigger);
    expect(car.webbed).toBeCloseTo(webRules.hold.car, 1);
    expect(car.health).toBe(toughnessOf.sedan);
    run(game, 1);
    expect(car.speed).toBe(0);
    run(game, webRules.hold.car);
    expect(car.webbed).toBe(0);
  });

  it('keep a coyote from biting, then it runs off', () => {
    const { game } = town();
    const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    game.wildlife = wild;
    const [coyote] = wild.addGroup('coyote', 0, -8, 1);
    game.lookPitch = -0.12;
    run(game, dt, trigger);
    expect(coyote.state).toBe('webbed');
    // Put it right beside you: it still can't bite.
    Object.assign(coyote, { x: 0, z: -1.2 });
    run(game, webRules.hold.animal - 0.5);
    expect(game.health).toBe(100);
    expect(coyote.state).toBe('webbed');
    run(game, 1);
    expect(coyote.state).not.toBe('webbed');
  });

  it('hold a zombie 6 s and a brute 3 s, and leave the nest be', () => {
    const { game } = town();
    const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    game.monsters = monsters;
    const [zombie] = monsters.addGroup('zombie', 0, -10, 1);
    const target = (m: (typeof monsters.monsters)[number]) => monsters.targets(m.x, m.z, 1).find((t) => t.ref?.id === m.id)!;
    target(zombie).hit(0, { x: 0, z: 0 }, new V3(zombie.x, 1, zombie.z), false, 'web');
    expect(zombie.state).toBe('webbed');
    expect(zombie.timer).toBeCloseTo(webRules.hold.monster, 5);
    const [brute] = monsters.addGroup('brute', 20, -10, 1);
    target(brute).hit(0, { x: 0, z: 0 }, new V3(brute.x, 1, brute.z), false, 'web');
    expect(brute.state).toBe('webbed');
    expect(brute.timer).toBeCloseTo(webRules.hold.brute, 5);
    const [nest] = monsters.addGroup('nest', 40, -10, 1);
    const health = nest.health;
    target(nest).hit(0, { x: 0, z: 0 }, new V3(nest.x, 1, nest.z), false, 'web');
    expect(nest.state).not.toBe('webbed');
    expect(nest.health).toBe(health);
    // A held zombie doesn't move, even with you close by.
    Object.assign(zombie, { x: 0, z: -2 });
    run(game, 2);
    expect(Math.hypot(zombie.x, zombie.z + 2)).toBeLessThan(0.05);
    expect(game.health).toBe(100);
  });
});

describe('swinging', () => {
  it('puts the anchor ahead and high, off the top of the screen, and never too low to clear the ground', () => {
    const from = new V3(0, 0, 0);
    const flat = anchorFor(from, 0, 0.4, () => 0);
    expect(flat.anchor.z).toBeLessThan(-5);
    expect(Math.abs(flat.anchor.x)).toBeLessThan(1e-6);
    expect(-flat.anchor.z).toBeCloseTo(webRules.ahead, 5);
    expect(flat.anchor.y).toBeCloseTo(webRules.height, 5);
    const up = Math.atan2(flat.anchor.y, -flat.anchor.z);
    expect(up).toBeGreaterThanOrEqual(webRules.elevation - 1e-6);
    expect(flat.length).toBeLessThanOrEqual(flat.anchor.length());
    // Looking higher swings steeper.
    const steep = anchorFor(from, 0, 1.0, () => 0);
    expect(Math.atan2(steep.anchor.y, -steep.anchor.z)).toBeGreaterThan(up);
    // High up, it's still at least 45° above you, off the top of the screen.
    const high = anchorFor(new V3(0, 60, 0), 0, 0.4, () => 0);
    expect(Math.atan2(high.anchor.y - 60, -high.anchor.z)).toBeGreaterThanOrEqual(webRules.elevation - 1e-6);
    // Facing east, it's east.
    expect(anchorFor(from, -Math.PI / 2, 0.4, () => 0).anchor.x).toBeGreaterThan(5);
    // On a hillside rising ahead, the line is short enough to swing clear of the ground.
    const hill = anchorFor(from, 0, 0.4, (_x, z) => Math.max(0, -z) * 0.8);
    const below = Math.max(0, -hill.anchor.z) * 0.8;
    expect(hill.anchor.y - hill.length).toBeGreaterThanOrEqual(below + webRules.clearance - 1e-6);
  });

  it('lifts Webshot off the street and carries him forward, never farther than the line', () => {
    const { game } = town();
    game.lookPitch = 0.5;
    let peak = 0;
    let stretched = 0;
    for (let t = 0; t < 2; t += dt) {
      game.step(dt, trigger);
      const s = game.walker.swing;
      expect(s).toBeTruthy();
      peak = Math.max(peak, game.walker.y);
      const w = game.walker;
      stretched = Math.max(stretched, new V3(w.x, w.y, w.z).sub(s!.anchor).length() - s!.length);
    }
    expect(peak).toBeGreaterThan(2);
    expect(game.walker.z).toBeLessThan(-8);
    expect(stretched).toBeLessThan(0.05);
    expect(game.shots.filter((s) => s.weapon === 'web')).toHaveLength(0);
  });

  // The line stayed on through a drive, and yanked him back to its anchor when he got out.
  it('lets go of the line when he gets into a car', () => {
    const { game } = town();
    game.lookPitch = 0.5;
    run(game, 0.5, trigger);
    expect(game.walker.swing).toBeTruthy();
    const door = game.entryPoint('maluch', -1);
    Object.assign(game.walker, { ...door, y: game.world.ground(door.x, door.z, 1e4).y, vy: 0 });
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.walker.swing).toBeNull();
    run(game, 2, new Set(['KeyW']));
    run(game, 3, new Set(['Space']));
    game.interact();
    expect(game.mode).toBe('foot');
    run(game, 0.5);
    const car = game.entry('maluch')!.physics.body.position;
    expect(Math.hypot(game.walker.x - car.x, game.walker.z - car.z)).toBeLessThan(4);
  });

  it('keeps his speed when he lets go, lands unhurt, and swings again from the air', () => {
    const { game } = town();
    game.lookPitch = 0.5;
    run(game, 1.6, trigger);
    run(game, dt);
    const w = game.walker;
    expect(w.swing).toBeNull();
    expect(Math.hypot(w.fling!.vx, w.fling!.vz)).toBeGreaterThan(5);
    expect(w.airborne).toBe(true);
    // Hold again before landing: a new line.
    run(game, 0.2);
    run(game, dt, trigger);
    expect(w.swing).toBeTruthy();
    run(game, 1, trigger);
    run(game, 6);
    expect(w.airborne).toBe(false);
    expect(w.fling).toBeNull();
    expect(game.health).toBe(100);
  });

  it("doesn't start aimed level", () => {
    const { game } = town();
    game.lookPitch = 0;
    run(game, 0.5, trigger);
    expect(game.walker.swing).toBeNull();
    expect(game.walker.y).toBeCloseTo(0, 5);
  });

  it('pumps forward on W, and turns with the mouse', () => {
    const plain = town().game,
      pumped = town().game;
    for (const g of [plain, pumped]) g.lookPitch = 0.5;
    run(plain, 1.2, trigger);
    run(pumped, 1.2, new Set(['Mouse0', 'KeyW']));
    expect(-pumped.walker.z).toBeGreaterThan(-plain.walker.z + 1);
  });

  it('stops at a wall', () => {
    const game = testGame({ boxes: [[-20, -14, 20, -12, 40]] });
    game.resume();
    Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
    game.hero = 'webshot';
    game.lookPitch = 0.5;
    run(game, 3, trigger);
    expect(game.walker.z).toBeGreaterThan(-12);
  });
});

describe('webs in a match', () => {
  it('do 1 damage named web to another player, and a webbed player can’t move for 1.5 s', () => {
    const { game } = town();
    game.inMatch = true;
    const log: [number, string | undefined][] = [];
    const rival: Target = { kind: 'person', x: 0, z: -12, y0: 0, y1: 1.8, radius: 0.4, hit: (n, _p, _pt, _m, w) => void log.push([n, w]) };
    game.rivals = { targets: () => [rival] };
    game.lookPitch = -0.05;
    run(game, dt, trigger);
    expect(log).toEqual([[1, 'web']]);
    expect(matchRules.ranges.web).toBe(webRules.range);
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.hitOk('a', 'b', 1, 'web', { x: 0, z: 0 }, { x: 30, z: 0 }, () => null, 1)).toBe(true);

    // On the receiving end.
    const { game: other } = town();
    other.hero = null;
    const play = new MatchPlay(other, () => {}, () => []);
    play.start({ center: { x: 0, z: 0 }, radius: 1000, spawns: [{ x: 0, z: 0, yaw: 0 }], teamSpawns: { red: [], blue: [] } } as never, null);
    const from = { x: other.walker.x, z: other.walker.z };
    play.shot('a', 1, [0, 0], 'web');
    expect(other.webbed).toBeCloseTo(webRules.hold.player, 5);
    run(other, 1.2, new Set(['KeyW']));
    expect(Math.hypot(other.walker.x - from.x, other.walker.z - from.z)).toBeLessThan(0.01);
    run(other, 1, new Set(['KeyW']));
    expect(Math.hypot(other.walker.x - from.x, other.walker.z - from.z)).toBeGreaterThan(1);
  });

  // Webbed mid-jump, a player hung in the air until the web wore off.
  it('drops a player webbed in the air to the ground, tied up', () => {
    const { game } = town();
    game.hero = null;
    Object.assign(game.walker, { y: 3, vy: 2, airborne: true });
    game.webbed = webRules.hold.player;
    run(game, 1.2, new Set(['KeyW']));
    expect(game.walker.y).toBeCloseTo(game.world.ground(game.walker.x, game.walker.z, 1e4).y, 2);
    expect(game.walker.airborne).toBe(false);
    expect(Math.hypot(game.walker.x, game.walker.z)).toBeLessThan(0.01);
  });
});

describe('webs over the network', () => {
  it('send a swing line and being tied up with the pose', () => {
    const pose: FootPose = { k: 'foot', x: 1, y: 0, z: 2, yaw: 0, fw: 0, sd: 0, vy: 0, air: true, swim: false, dive: false, fall: 0, open: 0, w: 'web', pitch: 0.5, tq: null, sw: [3, 30, -20], wb: 1 };
    expect(parsePose(pose)).toMatchObject({ w: 'web', sw: [3, 30, -20], wb: 1 });
    expect(parsePose({ ...pose, sw: [1, 2] })).not.toHaveProperty('sw');
  });

  it('keep the town’s webbed people, cars, animals and monsters tied up on every device', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    const h = TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const street = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
    const foot: FootPose = { k: 'foot', x: street.x, y: h.world.ground(street.x, street.z, 500).y, z: street.z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };
    let now = 0;
    for (let t = 0; t < 20; t += 1 / 30) {
      now += 1 / 30;
      h.pose('sam', foot, now);
      h.step(1 / 30, now);
    }
    // The nearest townsperson on foot (whoever the draw put about), and Sam steps up beside them.
    const away = (q: { x: number; z: number }) => Math.hypot(q.x - foot.x, q.z - foot.z);
    const person = h.systems.traffic.people.filter((p) => !p.doll && p.down <= 0 && !p.cycle).sort((a, b) => away(a) - away(b))[0];
    expect(person).toBeTruthy();
    Object.assign(foot, { x: person.x + 1, z: person.z, y: h.world.ground(person.x + 1, person.z, 500).y });
    now += 1 / 30;
    h.pose('sam', foot, now);
    h.step(1 / 30, now);
    const web = (on: 'person' | 'car' | 'monster', id: number, at: { x: number; z: number }) =>
      h.event('sam', { k: 'hit', on, id, dmg: 0, push: [0, 0], at: [at.x, 1, at.z], melee: false, w: 'web' });
    web('person', person.id, person);
    expect(person.webbed).toBeGreaterThan(7);
    const [zombie] = h.systems.monsters.addGroup('zombie', foot.x + 5, foot.z, 1);
    web('monster', zombie.id, zombie);
    expect(zombie.state).toBe('webbed');
    const s = h.snapshot('sam')!;
    expect(s.people.find((q) => q.i === person.id)!.wb).toBeGreaterThan(7);
    expect(s.monsters.find((q) => q.i === zombie.id)!.st).toBe('webbed');

    const device = townSystems(h.world, { cars: 50, people: 80, benches: [], night: () => false });
    const feed = new TownFeed();
    const client = { town: feed, serverNow: () => now + 1, townEvent: () => {} } as unknown as LobbyClient;
    const sim = testGame();
    const shared = new SharedTown(device, () => client, sim);
    feed.add(now, s);
    shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    expect(device.traffic.people.find((p) => p.id === person.id)!.webbed).toBeGreaterThan(7);
    expect(device.monsters.monsters.find((m) => m.id === zombie.id + 1_000_000 || m.id === zombie.id)?.state).toBe('webbed');
    // Loading the whole map and running its town takes a while on a busy machine.
  }, 120_000);
});
