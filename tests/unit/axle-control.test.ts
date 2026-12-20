// Cross-wheel constraints and pedal transitions that a single tire rig cannot test.
import { expect, it } from 'vitest';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { rig, step } from '../../src/lab/maneuvers';
import { flatWorld } from '../../src/physics/world';

const dt = 1 / 120;
const controls = { steer: 0, throttle: 1, brake: 0.02, handbrake: false, player: true, playerKeys: true };

it('sends only the commanded center share to either axle, even when the rear is locked', () => {
  const spec: CarSpec = { ...specs.sport, drive: 'all', cgBehind: 0,
    physical: { ...specs.sport.physical!, frontBias: 0.06 } };
  for (const throttle of [-1, 0.5, 1]) {
    const r = rig(spec, physicalRaw(), flatWorld(), 0, 0, 0, Math.sign(throttle) * 4, dt);
    const { car } = r;
    car.controls = { ...controls, throttle };
    step(r);
    const axle = (front: boolean) => car.wheels.filter(w => w.front === front);
    const torque = (front: boolean) => axle(front).reduce((sum, w) => sum + w.rotation!.drive, 0);
    const share = throttle < 0 ? 0.5 : throttle === 1 ? 0.56 : 0.515;
    expect(torque(true) / (torque(true) + torque(false))).toBeCloseTo(share, 6);
    car.controls.handbrake = true;
    step(r);
    const requested = car.wheels.reduce((sum, w) => sum + w.rotation!.requestedDrive, 0);
    expect(torque(true) / requested).toBeCloseTo(share, 6);
    expect(torque(false)).toBe(0);
    expect(axle(false).every(w => w.rate === 0 && !w.rotation!.transfer)).toBe(true);
  }
});

it('produces the same forces and rates in either wheel traversal order', () => {
  const run = (reverse: boolean) => {
    const r = rig(specs.sport, physicalRaw(), flatWorld({ surface: x => x > 0 ? 'dirt' : 'pavement' }), 0, 0, 0, 8, dt);
    const { car } = r;
    if (reverse) car.wheels.reverse();
    car.controls = { ...controls, steer: 0.3 };
    for (let i = 0; i < 60; i++) step(r);
    if (reverse) car.wheels.reverse();
    const { x, y, z } = car.body.velocity;
    return [x, y, z, ...car.wheels.flatMap(w => [w.rate, w.rotation!.fx, w.rotation!.fy])];
  };
  const actual = run(true);
  run(false).forEach((n, i) => expect(actual[i]).toBeCloseTo(n, 6));
});

it('clears wheelspin, skid effects and per-wheel controller state on a stopped placement', () => {
  const world = flatWorld({ surface: 'ice' });
  const r = rig(specs.sport, physicalRaw(), world, 0, 0, 0, 8, dt);
  r.car.controls = { ...controls };
  for (let i = 0; i < 30; i++) step(r);
  expect(r.car.wheels.some(w => w.skidding)).toBe(true);
  r.car.place(world, 1, 0, 0);
  for (const w of r.car.wheels) {
    expect(w.skidding).toBe(false);
    expect(w.slide).toBe(0);
    expect(w.rate).toBe(0);
    expect(w.rotation!.drive).toBe(0);
    expect(w.patch!.longitudinal).toBe(0);
  }
});

it.each(['brake', 'impact', 'ice', 'unload', 'aids'])('ends a deliberate slide on %s', reason => {
  let ice = false;
  const r = rig(specs.sport, physicalAids(), flatWorld({ surface: () => ice ? 'ice' : 'pavement' }), 0, 0, 0, 14, dt);
  const { car } = r;
  car.controls = { ...controls, steer: 1, throttle: 0 };
  for (let i = 0; i < 60; i++) step(r);
  car.controls.handbrake = true;
  for (let i = 0; i < 18; i++) step(r);
  car.controls = { ...controls };
  step(r);
  expect(car.slideAllowance).toBe(1);
  if (reason === 'brake') car.controls.brake = 0.11;
  if (reason === 'impact') car.impact = 4;
  if (reason === 'ice') ice = true;
  if (reason === 'aids') car.aids = physicalRaw();
  if (reason === 'unload') for (const w of car.wheels) if (!w.front) w.stowed = true;
  step(r);
  expect(car.slideAllowance).toBe(0);
});
