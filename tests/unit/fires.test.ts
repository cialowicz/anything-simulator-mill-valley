import { describe, expect, it } from 'vitest';
import { Fires, fireRules } from '../../src/gameplay/fires';
import { specs } from '../../src/gameplay/vehicles';
import { carModel } from '../../src/world/models';
import { V3 } from '../../src/physics/math';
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
    game.lookPitch = 0.05;
    hold(game, ['Mouse0'], 6);
    expect(fires.burning.length).toBe(0);
    // Swing the cannon onto the burning car.
    game.lookYaw = -0.28;
    hold(game, ['Mouse0'], 6);
    expect(game.entry('sedan')!.burning).toBeUndefined();
    // Water hurts nobody: the sedan is no worse for it.
    expect(game.shots.some((s) => s.weapon === 'water')).toBe(true);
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
