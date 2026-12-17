import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
import { gravity } from '../../src/physics/rigid-body';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { steerEase, steerEaseAt } from '../../src/controls/touch-layout';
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
    const light = away(0.2), half = away(0.5), full = away(1);
    expect(light).toBeGreaterThan(0.4);
    expect(light).toBeLessThan(half * 0.5);
    expect(half / full).toBeGreaterThan(0.4);
    expect(half / full).toBeLessThan(0.6);
    expect(full).toBeGreaterThan(3.5);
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

  // specs/30-touch-controls.md#how-far-you-push
  it('eases the sideways push by the car\'s speed: gently when slow, straighter on the highway', () => {
    const { game, car } = seated();
    game.stick = { x: steerEase(0.5), y: 0, side: 0.5 };
    hold(game, [], 0.1);
    expect(car.controls.steer).toBeCloseTo(steerEaseAt(0.5, Math.abs(car.speed)), 4);
    expect(car.controls.steer).toBeCloseTo(0.275, 2);
    car.body.velocity = car.body.forward.scale(30);
    hold(game, [], 1 / 60);
    expect(car.controls.steer).toBeGreaterThan(0.37);
    expect(car.controls.steer).toBeCloseTo(steerEaseAt(0.5, Math.abs(car.speed)), 4);
    // The old stick reads its push as it is.
    game.stickScheme = 'old';
    game.stick = { x: 0.5, y: 0, side: 0.5 };
    hold(game, [], 1 / 60);
    expect(car.controls.steer).toBe(0.5);
  });

  it('drives on the keys alone when no finger is on the stick, as before', () => {
    const { game, car } = seated();
    game.stick = null;
    hold(game, ['KeyW', 'KeyD'], 0.2);
    expect(car.controls.throttle).toBe(1);
    expect(car.controls.steer).toBe(1);
  });

  // specs/30-touch-controls.md#steering-by-speed
  it('steers by speed while a finger is on the stick, but not on the keys or the old stick', () => {
    const { game, car } = seated();
    game.stick = { x: 0.3, y: 0.6 };
    hold(game, ['KeyW', 'KeyD'], 0.1);
    expect(car.controls.byStick).toBe(true);
    game.stick = null;
    hold(game, ['KeyW', 'KeyD'], 0.1);
    expect(car.controls.byStick).toBeFalsy();
    game.stickScheme = 'old';
    game.stick = { x: 0.3, y: 0.6 };
    hold(game, ['KeyW', 'KeyD'], 0.1);
    expect(car.controls.byStick).toBeFalsy();
  });
});

// specs/30-touch-controls.md#steering-by-speed
describe('steering by speed', () => {
  const dt = 1 / 120;
  /** How hard it corners, g, held at `speed` with the steering at `steer` for 4 s. */
  const cornering = (spec: CarSpec, speed: number, steer: number, byStick: boolean) => {
    const world = flatWorld();
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.velocity = new V3(0, 0, -speed);
    let sum = 0,
      n = 0;
    for (let t = 0; t < 4; t += dt) {
      const v = car.body.velocity.length();
      const err = speed - v;
      car.controls = { throttle: Math.max(0, Math.min(1, err * 0.8 + 0.15)), brake: err < -1 ? Math.min(1, -err * 0.3) : 0, steer, handbrake: false, byStick };
      car.step(dt, world);
      if (t > 2.5) {
        sum += Math.abs(car.pathRate * v) / gravity;
        n++;
      }
    }
    return sum / n;
  };
  const tested = ['sedan', 'sport', 'pickup', 'bus', 'sportBike'] as const;

  it.each(tested)('the %s corners at a share of its most by how far the stick is pushed, at 10, 20 and 30 m/s', (name) => {
    const spec = specs[name] as CarSpec;
    for (const speed of [10, 20, 30]) {
      const most = cornering(spec, speed, 1, false);
      const at = (push: number) => cornering(spec, speed, steerEaseAt(push, speed), true) / most;
      expect(at(1), `${speed} m/s, all the way`).toBeGreaterThan(0.9);
      if (speed === 10) {
        expect(at(0.5), `${speed} m/s, half way`).toBeGreaterThan(0.15);
        expect(at(0.5), `${speed} m/s, half way`).toBeLessThan(0.45);
        expect(at(0.1), `${speed} m/s, a tenth`).toBeLessThan(0.1);
      }
      if (speed === 30) {
        expect(at(0.5), `${speed} m/s, half way`).toBeGreaterThan(0.35);
        expect(at(0.5), `${speed} m/s, half way`).toBeLessThan(0.6);
        expect(at(0.1), `${speed} m/s, a tenth`).toBeLessThan(0.12);
      }
    }
  });

  it('slow, full push is full lock, as on the keys', () => {
    const spec = specs.sedan as CarSpec;
    expect(cornering(spec, 4, 1, true)).toBeCloseTo(cornering(spec, 4, 1, false), 3);
    expect(cornering(spec, 4, 0.5, true)).toBeCloseTo(cornering(spec, 4, 0.5, false), 3);
  });

  it("a tank's steering turns its hull, and isn't scaled", () => {
    const spec = specs.tank as CarSpec;
    expect(cornering(spec, 6, 0.5, true)).toBeCloseTo(cornering(spec, 6, 0.5, false), 4);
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
