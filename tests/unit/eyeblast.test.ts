// Eyeblast, phase 3 of specs/37-superheroes.md: the eye beam.
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wildlife } from '../../src/gameplay/animals';
import { toughnessOf } from '../../src/gameplay/explosions';
import { powerStats } from '../../src/gameplay/heroes';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import { Match, matchRules } from '../../src/net/match';
import { parsePose, type FootPose } from '../../src/net/presence';
import { buildEdge, Kind } from '../../src/world/map';
import { dt, testGame } from './helpers';

const trigger = new Set(['Mouse0']);
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};

/** Eyeblast on a flat street running north, at the origin facing north. */
function town(options: Parameters<typeof testGame>[0] = {}) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [{ id: 'maluch', model: 'maluch', x: 30, z: 0, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'eyeblast';
  return { game, traffic, edge: network.edges[0] };
}

function bystander(traffic: Traffic, edge: RoadNetwork['edges'][number], ahead: number) {
  const p = traffic.addPerson(edge, true, 200 + ahead);
  Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
  return p;
}

describe('the eye beam', () => {
  it('is ready, hits 7 times a second while held, and stops when let go', () => {
    const { game } = town();
    expect(game.powers.current).toBe('beam');
    // Something that stands still to count the hits on.
    let hits = 0;
    const post: Target = { kind: 'person', x: 0, z: -15, y0: 0, y1: 1.8, radius: 0.4, hit: () => void hits++ };
    game.rivals = { targets: () => [post] };
    game.lookPitch = -0.06;
    for (let t = 0; t < 1; t += dt) {
      game.step(dt, trigger);
      expect(game.beam).toBeTruthy();
    }
    expect(hits).toBe(7);
    expect(game.beam!.from.y).toBeGreaterThan(1.6);
    run(game, dt);
    expect(game.beam).toBeNull();
  });

  it('knocks someone over', () => {
    const { game, traffic, edge } = town();
    const p = bystander(traffic, edge, 15);
    game.lookPitch = -0.06;
    run(game, 0.2, trigger);
    expect(p.down).toBeGreaterThan(0);
  });

  it('does 12 a hit to a coyote', () => {
    const { game } = town();
    const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    game.wildlife = wild;
    const [coyote] = wild.addGroup('coyote', 0, -12, 1);
    const health = coyote.health;
    game.lookPitch = -0.07;
    run(game, dt, trigger);
    expect(health - coyote.health).toBeCloseTo(powerStats.beam.damage, 5);
    expect(powerStats.beam.damage).toBe(12);
  });

  it('stalls an NPC sedan held on it for 2 s', () => {
    const { game, traffic, edge } = town();
    const car = traffic.addCar(edge, true, 200 + 15, 'cautious');
    Object.assign(car, { style: 'sedan', health: toughnessOf.sedan, speed: 0, stunned: 1e9 });
    run(game, dt);
    game.walker.x = car.x;
    game.lookPitch = -0.04;
    run(game, 2, trigger);
    expect(car.disabled).toBe(true);
  });

  it('stops at a wall', () => {
    const { game, traffic, edge } = town({ boxes: [[-5, -12, 5, -10, 6]] });
    const behind = bystander(traffic, edge, 20);
    game.lookPitch = -0.03;
    run(game, 0.5, trigger);
    expect(behind.down).toBe(0);
    expect(game.beam!.to.z).toBeGreaterThan(-10.5);
    expect(game.beam!.hit).toBe('world');
  });
});

describe('the eye beam in a match and over the network', () => {
  it('does 7 a hit to another player, and the server takes one from 60 m', () => {
    const { game } = town();
    game.inMatch = true;
    const log: [number, string | undefined][] = [];
    const rival: Target = { kind: 'person', x: 0, z: -15, y0: 0, y1: 1.8, radius: 0.4, hit: (n, _p, _pt, _m, w) => void log.push([n, w]) };
    game.rivals = { targets: () => [rival] };
    game.lookPitch = -0.06;
    run(game, dt, trigger);
    expect(log).toEqual([[7, 'beam']]);
    expect(matchRules.ranges.beam).toBe(powerStats.beam.range);
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.hitOk('a', 'b', 7, 'beam', { x: 0, z: 0 }, { x: 60, z: 0 }, () => null, 1)).toBe(true);
  });

  it('sends where the beam ends with the pose', () => {
    const pose: FootPose = { k: 'foot', x: 1, y: 0, z: 2, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: 'beam', pitch: 0, tq: null, bm: [4, 1, -30] };
    expect(parsePose(pose)).toMatchObject({ w: 'beam', bm: [4, 1, -30] });
    expect(parsePose({ ...pose, bm: [1, 'x', 2] })).not.toHaveProperty('bm');
  });
});
