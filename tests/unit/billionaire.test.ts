// Brooding Benevolent Billionaire, phase 4 of specs/37-superheroes.md: wingblades, gliding, the grappling gun and the Nightcar.
import { mountStats } from '../../src/gameplay/garage';
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wildlife } from '../../src/gameplay/animals';
import { capeRules } from '../../src/gameplay/cape';
import { toughnessOf } from '../../src/gameplay/explosions';
import { powerStats } from '../../src/gameplay/heroes';
import { specs } from '../../src/gameplay/vehicles';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import { Match, matchRules } from '../../src/net/match';
import { parsePose, type FootPose } from '../../src/net/presence';
import { buildEdge, Kind } from '../../src/world/map';
import { dt, testGame } from './helpers';

const run = (game: Simulation, seconds: number, keys: string[] = []) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) game.step(dt, set);
};

/** Brooding Benevolent Billionaire on a flat street running north, at the origin facing north. */
function town(options: Parameters<typeof testGame>[0] = {}) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [{ id: 'maluch', model: 'maluch', x: 60, z: 60, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'billionaire';
  return { game, traffic, edge: network.edges[0] };
}

/** High in the air over the street, falling, then Space: gliding. */
function glideFrom(game: Simulation, height = 80) {
  Object.assign(game.walker, { y: height, vy: 0 });
  run(game, 0.1);
  run(game, dt, ['Space']);
  run(game, dt);
}

describe('wingblades', () => {
  it('are ready, knock over someone 15 m ahead, and come back to his hand', () => {
    const { game, traffic, edge } = town();
    expect(game.powers.current).toBe('wingblade');
    const p = traffic.addPerson(edge, true, 215);
    Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
    game.lookPitch = -0.06;
    run(game, dt, ['Mouse0']);
    expect(game.wingblades).toHaveLength(1);
    run(game, 0.6);
    expect(p.down).toBeGreaterThan(0);
    expect(game.wingblades[0]?.back).toBe(true);
    run(game, 1.5);
    expect(game.wingblades).toHaveLength(0);
  });

  it('go every 0.5 s, and do 25 to a coyote', () => {
    const { game } = town();
    let thrown = 0;
    for (let t = 0; t < 0.9; t += dt) {
      const before = game.wingblades.length;
      game.step(dt, new Set(['Mouse0']));
      if (game.wingblades.length > before) thrown++;
    }
    expect(thrown).toBe(2);
    const other = town().game;
    const wild = new Wildlife(other.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    other.wildlife = wild;
    const [coyote] = wild.addGroup('coyote', 0, -10, 1);
    const health = coyote.health;
    other.lookPitch = -0.08;
    run(other, dt, ['Mouse0']);
    run(other, 0.5);
    expect(health - coyote.health).toBeCloseTo(powerStats.wingblade.damage, 5);
    expect(powerStats.wingblade.damage).toBe(25);
  });

  it('do 15 to another player in a match, and the server takes one from 40 m', () => {
    const { game } = town();
    game.inMatch = true;
    const log: [number, string | undefined][] = [];
    const rival: Target = { kind: 'person', x: 0, z: -12, y0: 0, y1: 1.8, radius: 0.4, hit: (n, _p, _pt, _m, w) => void log.push([n, w]) };
    game.rivals = { targets: () => [rival] };
    game.lookPitch = -0.05;
    run(game, dt, ['Mouse0']);
    run(game, 0.6);
    expect(log).toEqual([[15, 'wingblade']]);
    expect(matchRules.ranges.wingblade).toBe(powerStats.wingblade.range);
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.hitOk('a', 'b', 15, 'wingblade', { x: 0, z: 0 }, { x: 40, z: 0 }, () => null, 1)).toBe(true);
  });
});

describe('jumping', () => {
  it('jumps 4 m high, and lands unhurt', () => {
    const { game } = town();
    run(game, dt, ['Space']);
    let peak = 0;
    for (let t = 0; t < 2.5; t += dt) {
      game.step(dt, new Set());
      peak = Math.max(peak, game.walker.y);
    }
    expect(peak).toBeGreaterThan(3.85);
    expect(peak).toBeLessThan(4.15);
    expect(game.walker.airborne).toBe(false);
    expect(game.health).toBe(100);
  });
});

describe('gliding', () => {
  it('opens the cape on Space in the air: 12 m/s ahead, sinking 2.5 m/s', () => {
    const { game } = town();
    glideFrom(game);
    expect(game.walker.glide).toBeTruthy();
    run(game, 2);
    expect(game.walker.speed).toBeCloseTo(capeRules.glide.speed, 0);
    expect(game.walker.vy).toBeCloseTo(-capeRules.glide.sink, 0);
    expect(game.walker.z).toBeLessThan(-15);
  });

  it('dives on W and floats on S', () => {
    const dive = town().game,
      slow = town().game;
    glideFrom(dive);
    glideFrom(slow);
    run(dive, 2.5, ['KeyW']);
    run(slow, 2.5, ['KeyS']);
    expect(dive.walker.speed).toBeCloseTo(capeRules.dive.speed, 0);
    expect(dive.walker.vy).toBeCloseTo(-capeRules.dive.sink, 0);
    expect(slow.walker.speed).toBeCloseTo(capeRules.slow.speed, 0);
    expect(slow.walker.vy).toBeCloseTo(-capeRules.slow.sink, 0);
  });

  it('folds on Space again, and he drops', () => {
    const { game } = town();
    glideFrom(game);
    run(game, 0.5);
    run(game, dt, ['Space']);
    expect(game.walker.glide).toBeNull();
    run(game, 1);
    expect(game.walker.vy).toBeLessThan(-6);
  });

  it('lands him unhurt', () => {
    const { game } = town();
    glideFrom(game, 20);
    run(game, 10);
    expect(game.walker.airborne).toBe(false);
    expect(game.walker.glide).toBeNull();
    expect(game.health).toBe(100);
  });

  it('only jumps from the ground, and nobody else glides', () => {
    const { game } = town();
    run(game, dt, ['Space']);
    expect(game.walker.vy).toBeGreaterThan(0);
    expect(game.walker.glide).toBeFalsy();
    const other = town().game;
    other.hero = 'webshot';
    glideFrom(other);
    expect(other.walker.glide).toBeFalsy();
  });
});

describe('the grappling gun', () => {
  it('pulls him up over a wall, launches him and opens his cape', () => {
    const { game } = town({ boxes: [[-10, -21, 10, -19, 12]] });
    game.choose(2);
    expect(game.powers.current).toBe('grapple');
    game.lookPitch = 0.3;
    run(game, dt, ['Mouse0']);
    expect(game.walker.grapple).toBeTruthy();
    let peak = 0;
    for (let t = 0; t < 3; t += dt) {
      game.step(dt, new Set());
      peak = Math.max(peak, game.walker.y);
    }
    expect(peak).toBeGreaterThan(12 + capeRules.grapple.over - 0.5);
    expect(game.walker.grapple).toBeNull();
    expect(game.walker.glide).toBeTruthy();
  });

  it('does nothing aimed at the sky', () => {
    const { game } = town({ boxes: [[-10, -21, 10, -19, 12]] });
    game.choose(2);
    game.lookPitch = 1.0;
    run(game, dt, ['Mouse0']);
    expect(game.walker.grapple).toBeFalsy();
  });
});

describe('the Nightcar', () => {
  it('comes when Brooding Benevolent Billionaire calls, beside him, and comes again after he walks away', () => {
    const { game } = town();
    expect(game.callCar()).toBe(true);
    const car = game.entry('nightcar')!;
    expect(car.model).toBe('nightcar');
    const at = car.physics.body.position;
    // 6 m to his right (east, facing north), facing his way.
    expect(at.x).toBeCloseTo(capeRules.nightcar.aside, 0);
    expect(Math.abs(at.z)).toBeLessThan(1.5);
    expect(car.loadout?.weapon).toBe('guns');
    run(game, 0.5);
    Object.assign(game.walker, { x: -40, z: -60 });
    expect(game.callCar()).toBe(true);
    const back = game.entry('nightcar')!.physics.body.position;
    expect(Math.hypot(back.x - -40, back.z - -60)).toBeLessThan(8);
    // Nobody else can.
    const other = town().game;
    other.hero = 'steelsuit';
    expect(other.callCar()).toBe(false);
    expect(other.entry('nightcar')).toBeUndefined();
  });

  // Called again burning or wrecked, it came as it was, and blew up beside him.
  it('comes back good as new when called after it was wrecked or set on fire', () => {
    const { game } = town();
    expect(game.callCar()).toBe(true);
    const car = game.entry('nightcar')!;
    game.damageVehicle(car, 10_000);
    expect(car.burning !== undefined || car.burnt).toBe(true);
    Object.assign(game.walker, { x: -40, z: -60 });
    expect(game.callCar()).toBe(true);
    expect(car.burning).toBeUndefined();
    expect(car.burnt).toBe(false);
    expect(car.condition).toBe(100);
    expect(car.loadout?.ammo).toBe(mountStats.guns.ammo);
    run(game, 6);
    expect(game.blasts.filter((b) => b.big)).toHaveLength(0);
  });

  it('is fast, tough and seats two', () => {
    const spec = specs.nightcar;
    expect(spec.kind).toBe('car');
    if (spec.kind !== 'car') return;
    expect(spec.seats).toBe(2);
    expect(spec.power).toBe(520_000);
    expect(spec.topSpeed).toBeGreaterThanOrEqual(90);
    expect(spec.cornering).toBeCloseTo(1.15, 5);
    expect(toughnessOf.nightcar).toBe(250);
  });
});

describe('Brooding Benevolent Billionaire over the network', () => {
  it('sends gliding and the grappling line with the pose', () => {
    const pose: FootPose = { k: 'foot', x: 1, y: 30, z: 2, yaw: 0, fw: 12, sd: 0, vy: -2.5, air: true, swim: false, dive: false, fall: 0, open: 0, w: 'wingblade', pitch: 0, tq: null, gl: 1, gp: [3, 20, -15] };
    expect(parsePose(pose)).toMatchObject({ gl: 1, gp: [3, 20, -15], w: 'wingblade' });
    expect(parsePose({ ...pose, gl: 3, gp: 'x' })).not.toHaveProperty('gl');
  });
});
