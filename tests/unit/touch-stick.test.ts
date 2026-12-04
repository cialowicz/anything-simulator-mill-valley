import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { hold, testGame } from './helpers';

// How far the touch stick is pushed, in cars and boats (specs/30-touch-controls.md#how-far-you-push).
// The airplanes' share is in flight.test.ts.

describe('the touch stick in a car', () => {
  /** The sedan alone on open ground (the test town's cars park 20 m apart, nose to tail). */
  const seated = () => {
    const game = testGame({}, [
      { id: 'maluch', model: 'maluch', x: 2.5, z: 0, yaw: 0 },
      { id: 'sedan', model: 'sedan', x: 300, z: 0, yaw: 0 },
    ]);
    game.resume();
    game.mode = 'sedan';
    const car = game.entry('sedan')!.physics as Car;
    hold(game, [], 0.5);
    return { game, car };
  };

  it('steers and gives gas only as far as it is pushed, whatever keys it holds', () => {
    const { game, car } = seated();
    game.stick = { x: 0.3, y: 0.6 };
    hold(game, ['KeyW', 'KeyD'], 0.2);
    expect(car.controls.steer).toBeCloseTo(0.3, 6);
    expect(car.controls.throttle).toBeCloseTo(0.6, 6);
    game.stick = { x: -0.5, y: 0.2 };
    hold(game, ['KeyA'], 0.2);
    expect(car.controls.steer).toBeCloseTo(-0.5, 6);
    expect(car.controls.throttle).toBeCloseTo(0.2, 6);
  });

  it('a light push pulls away gently, and a full one as hard as the tires allow', () => {
    const away = (y: number) => {
      const { game, car } = seated();
      game.stick = { x: 0, y };
      hold(game, y > 0.88 ? ['KeyW', 'ShiftLeft'] : ['KeyW'], 1);
      return car.speed;
    };
    expect(away(0.2)).toBeLessThan(away(1) * 0.7);
    expect(away(0.2)).toBeGreaterThan(1);
  });

  it('brakes as hard as it is pulled back while moving, then reverses', () => {
    const { game, car } = seated();
    game.stick = { x: 0, y: 1 };
    hold(game, ['KeyW'], 3);
    expect(car.speed).toBeGreaterThan(3);
    game.stick = { x: 0, y: -0.4 };
    hold(game, ['KeyS'], 0.1);
    expect(car.controls.brake).toBeCloseTo(0.4, 6);
    expect(car.controls.throttle).toBe(0);
    hold(game, ['KeyS'], 15);
    expect(car.controls.throttle).toBeCloseTo(-0.4, 6);
    expect(car.speed).toBeLessThan(-0.5);
  });

  it('drives on the keys alone when no finger is on the stick, as before', () => {
    const { game, car } = seated();
    game.stick = null;
    hold(game, ['KeyW', 'KeyD'], 0.2);
    expect(car.controls.throttle).toBe(1);
    expect(car.controls.steer).toBe(1);
  });
});

describe('the touch stick at a helm', () => {
  const moored = (model: 'runabout' | 'sloop') => {
    const game = testGame({ height: (x) => (x < 100 ? 1 : -5), waterLevel: 0 }, [{ id: model, model, x: 160, z: 0, yaw: -Math.PI / 2 }]);
    game.resume();
    game.mode = model;
    hold(game, [], 0.2);
    return game;
  };

  it('a powerboat steers and runs ahead or astern only as far as it is pushed', () => {
    const game = moored('runabout');
    game.stick = { x: 0.4, y: 0.7 };
    hold(game, ['KeyW', 'KeyD'], 0.2);
    expect(game.boat!.controls.steer).toBeCloseTo(0.4, 6);
    expect(game.boat!.controls.throttle).toBeCloseTo(0.7, 6);
    game.stick = { x: 0, y: -0.3 };
    hold(game, ['KeyS'], 0.2);
    expect(game.boat!.controls.throttle).toBeCloseTo(-0.3, 6);
  });

  it('a sailboat steers as far as it is pushed, and still hauls the sail in on W', () => {
    const game = moored('sloop');
    const sail = game.boat!.controls.sail;
    game.stick = { x: -0.6, y: 0.9 };
    hold(game, ['KeyW', 'KeyA'], 0.5);
    expect(game.boat!.controls.steer).toBeCloseTo(-0.6, 6);
    expect(game.boat!.controls.sail).toBeGreaterThan(sail);
  });
});
