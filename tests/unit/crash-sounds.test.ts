// Crashes other than your own car's are heard where they happen (specs/10-sound.md#your-vehicle).
// Only cars and your own vehicle used to make a sound; aircraft, boats, a tank crushing a car and
// cruisers ramming traffic were silent (finding 5.2).
import { describe, expect, it } from 'vitest';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

const run = (game: Simulation, seconds: number, keys: Set<string> = new Set(), each?: () => void) => {
  for (let t = 0; t < seconds; t += dt) {
    each?.();
    game.step(dt, keys);
  }
};

/** Two sedans parked nose to tail, 1.5 m apart, on a north-south line, the first rolling north into the second at 10 m/s. */
function twoCars() {
  const game = testGame({}, [
    { id: 'a', model: 'sedan', x: 0, z: 0, yaw: 0 },
    { id: 'b', model: 'sedan', x: 0, z: -6.5, yaw: 0 },
    { id: 'far', model: 'maluch', x: 60, z: 40, yaw: 0 },
  ]);
  game.resume();
  const a = game.entry('a')!.physics.body;
  const push = () => {
    a.sleeping = false;
    a.velocity = new V3(0, 0, -10);
  };
  return { game, push };
}

describe('crashes heard where they happen', () => {
  it('two parked cars run together make one crash between them', () => {
    const { game, push } = twoCars();
    // Out of the way, so the crash is nobody's but theirs.
    Object.assign(game.walker, { x: 60, z: 30 });
    push();
    game.crashes.length = 0;
    run(game, 1.5);
    expect(game.crashes).toHaveLength(1);
    const c = game.crashes[0];
    expect(c.impact).toBeGreaterThan(4);
    expect(Math.abs(c.x)).toBeLessThan(3);
    expect(c.z).toBeLessThan(-1);
    expect(c.z).toBeGreaterThan(-6.5);
  });

  it('shoved into each other every step, they crash once in 0.3 s', () => {
    const { game, push } = twoCars();
    Object.assign(game.walker, { x: 60, z: 30 });
    game.crashes.length = 0;
    const a = game.entry('a')!.physics.body,
      b = game.entry('b')!.physics.body;
    // Every six steps, the first is set rolling at the second from just behind it again.
    let hits = 0,
      step = 0;
    run(game, 0.28, undefined, () => {
      if (b.velocity.length() > 3) hits++;
      if (step++ % 6) return;
      b.velocity = new V3();
      a.position = new V3(0, a.position.y, b.position.z + 5.2);
      push();
    });
    expect(hits).toBeGreaterThan(2);
    expect(game.crashes).toHaveLength(1);
  });

  it('your car into a parked one is your crash, not theirs', () => {
    const { game, push } = twoCars();
    Object.assign(game.walker, game.entryPoint('a', -1));
    game.interact();
    expect(game.mode).toBe('a');
    push();
    game.crashes.length = 0;
    let hardest = 0;
    run(game, 1.5, undefined, () => void (hardest = Math.max(hardest, game.crashSpeed)));
    expect(hardest).toBeGreaterThan(5);
    expect(game.crashes).toHaveLength(0);
  });

  it('an aircraft that crashes makes one where it lies', () => {
    const game = testGame();
    game.resume();
    const plane = game.entry('plane')!.physics as import('../../src/physics/plane').Plane;
    game.crashes.length = 0;
    run(game, 0.1);
    expect(game.crashes).toHaveLength(0);
    plane.crash('Crashed into the ground');
    run(game, 0.1);
    expect(game.crashes).toHaveLength(1);
    expect(game.crashes[0].impact).toBeGreaterThanOrEqual(10);
    expect(Math.hypot(game.crashes[0].x - 30, game.crashes[0].z + 200)).toBeLessThan(5);
    // Once.
    run(game, 0.5);
    expect(game.crashes).toHaveLength(1);
  });

  it('a tank flattening a car in traffic makes one', () => {
    const game = testGame({}, [{ id: 'mine', model: 'tank', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('mine', -1));
    game.interact();
    const nodes = [
      { x: 0, z: 50 },
      { x: 0, z: -400 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 4 });
    game.npcs = t;
    const car = t.addCar(network.edges[0], true, 70);
    const sedan = specs.sedan as CarSpec;
    Object.assign(car, { style: 'sedan', length: sedan.length, width: sedan.width, height: sedan.height, lane: 0, stunned: 1e9, speed: 0 });
    game.crashes.length = 0;
    run(game, 6, new Set(['KeyW']));
    expect(car.crushed).toBe(true);
    expect(game.crashes.filter((c) => Math.abs(c.z - car.z) < 6)).toHaveLength(1);
  });
});
