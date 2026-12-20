import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids } from '../../src/lab/aids';
import { rig, step } from '../../src/lab/maneuvers';
import { flatWorld, type Surface } from '../../src/physics/world';

const deg = 180 / Math.PI;
// Count both the handbrake pulse and any delay before W in 120 Hz ticks.
function exit(pulse: number, side = 1, speed = 14, player = true, surface: Surface = 'pavement', delay = 0) {
  const r = rig(specs.sport, physicalAids(), flatWorld({ surface }), 0, 0, 0, speed, 1 / 120);
  const { car } = r;
  const rear = car.wheels.filter(w => !w.front);
  const run = (ticks: number, steer: number, handbrake: boolean, throttle: number) => {
    car.controls = { player, playerKeys: player, steer, handbrake, throttle, brake: 0.02 };
    return Array.from({ length: ticks }, () => {
      const p = step(r);
      return {
        slip: side * deg * p.beta, yaw: -side * deg * p.yaw, turn: -side * deg * p.heading,
        speed: p.speed, allowance: car.slideAllowance,
        powered: throttle > 0 && !handbrake && rear.every(w => w.load > 0)
          && rear.some(w => (w.rotation?.ratio ?? 0) > 0.05)
          && rear[0].patch!.longitudinal + rear[1].patch!.longitudinal > 0.05 * car.spec.mass * 9.81,
      };
    });
  };
  run(60, side, false, 0);
  const lock = run(pulse, side, true, 0);
  const gap = run(delay, 0, false, 0);
  const drive = run(240 - delay, 0, false, 1);
  const coast = run(120, 0, false, 0);
  let powered = 0;
  for (let i = 0; i <= drive.length - 120; i++) {
    const window = drive.slice(i, i + 120);
    if (window.every(s => s.slip >= 8 && s.slip <= 20 && s.speed > 8 && s.yaw > 5) &&
        window[119].turn - window[0].turn >= 5)
      powered = Math.max(powered, window.filter(s => s.powered).length);
  }
  return {
    peak: Math.max(...[...lock, ...gap, ...drive, ...coast].map(s => Math.abs(s.slip))),
    recovery: Math.abs(coast.at(-1)!.slip), speed: drive.at(-1)!.speed, powered,
    allowance: Math.max(...drive.map(s => s.allowance)),
  };
}

it('uses an explicit sports car profile, independent of the Formula body style', () => {
  expect(specs.sport.physical?.rotation?.rearDiff).toBe('sport');
  expect(specs.formula.physical?.rotation?.rearDiff).toBe('sport');
  expect(specs.formula.physical?.rotation?.slide).toBeUndefined();
});

it.each([-1, 1])('holds a powered slide and recovers with neighboring handbrake timings, direction %i', side => {
  const runs = [15, 18, 21].map(pulse => exit(pulse, side));
  for (const run of runs) {
    expect(run.peak, JSON.stringify(runs)).toBeLessThan(30);
    expect(run.recovery).toBeLessThan(3);
    expect(run.speed).toBeGreaterThanOrEqual(8);
  }
  expect(runs.filter(s => s.powered >= 90).length, JSON.stringify(runs)).toBeGreaterThanOrEqual(2);
  for (const pulse of [16, 20]) {
    const run = exit(pulse, side);
    expect(run.recovery).toBeLessThan(3);
    expect(run.peak).toBeLessThan(30);
  }
});

it.each([-1, 1])('accepts a longer tap at low speed and a shorter tap at speed, direction %i', side => {
  // Entry speed in m/s, Space duration in ticks. Include a 60 Hz frame
  // between releasing the steering key and getting back on the gas.
  for (const [speed, pulse, delay] of [
    [12, 18, 0], [12, 21, 0], [13, 18, 0], [15, 14, 0], [16, 12, 0], [16, 14, 0],
    [12, 18, 2], [14, 18, 2], [16, 14, 2],
  ]) {
    const run = exit(pulse, side, speed, true, 'pavement', delay);
    expect(run.powered, JSON.stringify({ speed, pulse, delay, run })).toBeGreaterThanOrEqual(90);
    expect(run.peak).toBeLessThan(30);
    expect(run.recovery).toBeLessThan(3);
    expect(run.speed).toBeGreaterThanOrEqual(8);
  }
});

it('limits the slide allowance to deliberate low-speed player turns', () => {
  expect(exit(18).allowance).toBeGreaterThan(0);
  expect(exit(18, 1, 14, false).allowance).toBe(0);
  expect(exit(18, 1, 14, true, 'ice').allowance).toBe(0);
  expect(exit(18, 1, 30).allowance).toBe(0);
  expect(exit(55).allowance).toBe(0);
  expect(exit(18, 0).allowance).toBe(0);
});
