// Shooting down the town's airplanes (specs/06-living-town.md#aircraft-and-boats).
import { describe, expect, it } from 'vitest';
import { AirTraffic, airRules } from '../../src/gameplay/air-traffic';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import type { Town } from '../../src/gameplay/town';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import { testGame } from './helpers';

const dt = 1 / 60;

/** The test town with the airplanes flying over it, and the town they fly in. */
function withAirplanes() {
  const game = testGame();
  const nodes = [
    { x: 0, z: 0 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 1 });
  const air = new AirTraffic({ centerline: [{ x: 0, z: 0 }, { x: 0, z: -800 }], elevation: game.world.ground(0, 0, 100).y }, game.world);
  traffic.air = air;
  game.npcs = traffic;
  const town = { players: [{ id: 'me', x: 0, y: 0, z: 0 }], onRunway: () => false } as unknown as Town;
  return { game, traffic, air, town };
}

/** A round from 100 m off to the airplane's side, level with it. */
function shoot(game: ReturnType<typeof withAirplanes>['game'], p: { x: number; y: number; z: number; yaw: number }) {
  const side = new V3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  const from = new V3(p.x, p.y, p.z).addScaled(side, 100);
  return game.raycast(from, side.scale(-1), 400);
}

describe('the town’s airplanes', () => {
  it('are hit by a round fired at them, as a vehicle', () => {
    const { game, air } = withAirplanes();
    const p = air.planes[2];
    const hit = shoot(game, p);
    expect(hit?.target?.kind).toBe('vehicle');
    expect(hit?.target?.ref).toEqual({ on: 'plane', id: 2 });
  });

  it('keep flying their loop after a few hits', () => {
    const { game, air, town } = withAirplanes();
    const p = air.planes[2];
    shoot(game, p)!.target!.hit(airRules.toughness - 10, { x: 0, z: 0 }, new V3(p.x, p.y, p.z), false);
    for (let t = 0; t < 2; t += dt) air.step(dt, town);
    expect(p.state).toBe('flying');
    expect(p.health).toBe(10);
  });

  it('go down burning once shot up, explode on the ground, and come back on their loop 60 s later', () => {
    const { game, air, traffic, town } = withAirplanes();
    const p = air.planes[2];
    const target = shoot(game, p)!.target!;
    target.hit(airRules.toughness / 2, { x: 0, z: 0 }, new V3(p.x, p.y, p.z), false);
    target.hit(airRules.toughness / 2, { x: 0, z: 0 }, new V3(p.x, p.y, p.z), false);
    expect(p.state).toBe('down');
    const start = p.y;
    // Steepening: it sinks faster in its second second than its first.
    const heights = [p.y];
    for (let k = 0; k < 2; k++) {
      for (let t = 0; t < 1; t += dt) air.step(dt, town);
      heights.push(p.y);
    }
    expect(heights[1]).toBeLessThan(heights[0]);
    expect(heights[1] - heights[2]).toBeGreaterThan(heights[0] - heights[1]);
    // Still a target on the way down, but more hits change nothing.
    target.hit(50, { x: 0, z: 0 }, new V3(p.x, p.y, p.z), false);
    expect(p.state).toBe('down');
    let fell = 0;
    for (; fell < 120 && p.state === 'down'; fell += dt) {
      air.step(dt, town);
      traffic.explosions.push(...air.explosions.splice(0));
    }
    expect(p.state).toBe('gone');
    expect(start - p.y).toBeGreaterThan(300);
    expect(traffic.explosions).toHaveLength(1);
    const boom = traffic.explosions[0];
    expect(boom.y).toBeLessThan(game.world.ground(boom.x, boom.z, 1e4).y + 3);
    // Gone, it can't be hit.
    expect(air.targets(p.x, p.z, 50)).toHaveLength(0);
    for (let t = 0; t < airRules.respawn - 1; t += dt) air.step(dt, town);
    expect(p.state).toBe('gone');
    for (let t = 0; t < 2; t += dt) air.step(dt, town);
    expect(p.state).toBe('flying');
    expect(p.health).toBe(airRules.toughness);
    expect(p.y).toBeGreaterThan(300);
  });

  it('blow up in the town’s step, passing their explosion to the town', () => {
    const { air, traffic } = withAirplanes();
    const p = air.planes[2];
    air.hit(p, airRules.toughness);
    const town = { players: [{ id: 'me', x: 0, y: 0, z: 0 }], vehicles: [], onRunway: () => false } as unknown as Town;
    for (let t = 0; t < 120 && p.state === 'down'; t += dt) traffic.step(dt, town);
    expect(p.state).toBe('gone');
    expect(traffic.explosions.length + 0).toBeGreaterThanOrEqual(1);
  });
});
