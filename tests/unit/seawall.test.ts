import { describe, expect, it } from 'vitest';
import { obstacleContact } from '../../src/physics/world';
import { ObstacleGrid } from '../../src/world/solids';
import { seawallMesh, seawallObstacles } from '../../src/world/seawall';
import { hold, testGame } from './helpers';

// A seawall across the way north, 20 m ahead, its top 0.9 m above the flat ground.
const wall = Array.from({ length: 7 }, (_, k) => ({ x: -15 + k * 5, z: -20, top: 0.9 }));

describe('a seawall', () => {
  it('stands along its points, a little higher than a car bumper, and is drawn', () => {
    const grid = new ObstacleGrid(seawallObstacles(wall));
    for (const x of [-14, -0.1, 7.3]) expect(grid.near(x, -20, 0.4).some((o) => obstacleContact(o, x, -20, 0.4))).toBe(true);
    expect(grid.near(0, -18, 0.4).some((o) => obstacleContact(o, 0, -18, 0.4))).toBe(false);
    expect(seawallMesh([wall]).positions.length).toBeGreaterThan(0);
  });

  it('is solid to a car and to someone on foot', () => {
    const grid = new ObstacleGrid(seawallObstacles(wall));
    for (const on of ['car', 'foot'] as const) {
      const game = testGame({ obstacles: (x, z, r) => grid.near(x, z, r) }, [{ id: 'car', model: 'suv', x: 0, z: 0, yaw: 0 }]);
      game.resume();
      if (on === 'car') {
        Object.assign(game.walker, { x: -1.6, z: 0 });
        game.interact();
        expect(game.mode).toBe('car');
      } else Object.assign(game.walker, { x: 6, z: -10, yaw: 0 });
      hold(game, ['KeyW'], 12);
      expect(game.active.z, on).toBeGreaterThan(-20);
      expect(game.active.z, on).toBeLessThan(-14);
    }
  });
});
