// Physical handling (specs/67-dynamics-lab.md#phase-2-physical-handling): balance from axle loads,
// load transfer and tire stiffness, checked against the textbook, the drivetrains, the weight
// split and the timestep.
import { describe, expect, it } from 'vitest';
import { Recorder } from '../../src/lab/telemetry';
import { proving } from '../../src/lab/worlds';
import { SpeedHold } from '../../src/lab/driver';
import { Car, powerSlides } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw, type Setup } from '../../src/lab/aids';
import { understeerGradient } from '../../src/lab/metrics';
import { physicalGradient } from '../../src/lab/textbook';
import { laneChangeRun, steadyCircle, stepSteer, turnChange } from '../../src/lab/maneuvers';
import { groupOf, stepTarget } from '../../src/lab/bench';
import { labVehicles } from '../../src/lab/vehicles';

const vehicles = labVehicles();
const roadCars = vehicles.filter(([, s]) => !s.bike && s.style !== 'snowmobile' && s.style !== 'transporter');
const cars = vehicles.filter(([k, s]) => ['road', 'performance', 'off-road'].includes(groupOf(k, s)));
const spec = (key: string) => vehicles.find(([k]) => k === key)![1];

/** The low-g gradient from slip angles, and the run it came from. */
function lowG(s: CarSpec, setup: Setup, dt = 1 / 120) {
  const r = steadyCircle(s, setup, { dt });
  return { r, gradient: understeerGradient(r.samples, s.wheelbase, { from: 0.05, to: 0.4 }).slip };
}

/** Front-minus-rear slip, degrees, on full throttle 1 s after flooring it at 60% of the limit, beyond what the change in lateral g explains. */
function powerShift(s: CarSpec, setup: Setup) {
  const { r, gradient } = lowG(s, setup);
  const t = turnChange(s, setup, 0.6 * r.skidpad, 'powerOn');
  return t.balanceChange - gradient * t.ayChange;
}

describe('physical tire and body setup', () => {
  it('sets physical inertia at construction', () => {
    const sedan = specs.sedan as CarSpec;
    const physical = new Car(sedan);
    const a = sedan.wheelbase / 2 - sedan.cgBehind,
      b = sedan.wheelbase / 2 + sedan.cgBehind;
    expect(physical.body.inertia.y).toBeCloseTo(0.9 * sedan.mass * a * b, 0);
    expect(physical.body.inertia.x).toBeCloseTo(0.8 * sedan.mass * a * b, 0);
    expect(physical.body.inertia.z).toBeCloseTo(sedan.mass / 12 * (sedan.width ** 2 + (sedan.height * 0.6) ** 2), 6);
  });

  it('grips less per newton on a more heavily loaded tire', () => {
    const sedan = specs.sedan as CarSpec;
    const grip = (mass: number) => {
      const car = new Car({ ...sedan, mass });
      return car.wheels[0].physical!.grip(1, sedan.mass * 9.81 / 4 * 2) / (sedan.mass * 9.81 / 4 * 2);
    };
    // The same 2 × nominal load on a car twice as heavy is just nominal for its tires.
    expect(grip(sedan.mass)).toBeCloseTo(0.88, 3);
    expect(grip(2 * sedan.mass)).toBeCloseTo(1, 3);
    const world = flatWorld();
    const car = new Car(sedan);
    car.place(world, 0, 0, 0);
    expect(car.wheels.every((w) => w.physical)).toBe(true);
  });
});

describe('physical handling', () => {
  it('has a textbook gradient that rises with the weight on the front', () => {
    const sedan = specs.sedan as CarSpec;
    const front = (share: number) => physicalGradient({ ...sedan, cgBehind: sedan.wheelbase * (0.5 - share) });
    expect(front(0.4)).toBeLessThan(0);
    expect(front(0.5)).toBeGreaterThan(0);
    expect(front(0.6)).toBeGreaterThan(front(0.5));
    // About 59% front, 8° peak, grip 1.3: (8 / 1.3) × (1 / (0.9 × (1 − 0.35 × 0.18)) − 1 / (1 + 0.35 × 0.18)) ≈ 1.5°/g.
    expect(physicalGradient(sedan)).toBeCloseTo(1.5, 1);
  });

  it.each(roadCars.map(([k, s]) => [k, s] as const))('(a) %s matches the textbook below 0.4 g', (_, s) => {
    const { gradient } = lowG(s, physicalRaw());
    const K = physicalGradient(s);
    const tolerance = s.mass > 3000 || s.cgHeight / s.track > 0.45 ? 0.5 : 0.25;
    expect(Math.abs(gradient - K), `slip ${gradient.toFixed(3)} vs ${K.toFixed(3)}`).toBeLessThan(tolerance);
  });

  const frontDrive = cars.filter(([, s]) => s.drive === 'front');
  const rearDrive = cars.filter(([, s]) => s.drive === 'rear');
  for (const [mode, setup] of [['raw', physicalRaw], ['with light aids', physicalAids]] as const) {
    it.each(frontDrive.map(([k, s]) => [k, s] as const))(`(b) front-drive %s is front-limited, ${mode}`, (_, s) => {
      expect(steadyCircle(s, setup()).limitAxle).toBe('front');
    });
    // A rear-drive car with the power to break its tires loose (over 90 W/kg) tightens on full
    // throttle; a gentle one (the Maluch's 29 W/kg) can't, but still tightens more than it would
    // with front drive.
    it.each(rearDrive.filter(([, s]) => powerSlides(s)).map(([k, s]) => [k, s] as const))(`(b) rear-drive %s tightens on full throttle, ${mode}`, (_, s) => {
      expect(powerShift(s, setup())).toBeLessThan(0);
    });
    it.each(rearDrive.map(([k, s]) => [k, s] as const))(`(b) rear-drive %s tightens on the throttle more than with front drive, ${mode}`, (_, s) => {
      expect(powerShift(s, setup())).toBeLessThan(powerShift({ ...s, drive: 'front' }, setup()));
    });
  }

  it('(c) an all-wheel-drive car goes from oversteer to understeer as its weight moves forward', () => {
    const rs6 = spec('rs6');
    const shares = [0.4, 0.45, 0.5, 0.55, 0.6];
    const runs = shares.map((share) => lowG({ ...rs6, cgBehind: rs6.wheelbase * (0.5 - share) }, physicalRaw()));
    expect(runs[0].gradient).toBeLessThan(0);
    expect(runs[runs.length - 1].gradient).toBeGreaterThan(0);
    for (let i = 1; i < runs.length; i++) expect(runs[i].gradient, `gradient at ${shares[i]}`).toBeGreaterThan(runs[i - 1].gradient);
    // At the limit too: the rear lets go first at 40/60, the front at 60/40.
    expect(runs[0].r.limitAxle).toBe('rear');
    expect(runs[runs.length - 1].r.limitAxle).toBe('front');
  });

  it.each(['sedan', 'sport', 'offroad'])('(d) %s agrees at 30, 60 and 120 Hz', (key) => {
    const s = spec(key);
    const at = (hz: number) => {
      const { r, gradient } = lowG(s, physicalRaw(), 1 / hz);
      return { gradient, skidpad: r.skidpad, response: stepSteer(s, physicalRaw(), stepTarget(s), 1 / hz).responseTime };
    };
    const base = at(120);
    for (const hz of [30, 60]) {
      const r = at(hz);
      expect(Math.abs(r.gradient - base.gradient), `${hz} Hz gradient ${r.gradient} vs ${base.gradient}`).toBeLessThan(0.15);
      expect(Math.abs(r.skidpad / base.skidpad - 1), `${hz} Hz skidpad ${r.skidpad} vs ${base.skidpad}`).toBeLessThan(0.03);
      expect(Math.abs(r.response - base.response), `${hz} Hz response ${r.response} vs ${base.response}`).toBeLessThan(0.03);
    }
  });

  it.each(cars.map(([k, s]) => [k, s] as const))('light aids leave %s balanced as it is below the limit', (_, s) => {
    expect(Math.abs(lowG(s, physicalAids()).gradient - lowG(s, physicalRaw()).gradient)).toBeLessThan(0.15);
  });
});

describe('physical steering and pedal response', () => {
  const dt = 1 / 120;
  const mph = 0.44704;
  function rolling(key: string, setup: Setup, speed: number, world = flatWorld()) {
    const car = new Car(spec(key));
    car.aids = setup;
    car.place(world, 0, 0, 0);
    car.driven = true;
    car.body.wake();
    car.body.velocity = car.body.forward.scale(speed);
    const rec = new Recorder(car);
    const step = () => {
      car.step(dt, world);
      return rec.record(rec.samples.length * dt, dt);
    };
    return { car, step };
  }

  it('reports the loaded peaks the steering actually uses on both axles', () => {
    const { car, step } = rolling('sedan', physicalRaw(), 25);
    car.controls.brake = 0.7;
    for (let i = 0; i < 30; i++) step();
    const s = step();
    expect(s.peakSlipFront).toBeCloseTo(car.wheels[0].physicalPeak, 5);
    expect(s.peakSlipRear).toBeCloseTo(car.wheels[2].physicalPeak, 5);
  });

  for (const speed of [50, 100]) {
    it.each([-1, 1])(`leaves the handbrake slide to the driver at ${speed} mph, steer %i`, (steer) => {
      const { car, step } = rolling('sedan', physicalAids(), speed * mph);
      car.controls = { throttle: 0, brake: 0.02, steer, handbrake: true };
      for (let i = 0; i < 180; i++) {
        step();
        if (i >= 60) for (const w of car.wheels.filter((w) => w.front)) {
          expect(steer * w.steer).toBeGreaterThan(0.4);
          expect(Math.abs(w.patch!.longitudinal)).toBeLessThan(0.1 * w.patch!.limit);
        }
      }
    });

    it.each(['sedan', 'sport', 'rstron'])(`uses the available grip entering at ${speed} mph on keys and stick in the %s`, (key) => {
      for (const byStick of [false, true]) {
        const { car, step } = rolling(key, physicalAids(), speed * mph);
        const hold = new SpeedHold();
        let lateral = 0, slide = 0, least = Infinity, peakYaw = 0;
        let arc = 0, headingChange = 0;
        for (let i = 0; i < 480; i++) {
          car.controls = { ...hold.update(car.speed, speed * mph, dt), steer: 1, handbrake: false, byStick };
          const s = step();
          least = Math.min(least, car.steerAngle);
          peakYaw = Math.max(peakYaw, Math.abs(s.yaw));
          slide = Math.max(slide, Math.abs(s.beta));
          if (i >= 360) {
            lateral -= s.ay * dt;
            // Measure the path, since a sliding car can yaw without tightening its turn.
            const v = car.body.velocity;
            arc += Math.hypot(v.x, v.z) * dt;
            headingChange -= car.pathRate * dt;
          }
        }
        expect(least).toBeGreaterThanOrEqual(0);
        // A short turn-in transient is fine. A big yaw spike trips stability control on a clean turn.
        expect(peakYaw).toBeLessThan(1.5 * car.spec.grip * 9.81 / (speed * mph));
        expect(slide * 180 / Math.PI).toBeLessThan(10);
        expect(lateral).toBeGreaterThan(car.spec.cornering);
        // The sedan is power-limited at a 100 mph entry. Check speed retention too.
        expect(arc).toBeGreaterThan(0.9 * speed * mph);
        expect(headingChange).toBeGreaterThan(0);
        const radius = arc / headingChange;
        expect(radius).toBeLessThan(arc ** 2 / (car.spec.cornering * 9.81));
      }
    });
  }

  // Keep the previous clean lane changes as a check on how much steering the aids take away.
  it.each([
    ['sport', 80, -1, 0.45],
    ['rs6', 60, 3, 0.3],
    ['wildland', 50, 3, 0.45],
  ] as const)('%s clears the double lane change at %i km/h', (key, kmh, ease, reach) => {
    const run = laneChangeRun(spec(key), physicalAids(), kmh, ease, reach);
    expect(run.pass, `margin ${run.margin.toFixed(3)} m`).toBe(true);
  });

  it.each(cars)('%s releases full lock promptly and stays composed on the throttle', (key, s) => {
    const { car, step } = rolling(key, physicalAids(), Math.min(50 * mph, 0.75 * s.topSpeed));
    car.controls = { throttle: 1, brake: 0.02, steer: 1, handbrake: false };
    let slide = 0;
    for (let i = 0; i < 240; i++) slide = Math.max(slide, Math.abs(step().beta));
    expect(slide * 180 / Math.PI).toBeLessThan(20);
    car.controls.steer = 0;
    car.controls.throttle = 0;
    for (let i = 0; i < 15; i++) step();
    expect(Math.abs(car.steerAngle)).toBeLessThan(0.01);
  });

  it.each(vehicles)('%s straightens after a 100 ms key tap near its own top speed', (key, s) => {
    for (const setup of [physicalAids(), physicalRaw()]) for (const throttle of [0, 1]) {
      const { car, step } = rolling(key, setup, Math.min(135 * mph, 0.9 * s.topSpeed), proving(s));
      car.controls = { throttle, brake: 0.02, steer: 1, handbrake: false };
      for (let i = 0; i < 12; i++) step();
      expect(car.steerAngle).toBeGreaterThan(0);
      car.controls.steer = 0;
      let residual = 0;
      for (let i = 1; i <= 240; i++) {
        const sample = step();
        if (i === 6) expect(car.steerAngle).toBe(0);
        if (i >= 180) residual = Math.max(residual, Math.abs(sample.yaw), Math.abs(car.pathRate));
      }
      expect(residual * 180 / Math.PI).toBeLessThan(2);
    }
  });

  it('keeps full mechanical travel available for a held key at 135 mph without aids', () => {
    const { car, step } = rolling('rstron', physicalRaw(), 135 * mph);
    car.controls.steer = 1;
    for (let i = 0; i < 72; i++) step();
    expect(car.steerAngle).toBeCloseTo(car.spec.steer);
  });

  for (const setup of [physicalAids(), physicalRaw()]) {
    const mode = setup.steering ? 'assisted' : 'unaided';
    it.each([-1, 1])(`settles after a brief Nightcar correction at 135 mph, ${mode}, steer %i`, (steer) => {
      for (const throttle of [0, 1]) {
        const { car, step } = rolling('nightcar', setup, 135 * mph);
        car.controls = { throttle, brake: 0.02, steer, handbrake: false };
        for (let i = 0; i < 12; i++) step();
        expect(car.steerAngle * steer).toBeGreaterThan(0.01);
        car.controls.steer = 0;
        let residualYaw = 0, residualTurn = 0;
        for (let i = 1; i <= 240; i++) {
          const s = step();
          if (i === 3) expect(car.steerAngle).toBe(0);
          if (i >= 72) {
            residualYaw = Math.max(residualYaw, Math.abs(s.yaw));
            residualTurn = Math.max(residualTurn, Math.abs(car.pathRate));
          }
        }
        expect(residualYaw * 180 / Math.PI).toBeLessThan(1);
        expect(residualTurn * 180 / Math.PI).toBeLessThan(1);
        const heading = -steer * car.body.yaw * 180 / Math.PI;
        expect(heading).toBeGreaterThan(0.3);
        expect(heading).toBeLessThan(3);
      }
    });

    it(`unwinds the same wheel angle faster at highway speed, ${mode}`, () => {
      const frames = (speed: number) => {
        const { car, step } = rolling('nightcar', setup, speed * mph);
        car.steerInput = 0.15;
        car.steerAngle = car.spec.steer * car.steerInput;
        for (let i = 1; i < 60; i++) {
          step();
          if (!car.steerInput && !car.steerAngle) return i;
        }
        return Infinity;
      };
      expect(frames(135)).toBeLessThan(frames(50));
    });
  }

  it('drops pending stability braking and power cuts the instant aids are switched off', () => {
    const { car, step } = rolling('rstron', physicalAids(), 22);
    car.body.velocity = car.body.velocity.addScaled(car.body.right, 8);
    car.body.angular = car.body.up.scale(1);
    car.controls.throttle = 1;
    step(); // The slide requests intervention on the next wheel update.
    car.aids = physicalRaw();
    step();
    expect(car.wheels.every((w) => w.patch!.longitudinal > 0)).toBe(true);
  });

  it.each(['rstron', 'rs6', 'webcar'])('%s recovers from a short highway steering correction with no aids', (key) => {
    for (const speed of [50, 100]) {
      const { car, step } = rolling(key, physicalRaw(), speed * mph);
      car.controls.throttle = 1;
      car.controls.steer = 1;
      for (let i = 0; i < 12; i++) step();
      car.controls.steer = 0;
      let slide = 0;
      for (let i = 0; i < 180; i++) slide = Math.max(slide, Math.abs(step().beta));
      expect(slide * 180 / Math.PI).toBeLessThan(12);
      expect(Math.abs(car.body.angular.y)).toBeLessThan(0.1);
    }
  });

  it.each(['rstron', 'rs6', 'webcar'])('can spin all four tires on a slippery launch in the %s', (key) => {
    const { car, step } = rolling(key, physicalRaw(), 4, flatWorld({ surface: 'ice' }));
    car.controls.throttle = 1;
    if (car.spec.physical?.rotation) {
      for (let t = 0; t < 0.5; t += dt) {
        step();
        if (car.wheels.every(w => w.contact && w.rotation!.ratio! > w.rotation!.peak)) return;
      }
      throw Error('Expected simultaneous overspeed at all four contacts');
    }
    step();
    expect(car.wheels.every((w) => w.patch!.longitudinal > 0.96 * w.patch!.limit && w.skidding)).toBe(true);
  });

  it.each(['rstron', 'rs6', 'webcar'])('keeps the unaided AWD %s controllable under power', (key) => {
    for (const [speed, steer] of [[8, 1], [50 * mph, 1], [50 * mph, 0.25]]) {
      const { car, step } = rolling(key, physicalRaw(), speed);
      expect(car.spec.drive).toBe('all');
      car.controls = { throttle: 1, brake: 0, steer, handbrake: false };
      let slide = 0;
      for (let i = 0; i < 240; i++) {
        const s = step();
        slide = Math.max(slide, Math.abs(s.beta));
      }
      expect(slide * 180 / Math.PI).toBeLessThan(18);
      expect(car.steerAngle).toBeCloseTo(steer * car.spec.steer);
      expect(car.speed).toBeGreaterThan(speed);
    }
  });

  it.each(['coupe', 'police', 'sport', 'nightcar'])('reserves grip for turn-in only with trail assistance in the %s', (key) => {
    const brake = (assisted: boolean, directBrake = false, steer = 1) => {
      const { car, step } = rolling(key, physicalAids(), 20);
      car.aids.trailBraking = assisted;
      car.controls = { throttle: 0, brake: 1, steer, handbrake: false, directBrake };
      for (let i = 0; i < 60; i++) step();
      return { speed: car.speed, right: car.body.position.x };
    };
    const manual = brake(false);
    const aided = brake(true);
    expect(aided.right).toBeGreaterThan(manual.right);
    expect(aided.speed).toBeLessThan(17);
    expect(brake(true, true)).toEqual(manual);
    expect(brake(true, false, 0)).toEqual(brake(false, false, 0));
  });

  it.each(['sedan', 'sport', 'rstron'])('brakes hard and still turns right in the %s', (key) => {
    for (const setup of [physicalRaw(), physicalAids()]) {
      const { car, step } = rolling(key, setup, 30);
      car.controls = { throttle: 0, brake: 1, steer: 1, handbrake: false };
      for (let i = 0; i < 120; i++) step();
      expect(car.speed).toBeLessThan(22);
      expect(car.body.velocity.x).toBeGreaterThan(2);
      expect(car.body.angular.dot(car.body.up)).toBeLessThan(0);
    }
  });
});
