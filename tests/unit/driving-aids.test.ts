import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import type { FlatWorldOptions } from '../../src/physics/world';
import { labVehicles } from '../../src/lab/vehicles';
import { hold, testGame } from './helpers';

describe('driving settings in the game', () => {
  it.each(labVehicles())('%s starts with physical tires before a driver takes control', (_, spec) => {
    const car = new Car(spec);
    expect(car.wheels.every(w => w.physical !== null)).toBe(true);
    expect(car.handling).toBe('realistic');
  });

  it('uses physical handling with aids by default and applies the choice across the fleet', () => {
    const fleet = labVehicles();
    const game = testGame({}, fleet.map(([model], i) => ({ model, id: model, x: i * 20, z: 0, yaw: 0 })));
    expect(game.drivingModel).toBe('realistic');
    for (const [id] of fleet) {
      const car = game.entry(id)!.physics as Car;
      expect(car.wheels.every(w => w.physical), id).toBe(true);
      expect(Object.values(car.aids), id).toEqual(Array(5).fill(true));
    }
    game.drivingModel = 'unassisted';
    for (const [id] of fleet) {
      expect(game.enterVehicle(id)).toBe(true);
      expect(Object.values(game.car!.aids), id).toEqual(Array(5).fill(false));
    }
  });

  it('changes aids in place and carries the setting into replacements and extra vehicles', () => {
    const game = testGame();
    game.resume();
    game.enterVehicle('sedan');
    hold(game, ['KeyW'], 1);
    const car = game.car!;
    const speed = car.speed;
    const tire = car.wheels[0].physical;
    expect(tire).toBeTruthy();
    game.drivingModel = 'unassisted';
    expect(game.car).toBe(car);
    expect(car.speed).toBe(speed);
    expect(car.wheels[0].physical).toBe(tire);
    expect(Object.values(car.aids)).toEqual(Array(5).fill(false));
    expect(game.chooseCar({ model: 'rstron' })).toBe(true);
    game.parkExtra({ id: 'extra', model: 'formula', x: 15, z: 10, yaw: 0 });
    for (const id of [game.layout.yours, 'extra']) {
      game.enterVehicle(id);
      expect(game.car!.wheels.every(w => w.physical)).toBe(true);
      expect(Object.values(game.car!.aids)).toEqual(Array(5).fill(false));
    }
    game.drivingModel = 'realistic';
    expect(Object.values(game.car!.aids)).toEqual(Array(5).fill(true));
    expect(game.car!.wheels.every(w => w.physical)).toBe(true);
  });
});

describe('sports car steering', () => {
  const dt = 1 / 60;
  const fiftyMph = 50 * 0.44704;

  function sportsCar(surface?: FlatWorldOptions['surface']) {
    const game = testGame({ surface }, [{ model: 'sport', id: 'sport', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    game.enterVehicle('sport');
    const car = game.car!;
    car.body.wake();
    return { game, car };
  }

  for (const input of ['keys', 'stick']) {
    it.each([
      ['release', 'realistic'], ['reverse', 'realistic'],
      ['release', 'unassisted'], ['reverse', 'unassisted'],
    ] as const)('unwinds immediately on %s with Space, aids %s, ' + input, (action, aids) => {
      for (const side of [-1, 1]) {
        const { game, car } = sportsCar();
        game.drivingModel = aids;
        const keys = new Set(['KeyW']);
        for (let i = 0; i < 360 && car.speed < fiftyMph; i++) game.step(dt, keys);
        expect(car.speed).toBeGreaterThanOrEqual(fiftyMph);
        const steer = (direction: number, handbrake: boolean) => {
          keys.clear();
          if (handbrake) keys.add('Space');
          if (input === 'stick') game.stick = { x: direction, y: 0 };
          else if (direction) keys.add(direction > 0 ? 'KeyD' : 'KeyA');
        };
        steer(side, false);
        for (let i = 0; i < 30; i++) game.step(dt, keys);
        const before = side * car.steerAngle;
        expect(before).toBeGreaterThan(0);
        const next = action === 'reverse' ? -side : 0;
        steer(next, true);
        game.step(dt, keys);
        expect(side * car.steerAngle).toBeLessThan(before);
        for (let i = 0; i < 30; i++) game.step(dt, keys);
        expect(car.steerAngle).toBeCloseTo(next * car.spec.steer, 6);
      }
    });

    it('mirrors a turn across the pavement edge on ' + input, () => {
      const turn = (side: number) => {
        const { game, car } = sportsCar(x => side * x > 3 ? 'grass' : 'pavement');
        car.body.velocity = car.body.forward.scale(fiftyMph);
        const keys = new Set<string>();
        if (input === 'stick') game.stick = { x: 0.5 * side, y: 1 };
        else keys.add('KeyW').add(side > 0 ? 'KeyD' : 'KeyA');
        for (let i = 0; i < 90; i++) game.step(dt, keys);
        expect(car.wheels.every(w => w.surface === 'grass')).toBe(true);
        const b = car.body;
        return { x: side * b.position.x, z: b.position.z, yaw: side * b.yaw, slip: side * Math.atan2(b.velocity.dot(b.right), car.speed) };
      };
      const left = turn(-1), right = turn(1);
      expect(left.x).toBeCloseTo(right.x, 6);
      expect(left.z).toBeCloseTo(right.z, 6);
      expect(left.yaw).toBeCloseTo(right.yaw, 6);
      expect(left.slip).toBeCloseTo(right.slip, 6);
    });
  }

  it('brakes symmetrically on mirrored sideways slides with no initial yaw', () => {
    const slide = (side: number) => {
      const { game, car } = sportsCar();
      const b = car.body;
      b.velocity = b.forward.scale(20).addScaled(b.right, side * 4);
      game.step(dt, new Set(['KeyW']));
      return side * b.angular.y;
    };
    expect(slide(-1)).toBeCloseTo(slide(1), 6);
  });
});
