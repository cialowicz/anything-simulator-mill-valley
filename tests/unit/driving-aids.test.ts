import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { labVehicles } from '../../src/lab/vehicles';
import { hold, testGame } from './helpers';

describe('driving settings in the game', () => {
  it.each(labVehicles())('%s starts with physical tires before a driver takes control', (_, spec) => {
    const car = new Car(spec);
    expect(car.wheels.every(w => w.physical !== null)).toBe(true);
    expect(car).not.toHaveProperty('handling');
  });

  it('uses physical handling with aids by default and applies the choice across the fleet', () => {
    const fleet = labVehicles();
    const game = testGame({}, fleet.map(([model], i) => ({ model, id: model, x: i * 20, z: 0, yaw: 0 })));
    expect(game.drivingAids).toBe('enabled');
    for (const [id] of fleet) {
      const car = game.entry(id)!.physics as Car;
      expect(car.wheels.every(w => w.physical), id).toBe(true);
      expect(Object.values(car.aids), id).toEqual(Array(5).fill(true));
    }
    game.drivingAids = 'disabled';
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
    game.drivingAids = 'disabled';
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
    game.drivingAids = 'enabled';
    expect(Object.values(game.car!.aids)).toEqual(Array(5).fill(true));
    expect(game.car!.wheels.every(w => w.physical)).toBe(true);
  });
});
