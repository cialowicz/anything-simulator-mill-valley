import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { dt, testGame } from './helpers';

/** Another player's car, standing (or moving) where their device has it: three circles along x = 0. */
function theirCar(z: number, velocity = new V3(0, 0, 0)) {
  return { circles: [-1.5, 0, 1.5].map((dz) => ({ x: 0, z: z + dz, radius: 0.95, y0: 0.2, y1: 1.6 })), velocity };
}

describe("other players' vehicles are solid", () => {
  it('stop your car driving into one', () => {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    game.others = { obstacles: () => [theirCar(-20)] };
    game.mode = 'maluch';
    const car = game.car!;
    car.body.wake();
    car.body.velocity = new V3(0, 0, -12);
    let impact = 0;
    for (let t = 0; t < 3; t += dt) {
      game.step(dt, new Set());
      impact = Math.max(impact, game.impact);
    }
    // It never got past their car, and you felt it.
    expect(car.body.position.z).toBeGreaterThan(-20 + 2.4);
    expect(impact).toBeGreaterThan(2);
  });

  it('knock you down on foot when moving fast', () => {
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 0, z: -5 });
    let z = -1;
    game.others = { obstacles: () => [theirCar(z, new V3(0, 0, -15))] };
    for (let t = 0; t < 0.6 && !game.walker.tumble; t += dt) {
      z -= 15 * dt;
      game.step(dt, new Set());
    }
    expect(game.walker.tumble).not.toBeNull();
  });

  it('knock you down even just after a scrape (finding 4.20)', () => {
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 0, z: -5 });
    // A scrape a moment ago used to make you a wall to the next car for 1.5 s.
    game.hurt(2);
    let z = -1;
    game.others = { obstacles: () => [theirCar(z, new V3(0, 0, -15))] };
    for (let t = 0; t < 0.6 && !game.walker.tumble; t += dt) {
      z -= 15 * dt;
      game.step(dt, new Set());
    }
    expect(game.walker.tumble).not.toBeNull();
    expect(game.health).toBeLessThan(50);
  });
});
