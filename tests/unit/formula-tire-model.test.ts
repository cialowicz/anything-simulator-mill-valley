// Formula 88 (specs/81-tire-model.md). Compare the pedal test with a real
// accelerator key, which also exercises the standing brake in Simulation.
import { expect, it } from 'vitest';
import { formulaSpec } from '../../src/gameplay/formula';
import { mph } from '../../src/gameplay/units';
import { Car, tireHeat } from '../../src/physics/car';
import { gravity } from '../../src/physics/rigid-body';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

it.each(['realistic', 'unassisted'] as const)('reaches rated speed with W held and aids %s', aids => {
  // Leave room for a 40 s run within the test town's 6 km bounds.
  const game = testGame({}, [{ id: 'race', model: 'formula', x: 0, z: 1800, yaw: 0 }]);
  game.resume();
  game.enterVehicle('race');
  game.drivingModel = aids;
  const car = game.car!;
  car.body.wake();
  car.heat = 1;
  const keys = new Set(['KeyW']);
  let launch = 0;
  for (let i = 1; i <= 40 * 60; i++) {
    game.step(1 / 60, keys);
    if (!launch && car.speed * 3.6 >= 100) launch = i / 60;
  }
  expect(car.controls.playerKeys).toBe(true);
  expect(launch).toBeGreaterThanOrEqual(2.5);
  expect(launch).toBeLessThanOrEqual(3.5);
  expect(Math.abs(mph(car.speed) - 215)).toBeLessThanOrEqual(2);
});

it('heats the slicks from solved contact forces and keeps the heat on stopped recovery', () => {
  const world = flatWorld(), car = new Car(formulaSpec);
  expect(car.spec.physical?.rotation?.rearDiff).toBe('sport');
  car.place(world, 0, 0, 0);
  car.body.wake();
  const dt = 1 / 120;
  let maxError = 0, peakDrive = 0, peakBrake = 0, peakSide = 0;
  // Below 25 m/s the engine is launch limited. Include both driven and
  // free wheels in the cornering and brake load, but just the rears in drive.
  for (let i = 0; i < 360; i++) {
    car.controls = { throttle: +(i < 240), steer: +(i >= 210), brake: +(i >= 240), handbrake: false };
    const heat = car.heat, speed = Math.abs(car.speed);
    const available = formulaSpec.mass * gravity * (0.84 + (1.12 - 0.84) * heat);
    car.step(dt, world);
    let grip = 0, rear = 0, drive = 0, brake = 0, side = 0;
    for (const wheel of car.wheels) if (wheel.contact) {
      const { fx, fy, dx, dy } = wheel.rotation!;
      const limit = Math.max(dx, dy);
      grip += limit;
      brake += Math.max(0, -fx);
      side += Math.abs(fy);
      if (!wheel.front) {
        rear += limit;
        drive += Math.max(0, fx);
      }
    }
    peakDrive = Math.max(peakDrive, drive);
    peakBrake = Math.max(peakBrake, brake);
    peakSide = Math.max(peakSide, side);
    const work = speed > 0.3 && grip
      ? Math.hypot(side / grip, brake / grip, rear ? drive / Math.min(available, rear) : 0) : 0;
    maxError = Math.max(maxError, Math.abs(car.heat - tireHeat(heat, Math.min(1, work), dt)));
  }
  expect(Math.min(peakDrive, peakBrake, peakSide)).toBeGreaterThan(1000);
  expect(maxError).toBeLessThan(1e-9);
  const hot = car.heat;
  expect(hot).toBeGreaterThan(0);
  car.place(world, 0, 0, 0);
  car.resetState();
  expect(car.heat).toBe(hot);
  for (const wheel of car.wheels) {
    expect(wheel.rate).toBe(0);
    expect(wheel.rotation!.tc).toBe(0);
    expect(wheel.rotation!.abs).toBe(0);
  }
});
