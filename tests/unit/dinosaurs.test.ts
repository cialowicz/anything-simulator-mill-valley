import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TownHost } from '../../src/net/town-host';
import { SharedTown } from '../../src/net/shared-town';
import { TownFeed, parseTownEvent, type TownEvent } from '../../src/net/town-net';
import type { LobbyClient } from '../../src/net/client';
import type { FootPose } from '../../src/net/presence';
import { townSystems } from '../../src/gameplay/town-setup';
import { readTerrain } from './map-files';
import { Dinosaurs, dinoRules, youngSize, type Dino } from '../../src/gameplay/dinosaurs';
import { dinoModel, dinoPose, dinoPoseInputs } from '../../src/gameplay/dino-motion';
import { fenceSegments, type MesozoicPark, type Paddock } from '../../src/world/mesozoic';
import { pointInRing, closestOnSegment, parseMap, type MapJson } from '../../src/world/map';
import { flatWorld } from '../../src/physics/world';
import type { Town, TownPlayer, TownVehicle } from '../../src/gameplay/town';
import { V3 } from '../../src/physics/math';
import { otherPlayer, testGame } from './helpers';

// A flat park: the island's real paddock layout on a plain.
const paddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10880, z: 5360, radius: 115 },
  { name: 'Triceratops Flats', x: 9660, z: 5340, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10820, z: 4940, radius: 85 },
  { name: 'Rex Paddock', x: 10080, z: 5160, radius: 100 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
  { name: 'Parasaur Hollow', x: 9948, z: 4612, radius: 24 },
];
const park: MesozoicPark = { gate: { x: 9961, z: 4401, yaw: 0 }, helipads: [], watchtowers: [], huts: [], paddocks, fences: paddocks.map(fenceSegments) };
const plantEaters = ['brachio', 'parasaur', 'trike', 'stego'];
const world = flatWorld({ height: () => 0 });
const make = () => new Dinosaurs(park, world, { seed: 45 });
const ring = (i: number) => park.fences[i].map((s) => s.a);
const town = (players: TownPlayer[], vehicles: TownVehicle[] = []): Town => ({ time: 0, world, players, vehicles });
const run = (dinos: Dinosaurs, players: TownPlayer[], seconds: number, vehicles: TownVehicle[] = []) => {
  const t = town(players, vehicles);
  for (let s = 0; s < seconds; s += 1 / 30) {
    t.time += 1 / 30;
    dinos.step(1 / 30, t);
  }
};
const of = (dinos: Dinosaurs, species: string) => dinos.dinos.filter((d) => d.species === species);
/** Someone the town can do things to, standing at (x, z). */
const visitor = (x: number, z: number) => otherPlayer('sam', x, z).player;
/** Holds `d` still at (x, z) facing `yaw`. */
const place = (d: Dino, x: number, z: number, yaw = 0) => Object.assign(d, { x, z, yaw, speed: 0, state: 'graze', timer: 30, target: null });

describe('out of the pens', () => {
  const outside = (i: number) => ({ x: paddocks[i].x + paddocks[i].radius * 1.2, z: paddocks[i].z });
  /** A triceratops just outside its fence, wanting to get to the middle of its pen. */
  const strayed = (fenced: boolean) => {
    const dinos = make();
    dinos.fenced = fenced;
    const trike = of(dinos, 'trike')[0];
    const at = outside(1);
    Object.assign(trike, { x: at.x, z: at.z, home: at, state: 'walk', timer: 60, target: { x: paddocks[1].x, z: paddocks[1].z }, yaw: Math.PI / 2 });
    return { dinos, trike };
  };

  it('never walk into a pen through a live fence', () => {
    const { dinos, trike } = strayed(true);
    run(dinos, [visitor(10200, 4920)], 120);
    expect(pointInRing(ring(1), trike.x, trike.z)).toBe(false);
  });

  it('stay out with the power off, rather than wandering home', () => {
    const { dinos, trike } = strayed(false);
    // A graze, then wherever it fancies next.
    Object.assign(trike, { state: 'graze', timer: 0.1 });
    let farthest = 0;
    for (let i = 0; i < 12; i++) {
      run(dinos, [visitor(10200, 4920)], 10);
      farthest = Math.max(farthest, Math.hypot(trike.x - trike.home!.x, trike.z - trike.home!.z));
    }
    expect(farthest).toBeLessThan(dinoRules.roam + 5);
  });
});

describe('the plant eaters', () => {
  it('live in their own paddocks, on the ground', () => {
    const dinos = make();
    const eaters = dinos.dinos.filter((d) => plantEaters.includes(d.species));
    expect(eaters.map((d) => d.species).sort()).toEqual(['brachio', 'brachio', 'brachio', 'parasaur', 'parasaur', 'parasaur', 'parasaur', 'parasaur', 'stego', 'stego', 'trike', 'trike', 'trike']);
    expect(of(dinos, 'brachio').filter((d) => d.young)).toHaveLength(1);
    // Parasaurolophus live in Brachiosaur Valley and in the Hollow by the road.
    expect(of(dinos, 'parasaur').map((d) => d.paddock).sort()).toEqual([0, 0, 5, 5, 5]);
    for (const d of eaters) {
      expect(d.paddock).toBe(d.species === 'trike' ? 1 : d.species === 'stego' ? 2 : d.species === 'brachio' ? 0 : d.paddock);
      expect(pointInRing(ring(d.paddock), d.x, d.z), d.species).toBe(true);
      expect(d.y).toBe(0);
    }
  });

  it('wander but stay inside their fences, and rest with nobody near the island', () => {
    const dinos = make();
    const before = dinos.dinos.map((d) => ({ x: d.x, z: d.z }));
    run(dinos, [visitor(0, 0)], 60);
    expect(dinos.dinos.map((d) => ({ x: d.x, z: d.z }))).toEqual(before);
    // Standing by Brachiosaur Valley's fence for ten minutes.
    run(dinos, [visitor(10880, 5480)], 600);
    let moved = 0;
    dinos.dinos.forEach((d, i) => {
      if (!plantEaters.includes(d.species)) return;
      const home = d.paddock;
      expect(pointInRing(ring(home), d.x, d.z), `${d.species} ${i}`).toBe(true);
      const fence = Math.min(...park.fences[home].map((s) => closestOnSegment(d.x, d.z, s.a, s.b).distance));
      expect(fence, `${d.species} ${i}`).toBeGreaterThan(dinoRules.species[d.species].radius * 0.6);
      if (Math.hypot(d.x - before[i].x, d.z - before[i].z) > 3) moved++;
    });
    expect(moved).toBeGreaterThan(8);
  });

  it('brings a brachiosaurus over to someone at its fence, and its head down to be fed', () => {
    const dinos = make();
    const at = ring(0)[0];
    const out = { x: at.x + (at.x - paddocks[0].x) * 0.03, z: at.z + (at.z - paddocks[0].z) * 0.03 };
    const brachio = of(dinos, 'brachio')[0];
    place(brachio, at.x + (paddocks[0].x - at.x) * 0.4, at.z + (paddocks[0].z - at.z) * 0.4);
    const before = Math.hypot(brachio.x - out.x, brachio.z - out.z);
    run(dinos, [visitor(out.x, out.z)], 60);
    expect(Math.hypot(brachio.x - out.x, brachio.z - out.z)).toBeLessThan(before - 10);
    expect(dinos.feedable(out.x, out.z)?.id).toBe(brachio.id);
    expect(dinos.feed(brachio.id, { x: out.x, z: out.z })).toBe(true);
    expect(brachio.state).toBe('eat');
    // Not from far off, and not a triceratops.
    expect(dinos.feed(brachio.id, { x: out.x + 200, z: out.z })).toBe(false);
    expect(dinos.feed(of(dinos, 'trike')[0].id, { x: of(dinos, 'trike')[0].x, z: of(dinos, 'trike')[0].z })).toBe(false);
  });

  it('has a triceratops warn, then charge someone too close, hurting and throwing them', () => {
    const dinos = make();
    const trike = of(dinos, 'trike')[0];
    place(trike, paddocks[1].x, paddocks[1].z);
    for (const other of of(dinos, 'trike').slice(1)) place(other, paddocks[1].x + 60, paddocks[1].z);
    const sam = visitor(paddocks[1].x, paddocks[1].z - 14);
    const log: string[] = [];
    sam.hurt = (n) => log.push(`hurt ${n}`);
    sam.tumble = () => log.push('tumble');
    run(dinos, [sam], 0.5);
    expect(trike.state).toBe('warn');
    expect(log).toEqual([]);
    run(dinos, [sam], 4);
    expect(log).toContain('tumble');
    expect(log.some((l) => l.startsWith('hurt'))).toBe(true);
    // Far off, it minds its own business.
    const calm = make();
    const other = of(calm, 'trike')[0];
    place(other, paddocks[1].x, paddocks[1].z);
    run(calm, [visitor(paddocks[1].x, paddocks[1].z - 60)], 3);
    expect(other.state).not.toBe('charge');
  });

  it('damages and throws a car the triceratops charges', () => {
    const dinos = make();
    for (const other of of(dinos, 'trike').slice(1)) place(other, paddocks[1].x + 60, paddocks[1].z);
    const trike = of(dinos, 'trike')[0];
    place(trike, paddocks[1].x, paddocks[1].z);
    const log: string[] = [];
    const sam = visitor(paddocks[1].x, paddocks[1].z - 16);
    sam.foot = null;
    sam.damageVehicle = (n) => log.push(`damage ${n}`);
    sam.shoveVehicle = (v: V3) => log.push(v.y > 2 ? 'thrown' : 'shoved');
    const car = { circles: [], position: new V3(sam.x, 1, sam.z), forward: new V3(0, 0, 1), right: new V3(1, 0, 0), velocity: new V3(0, 0, 0), speed: 0, sleeping: false, width: 2, body: null, driver: sam } as TownVehicle;
    sam.vehicle = car;
    run(dinos, [sam], 5, [car]);
    expect(log.some((l) => l.startsWith('damage'))).toBe(true);
    expect(log).toContain('thrown');
  });

  it('swings a stegosaurus’s tail at someone behind it, not in front', () => {
    for (const [behind, hit] of [
      [true, true],
      [false, false],
    ]) {
      const dinos = make();
      const stego = of(dinos, 'stego')[0];
      for (const other of of(dinos, 'stego').slice(1)) place(other, paddocks[2].x + 60, paddocks[2].z);
      // Facing north (−z): behind is south.
      place(stego, paddocks[2].x, paddocks[2].z, 0);
      const log: string[] = [];
      const sam = visitor(paddocks[2].x, paddocks[2].z + (behind ? 8 : -8));
      sam.tumble = () => log.push('tumble');
      // Held still while it decides.
      stego.timer = 100;
      run(dinos, [sam], 2);
      expect(log.includes('tumble'), behind ? 'behind' : 'in front').toBe(hit);
    }
  });

  it('honks when a predator is near the parasaurolophus', () => {
    const dinos = make();
    const parasaur = of(dinos, 'parasaur')[0];
    dinos.threats = () => [{ x: parasaur.x + 20, z: parasaur.z }];
    run(dinos, [visitor(10880, 5480)], 1);
    expect(parasaur.state).toBe('call');
    expect(dinos.calls.some((c) => c.what === 'honk')).toBe(true);
  });
});

describe('putting a dinosaur to sleep', () => {
  it('takes far more for a brachiosaurus than a parasaurolophus, and it wakes with its strength back', () => {
    const dinos = make();
    const hits = (species: string) => {
      const d = of(dinos, species)[0];
      let n = 0;
      while (d.state !== 'asleep' && n < 200) {
        dinos.hit(d, 70, { x: 0, z: 0 });
        n++;
      }
      return n;
    };
    const brachio = hits('brachio'),
      parasaur = hits('parasaur');
    expect(parasaur).toBeLessThanOrEqual(4);
    expect(brachio).toBeGreaterThan(parasaur * 5);
    const asleep = of(dinos, 'parasaur')[0];
    run(dinos, [visitor(10880, 5480)], dinoRules.sleep - 1);
    expect(asleep.state).toBe('asleep');
    run(dinos, [visitor(10880, 5480)], 2);
    expect(asleep.state).not.toBe('asleep');
    expect(asleep.stamina).toBe(dinoRules.species.parasaur.stamina);
  });

  it('stays down for good under the park Apache’s guns, until the park is reset', () => {
    const dinos = make();
    const rex = of(dinos, 'rex')[0];
    for (let n = 0; n < 200 && rex.state !== 'asleep'; n++) dinos.targets(rex.x, rex.z, 5)[0].hit(70, { x: 0, z: 0 }, new V3(), false, 'gunship');
    expect(rex.state).toBe('asleep');
    run(dinos, [visitor(10880, 5480)], dinoRules.sleep * 4);
    expect(rex.state).toBe('asleep');
    dinos.reset();
    expect(of(dinos, 'rex')[0].state).not.toBe('asleep');
  });

  it('offers shots a target along its body that puts it to sleep, and is solid', () => {
    const dinos = make();
    const brachio = of(dinos, 'brachio')[0];
    place(brachio, paddocks[0].x, paddocks[0].z, 0);
    const targets = dinos.targets(brachio.x, brachio.z, 20).filter((t) => t.ref!.id === brachio.id);
    expect(targets.length).toBeGreaterThanOrEqual(3);
    for (const t of targets) expect(t.ref).toEqual({ on: 'dino', id: brachio.id });
    const before = brachio.stamina;
    targets[0].hit(100, { x: 0, z: 0 }, new V3(brachio.x, 3, brachio.z), false, 'rifle');
    expect(brachio.stamina).toBe(before - 100);
    // Solid at its legs; you can walk under its belly between them.
    const circles = dinos.obstacles(brachio.x, brachio.z, 10).flatMap((o) => o.circles);
    expect(circles.length).toBeGreaterThan(1);
    expect(circles.every((c) => Math.hypot(c.x - brachio.x, c.z - brachio.z) > c.radius + 0.5)).toBe(true);
  });
});

describe('dinosaurs on the home network', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
  const host = new TownHost(world);
  const brachio = host.systems.dinos!.dinos.find((d) => d.species === 'brachio')!;
  const foot = (x: number, z: number): FootPose => ({ k: 'foot', x, y: world.ground(x, z, 1e4).y, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
  const sam = foot(brachio.x + 12, brachio.z);
  host.pose('sam', sam, 1);
  host.step(1 / 30, 1);
  const device = townSystems(world, { cars: 50, people: 80, benches: [], night: () => false });
  const feed = new TownFeed();
  const sent: TownEvent[] = [];
  const client = { town: feed, serverNow: () => 2, townEvent: (e: TownEvent) => sent.push(e) } as unknown as LobbyClient;
  const shared = new SharedTown(device, () => client, testGame());

  it('reach a player near the island and mirror onto their device where the server has them', () => {
    const snapshot = host.snapshot('sam')!;
    const list = snapshot.dinos as { i: number; sp: string; x: number; z: number }[];
    expect(list.length).toBeGreaterThan(0);
    feed.add(1, snapshot);
    shared.step(1 / 60, { ...testGame().town(), vehicles: [] });
    const mine = device.dinos!.dinos.find((d) => d.id === brachio.id)!;
    expect(mine.x).toBeCloseTo(brachio.x, 1);
    expect(mine.species).toBe('brachio');
    expect(device.dinos!.dinos.length).toBe(list.length);
  });

  it('count a hit and a feeding on the server', () => {
    const before = brachio.stamina;
    shared.hit({ on: 'dino', id: brachio.id }, 70, { x: 1, z: 0 }, new V3(brachio.x, 3, brachio.z), false);
    host.event('sam', parseTownEvent(sent.at(-1))!);
    expect(brachio.stamina).toBe(before - 70);
    Object.assign(brachio, { state: 'graze', timer: 30 });
    shared.use({ on: 'dino', id: brachio.id });
    const event = parseTownEvent(sent.at(-1))!;
    expect(event).toEqual({ k: 'use', on: 'dino', id: brachio.id });
    host.pose('sam', foot(brachio.x + 10, brachio.z), 2);
    host.event('sam', event);
    expect(brachio.state).toBe('eat');
  });

  it('run the island story for everyone, ending it only for the host', () => {
    const ranger = { x: 9983, z: 4310 };
    host.pose('sam', foot(ranger.x + 1.8, ranger.z), 1);
    host.hostId = 'dad';
    expect(host.event('sam', { k: 'use', on: 'story', id: 0 })?.note).toBe('started the island story.');
    expect(host.state.get('bo:stage')).toBe('tour');
    // Not the host: it goes on.
    expect(host.event('sam', { k: 'use', on: 'story', id: 99 })?.note).toBeUndefined();
    expect(host.state.get('bo:stage')).toBe('tour');
    host.hostId = 'sam';
    expect(host.event('sam', { k: 'use', on: 'story', id: 99 })?.note).toBe('ended the island story.');
    expect(host.state.get('bo:stage')).toBe('off');
    // None of it during a match.
    host.matching = true;
    expect(host.event('sam', { k: 'use', on: 'story', id: 0 })).toBeUndefined();
    expect(host.state.get('bo:stage')).toBe('off');
    host.matching = false;
  });
});

// Audit AI3: dinosaurs never checked for buildings, so a herd loose in town walked through houses,
// and nothing kept them out of each other.
describe('dinosaurs among buildings and each other', () => {
  it('slide along a building in their way instead of walking through it', () => {
    // A house 20 m square between a triceratops and where it's going, out on open ground.
    const box: [number, number, number, number, number] = [11990, 6990, 12010, 7010, 8];
    const dinos = new Dinosaurs(park, flatWorld({ height: () => 0, boxes: [box] }), { seed: 45 });
    const d = of(dinos, 'trike')[0];
    place(d, 12000, 6960);
    const { radius } = Dinosaurs.size(d);
    // Aimed past the house's corner: it slides along the wall and round.
    const to = { x: 12016, z: 7040 };
    let worst = 0;
    for (let i = 0; i < 30 * 60; i++) {
      dinos.move(d, 1 / 30, to, dinoRules.species.trike.walk);
      // How far it got into the house, past touching it.
      const inX = Math.min(d.x + radius - box[0], box[2] - (d.x - radius));
      const inZ = Math.min(d.z + radius - box[1], box[3] - (d.z - radius));
      worst = Math.max(worst, Math.min(inX, inZ));
    }
    expect(worst).toBeLessThan(0.5);
    // And it got round to the far side.
    expect(d.z).toBeGreaterThan(box[3]);
    // Head on into the wall it's blocked, as at a fence, so it can think again.
    place(d, 12000, 6960);
    let blocked = false;
    for (let i = 0; i < 30 * 30 && !blocked; i++) blocked = !dinos.move(d, 1 / 30, { x: 12000, z: 7040 }, dinoRules.species.trike.walk);
    expect(blocked).toBe(true);
    expect(d.z).toBeLessThan(box[1]);
  });

  it('push apart when two of a herd stand in the same place', () => {
    const dinos = make();
    const [a, b] = of(dinos, 'trike');
    // Both out of the pens, on the same spot, with nobody about to stir them.
    place(a, 12000, 7000);
    place(b, 12000.5, 7000);
    const { radius } = Dinosaurs.size(a);
    run(dinos, [visitor(park.gate.x, park.gate.z)], 3);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(radius * 2 * 0.9);
  });
});

describe('a dinosaur’s walked distance (its gait)', () => {
  it('keeps the young brachiosaur in step across the eight-stride wrap', () => {
    const herd = make();
    const d = herd.dinos.find((q) => q.young)!;
    const model = dinoModel(d.species);
    const { x, z } = paddocks[0];
    Object.assign(d, { x, z, yaw: 0, state: 'walk', speed: dinoRules.species.brachio.walk, timer: 10, target: { x, z: z - 20 }, distance: 8 * model.stride - 0.01 });
    const before = dinoPose(model, dinoPoseInputs(d, 0));
    herd.step(1 / 30, town([visitor(park.gate.x, park.gate.z)]));
    const after = dinoPose(model, dinoPoseInputs(d, 1 / 30));
    expect(d.distance).toBeLessThan(0.2);
    expect(d.distance + 0.01).toBeCloseTo(d.speed / 30 / youngSize, 5);
    for (const leg of model.legs) expect(Math.abs(after.joints[leg.upper][0] - before.joints[leg.upper][0])).toBeLessThan(3);
  });

  it('counts the ground it covers once, starting over every 8 strides', () => {
    const dinos = make();
    const d = dinos.dinos.find((q) => !q.young && q.species !== 'ptero' && q.species !== 'mosa')!;
    const stride = dinoModel(d.species).stride;
    const t = town([visitor(d.x + 30, d.z)]);
    let walked = 0,
      covered = 0;
    for (let s = 0; s < 60; s += 1 / 30) {
      const [x, z, was] = [d.x, d.z, d.distance];
      t.time += 1 / 30;
      dinos.step(1 / 30, t);
      covered += Math.hypot(d.x - x, d.z - z);
      walked += d.distance >= was ? d.distance - was : d.distance + 8 * stride - was;
      expect(d.distance).toBeLessThan(8 * stride);
    }
    expect(covered).toBeGreaterThan(5);
    expect(walked / covered).toBeGreaterThan(0.85);
    expect(walked / covered).toBeLessThan(1.15);
  });
});
