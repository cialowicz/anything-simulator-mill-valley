import { expect, it } from 'vitest';
import { labVehicles } from '../../src/lab/vehicles';
import { holdCircle, step } from '../../src/lab/maneuvers';
import { pathCurvature } from '../../src/lab/metrics';
import { defaultAids } from '../../src/physics/car';
import { testGame } from './helpers';

const fleet = labVehicles().filter(([, spec]) => spec.physical);
const dt = 1 / 120;

it.each(fleet)('%s tightens a steady, sub-limit turn under light pedal pressure', (_, spec) => {
  const { rig, samples } = holdCircle(spec, defaultAids(), 0.5, 5);
  const entry = pathCurvature(samples.slice(-30))!;
  const speed = rig.car.speed;
  const frontShare = () => {
    const load = (front: boolean) => rig.car.wheels.filter(w => w.front === front).reduce((sum, w) => sum + w.load, 0);
    return load(true) / (load(true) + load(false));
  };
  const before = frontShare();
  rig.car.controls = { ...rig.car.controls, throttle: 0, brake: 0.2 };
  for (let i = 0; i < 60; i++) step(rig);
  expect(frontShare()).toBeGreaterThan(before);
  expect(rig.car.speed).toBeLessThan(speed);
  expect(pathCurvature(samples.slice(-12))).toBeGreaterThan(entry);
});

function bend(model: typeof fleet[number][0], aids = true) {
  const game = testGame({}, [{ model, id: model, x: 0, z: 0, yaw: 0 }]);
  game.drivingModel = aids ? 'realistic' : 'unassisted';
  game.resume();
  game.enterVehicle(model);
  const car = game.car!;
  car.body.velocity = car.body.forward.scale(Math.min(24, car.spec.topSpeed * 0.8));
  car.body.wake();
  const keys = new Set(['KeyD']);
  for (let i = 0; i < 120; i++) game.step(dt, keys);
  return { game, car, keys };
}

it.each(fleet)('%s keeps turning through a brake-key tap and reaches full pressure on hold', model => {
  const { game, car, keys } = bend(model);
  const curve = () => -car.pathRate / car.speed;
  const entry = curve();
  expect(entry).toBeGreaterThan(0);
  keys.add('KeyS');
  for (let i = 0; i < 12; i++) game.step(dt, keys);
  expect(car.controls.brake).toBeGreaterThan(0.2);
  expect(car.controls.brake).toBeLessThan(0.5);
  expect(curve()).toBeGreaterThan(0.94 * entry);
  for (let i = 0; i < 30; i++) game.step(dt, keys);
  expect(car.controls.brake).toBe(1);
});

it('leaves a straight stop, handbrake and analog brake direct, and meters arrow keys with aids off', () => {
  const { game, car } = bend('sedan', false);
  const keys = new Set(['ArrowRight', 'ArrowDown']);
  game.step(dt, keys);
  expect(car.controls.brake).toBeLessThan(0.2);
  game.step(dt, new Set());
  expect(car.controls.brake).toBeCloseTo(0.02);
  game.step(dt, new Set([...keys, 'Space']));
  expect(car.controls.handbrake).toBe(true);
  expect(car.controls.brake).toBe(1);
  game.step(dt, new Set());
  game.stick = { x: 0.3, y: -0.7 };
  game.step(dt, new Set());
  expect(car.controls.brake).toBe(0.7);
  game.stick = null;
  car.place(game.world, 0, 0, 0);
  car.body.velocity = car.body.forward.scale(24);
  for (let i = 0; i < 60; i++) game.step(dt, new Set());
  game.step(dt, new Set(['KeyS']));
  expect(car.controls.brake).toBe(1);
});
