import { describe, expect, it } from 'vitest';
import { Furniture, poleRules, poleScale, type PoleKind } from '../../src/gameplay/furniture';
import type { ModelId } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { toughness } from '../../src/gameplay/explosions';
import { hold, testGame } from './helpers';

/** The test town with one pole north of the Maluch (or `model`), and the player at the wheel. */
function setup(kind: PoleKind, ahead = 20, model: ModelId = 'maluch') {
  const furniture = new Furniture([{ kind, x: 2.5, z: -ahead, yaw: 0 }]);
  const game = testGame({ obstacles: (x, z, r) => furniture.near(x, z, r) }, [{ id: 'maluch', model, x: 2.5, z: 0, yaw: 0 }]);
  game.furniture = furniture;
  game.resume();
  Object.assign(game.walker, game.entryPoint('maluch', -1));
  game.interact();
  const e = game.entry('maluch')!;
  // Keep the camera close by and looking at the pole.
  game.eye = { x: 2.5, y: 2, z: 10, dx: 0, dz: -1 };
  return { game, furniture, e, pole: furniture.poles[0] };
}

/** Sends the car north at a speed and lets it coast. */
function launch(e: ReturnType<typeof setup>['e'], speed: number) {
  e.physics.body.velocity = new V3(0, 0, -speed);
  e.physics.body.wake();
}

describe('street furniture', () => {
  it('stops a slow car like a wall, and stays up', () => {
    const { game, e, pole } = setup('streetlight', 6);
    launch(e, 3);
    let least = Infinity;
    for (let t = 0; t < 6; t += 1 / 60) {
      hold(game, [], 1 / 60);
      least = Math.min(least, Math.min(...e.physics.footprint().map((c) => Math.hypot(c.x - pole.x, c.z - pole.z) - c.radius)));
    }
    expect(pole.state).toBe('up');
    expect(e.physics.speed).toBeLessThan(0.5);
    // It reached the pole and stopped against it, not through it.
    expect(least).toBeLessThan(0.4);
    expect(e.physics.body.position.z).toBeGreaterThan(-6);
  });

  it('is knocked flat by a fast car, which keeps most of its speed', () => {
    const { game, furniture, e, pole } = setup('streetlight');
    launch(e, 12);
    let before = 0,
      after = 0,
      knocked = false;
    for (let t = 0; t < 3 && !knocked; t += 1 / 60) {
      before = e.physics.speed;
      hold(game, [], 1 / 60);
      if (pole.state !== 'up') {
        knocked = true;
        after = e.physics.speed;
      }
    }
    expect(knocked).toBe(true);
    expect(after / before).toBeGreaterThan(0.8);
    expect(after / before).toBeLessThan(0.95);
    // Damage points for its 620 kg, out of the Maluch's toughness.
    expect(e.condition).toBeCloseTo(100 - (poleRules.streetlight.damage * poleScale(620) * 100) / toughness(e.spec), 0);
    expect(furniture.events.some((ev) => ev.kind === 'knock' && ev.pole === 'streetlight')).toBe(true);
    // It falls the way the car was going (north), and is flat within a second.
    expect(pole.fallZ).toBeLessThan(-0.9);
    hold(game, [], 1);
    expect(pole.state).toBe('down');
    expect(pole.angle).toBeCloseTo(Math.PI / 2, 2);
    expect(furniture.near(pole.x, pole.z, 3)).toHaveLength(0);
  });

  it('gives each kind its own strength', () => {
    for (const [kind, speed, falls] of [
      ['stopSign', 5, true],
      ['streetlight', 4, false],
      ['signal', 25, false],
    ] as const) {
      const { game, e, pole } = setup(kind, 6);
      launch(e, speed);
      hold(game, [], 4);
      expect(pole.state !== 'up', `${kind} at ${speed} m/s`).toBe(falls);
    }
  });

  it('gives way sooner to a heavier vehicle, which keeps more of its speed (finding 4.17)', () => {
    const bus = setup('streetlight', 12, 'bus');
    expect(bus.game.mode).toBe('maluch');
    launch(bus.e, 4);
    let before = 0;
    for (let t = 0; t < 3 && bus.pole.state === 'up'; t += 1 / 60) {
      before = bus.e.physics.speed;
      hold(bus.game, [], 1 / 60);
    }
    expect(bus.pole.state).not.toBe('up');
    expect(bus.e.physics.speed / before).toBeGreaterThan(0.95);
    // To a bicycle a streetlight is a wall.
    const bike = setup('streetlight', 8, 'bmx');
    launch(bike.e, 12);
    hold(bike.game, [], 2);
    expect(bike.pole.state).toBe('up');
  });

  it('stands back up once it has been down 20 s and is out of sight', () => {
    const { game, e, pole } = setup('stopSign', 8);
    launch(e, 8);
    hold(game, [], 2);
    expect(pole.state).toBe('down');
    // Still in view: it stays down.
    hold(game, [], 25);
    expect(pole.state).toBe('down');
    // Drive far off, looking away.
    e.physics.place(game.world, 2.5, 600, Math.PI);
    game.eye = { x: 2.5, y: 2, z: 600, dx: 0, dz: 1 };
    hold(game, [], 2);
    expect(pole.state).toBe('up');
    expect(pole.angle).toBe(0);
  });
});
