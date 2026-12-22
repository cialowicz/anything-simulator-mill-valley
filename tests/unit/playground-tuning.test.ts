import { expect, it } from 'vitest';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { downhillBrake, rig, step } from '../../src/lab/maneuvers';
import { labVehicles } from '../../src/lab/vehicles';
import { proving } from '../../src/lab/worlds';
import { slipTune, solveWheel } from '../../src/physics/wheel-rotation';
import { flatWorld, type Surface } from '../../src/physics/world';

// Previous catalog watts, including pedal power and the tracked tank outside the lab.
// (The scooter's 6,500 became 8,500 on 2026-12-21, by request: specs/17-bikes.md.)
const original = {
  maluch: 18000, compact: 60000, coupe: 165000, hatchback: 85000, minivan: 140000,
  offroad: 130000, pickup: 250000, sedan: 125000, police: 150000, sport: 290000,
  suv: 190000, wagon: 115000, rs6: 441000, rstron: 480000, nightcar: 520000, webcar: 260000,
  bmx: 1100, roadBike: 1300, mountainBike: 1200, scooter: 8500, dirtBike: 34000, sportBike: 80000, cruiser: 52000,
  snowmobile: 67000, humvee: 140000, tank: 1100000, fireEngine: 300000, wildland: 220000,
  plow: 300000, tractor: 195000, bus: 220000, transporter: 1550000, schoolBus: 190000, formula: 445000,
};
it('raises land power once, with the larger boost on the hatch and off-roader', () => {
  for (const key of Object.keys(original) as (keyof typeof original)[]) {
    expect(specs[key].power, key).toBe(Math.round(original[key] * (['offroad', 'hatchback'].includes(key) ? 1.25 : 1.15)));
  }
});

it.each(labVehicles())('%s drives away under full lock with aids', (_, spec) => {
  for (const steer of [-1, 1]) {
    const r = rig(spec, physicalAids(), proving(spec), 0, 0, 0, 0, 1 / 120);
    r.car.controls = { throttle: 1, brake: 0.02, steer, handbrake: false };
    let turn = 0;
    for (let i = 0; i < 480; i++) {
      step(r);
      turn -= r.car.pathRate * steer * r.dt;
    }
    expect(turn).toBeGreaterThan(0.35);
    expect(r.car.body.up.y).toBeGreaterThan(0.8);
    expect(r.car.speed).toBeGreaterThan(4);
  }
});

it('the hatchback turns in more eagerly than the compact', () => {
  const turn = (spec: CarSpec) => {
    const r = rig(spec, physicalAids(), flatWorld(), 0, 0, 0, 10, 1 / 120);
    r.car.controls.steer = 1;
    // Heading change during the first 100 ms of a key press, before
    // the steering aid settles on the tires’ sustained slip limit.
    let angle = 0;
    for (let i = 0; i < 12; i++) {
      step(r);
      angle -= r.car.pathRate * r.dt;
    }
    return angle;
  };
  expect(turn(specs.hatchback)).toBeGreaterThan(turn(specs.compact) * 1.1);
});

for (const mode of [physicalAids(), physicalRaw()]) {
  it(`starts uphill on loose ground, aids ${mode.steering}`, () => {
    const climb = (spec: CarSpec, slope = 0.4) => {
      const r = rig(spec, mode, flatWorld({ slope, surface: 'dirt' }), 0, 0, 0, 0, 1 / 120);
      r.car.controls = { throttle: 1, steer: 0, brake: 0.02, handbrake: false };
      for (let i = 0; i < 720; i++) step(r);
      return -r.car.body.position.z;
    };
    for (const key of ['wildland', 'offroad', 'pickup', 'humvee', 'mountainBike', 'dirtBike'] as const) {
      expect(climb(specs[key]), key).toBeGreaterThan(5);
    }
    expect(climb(specs.suv, 0.2)).toBeGreaterThan(10);
    for (const key of ['sport', 'formula'] as const) expect(climb(specs[key]), key).toBeLessThan(1);
  });
}

it.each(['dirt', 'grass', 'sand'] as const)('matches the tires to %s', (surface) => {
  const grip = (spec: CarSpec) => {
    const r = rig(spec, physicalAids(), flatWorld({ surface }), 0, 0, 0, 0, 1 / 120, true);
    for (let i = 0; i < 12; i++) step(r);
    return r.car.wheels.reduce((sum, w) => sum + w.patch!.limit, 0) / (spec.mass * 9.81);
  };
  const suv = grip(specs.suv);
  for (const key of ['offroad', 'pickup', 'mountainBike', 'dirtBike', 'wildland'] as const) {
    expect(grip(specs[key]), key).toBeGreaterThan(suv * 1.15);
  }
  expect(suv).toBeGreaterThan(grip(specs.sedan));
  expect(grip(specs.bmx)).toBeGreaterThan(grip(specs.roadBike));
  expect(grip(specs.sport)).toBeLessThan(suv * 0.6);
  expect(grip(specs.formula)).toBeLessThan(grip(specs.sport));
});

it('uses the surface at each contact immediately and leaves packed snow independent of the ground beneath it', () => {
  const spec = specs.sport;
  const world = flatWorld({ surface: (x) => x < 0 ? 'pavement' : 'grass', wetness: 1 });
  const r = rig(spec, physicalAids(), world, 0, 0, 0, 10, 1 / 120);
  r.car.controls.brake = 1;
  step(r);
  const [left, right] = r.car.wheels;
  expect(left.surfaceGrip).toBeCloseTo(0.7);
  expect(right.surfaceGrip).toBeCloseTo(0.4 * 0.41);
  // Compare the immediate braking envelope. Contact force also depends on
  // how much wheel inertia was removed in this first braking interval.
  const ratio = right.rotation!.dx / left.rotation!.dx;
  expect(ratio).toBeGreaterThan(right.surfaceGrip / left.surfaceGrip);
  expect(ratio).toBeLessThan(0.5);
  world.snowAt = () => ({ condition: 'packed', depth: 0.05 });
  step(r);
  expect(left.surfaceGrip).toBeCloseTo(0.3);
  expect(right.surfaceGrip).toBe(left.surfaceGrip);
  expect(right.rotation!.peak).toBe(left.rotation!.peak);
  expect(right.rotation!.dx / left.rotation!.dx).toBeCloseTo(1, 1);
});

it('delivers extra passing power without changing coast-down drag', () => {
  const speedAfter = (throttle: number, boosted: boolean) => {
    const spec = specs.hatchback;
    const r = rig(boosted ? spec : { ...spec, power: original.hatchback }, physicalAids(), flatWorld(), 0, 0, 0, 24, 1 / 120);
    r.car.controls.throttle = throttle;
    for (let i = 0; i < 120; i++) step(r);
    return r.car.speed;
  };
  expect(speedAfter(1, true)).toBeGreaterThan(speedAfter(1, false) + 0.5);
  expect(speedAfter(0, true)).toBeCloseTo(speedAfter(0, false), 6);
});

it('can stop on a 30% dirt descent even on cold Formula slicks', () => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    for (const faceted of [false, true]) {
      const run = downhillBrake(specs.formula, mode, { grade: 0.3, surface: 'dirt', faceted });
      expect(run.stopped).toBe(true);
      // Still substantially longer than the level stop from 12 m/s, but
      // the tires now dig in before the old 47–59 m slide.
      expect(run.distance).toBeGreaterThan(22);
      expect(run.distance).toBeLessThan(38);
    }
  }
});

for (const [surface, maxStop, maxSlide] of [
  ['grass', 44, 18], ['dirt', 30, 12.5], ['sand', 48, 21], ['mud', 48, 21],
] as const) {
  it.each(['braking', 'sliding sideways'])(`stops sporty cars on ${surface} while %s with either aid setting`, maneuver => {
    const sideways = maneuver === 'sliding sideways';
    for (const mode of [physicalAids(), physicalRaw()]) {
      const distance = (spec: CarSpec, ground: Surface = surface, wetness = 0) => {
        const r = rig(spec, mode, flatWorld({ surface: ground, wetness }), 0, 0, 0, 40 * 0.44704, 1 / 120);
        const { car } = r;
        if (sideways) car.body.velocity = car.body.right.scale(10);
        car.controls.brake = sideways ? 0.02 : 1;
        const timeout = ground === 'ice' ? 15 : 8;
        while (car.body.velocity.length() >= 0.3 && r.t < timeout) step(r);
        expect(r.t, `${spec.name} on ${ground}`).toBeLessThan(timeout);
        return Math.hypot(car.body.position.x, car.body.position.z);
      };
      const trail = distance(specs.offroad);
      for (const spec of [specs.sport, specs.nightcar, specs.formula]) {
        const dry = distance(spec);
        expect(dry, spec.name).toBeGreaterThan(trail);
        expect(dry, spec.name).toBeLessThan(sideways ? maxSlide : maxStop);
        if (surface !== 'sand' && surface !== 'mud') continue;
        const ice = distance(spec, 'ice');
        expect(dry, spec.name).toBeLessThan(ice);
        if (surface === 'mud') {
          const soaked = distance(spec, 'mud', 1);
          expect(soaked, spec.name).toBeGreaterThan(dry);
          expect(soaked, spec.name).toBeLessThan(ice);
        }
      }
    }
  });

  it(`brakes and locked tires dig into ${surface} more than a spinning tire`, () => {
    // Freeze one contact at the same load and hub speed. Supply exactly
    // the reaction torque needed to sustain four times peak drive slip.
    const r = rig(specs.sport, physicalRaw(), flatWorld({ surface }), 0, 0, 0, 8, 1 / 120);
    r.car.controls = { throttle: 0, brake: 0, handbrake: true, steer: 0 };
    step(r);
    const w = r.car.wheels.find(w => !w.front)!;
    const tune = slipTune(surface, 0);
    const limit = w.physical!.grip(specs.sport.grip * w.surfaceGrip, w.load);
    const contact = {
      dt: 1 / 120, radius: w.radius, inertia: w.rotation!.inertia, limit, dig: w.digging,
      u: 8, v: 0, peakSlip: w.physicalPeak, wetness: 0, tune, rolling: 0,
    };
    const drive = solveWheel({ ...contact, rate: 8 * (1 + 4 * tune.peak) / w.radius,
      drive: limit * tune.sliding * w.radius, brake: 0, braking: false });
    const brake = solveWheel({ ...contact, rate: 8 * (1 - tune.peak) / w.radius,
      drive: 0, brake: limit * (1 + w.digging) * w.radius, braking: true });
    expect(drive.ratio).toBeCloseTo(4 * tune.peak, 6);
    expect(drive.fx).toBeGreaterThan(0);
    expect(-brake.fx).toBeGreaterThan(drive.fx * 1.1);
    expect(-w.patch!.longitudinal).toBeGreaterThan(drive.fx * 1.05);
  });
}

it('pulls away from rest in dry sand on road tires and cold slicks', () => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    for (const spec of [specs.sport, specs.formula]) {
      const r = rig(spec, mode, flatWorld({ surface: 'sand' }), 0, 0, 0, 0, 1 / 120);
      r.car.controls = { throttle: 1, brake: 0.02, steer: 0, handbrake: false };
      for (let i = 0; i < 720; i++) step(r);
      expect(r.car.speed, spec.name).toBeGreaterThan(2);
    }
  }
});

// Use the lab's common 12 m/s downhill entry speed so even a farm tractor
// or a bicycle can be compared on the level. Exclude the snowmobile's skis.
it.each(labVehicles().filter(([, spec]) => spec.style !== 'snowmobile'))('%s stops upright on grass and dirt', (_, spec) => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    for (const surface of ['grass', 'dirt'] as const) {
      const r = rig(spec, mode, flatWorld({ surface }), 0, 0, 0, 12, 1 / 120);
      r.car.controls.brake = 1;
      let upright = 1;
      while (r.car.body.velocity.length() > 0.3 && r.t < 5) {
        step(r);
        upright = Math.min(upright, r.car.body.up.y);
      }
      expect(upright, surface).toBeGreaterThan(0.75);
      expect(r.t, surface).toBeLessThan(5);
      const distance = -r.car.body.position.z;
      expect(distance, surface).toBeGreaterThan(6);
      expect(distance, surface).toBeLessThan(surface === 'grass' ? 19 : 15);
    }
  }
});
