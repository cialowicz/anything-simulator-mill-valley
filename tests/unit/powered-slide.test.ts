import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids } from '../../src/lab/aids';
import { rig, step } from '../../src/lab/maneuvers';
import { flatWorld, type Surface } from '../../src/physics/world';

const deg = 180 / Math.PI;
// Release both keys directly into W across every scored run.
function exit(pulse: number, side = 1, speed = 14, player = true, surface: Surface = 'pavement') {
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
  const drive = run(240, 0, false, 1);
  const coast = run(120, 0, false, 0);
  let powered = 0;
  for (let i = 0; i <= drive.length - 120; i++) {
    const window = drive.slice(i, i + 120);
    if (window.every(s => s.slip >= 8 && s.slip <= 20 && s.speed > 8 && s.yaw > 5) &&
        window[119].turn - window[0].turn >= 5)
      powered = Math.max(powered, window.filter(s => s.powered).length);
  }
  return {
    peak: Math.max(...[...lock, ...drive, ...coast].map(s => Math.abs(s.slip))),
    recovery: Math.abs(coast.at(-1)!.slip), speed: drive.at(-1)!.speed, powered,
    allowance: Math.max(...drive.map(s => s.allowance)),
  };
}

it('uses an explicit sports car profile, independent of the Formula body style', () => {
  expect(specs.sport.physical?.rotation?.rearDiff).toBe('sport');
  expect(specs.formula.physical?.rotation).toBeUndefined();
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

it('limits the slide allowance to deliberate low-speed player turns', () => {
  expect(exit(18).allowance).toBeGreaterThan(0);
  expect(exit(18, 1, 14, false).allowance).toBe(0);
  expect(exit(18, 1, 14, true, 'ice').allowance).toBe(0);
  expect(exit(18, 1, 30).allowance).toBe(0);
  expect(exit(55).allowance).toBe(0);
  expect(exit(18, 0).allowance).toBe(0);
});
