// The F-16's Sidewinders: the seeker and the missiles' guidance (specs/39-military-vehicles.md#the-f-16).
import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { Car } from '../../src/physics/car';
import { fighterWeapons, seekerPick, seekerRules, steerMissile } from '../../src/gameplay/missiles';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

const rad = Math.PI / 180;
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};
const ahead = (distance: number, off: number) => new V3(-Math.sin(off * rad) * distance, 0, -Math.cos(off * rad) * distance);

describe('the seeker', () => {
  it('picks what is nearest the nose, within 12° and between 100 m and 3 km', () => {
    expect(seekerRules).toMatchObject({ cone: 12 * rad, keep: 20 * rad, range: 3000, min: 100, lockTime: 1 });
    const from = new V3(0, 0, 0),
      forward = new V3(0, 0, -1);
    expect(seekerPick(from, forward, [ahead(1000, 8), ahead(1500, 3), ahead(800, 11)])).toBe(1);
    expect(seekerPick(from, forward, [ahead(1000, 15)])).toBe(-1);
    expect(seekerPick(from, forward, [ahead(4000, 0)])).toBe(-1);
    expect(seekerPick(from, forward, [ahead(50, 0)])).toBe(-1);
    // Holding a lock, the wider cone.
    expect(seekerPick(from, forward, [ahead(1000, 15)], seekerRules.keep)).toBe(0);
  });
});

describe('guidance', () => {
  it('steers a missile onto a target crossing its path, within its turn limit', () => {
    const w = fighterWeapons.sidewinder;
    let pos = new V3(0, 300, 0),
      vel = new V3(0, 0, -200);
    let target = new V3(-200, 0, -1500);
    const targetVel = new V3(25, 0, 0);
    let closest = Infinity;
    for (let t = 0; t < 8; t += dt) {
      const before = vel;
      vel = steerMissile(pos, vel, target, targetVel, dt);
      // Never more than 30 g sideways.
      const turn = vel.sub(before).sub(before.normalize().scale(vel.sub(before).dot(before.normalize())));
      expect(turn.length() / dt).toBeLessThanOrEqual(w.turn + 1e-6);
      expect(vel.length()).toBeLessThanOrEqual(w.speed + 1e-6);
      pos = pos.addScaled(vel, dt);
      target = target.addScaled(targetVel, dt);
      closest = Math.min(closest, pos.sub(target).length());
    }
    expect(closest).toBeLessThan(w.fuse);
  });
});

/** The test town with the player in an F-16 at the origin facing north, and a sedan `distance` m ahead. */
function armed(distance = 1000) {
  const game = testGame({}, [
    { id: 'viper', model: 'f16', x: 0, z: 0, yaw: 0 },
    { id: 'sedan', model: 'sedan', x: 0, z: -distance, yaw: Math.PI / 2 },
  ]);
  game.resume();
  Object.assign(game.walker, game.entryPoint('viper', -1));
  game.interact();
  expect(game.mode).toBe('viper');
  return game;
}

describe('in the F-16', () => {
  it('locks onto a car ahead after a second of looking, and loses it when the car is 25° off the nose', () => {
    const game = armed();
    run(game, 0.6);
    expect(game.seeker.state).toBe('locking');
    run(game, 0.6);
    expect(game.seeker.state).toBe('locked');
    expect(Math.abs(game.seeker.at!.z + 1000)).toBeLessThan(5);
    const sedan = game.entry('sedan')!.physics as Car;
    sedan.place(game.world, -Math.tan(25 * rad) * 1000, -1000, Math.PI / 2);
    run(game, 0.3);
    expect(game.seeker.state).toBe('search');
  });

  it('sends a locked missile into a car rolling across its path 1.5 km away, and blows it up', () => {
    const game = armed(1500);
    const sedan = game.entry('sedan')!;
    // Watch it from beside it, so it isn't sent home while it rolls.
    game.eye = { x: 30, y: 5, z: -1500, dx: -1, dz: 0 };
    run(game, 1.3);
    expect(game.seeker.state).toBe('locked');
    sedan.physics.body.wake();
    sedan.physics.body.velocity = new V3(15, 0, 0);
    run(game, dt, new Set(['KeyF']));
    expect(game.rockets).toHaveLength(1);
    expect(game.rockets[0].seek).toBeDefined();
    expect(game.shots.some((s) => s.weapon === 'sidewinder')).toBe(true);
    const start = sedan.physics.body.position.x;
    let blown = false,
      moved = 0;
    for (let t = 0; t < 6 && !blown; t += dt) {
      game.step(dt, new Set());
      moved = Math.max(moved, sedan.physics.body.position.x - start);
      blown = Boolean(sedan.burnt);
    }
    expect(moved).toBeGreaterThan(5);
    expect(blown).toBe(true);
  });

  it('fires straight along the nose without a lock, from the wingtips in turn, 1.5 s apart', () => {
    const game = armed(5000);
    run(game, 0.5);
    expect(game.seeker.state).toBe('search');
    run(game, dt, new Set(['KeyF']));
    expect(game.rockets).toHaveLength(1);
    const first = game.rockets[0];
    const x0 = first.position.x;
    run(game, 0.5);
    expect(Math.abs(first.velocity.normalize().dot(game.plane!.body.forward))).toBeGreaterThan(0.999);
    run(game, 0.5, new Set(['KeyF']));
    expect(game.rockets).toHaveLength(1);
    run(game, 0.6, new Set(['KeyF']));
    expect(game.rockets).toHaveLength(2);
    expect(Math.sign(game.rockets[1].position.x - game.plane!.body.position.x)).toBe(-Math.sign(x0 - game.plane!.body.position.x));
  });
});
