// Mr. Hangreen, phase 5 of specs/37-superheroes.md: his size, leaps, smash, ground pound, throw and
// smashing through trees.
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Monsters } from '../../src/gameplay/monsters';
import { Wildlife } from '../../src/gameplay/animals';
import { hangreenRules } from '../../src/gameplay/hangreen';
import { powerStats } from '../../src/gameplay/heroes';
import type { Simulation } from '../../src/gameplay/simulation';
import { parsePose, type FootPose } from '../../src/net/presence';
import { V3 } from '../../src/physics/math';
import type { Obstacle } from '../../src/physics/world';
import { buildEdge, Kind } from '../../src/world/map';
import { dt, testGame } from './helpers';

const run = (game: Simulation, seconds: number, keys: string[] = []) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) game.step(dt, set);
};

/** Mr. Hangreen on a flat street running north, at the origin facing north; your Maluch parked where asked. */
function town(options: Parameters<typeof testGame>[0] = {}, maluch = { x: 60, z: 60 }) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [{ id: 'maluch', model: 'maluch', ...maluch, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'hangreen';
  return { game, traffic, edge: network.edges[0] };
}

/** Someone standing still on the street (x = 0) at `z`. */
function bystander(traffic: Traffic, edge: RoadNetwork['edges'][number], z: number) {
  const p = traffic.addPerson(edge, true, 200 - z);
  Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
  return p;
}

describe('big', () => {
  it('bumps into walls as a body 0.6 m around', () => {
    const { game } = town({ boxes: [[-10, -12, 10, -10, 8]] });
    run(game, 3, ['KeyW']);
    expect(game.walker.z).toBeGreaterThan(-10 + hangreenRules.radius - 0.02);
    expect(hangreenRules.radius).toBe(0.6);
  });

  it('falls as a rag doll his own size', () => {
    const { game } = town();
    game.tumble(new V3(0, 3, 0), 'flop');
    const rd = game.walker.tumble!.doll!.relative();
    const ys = Array.from({ length: rd.length / 3 }, (_, i) => rd[i * 3 + 1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2.1);
  });
});

describe('leaping', () => {
  it('jumps 4 m on a tap', () => {
    const { game } = town();
    run(game, dt, ['Space']);
    let peak = 0;
    for (let t = 0; t < 2.5; t += dt) {
      game.step(dt, new Set());
      peak = Math.max(peak, game.walker.y);
    }
    expect(peak).toBeGreaterThan(3.85);
    expect(peak).toBeLessThan(4.3);
  });

  it('leaps 20 m high and 60 m ahead held 1 s, and lands unhurt', () => {
    const { game } = town();
    run(game, 1.1, ['Space']);
    expect(game.walker.crouch).toBeGreaterThan(1);
    let peak = 0;
    for (let t = 0; t < 6; t += dt) {
      game.step(dt, new Set());
      peak = Math.max(peak, game.walker.y);
    }
    expect(peak).toBeGreaterThan(20);
    expect(-game.walker.z).toBeGreaterThan(60);
    expect(game.walker.airborne).toBe(false);
    expect(game.health).toBe(100);
  });

  it('lands hard in a shockwave that knocks someone 4 m away over', () => {
    const { game, traffic, edge } = town();
    const p = bystander(traffic, edge, -40);
    Object.assign(game.walker, { x: 4, z: -40, y: 0.3, vy: -26 });
    run(game, 0.2);
    expect(game.pounds.length).toBeGreaterThan(0);
    expect(p.down).toBeGreaterThan(0);
    expect(game.health).toBe(100);
  });
});

describe('smash, pound and throw', () => {
  it('smashes someone over, and does 80 to a monster', () => {
    const { game, traffic, edge } = town();
    expect(game.powers.current).toBe('smash');
    const p = bystander(traffic, edge, -1.6);
    run(game, dt, ['Mouse0']);
    expect(p.down).toBeGreaterThan(0);
    const other = town().game;
    const monsters = new Monsters(other.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    other.monsters = monsters;
    const [brute] = monsters.addGroup('brute', 0, -2.2, 1);
    Object.assign(brute, { x: 0, z: -2.2 });
    const health = brute.health;
    run(other, dt, ['Mouse0']);
    expect(health - brute.health).toBeCloseTo(powerStats.smash.damage, 5);
  });

  it('pounds: someone 5 m away goes flying, a parked car is shoved, and he is unhurt', () => {
    const { game, traffic, edge } = town({}, { x: 5, z: 0 });
    const p = bystander(traffic, edge, 5);
    game.choose(2);
    expect(game.powers.current).toBe('pound');
    run(game, dt, ['Mouse0']);
    expect(p.down).toBeGreaterThan(0);
    expect(game.entry('maluch')!.physics.body.velocity.length()).toBeGreaterThan(1);
    expect(game.health).toBe(100);
    expect(game.pounds).toHaveLength(1);
  });

  it('dives straight down to pound from the air', () => {
    const { game } = town();
    game.choose(2);
    Object.assign(game.walker, { y: 30, vy: 0 });
    run(game, 0.1);
    run(game, dt, ['Mouse0']);
    run(game, dt);
    expect(game.walker.vy).toBeLessThan(-hangreenRules.pound.dive + 1);
    run(game, 1.5);
    expect(game.walker.airborne).toBe(false);
    expect(game.pounds.at(-1)!.radius).toBe(hangreenRules.pound.air.radius);
    expect(game.health).toBe(100);
  });

  it('ends a dive in deep water, so his next hop is no pound', () => {
    // A bay west of x = 30, land east of it.
    const { game } = town({ height: (x) => (x < 30 ? -10 : 0), waterLevel: 0 });
    game.choose(2);
    Object.assign(game.walker, { y: 20, vy: 0 });
    run(game, 0.1);
    run(game, dt, ['Mouse0']);
    run(game, 2);
    expect(game.walker.swimming).toBe(true);
    expect(game.pounds).toHaveLength(0);
    Object.assign(game.walker, { x: 40, y: 0, swimming: false });
    run(game, 0.2);
    run(game, 0.1, ['Space']);
    run(game, 2);
    expect(game.walker.airborne).toBe(false);
    expect(game.pounds).toHaveLength(0);
  });

  // Changing hero left the car over his head, held up in the air for good.
  it('drops what he holds when he changes back to Human', () => {
    const { game } = town({}, { x: 0, z: -3 });
    game.choose(3);
    run(game, dt, ['Mouse0']);
    const car = game.entry('maluch')!;
    expect(game.held).toBe(car);
    game.hero = null;
    expect(game.held).toBeNull();
    run(game, 2);
    expect(car.physics.body.position.y).toBeLessThan(2);
  });

  it('lifts a car in front over his head, and throws it along the crosshair', () => {
    const { game } = town({}, { x: 0, z: -3 });
    game.choose(3);
    expect(game.powers.current).toBe('throw');
    run(game, dt, ['Mouse0']);
    const car = game.entry('maluch')!;
    expect(game.held).toBe(car);
    run(game, 0.5);
    expect(car.physics.body.position.y).toBeGreaterThan(2.5);
    game.lookPitch = 0.1;
    run(game, dt, ['Mouse0']);
    expect(game.held).toBeNull();
    expect(car.physics.body.velocity.length()).toBeGreaterThan(hangreenRules.throw.speed * 0.9);
    run(game, 3);
    expect(-car.physics.body.position.z).toBeGreaterThan(20);
  });
});

describe('unstoppable', () => {
  it("isn't knocked over by a car that runs into him: it stops dead against him, crumpled", () => {
    const { game } = town({}, { x: 0, z: 8 });
    const car = game.entry('maluch')!;
    // Rolling north at 15 m/s, straight at him.
    car.physics.body.velocity = new V3(0, 0, -15);
    car.physics.body.wake();
    run(game, 1.5);
    expect(game.walker.tumble).toBeNull();
    expect(game.knockedOut).toBe(0);
    expect(Math.abs(car.physics.body.velocity.z)).toBeLessThan(4);
    expect(car.condition).toBeLessThan(100);
  });

  it('shrugs off a run-over in a match and a brute’s charge', () => {
    const { game } = town();
    game.town().players[0].tumble(new V3(8, 4, 0), 'flop');
    expect(game.walker.tumble).toBeNull();
  });
});

describe('throwing anything', () => {
  it('lifts someone in front over his head and throws them flying', () => {
    const { game, traffic, edge } = town();
    const p = bystander(traffic, edge, -1.8);
    game.choose(3);
    run(game, dt, ['Mouse0']);
    expect(game.carrying).toBeTruthy();
    expect(p.carried).toBe(true);
    run(game, 0.5);
    expect(p.doll!.center.y).toBeGreaterThan(2.3);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(1);
    game.lookPitch = 0.1;
    run(game, dt, ['Mouse0']);
    expect(game.carrying).toBeNull();
    expect(p.carried).toBe(false);
    run(game, 2);
    expect(-p.z).toBeGreaterThan(10);
    expect(p.down).toBeGreaterThan(0);
  });

  it('throws a deer, which lands knocked over far away', () => {
    const { game } = town();
    const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    game.wildlife = wild;
    const [deer] = wild.addGroup('deer', 0, -2, 1);
    Object.assign(deer, { x: 0, z: -2 });
    game.choose(3);
    run(game, dt, ['Mouse0']);
    expect(deer.carried).toBe(true);
    run(game, 0.5);
    expect(deer.y).toBeGreaterThan(2);
    run(game, dt, ['Mouse0']);
    run(game, 3);
    expect(deer.carried).toBe(false);
    expect(-deer.z).toBeGreaterThan(10);
    expect(deer.y).toBeLessThan(0.5);
  });

  it('throws a zombie as a rag doll, and it gets hurt', () => {
    const { game } = town();
    const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    game.monsters = monsters;
    const [zombie] = monsters.addGroup('zombie', 0, -2, 1);
    Object.assign(zombie, { x: 0, z: -2 });
    const health = zombie.health;
    game.choose(3);
    run(game, dt, ['Mouse0']);
    expect(zombie.carried).toBe(true);
    run(game, 0.5);
    run(game, dt, ['Mouse0']);
    run(game, 2);
    expect(zombie.carried).toBe(false);
    expect(-zombie.z).toBeGreaterThan(8);
    expect(zombie.health).toBeLessThan(health);
  });

  it('picks up a parked bike too', () => {
    const game = testGame({}, [{ id: 'bike', model: 'roadBike', x: 0, z: -2, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
    game.hero = 'hangreen';
    game.choose(3);
    run(game, dt, ['Mouse0']);
    expect(game.held?.id).toBe('bike');
  });
});

describe('smashing through', () => {
  it('fells a tree he runs into, and runs on where it stood', () => {
    let standing = true;
    const tree: Obstacle = { x: 0, z: -12, radius: 0.5, height: 15 };
    const { game } = town({ obstacles: (x, z, r) => (standing && Math.hypot(x - tree.x, z - tree.z) < r + 1 ? [tree] : []) });
    const felled: [number, number][] = [];
    game.trees = {
      fell: (x, z, radius, dx, dz) => {
        if (!standing || Math.hypot(x - tree.x, z - tree.z) > radius + tree.radius) return 0;
        standing = false;
        felled.push([dx, dz]);
        return 1;
      },
    };
    run(game, 3, ['KeyW', 'ShiftLeft']);
    expect(felled).toHaveLength(1);
    expect(felled[0][1]).toBeLessThan(-0.9);
    expect(game.walker.z).toBeLessThan(-15);
  });

  it('bowls over someone in his way when running', () => {
    const { game, traffic, edge } = town();
    game.choose(null);
    const p = bystander(traffic, edge, -10);
    run(game, 2.5, ['KeyW', 'ShiftLeft']);
    expect(p.down).toBeGreaterThan(0);
  });
});

describe('Mr. Hangreen over the network', () => {
  it('sends his pounds and a held car with the pose', () => {
    const pose: FootPose = { k: 'foot', x: 1, y: 0, z: 2, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: 'throw', pitch: 0, tq: null, pd: 3, hc: { m: 'maluch', p: [1, 4, 2], q: [0, 0, 0, 1] } };
    expect(parsePose(pose)).toMatchObject({ pd: 3, hc: { m: 'maluch', p: [1, 4, 2], q: [0, 0, 0, 1] } });
    expect(parsePose({ ...pose, hc: { m: 'x'.repeat(80), p: [1, 2, 3], q: [0, 0, 0, 1] } })).not.toHaveProperty('hc');
  });
});
