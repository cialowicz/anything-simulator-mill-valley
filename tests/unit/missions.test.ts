import { describe, expect, it } from 'vitest';
import { roadsFrom } from '../../src/gameplay/wanted';
import { SergeantMissions, missionOrder } from '../../src/gameplay/missions';
import type { RoadNetwork } from '../../src/gameplay/traffic';
import { buildEdge, Kind } from '../../src/world/map';
import type { Car } from '../../src/physics/car';
import { hold, testGame } from './helpers';

/**
 * A flat town with one long street running north (toward -z) along x = 0, from z = 1000 to
 * z = -4000, and your Maluch parked on it beside you.
 */
function town() {
  const nodes = [
    { x: 0, z: 1000 },
    { x: 0, z: -4000 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Secondary, 9)] };
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 3, z: 0, yaw: 0 }]);
  game.resume();
  Object.assign(game.walker, { x: 6, z: 0, yaw: 0 });
  const missions = new SergeantMissions(roadsFrom(network));
  /** Steps the game and the mission together; the mission's outcome when it ends. */
  const run = (seconds: number) => {
    let out: ReturnType<SergeantMissions['step']> = null;
    for (let t = 0; t < seconds && !out; t += 1 / 60) {
      hold(game, [], 1 / 60);
      out = missions.step(1 / 60, game);
    }
    return out;
  };
  return { game, missions, run };
}

describe("the sergeant's missions", () => {
  it('take turns: getaway, escort, roadblock', () => {
    expect(missionOrder).toEqual(['getaway', 'escort', 'roadblock']);
  });

  it('getaway: the robber speeds off for the hideout, and pulls over once wrecked enough', () => {
    const { game, missions, run } = town();
    expect(missions.start('getaway', game)).toBeTruthy();
    const r = missions.run as Extract<SergeantMissions['run'], { id: 'getaway' }>;
    const robber = r.car;
    expect(game.vehicles).toContain(robber);
    game.drivingModel = 'unassisted';
    expect((robber.physics as Car).wheels.every(w => w.physical)).toBe(true);
    expect((robber.physics as Car).aids.stability).toBe(true);
    const from = robber.physics.body.position.clone();
    expect(Math.hypot(from.x - 6, from.z)).toBeGreaterThan(250);
    expect(run(4.5)).toBeNull();
    const moved = robber.physics.body.position;
    expect(Math.hypot(moved.x - from.x, moved.z - from.z)).toBeGreaterThan(20);
    // Shot up and rammed: down to 20%.
    robber.condition = 20;
    const out = run(10);
    expect(out?.won).toBe(true);
    expect(Math.abs((robber.physics as Car).speed)).toBeLessThan(2);
    missions.stop(game);
    expect(game.vehicles).not.toContain(robber);
  });

  it('getaway: lost when the robber reaches the hideout', () => {
    const { game, missions, run } = town();
    missions.start('getaway', game);
    const r = missions.run as Extract<SergeantMissions['run'], { id: 'getaway' }>;
    r.car.physics.place(game.world, r.hideout.x, r.hideout.z, 0);
    const out = run(2);
    expect(out?.won).toBe(false);
    expect(out?.message).toMatch(/got away/);
  });

  it('escort: the van waits for you, drives with you near, and is done at the bank', () => {
    const { game, missions, run } = town();
    expect(missions.start('escort', game)).toBeTruthy();
    const r = missions.run as Extract<SergeantMissions['run'], { id: 'escort' }>;
    const van = r.car;
    // You walk off 200 m: the van waits.
    Object.assign(game.walker, { x: 6, z: 300 });
    run(4);
    expect(Math.abs((van.physics as Car).speed)).toBeLessThan(1);
    // Beside it: off it goes.
    const p = van.physics.body.position;
    Object.assign(game.walker, { x: p.x + 4, z: p.z });
    run(5);
    expect(Math.abs((van.physics as Car).speed)).toBeGreaterThan(3);
    // Nearly there.
    van.physics.place(game.world, r.bank.x, r.bank.z + 10, 0);
    Object.assign(game.walker, { x: r.bank.x + 4, z: r.bank.z + 10 });
    const out = run(3);
    expect(out?.won).toBe(true);
  });

  // Any stopped vehicle on the spot won it, a parked car of the town's included (finding 7.23).
  it('roadblock: only a car of yours stopped on the spot stops the speeder', () => {
    const { game, missions, run } = town();
    expect(missions.start('roadblock', game)).toBeTruthy();
    const r = missions.run as Extract<SergeantMissions['run'], { id: 'roadblock' }>;
    // The town's parked car there, made real: not your block.
    game.entry('maluch')!.physics.place(game.world, r.spot.x, r.spot.z, Math.PI / 2);
    game.entry('maluch')!.parked = 7;
    expect(run(80)?.won).toBe(false);
  });

  it('roadblock: a parked car on the spot stops the speeder; without one it gets past', () => {
    for (const block of [true, false]) {
      const { game, missions, run } = town();
      expect(missions.start('roadblock', game)).toBeTruthy();
      const r = missions.run as Extract<SergeantMissions['run'], { id: 'roadblock' }>;
      const d = Math.hypot(r.spot.x - 6, r.spot.z);
      expect(d).toBeGreaterThan(140);
      expect(d).toBeLessThan(310);
      // Driven there and left: yours.
      if (block) {
        Object.assign(game.walker, game.entryPoint('maluch', -1));
        game.interact();
        hold(game, [], 0.1);
        game.interact();
        game.entry('maluch')!.physics.place(game.world, r.spot.x, r.spot.z, Math.PI / 2);
      }
      const out = run(80);
      expect(out?.won).toBe(block);
      if (block) {
        const s = r.car.physics.body.position;
        expect(Math.hypot(s.x - r.spot.x, s.z - r.spot.z)).toBeLessThan(70);
      }
    }
  });
});
