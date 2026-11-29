import { describe, expect, it } from 'vitest';
import { testGame, hold, dt } from './helpers';
import { island } from '../../src/world/mesozoic';
import { Helicopter } from '../../src/physics/helicopter';
import { Boat } from '../../src/physics/boat';

const flying = (storm: number, model: 'plane' | 'md500') => {
  const game = testGame({}, [{ id: 'it', model, x: 0, z: 0, yaw: 0 }]);
  game.storm = storm;
  game.resume();
  Object.assign(game.walker, game.entryPoint('it', -1));
  game.interact();
  expect(game.mode).toBe('it');
  return game;
};

describe('the storm grounds the way off', () => {
  it('keeps an airplane and a helicopter on the ground', () => {
    for (const model of ['plane', 'md500'] as const) {
      for (const storm of [0, 1]) {
        const game = flying(storm, model);
        hold(game, ['KeyW', ...(model === 'plane' ? ['ArrowDown'] : [])], 20);
        const height = game.current!.physics.body.position.y;
        if (storm) {
          expect(height, model).toBeLessThan(3);
          expect(game.notice).toMatch(/stormy/i);
        } else if (game.current!.physics instanceof Helicopter) expect(height, model).toBeGreaterThan(8);
      }
    }
  });

  it('turns boats back from crossing to or from the island', () => {
    const line = island.radius + 150;
    for (const [from, toward] of [
      [island.radius + 300, Math.PI / 2],
      [island.radius, -Math.PI / 2],
    ]) {
      const game = testGame({ height: () => -30, waterLevel: 0 }, [{ id: 'boat', model: 'runabout', x: island.x + from, z: island.z, yaw: toward }]);
      game.storm = 1;
      // The island lies far off the little test town: widen its map.
      game.layout.bounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
      game.resume();
      game.walker.x = island.x + from;
      game.walker.z = island.z;
      game.mode = 'boat';
      const boat = game.entry('boat')!.physics as Boat;
      boat.driven = true;
      const notices = new Set<string>();
      let crossed = false;
      for (let t = 0; t < 40; t += dt) {
        game.step(dt, new Set(['KeyW']));
        notices.add(game.notice);
        const d = Math.hypot(boat.body.position.x - island.x, boat.body.position.z - island.z);
        crossed ||= d > line !== from > line;
      }
      expect(crossed).toBe(false);
      expect([...notices].some((n) => /waves/i.test(n)), [...notices].join()).toBe(true);
    }
  });
});
