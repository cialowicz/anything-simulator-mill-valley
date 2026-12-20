// The dynamics lab's instruments (specs/67-dynamics-lab.md): the aid switches, the metrics on
// signals with known answers, the path-following driver, and agreement with the textbook model.
import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { linearFit, sineWithDwell, stepResponse, understeerGradient } from '../../src/lab/metrics';
import { physicalGradient } from '../../src/lab/textbook';
import { steadyCircle, holdCircle, skidpadRadius } from '../../src/lab/maneuvers';
import type { Sample } from '../../src/lab/telemetry';

const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
const dt = 1 / 120;
const roadCars = Object.values(specs).filter(
  (s): s is CarSpec => s.kind === 'car' && !s.bike && !s.tracks && s.style !== 'snowmobile' && s.style !== 'transporter',
);

function sample(partial: Partial<Sample>): Sample {
  return {
    wheelModel: 'physical-v1', steeringSource: 'direct', groundSpeed: 20, pathRate: 0, steer: 0,
    handbrake: false, powerLimit: 0, slideAllowance: 0, slideReason: 'idle',
    t: 0, x: 0, z: 0, speed: 20, ax: 0, ay: 0, yaw: 0, beta: 0, handwheel: 0, roadWheel: 0,
    slipFront: 0, slipRear: 0, peakSlipFront: rad(8), peakSlipRear: rad(8), useFront: 0, useRear: 0,
    pitch: 0, heading: 0, impact: 0, wheelsOff: 0, throttle: 0, brake: 0, wheels: [], ...partial,
  };
}

describe('aids', () => {
  it('are all on in a new car', () => {
    const car = new Car(specs.sedan as CarSpec);
    const aids = physicalAids();
    expect(car.aids).toEqual(aids);
    expect(Object.values(car.aids).every(Boolean)).toBe(true);
  });

  it('with steering off, the road wheels follow the handwheel at speed', () => {
    const run = (aids: ReturnType<typeof physicalAids>) => {
      const world = flatWorld();
      const car = new Car(specs.sedan as CarSpec);
      car.aids = aids;
      car.place(world, 0, 0, 0);
      car.body.wake();
      car.body.velocity = new V3(0, 0, -25);
      car.controls = { throttle: 0.2, brake: 0, steer: 0.5, handbrake: false };
      for (let t = 0; t < 1; t += dt) car.step(dt, world);
      return car.steerAngle;
    };
    const lock = (specs.sedan as CarSpec).steer;
    expect(run({ ...physicalAids(), steering: false, stability: false })).toBeCloseTo(0.5 * lock, 3);
    // As played, the steering asks for no more than a turn at the rating.
    expect(run(physicalAids())).toBeLessThan(0.25 * lock);
  });

  it('the handbrake suspends stability intervention', () => {
    const peak = (aids: ReturnType<typeof physicalAids>) => {
      const world = flatWorld();
      const car = new Car(specs.coupe as CarSpec);
      car.aids = aids;
      car.place(world, 0, 0, 0);
      car.body.wake();
      car.body.velocity = new V3(0, 0, -20);
      car.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
      let most = 0;
      for (let t = 0; t < 1.5; t += dt) {
        car.controls.steer = t < 0.3 ? -1 : 0;
        car.step(dt, world);
        most = Math.max(most, Math.abs(car.body.angular.dot(car.body.up)));
      }
      return most;
    };
    const rating = ((specs.coupe as CarSpec).cornering * 9.81) / 20;
    expect(peak(physicalAids())).toBeCloseTo(peak({ ...physicalAids(), stability: false }), 6);
    expect(peak(physicalRaw())).toBeGreaterThan(1.2 * rating);
  });
});

describe('metrics on known signals', () => {
  it('fits a line', () => {
    const f = linearFit([0, 1, 2, 3], [1, 3, 5, 7]);
    expect(f.slope).toBeCloseTo(2, 9);
    expect(f.intercept).toBeCloseTo(1, 9);
    expect(f.r2).toBeCloseTo(1, 9);
  });

  it('recovers an understeer gradient from slip angles and from steering', () => {
    // A bicycle model with K = 2°/g on a 50 m circle, wheelbase 2.7 m.
    const K = 2, L = 2.7, R = 50;
    const samples: Sample[] = [];
    for (let ay = 0; ay <= 0.8; ay += 0.01) {
      const v = Math.sqrt(ay * 9.81 * R) || 0.1;
      samples.push(sample({
        ay, speed: v, yaw: v / R,
        slipFront: rad(1 + 3 * ay + K * ay), slipRear: rad(1 + 3 * ay),
        roadWheel: L / R + rad(K * ay),
      }));
    }
    const g = understeerGradient(samples, L, { from: 0.05, to: 0.5 });
    expect(Math.abs(g.slip - K)).toBeLessThan(0.02 * K);
    expect(Math.abs(g.steering - K)).toBeLessThan(0.02 * K);
  });

  it('measures a step response: 90% time and overshoot', () => {
    // A second-order yaw response (ζ = 0.5, ω = 8 rad/s) to a road-wheel ramp over 0.1 s from t = 1.
    const zeta = 0.5, w = 8;
    const wd = w * Math.sqrt(1 - zeta * zeta);
    const unit = (s: number) => (s <= 0 ? 0 : 1 - Math.exp(-zeta * w * s) * (Math.cos(wd * s) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * s)));
    const t: number[] = [], input: number[] = [], output: number[] = [];
    for (let s = 0; s < 5; s += dt) {
      t.push(s);
      input.push(Math.min(1, Math.max(0, (s - 1) / 0.1)));
      output.push(0.5 * unit(s - 1.05));
    }
    const r = stepResponse(t, input, output, 1);
    // Exact answers: input at 50% at 1.05 s; the response reaches 90% at the root of unit(s) = 0.9.
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (unit(mid) < 0.9) lo = mid;
      else hi = mid;
    }
    expect(r.steady).toBeCloseTo(0.5, 3);
    expect(Math.abs(r.responseTime - lo)).toBeLessThan(0.02 * lo);
    const overshoot = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    expect(Math.abs(r.overshoot - overshoot)).toBeLessThan(0.02 * overshoot);
    expect(r.gain).toBeCloseTo(0.5, 3);
  });

  it('measures sine-with-dwell yaw-rate ratios', () => {
    // The second lobe peaks at -0.4 rad/s; 1.0 s after the steering ends the yaw rate is -0.1,
    // and 1.75 s after it -0.02: ratios 25% and 5%.
    const t: number[] = [], yaw: number[] = [];
    const end = 2.93;
    const decay = (u: number) => (u < 1 ? 0.25 ** u : 0.25 * 0.2 ** ((u - 1) / 0.75));
    for (let s = 0; s < 6; s += dt) {
      t.push(s);
      if (s < 1.5) yaw.push(0.3 * Math.sin((Math.PI * Math.max(0, s - 1)) / 0.5));
      else if (s < end) yaw.push(-0.4 * Math.sin((Math.PI * (s - 1.5)) / (2 * (end - 1.5))));
      else yaw.push(-0.4 * decay(s - end));
    }
    const r = sineWithDwell(t, yaw, end);
    expect(Math.abs(r.ratio1 - 0.25)).toBeLessThan(0.005);
    expect(Math.abs(r.ratio175 - 0.05)).toBeLessThan(0.005);
  });
});

describe('the path-following driver', () => {
  it.each(['as played', 'raw'] as const)('holds the sedan within 0.3 m of the skidpad circle at 0.3 g, %s', (mode) => {
    const r = holdCircle(specs.sedan as CarSpec, mode === 'raw' ? physicalRaw() : physicalAids(), 0.3, 8);
    const settled = r.samples.filter((s) => s.t > 4);
    const worst = Math.max(...settled.map((s) => Math.abs(Math.hypot(s.x + skidpadRadius, s.z) - skidpadRadius)));
    expect(worst).toBeLessThan(0.3);
    const ay = settled.reduce((sum, s) => sum + s.ay, 0) / settled.length;
    expect(Math.abs(ay - 0.3)).toBeLessThan(0.02);
  });
});

describe('the textbook reference', () => {
  it('front weight increases understeer', () => {
    const sedan = specs.sedan as CarSpec;
    expect(physicalGradient({ ...sedan, cgBehind: -0.6 })).toBeGreaterThan(physicalGradient({ ...sedan, cgBehind: 0.6 }));
  });

  it.each(roadCars.map((s) => [s.name, s] as const))('%s, raw, matches it below 0.4 g, by slip angles and by steering', (_, spec) => {
    const r = steadyCircle(spec, physicalRaw(), { to: 0.45 });
    const g = understeerGradient(r.samples, spec.wheelbase, { from: 0.05, to: 0.4 });
    const K = physicalGradient(spec);
    // Trucks and buses understeer a little more: holding speed in the turn takes drive force,
    // which moves load off the front, and their steered front tires push at an angle.
    const tolerance = spec.mass > 3000 || spec.cgHeight / spec.track > 0.45 ? 0.5 : 0.25;
    expect(Math.abs(g.slip - K), `slip ${g.slip.toFixed(3)} vs ${K.toFixed(3)}`).toBeLessThan(tolerance);
    // On a tight circle (the tractor's 12 m, a third of its wheelbase) the steering geometry is far
    // from the small angles the steering measure assumes; there the slip measure stands alone.
    if (spec.wheelbase / r.radius < 0.15)
      expect(Math.abs(g.steering - g.slip), `steering ${g.steering.toFixed(3)} vs slip ${g.slip.toFixed(3)}`).toBeLessThan(0.4);
  });
});

it('converts radians in its helpers the expected way', () => {
  expect(deg(rad(12.5))).toBeCloseTo(12.5, 9);
});
