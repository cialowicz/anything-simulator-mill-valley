// The town's vehicles kept by the server as records in the shared town
// (docs/object-model-design.md): damage seen here goes to the server; its record comes back.
import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

describe('a town vehicle standing idle', () => {
  it('is noted for the server when damaged here, but not the one you drive (its damage goes with you)', () => {
    const game = testGame();
    game.resume();
    const pickup = game.entry('pickup')!.physics.body.position;
    game.blast(new V3(pickup.x + 3, pickup.y, pickup.z), { damage: 120, radius: 9, shove: 4 });
    expect([...game.wrecked]).toEqual(['pickup']);
    game.wrecked.clear();
    // Driving the Maluch (your own car) or any vehicle: not noted.
    Object.assign(game.walker, game.entryPoint('sedan', -1));
    game.interact();
    expect(game.mode).toBe('sedan');
    game.damageVehicle(game.current!, 30);
    expect(game.wrecked.size).toBe(0);
  });

  it("takes the server's record: worse damage, burning, a burnt-out shell without a second blast; never mended by it", () => {
    const game = testGame();
    game.resume();
    const e = game.entry('pickup')!;
    game.applyRecord('pickup', { cd: 40 });
    expect(e.condition).toBe(40);
    game.applyRecord('pickup', { cd: 90 });
    expect(e.condition).toBe(40);
    game.applyRecord('pickup', { cd: 0, fi: 1 });
    expect(e.burning).toBeDefined();
    const blasts = game.blasts.length;
    game.applyRecord('pickup', { cd: 0, fi: 1, bt: 1 });
    expect(e.burnt).toBe(true);
    expect(e.burning).toBeUndefined();
    expect(game.blasts.length).toBe(blasts);
    // Nothing here sends it on: it's the server's word.
    expect(game.wrecked.size).toBe(0);
  });

  it('stays where the server keeps it, rather than going home when out of sight', () => {
    const run = (recorded: boolean) => {
      const game = testGame();
      game.resume();
      const e = game.entry('pickup')!;
      e.condition = 30;
      if (recorded) game.recorded.add('pickup');
      // Far off, looking away.
      Object.assign(game.walker, { x: 0, z: 600 });
      game.eye = { x: 0, y: 2, z: 600, dx: 0, dz: 1 };
      hold(game, [], 3);
      return e.condition;
    };
    expect(run(false)).toBe(100);
    expect(run(true)).toBe(30);
  });
});
