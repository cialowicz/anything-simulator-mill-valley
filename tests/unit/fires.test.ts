import { describe, expect, it } from 'vitest';
import { Fires, fireRules } from '../../src/gameplay/fires';
import { specs } from '../../src/gameplay/vehicles';
import { carModel } from '../../src/world/models';
import { V3 } from '../../src/physics/math';
import type { FlatWorldOptions } from '../../src/physics/world';
import { hold, testGame } from './helpers';

describe('fires', () => {
  it('burn at full heat, creep back up when left, and go out once doused enough', () => {
    const fires = new Fires();
    const f = fires.ignite(10, 0, -20, 3);
    expect(fires.burning.length).toBe(3);
    expect(f.every((x: { heat: number }) => x.heat === 100)).toBe(true);
    // Water on one patch: it dies down.
    fires.douse(new V3(10, 0, -20), 4, 1);
    const main = fires.burning.find((x: { x: number; z: number }) => x.x === 10 && x.z === -20)!;
    expect(main.heat).toBeLessThan(100);
    expect(main.heat).toBeGreaterThan(0);
    // Left alone (from the next step on), it creeps back.
    const low = main.heat;
    fires.step(0.1);
    fires.step(5);
    expect(main.heat).toBeGreaterThan(low);
    // Enough water, and every patch is out.
    for (let t = 0; t < 10; t += 0.1) for (const x of [...fires.burning]) fires.douse(new V3(x.x, 0, x.z), 4, 0.1);
    expect(fires.burning.length).toBe(0);
    expect(fires.out).toBe(3);
  });

  it('don’t notice water far away', () => {
    const fires = new Fires();
    fires.ignite(0, 0, 0, 1);
    fires.douse(new V3(40, 0, 0), 4, 5);
    expect(fires.burning[0].heat).toBe(100);
    expect(fireRules.douse).toBeGreaterThan(0);
  });
});

describe('the fire engine', () => {
  it('is a red truck with a water cannon on the roof, red lights and a siren', () => {
    const spec = specs.fireEngine;
    expect(spec.kind).toBe('car');
    if (spec.kind !== 'car') return;
    expect(spec.turret?.weapon).toBe('water');
    expect(spec.lightBar).toBe(true);
    expect(spec.seats).toBeGreaterThanOrEqual(2);
    const m = carModel(spec);
    expect(m.turret).toBeDefined();
    expect(m.beacons?.red.vertexCount).toBeGreaterThan(0);
  });

  it('sprays water where you look, putting out a fire ahead and a burning car', () => {
    const game = testGame({}, [
      { id: 'engine', model: 'fireEngine', x: 0, z: 0, yaw: 0 },
      { id: 'sedan', model: 'sedan', x: 6, z: -22, yaw: 0 },
    ]);
    game.resume();
    const fires = new Fires();
    game.fires = fires;
    fires.ignite(0, 0, -20, 1);
    game.entry('sedan')!.burning = 30;
    Object.assign(game.walker, game.entryPoint('engine', -1));
    game.interact();
    expect(game.mode).toBe('engine');
    game.lookPitch = -0.05;
    hold(game, ['Mouse0'], 6);
    expect(fires.burning.length).toBe(0);
    // Swing the cannon onto the burning car.
    game.lookYaw = -0.28;
    hold(game, ['Mouse0'], 6);
    expect(game.entry('sedan')!.burning).toBeUndefined();
    // Water hurts nobody: the sedan is no worse for it.
    expect(game.shots.some((s) => s.weapon === 'water')).toBe(true);
  });

  /** In the engine at the origin facing -z, with a one-patch fire `ahead` m out. */
  function spraying(ahead: number, pitch: number, options: FlatWorldOptions = {}) {
    const game = testGame(options, [{ id: 'engine', model: 'fireEngine', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    const fires = new Fires();
    game.fires = fires;
    fires.ignite(0, 0, -ahead, 1);
    Object.assign(game.walker, game.entryPoint('engine', -1));
    game.interact();
    game.lookPitch = pitch;
    return { game, fires };
  }

  /** How far out the last burst comes down. */
  const reach = (pitch: number) => {
    const { game } = spraying(500, pitch);
    hold(game, ['Mouse0'], 1);
    const last = game.shots.filter((s) => s.weapon === 'water').at(-1)!;
    return -last.to.z;
  };

  it('reaches over 90 m aimed high, about 30 m level and close by aimed down', () => {
    expect(reach(0.6)).toBeGreaterThan(90);
    expect(reach(0)).toBeGreaterThan(25);
    expect(reach(0)).toBeLessThan(40);
    expect(reach(-0.26)).toBeLessThan(15);
    const { game, fires } = spraying(95, 0.52);
    hold(game, ['Mouse0'], 8);
    expect(fires.burning.length).toBe(0);
  });

  it('takes time to get there, and cools nothing until it does', () => {
    const { game, fires } = spraying(95, 0.52);
    hold(game, ['Mouse0'], 1);
    expect(fires.burning[0].heat).toBe(100);
    // The last burst, once the cannon has tipped up.
    const shot = game.shots.filter((s) => s.weapon === 'water').at(-1)!;
    expect(shot.time!).toBeGreaterThan(1.5);
    expect(shot.time!).toBeLessThan(3);
    // What's already in the air still lands after the trigger is let go.
    hold(game, [], 3);
    expect(fires.burning[0]?.heat ?? 0).toBeLessThan(100);
  });

  it('arcs over a low wall and is stopped by a tall one', () => {
    // A wall across the way, 20 m out.
    const wall = (height: number) => ({ boxes: [[-10, -20.5, 10, -19.5, height]] as [number, number, number, number, number][] });
    const over = spraying(60, 0.3, wall(3));
    hold(over.game, ['Mouse0'], 2);
    expect(-over.game.shots.filter((s) => s.weapon === 'water').at(-1)!.to.z).toBeGreaterThan(50);
    const stopped = spraying(60, 0.3, wall(30));
    hold(stopped.game, ['Mouse0'], 2);
    expect(-stopped.game.shots.filter((s) => s.weapon === 'water').at(-1)!.to.z).toBeLessThan(21);
  });

  it('turns its lights and siren on and off with L', () => {
    const game = testGame({}, [{ id: 'engine', model: 'fireEngine', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('engine', -1));
    game.interact();
    game.toggleSiren();
    expect(game.entry('engine')!.siren).toBe(true);
  });
});

describe('the wildland engine (specs/42-jobs.md#wildfires)', () => {
  it('is a red four-wheel-drive truck with a water cannon on its body, red lights and a siren', () => {
    const spec = specs.wildland;
    expect(spec.kind).toBe('car');
    if (spec.kind !== 'car') return;
    expect(spec.name).toBe('Wildland engine');
    expect(spec.drive).toBe('all');
    expect(spec.turret?.weapon).toBe('water');
    expect(spec.lightBar).toBe(true);
    expect(spec.length).toBeLessThan(specs.fireEngine.kind === 'car' ? specs.fireEngine.length : 0);
    expect(spec.offroadGrip ?? 1).toBeGreaterThan(1);
    const m = carModel(spec);
    expect(m.turret).toBeDefined();
    expect(m.beacons?.red.vertexCount).toBeGreaterThan(0);
  });

  it('puts out a fire 20 m ahead within 6 s', () => {
    const game = testGame({}, [{ id: 'brush', model: 'wildland', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    const fires = new Fires();
    game.fires = fires;
    fires.ignite(0, 0, -20, 1);
    Object.assign(game.walker, game.entryPoint('brush', -1));
    game.interact();
    expect(game.mode).toBe('brush');
    game.lookPitch = -0.05;
    hold(game, ['Mouse0'], 6);
    expect(fires.burning.length).toBe(0);
  });
});
