import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blastDistance, blastRules, falloff, toughness, toughnessOf } from '../../src/gameplay/explosions';
import { modelIds, specs, type ModelId } from '../../src/gameplay/vehicles';
import { conditionLoss } from '../../src/gameplay/damage';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { buildEdge, Kind, type MapJson } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import { Plane } from '../../src/physics/plane';
import type { Simulation, VehicleEntry } from '../../src/gameplay/simulation';
import type { ParkingSpot } from '../../src/gameplay/fleet';
import { TownHost } from '../../src/net/town-host';
import { TownFeed } from '../../src/net/town-net';
import { SharedTown } from '../../src/net/shared-town';
import { townSystems } from '../../src/gameplay/town-setup';
import type { LobbyClient } from '../../src/net/client';
import type { FootPose } from '../../src/net/presence';
import { dt, hold, testGame } from './helpers';
import { readTerrain } from './map-files';

const trigger = new Set(['Mouse0']);
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};
const parked = (...spots: [string, ModelId, number, number][]): ParkingSpot[] => spots.map(([id, model, x, z]) => ({ id, model, x, z, yaw: 0 }));
/** Blows `e` up: more than enough damage to go past the overkill line. */
const blowUp = (game: Simulation, e: VehicleEntry) => game.damageVehicle(e, toughness(e.spec) * 3);

describe('toughness', () => {
  it('gives every vehicle its listed points', () => {
    const listed: Record<ModelId, number> = {
      maluch: 60,
      grpb: 110,
      wrc: 120,
      snowmobile: 60,
      plow: 300,
      tractor: 220,
      sleigh: 400,
      compact: 80,
      coupe: 90,
      hatchback: 85,
      minivan: 120,
      offroad: 140,
      pickup: 140,
      rstron: 150,
      humvee: 700,
      fireEngine: 260,
      wildland: 220,
      bus: 240,
      schoolBus: 220,
      transporter: 270,
      tank: 6000,
      apache: 400,
      f16: 200,
      sedan: 100,
      police: 160,
      sport: 90,
      formula: 90,
      suv: 130,
      wagon: 100,
      rs6: 120,
      nightcar: 250,
      webcar: 160,
      bmx: 40,
      roadBike: 40,
      mountainBike: 40,
      scooter: 40,
      dirtBike: 50,
      sportBike: 50,
      cruiser: 60,
      plane: 70,
      cub: 50,
      glider: 30,
      gyro: 70,
      beaver: 90,
      spooky: 300,
      tanker: 300,
      md500: 70,
      jet: 120,
      runabout: 90,
      seaPickle: 90,
      speedboat: 140,
      jetski: 60,
      sloop: 100,
      yacht: 300,
    };
    for (const id of modelIds) expect([id, toughness(specs[id])]).toEqual([id, listed[id]]);
    expect(toughnessOf.police).toBe(160);
  });

  it('makes the same crash cost the Maluch 30% and a sedan 18%', () => {
    const game = testGame();
    const maluch = game.entry('maluch')!,
      sedan = game.entry('sedan')!;
    game.damageVehicle(maluch, conditionLoss(10));
    game.damageVehicle(sedan, conditionLoss(10));
    expect(maluch.condition).toBeCloseTo(70, 6);
    expect(sedan.condition).toBeCloseTo(82, 6);
  });
});

describe('blast falloff', () => {
  it('is full at the center, half at half the radius, and nothing at the edge', () => {
    expect(falloff(0, 10)).toBe(1);
    expect(falloff(5, 10)).toBeCloseTo(0.5, 9);
    expect(falloff(10, 10)).toBe(0);
    expect(falloff(14, 10)).toBe(0);
  });

  it('measures to the nearest point of a target', () => {
    const t = { x: 5, z: 0, y0: 0, y1: 2, radius: 1 };
    expect(blastDistance(t, new V3(0, 1, 0))).toBeCloseTo(4, 9);
    expect(blastDistance(t, new V3(5, 1, 0))).toBe(0);
    // Above the top: the height counts too.
    expect(blastDistance(t, new V3(5, 5, 0))).toBeCloseTo(3, 9);
  });
});

describe('blasts on other players', () => {
  // A rival's car is three cylinders sharing one hit; a hero's blast wrapped each part in its
  // own evening-out, so the blast counted three times.
  it('hit another player’s car once, whatever its parts, hero or not', () => {
    for (const hero of [null, 'steelsuit'] as const) {
      const game = testGame({}, []);
      game.resume();
      game.hero = hero;
      const hits: number[] = [];
      const onHit = (damage: number) => void hits.push(damage);
      game.rivals = { targets: () => [-1.5, 0, 1.5].map((z) => ({ kind: 'vehicle' as const, x: 4, z, y0: 0, y1: 1.5, radius: 0.9, hit: onHit })) };
      game.blast(new V3(0, 0.5, 0), { damage: 100, radius: 8, shove: 5 });
      expect(hits, String(hero)).toHaveLength(1);
    }
  });
});

describe('catching fire', () => {
  it('sets a vehicle at 0% on fire, and it explodes 5 s later, not before', () => {
    const game = testGame({}, parked(['sedan', 'sedan', 20, -10]));
    game.resume();
    const sedan = game.entry('sedan')!;
    game.damageVehicle(sedan, 100);
    expect(sedan.condition).toBe(0);
    expect(sedan.burning).toBeCloseTo(blastRules.fuse, 6);
    run(game, blastRules.fuse - 0.1);
    expect(sedan.burnt).toBeFalsy();
    expect(game.blasts).toHaveLength(0);
    run(game, 0.2);
    expect(sedan.burnt).toBe(true);
    expect(sedan.burning).toBeUndefined();
    expect(game.blasts.filter((b) => b.big)).toHaveLength(1);
    // Nothing more happens to a burnt wreck.
    game.damageVehicle(sedan, 500);
    run(game, 1);
    expect(game.blasts.filter((b) => b.big)).toHaveLength(1);
  });

  it('blows the Maluch up at once with a rocket, while a sedan survives one and blows up on the second', () => {
    const game = testGame({}, parked(['maluch', 'maluch', 0, -40], ['sedan', 'sedan', 40, -40]));
    game.resume();
    const fire = (x: number) => {
      game.rockets.push({
        position: new V3(x, 0.7, -25),
        velocity: new V3(0, 0, -70),
        travelled: 0,
      });
      run(game, 0.5);
    };
    fire(0);
    expect(game.entry('maluch')!.burnt).toBe(true);
    const sedan = game.entry('sedan')!;
    fire(40);
    expect(sedan.burnt).toBeFalsy();
    expect(sedan.condition).toBeGreaterThan(0);
    expect(sedan.condition).toBeLessThan(30);
    fire(40);
    expect(sedan.burnt).toBe(true);
  });

  it('never sets a bicycle on fire', () => {
    const game = testGame({}, parked(['bmx', 'bmx', 10, 0]));
    game.resume();
    const bmx = game.entry('bmx')!;
    game.damageVehicle(bmx, 500);
    expect(bmx.condition).toBe(0);
    expect(bmx.burning).toBeUndefined();
    run(game, blastRules.fuse + 1);
    expect(bmx.burnt).toBeFalsy();
  });
});

describe('blast damage', () => {
  it('hurts you and throws you in a tumble 5 m away, and not 17 m away', () => {
    const near = testGame({}, parked(['sedan', 'sedan', 5, -5.3]));
    near.resume();
    blowUp(near, near.entry('sedan')!);
    run(near, 0.3);
    expect(near.entry('sedan')!.burnt).toBe(true);
    expect(near.health).toBeLessThan(70);
    expect(near.walker.tumble).not.toBeNull();

    const far = testGame({}, parked(['sedan', 'sedan', 5, -17]));
    far.resume();
    blowUp(far, far.entry('sedan')!);
    run(far, 0.3);
    expect(far.entry('sedan')!.burnt).toBe(true);
    expect(far.health).toBe(100);
    expect(far.walker.tumble).toBeNull();
  });

  it('throws you out, hurt, when the car you are in explodes', () => {
    const game = testGame();
    game.resume();
    game.interact();
    expect(game.mode).toBe('maluch');
    const maluch = game.entry('maluch')!;
    game.damageVehicle(maluch, 60);
    expect(maluch.burning).toBeGreaterThan(0);
    hold(game, [], 0.1);
    expect(game.notice).toMatch(/On fire/);
    hold(game, [], blastRules.fuse);
    expect(maluch.burnt).toBe(true);
    expect(game.mode).toBe('foot');
    expect(game.health).toBeLessThanOrEqual(100 - blastRules.eject);
  });

  it('sets off a badly damaged car beside it a moment later, and leaves one 30 m away alone', () => {
    const game = testGame({}, parked(['a', 'sedan', 0, -50], ['b', 'sedan', 4, -50], ['c', 'sedan', 32, -50]));
    game.resume();
    const [a, b, c] = ['a', 'b', 'c'].map((id) => game.entry(id)!);
    b.condition = 30;
    blowUp(game, a);
    run(game, blastRules.chain + 0.05);
    expect(a.burnt).toBe(true);
    expect(b.burnt).toBeFalsy();
    expect(b.burning).toBeGreaterThan(0);
    run(game, blastRules.chain + 0.05);
    expect(b.burnt).toBe(true);
    expect(c.condition).toBe(100);
    expect(game.blasts.filter((x) => x.big)).toHaveLength(2);
  });

  it('shoves a car beside it away and up', () => {
    const game = testGame({}, parked(['a', 'sedan', 0, -50], ['b', 'suv', 4.5, -50]));
    game.resume();
    const a = game.entry('a')!,
      b = game.entry('b')!;
    const start = b.physics.body.position;
    blowUp(game, a);
    let rose = 0;
    for (let t = 0; t < 1; t += dt) {
      game.step(dt, new Set());
      rose = Math.max(rose, b.physics.body.position.y - start.y);
    }
    expect(a.burnt).toBe(true);
    expect(b.condition).toBeLessThan(100);
    expect(b.burnt).toBeFalsy();
    expect(b.physics.body.position.x - start.x).toBeGreaterThan(0.3);
    expect(rose).toBeGreaterThan(0.05);
  });

  // A blast threw vehicles bodily, but never tipped one over (finding 4.15).
  it('rolls a car beside a big blast away from it, and barely tilts a tank', () => {
    const tipped = (model: ModelId) => {
      const game = testGame({}, parked(['b', model, 3.5, -50]), );
      game.resume();
      run(game, 0.5);
      const b = game.entry('b')!;
      game.blast(new V3(0, 0.6, -50), { damage: 20, radius: 10, shove: 12 });
      let least = 1,
        leanedAway = false;
      for (let t = 0; t < 1.5; t += dt) {
        game.step(dt, new Set());
        const up = b.physics.body.up;
        least = Math.min(least, up.y);
        // The top tips away from the blast (east, +x), its near side lifted.
        if (up.y < 0.95) leanedAway ||= up.x > 0;
      }
      return { least, leanedAway };
    };
    const sedan = tipped('sedan');
    expect(sedan.least).toBeLessThan(0.5);
    expect(sedan.leanedAway).toBe(true);
    expect(tipped('tank').least).toBeGreaterThan(0.95);
  });
});

/** One long north–south street with the player standing on it at z = 0, facing north. */
function street() {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = {
    nodes,
    edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)],
  };
  const game = testGame({}, parked(['maluch', 'maluch', 30, 0]));
  game.resume();
  const traffic = new Traffic(network, game.world, {
    cars: 0,
    people: 0,
    seed: 2,
  });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  return { game, traffic, edge: network.edges[0] };
}

describe('NPC cars', () => {
  it('stop a sedan with five pistol hits, burn, explode 5 s later and knock over someone beside it', () => {
    const { game, traffic, edge } = street();
    const car = traffic.addCar(edge, true, 200 + 12, 'cautious');
    Object.assign(car, {
      style: 'sedan',
      health: toughnessOf.sedan,
      speed: 0,
      stunned: 1e9,
    });
    game.walker.x = car.x;
    run(game, dt);
    game.lookPitch = -0.03;
    game.selectWeapon('pistol');
    run(game, 0.22 * 4 + 0.05, trigger);
    game.selectWeapon(null);
    expect(car.disabled).toBe(true);
    expect(car.fire).toBeGreaterThan(0);
    // Someone standing by the car, out of the way of the shots.
    const p = traffic.addPerson(edge, true, 200 + 12);
    Object.assign(p, { dog: null, cycle: null, pace: 0.0001 });
    p.side = p.baseSide = 3;
    run(game, blastRules.fuse);
    expect(car.burnt).toBe(true);
    expect(game.blasts.some((b) => b.big)).toBe(true);
    expect(p.down).toBeGreaterThan(0);
  });

  it('take eight pistol hits to stop a police cruiser', () => {
    const { traffic, edge } = street();
    const car = traffic.addCar(edge, true, 200 + 12, 'cautious');
    Object.assign(car, { style: 'police', health: toughnessOf.police });
    for (let i = 0; i < 7; i++) traffic.damageCar(car, 20);
    expect(car.disabled).toBe(false);
    traffic.damageCar(car, 20);
    expect(car.disabled).toBe(true);
  });
});

describe('aircraft', () => {
  it('take rifle hits, catch fire at 0% and explode, falling out of the sky', () => {
    const game = testGame({}, parked(['plane', 'plane', 0, -12]));
    game.resume();
    const plane = game.entry('plane')!;
    game.lookPitch = -0.05;
    game.selectWeapon('rifle');
    run(game, dt, trigger);
    expect(plane.condition).toBeLessThan(100);
    game.damageVehicle(plane, 70);
    expect(plane.burning).toBeGreaterThan(0);
    run(game, blastRules.fuse + 0.1);
    expect(plane.burnt).toBe(true);
    expect((plane.physics as Plane).crashed).toBe(true);
  });
});

describe('towing a wreck', () => {
  it('brings an exploded car back at 100%, not burning and not burnt', () => {
    const game = testGame();
    game.resume();
    game.interact();
    const maluch = game.entry('maluch')!;
    blowUp(game, maluch);
    hold(game, [], 0.5);
    expect(maluch.burnt).toBe(true);
    expect(game.mode).toBe('foot');
    // Back in the shell once you're up again, and tow it home.
    hold(game, [], 5);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    game.reset();
    expect(maluch.condition).toBe(100);
    expect(maluch.burnt).toBeFalsy();
    expect(maluch.burning).toBeUndefined();
    hold(game, ['KeyW'], 2);
    expect(game.car!.speed).toBeGreaterThan(3);
  });
});

describe('explosions in a shared town', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const foot = (x: number, z: number, y = 0): FootPose => ({
    k: 'foot',
    x,
    y,
    z,
    yaw: 0,
    fw: 0,
    sd: 0,
    vy: 0,
    air: false,
    swim: false,
    dive: false,
    fall: 0,
    open: 0,
    w: null,
    pitch: 0,
    tq: null,
  });

  it('burns and blows up a shot NPC car on the server, and the mirror reports one explosion', () => {
    const h = TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const at = h.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
    let now = 0;
    const step = (seconds: number, pose: () => FootPose) => {
      for (let t = 0; t < seconds; t += 1 / 30) {
        now += 1 / 30;
        h.pose('sam', pose(), now);
        h.step(1 / 30, now);
      }
    };
    step(10, () => foot(at.x, at.z, h.world.ground(at.x, at.z, 500).y));
    const car = h.systems.traffic.cars.find((c) => !specs[c.style].bike && Math.hypot(c.x - at.x, c.z - at.z) < 600)!;
    const stand = () => foot(car.x + 3, car.z, car.y);
    step(1 / 30, stand);
    h.event('sam', {
      k: 'hit',
      on: 'car',
      id: car.id,
      dmg: toughnessOf[car.style],
      push: [0, 0],
      at: [car.x, car.y + 1, car.z],
      melee: false,
    });
    step(1 / 30, stand);
    const burning = h.snapshot('sam')!.cars.find((c) => c.i === car.id)!;
    expect(burning.fi).toBe(1);
    expect(burning.bu).toBeUndefined();

    const device = townSystems(h.world, {
      cars: 50,
      people: 80,
      benches: [],
      night: () => false,
    });
    const feed = new TownFeed();
    const client = {
      town: feed,
      serverNow: () => now + 1,
      townEvent: () => {},
    } as unknown as LobbyClient;
    const sim = testGame();
    const shared = new SharedTown(device, () => client, sim);
    const mirror = () => {
      feed.add(now, h.snapshot('sam')!);
      shared.step(1 / 60, { ...sim.town(), vehicles: [] });
    };
    mirror();
    expect(device.traffic.cars.find((c) => c.id === car.id)!.fire).toBeGreaterThan(0);
    expect(shared.explosions).toHaveLength(0);

    step(blastRules.fuse + 0.2, stand);
    expect(car.burnt).toBe(true);
    expect(h.snapshot('sam')!.cars.find((c) => c.i === car.id)!.bu).toBe(1);
    mirror();
    mirror();
    expect(shared.explosions).toHaveLength(1);
    expect(shared.explosions[0].remote).toBe(true);
    expect(Math.hypot(shared.explosions[0].x - car.x, shared.explosions[0].z - car.z)).toBeLessThan(3);
    // Loading the real town and running it takes a while on a busy machine.
  }, 120_000);
});
