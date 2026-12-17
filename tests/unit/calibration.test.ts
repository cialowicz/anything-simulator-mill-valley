import { it, expect } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { compare, launchTimes, stoppingDistance, timedLap, roadTests, matchedTurn, mph, foot, pound } from '../../src/lab/calibration';
import { SpeedHold } from '../../src/lab/driver';
import { pathCurvature } from '../../src/lab/metrics';
import { flatWorld } from '../../src/physics/world';
import { rig, skidpadRadius, step, turnChange } from '../../src/lab/maneuvers';

it('interpolates both rollout conventions and the finish', () => {
  expect(foot).toBe(0.3048);
  expect(pound).toBe(0.45359237);
  expect(mph).toBe(0.44704);
  const times = launchTimes(
    [0, 1, 4, 6],
    [0, 6, 50, 70].map((v) => v * mph),
    [0, 4 * foot, 40, 90],
  );
  expect(times).toEqual({ standing: 5, foot: 4.75, threeMph: 4.5 });
  expect(launchTimes([0, 1], [0, 10], [0, 3])).toBeNull();
});
it('counts distance to the first sustained stop only', () => {
  expect(stoppingDistance([0, 1, 2, 2.5], [2, 0.1, 0.2, 0.1], [0, 8, 8.1, 8.2])).toBe(8);
  expect(stoppingDistance([0, 1, 1.2], [4, 0.1, 0.9], [0, 1, 2])).toBeNull();
});
it.each([-1, 1])('times the second complete lap in direction %i and rejects invalid attempts', (sign) => {
  const r = skidpadRadius;
  const run = (offset = 0, lift = false, spin = false) => {
    const clock = timedLap(sign);
    for (let i = 0; i <= 202; i++) {
      const a = (2 * Math.PI * i) / 100;
      const result = clock(
        i <= 100 ? i / 5 : 20 + (i - 100) / 10,
        sign * (r - Math.cos(a) * r),
        -Math.sin(a) * r + (i === 125 ? offset : 0),
        lift && i === 56,
        spin && i === 150,
      );
      if (result !== undefined) return result;
    }
    throw Error('lap did not terminate');
  };
  expect(run()).toBeCloseTo(10, 5);
  expect(run(2)).toBeNull();
  expect(run(0, true)).toBeNull();
  expect(run(0, false, true)).toBeNull();
});
it('keeps signed error, missing data and failed runs distinct', () => {
  expect(compare(9, 10, 1)).toEqual({ value: 9, reference: 10, difference: -1, status: 'within' });
  expect(compare(12, 10, 1).status).toBe('review');
  expect(compare(12, null, 1).status).toBe('missing');
  expect(compare(null, 10, 1).status).toBe('failed');
});
it.each([-1, 1])('measures actual path curvature across the heading wrap, direction %i', (sign) => {
  const arc = Array.from({ length: 101 }, (_, i) => {
    // Slowing along a 40 m circle through the south heading.
    const a = sign * (Math.PI - 0.3 + i * 0.01 - i ** 2 * 0.00003);
    return { x: 40 * Math.cos(a), z: -40 * Math.sin(a), heading: Math.atan2(Math.sin(a), Math.cos(a)) };
  });
  expect(pathCurvature(arc)).toBeCloseTo(sign / 40, 5);
  expect(pathCurvature([arc[0], arc[0]])).toBeNull();
});

// The rollout and entry g are fixed to the references and the original turn tests
// in spec 68. Regenerating the report must not move the targets.
const targets = {
  minivan: { feet: 184, seconds: 6.8, rollout: 'threeMph', entry: 0.5765 },
  sport: { feet: 148, seconds: 3.7, rollout: 'foot', entry: 0.7471 },
  rs6: { feet: 160, seconds: 3.1, rollout: 'foot', entry: 0.7357 },
} as const;

for (const key of ['minivan', 'sport', 'rs6'] as const)
  for (const mode of [physicalAids(), physicalRaw()]) {
    const target = targets[key];
    it(`${key} still needs more room to stop on wet pavement, aids ${mode.steering}`, () => {
      const stop = (wetness: number) => {
        const r = rig(specs[key], mode, flatWorld({ wetness }), 0, 0, 0, 70 * mph, 1 / 120);
        r.car.controls.brake = 1;
        while (r.car.speed > 0.3 && r.t < 15) step(r);
        expect(r.car.body.velocity.length()).toBeLessThan(0.31);
        return -r.car.body.position.z;
      };
      expect(stop(1)).toBeGreaterThan(stop(0));
    });
    it(`${key} keeps turning as brake pressure rises, aids ${mode.steering}`, () => {
      const [lift, light, full] = (['liftOff', 'brakeLight', 'brakeFull'] as const).map((change) =>
        turnChange(specs[key], mode, target.entry, change),
      );
      for (const run of [lift, light, full]) {
        expect(run.settled).toBe(true);
        expect(run.pathCurvatureRatio).toBeGreaterThan(0);
        expect(run.maxBeta).toBeLessThan(10);
      }
      // Retain a predictable line under a full pedal without washing out or hooking into the turn.
      expect(full.pathCurvatureRatio).toBeGreaterThan(0.9);
      expect(full.pathCurvatureRatio).toBeLessThan(1.6);
      if (key === 'rs6') {
        const power = turnChange(specs[key], mode, target.entry, 'powerOn');
        expect(power.pathCurvatureRatio).toBeGreaterThan(2 / 3);
        expect(power.maxBeta).toBeLessThan(10);
      }
      expect(light.exitSpeed).toBeLessThan(lift.exitSpeed);
      expect(full.exitSpeed).toBeLessThan(light.exitSpeed);
      expect(light.ax).toBeLessThan(lift.ax);
      expect(full.ax).toBeLessThan(light.ax);
    });
    it(`${key} gives repeatable road measurements at 60 and 120 Hz, aids ${mode.steering}`, () => {
      const fine = roadTests(specs[key], mode, 1 / 120);
      const coarse = roadTests(specs[key], mode, 1 / 60);
      for (const result of [fine, coarse]) {
        if (key === 'sport') expect.soft(Math.abs(result.pad.mean! - 1.1), '300 ft skidpad g').toBeLessThanOrEqual(0.05);
        expect(result.launch).not.toBeNull();
        expect(result.braking).not.toBeNull();
        expect.soft(Math.abs(result.launch![target.rollout] - target.seconds), '0–60 s').toBeLessThanOrEqual(0.4);
        expect.soft(Math.abs(result.braking! / (target.feet * foot) - 1), '70–0 relative error').toBeLessThanOrEqual(0.1);
      }
      expect(fine.pad.mean).toBeGreaterThan(0.5);
      expect(Math.abs(fine.launch!.standing - coarse.launch!.standing)).toBeLessThan(0.1);
      expect(Math.abs(fine.braking! / coarse.braking! - 1)).toBeLessThan(0.02);
      expect(Math.abs(fine.pad.mean! - coarse.pad.mean!)).toBeLessThan(0.03);
    }, 120000);
  }

it('preserves the RS Tron launch advantage over the wagon in both Physical setups', () => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    const sixty = (key: 'rs6' | 'rstron') => {
      const r = rig(specs[key], mode, flatWorld(), 0, 0, 0, 0, 1 / 120);
      r.car.controls.throttle = 1;
      r.car.controls.brake = 0.02;
      while (r.car.speed < 60 * mph && r.t < 6) step(r);
      return r.t;
    };
    const tron = sixty('rstron'),
      wagon = sixty('rs6');
    expect(tron).toBeGreaterThanOrEqual(3.2);
    expect(tron).toBeLessThanOrEqual(3.8);
    expect(tron).toBeLessThan(wagon);
  }
});

for (const speed of [50, 100]) {
  it.each([-1, 1])(`sports car turns in promptly and settles at ${speed} mph, steering %i`, (steer) => {
    const turn = matchedTurn(specs.sport, physicalAids(), speed, steer);
    expect(Math.abs(turn.mph / speed - 1)).toBeLessThan(0.02);
    expect(turn.peakSlip).toBeLessThan(10);
    expect(turn.radius).toBeGreaterThan(0);
    const g = (turn.mph * mph) ** 2 / (9.81 * turn.radius!);
    expect(g).toBeGreaterThan(specs.sport.cornering);
    expect(g).toBeLessThan(1.2);
    // Retain 95% of the original half-second heading change at each speed.
    expect(turn.entryDegrees).toBeGreaterThan(0.95 * (speed === 50 ? 14.17 : 5.1));
  });
}

it.each([0, -1])('recovers from a sustained bend on release or reversal (steer %i)', (next) => {
  const target = 50 * mph;
  const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, target, 1 / 120);
  const hold = new SpeedHold();
  const drive = (steer: number) => {
    r.car.controls = { ...hold.update(r.car.speed, target, r.dt), steer, handbrake: false };
    return step(r);
  };
  let previous = 0;
  for (let i = 0; i < 480; i++) {
    const sample = drive(1);
    if (i > 120) expect(Math.abs(sample.ay - previous)).toBeLessThan(0.04);
    previous = sample.ay;
  }
  for (let i = 0; i < 240; i++) {
    const sample = drive(next);
    expect(Math.abs(sample.beta)).toBeLessThan(Math.PI / 18);
    if (i > 120 && next === 0) expect(Math.abs(sample.yaw)).toBeLessThan(0.02);
    if (i > 120 && next === -1) expect(sample.ay).toBeGreaterThan(1.06);
  }
  if (next === 0) {
    for (let i = 0; i < 60; i++) drive(1);
    expect(-r.rec.samples.at(-1)!.ay).toBeGreaterThan(1.3);
  }
});

it.each([50, 100])('keeps driver authority when changing pedals after a sustained %i mph turn', (speed) => {
  const target = speed * mph;
  for (const pedal of ['power', 'lift', 'brake', 'handbrake']) {
    const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, target, 1 / 120);
    const hold = new SpeedHold();
    for (let i = 0; i < 480; i++) {
      r.car.controls = { ...hold.update(r.car.speed, target, r.dt), steer: 1, handbrake: false };
      step(r);
    }
    r.car.controls = { steer: 1, throttle: pedal === 'power' ? 1 : 0, brake: pedal === 'brake' ? 1 : 0.02, handbrake: pedal === 'handbrake' };
    const front = r.car.wheels.filter((w) => w.front);
    let maxSlip = 0;
    for (let i = 0; i < 120; i++) {
      maxSlip = Math.max(maxSlip, Math.abs(step(r).beta));
      for (const w of front) expect(w.steer, pedal).toBeGreaterThanOrEqual(0);
    }
    if (pedal === 'handbrake') {
      expect(front.every((w) => w.steer > 0.4)).toBe(true);
      expect(maxSlip).toBeGreaterThan(Math.PI / 6);
    } else {
      expect(maxSlip, pedal).toBeLessThan(Math.PI / 18);
      expect(r.car.pathRate, pedal).toBeLessThan(0);
    }
  }
});
