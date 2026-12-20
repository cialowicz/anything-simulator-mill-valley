// Spec 68. Keep the phase 2 smooth stopping distances independent of regenerated reports.
import { expect, it } from 'vitest';
import { bikeStyles, specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { descents, hills, trailSpeeds } from '../../src/lab/bench';
import { downhillBrake, downhillHold, trailRun } from '../../src/lab/maneuvers';
import { polyline } from '../../src/lab/driver';
import { Recorder } from '../../src/lab/telemetry';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { labTrails } from './lab-trails';

const minimum = {
  bmx: [5, 4],
  roadBike: [4, 3],
  mountainBike: [11, 8],
  scooter: [5, 4],
  dirtBike: [10, 9],
  sportBike: [10, 10],
  cruiser: [7, 6],
};
const smooth = {
  bmx: [15.88, 15.94, 20.12, 20.4, 27.01, 28.17],
  roadBike: [20.57, 20.71, 28.06, 28.64, 43.04, 45.86],
  mountainBike: [10.1, 9.456, 11.69, 10.86, 13.68, 12.57],
  mountainRaw: [11.62, 11.12, 13.78, 13.11, 16.67, 15.74],
  scooter: [14.02, 15.02, 17.24, 18.74, 22.06, 24.53],
  dirtBike: [10.19, 9.981, 11.71, 11.44, 13.53, 13.17],
  sportBike: [7.499, 10.81, 8.278, 12.7, 9.109, 15.32],
  cruiser: [9.337, 12.12, 10.66, 14.56, 12.28, 18.09],
};
const modes = [physicalAids(), physicalRaw()];
const map = labTrails();
it('keeps the phase 2 starts on the same six descents', () => {
  expect(map.descents.map((d) => [d.edge, ...d.points[0].map(Math.round)])).toEqual([
    [1933, -3856, -4543],
    [3664, -2199, -4858],
    [3626, -4583, -6339],
    [18485, 1836, 5854],
    [7307, -9170, -1216],
    [7929, -3421, -2852],
  ]);
});
it.each(bikeStyles)('%s finishes the steep real trails on line and at speed', (key) => {
  for (const [i, mode] of modes.entries()) {
    let slow = 0,
      clean = 0;
    for (const d of map.descents)
      for (const speed of trailSpeeds) {
        const r = trailRun(specs[key], mode, map.world, d.points, speed);
        if (r.finished) expect(r.distance).toBeGreaterThanOrEqual(polyline(d.points).length - 3);
        expect(r.progress).toBeCloseTo(r.distance / r.elapsed);
        if (r.finished && r.maxBeta <= 30 && r.drift <= 6 && r.progress >= speed * 0.8) {
          clean++;
          if (speed === 8) slow++;
        }
      }
    expect.soft(clean, key + ' mode ' + i).toBeGreaterThanOrEqual(minimum[key][i]);
    if (!i && ['dirtBike', 'mountainBike'].includes(key)) expect.soft(slow).toBe(6);
    if (key === 'sportBike') expect.soft(slow).toBe(6);
  }
});
it.each(bikeStyles)('%s stops on all slopes and holds speed over rough ground', (key) => {
  for (const [i, mode] of modes.entries()) {
    const baseline = smooth[key === 'mountainBike' && i ? 'mountainRaw' : key];
    for (const [j, h] of hills.entries()) {
      const r = downhillBrake(specs[key], mode, h);
      expect.soft(r.stopped && r.minUp > 0.5 && r.maxBeta <= 30, key + h.label).toBe(true);
      if (!h.faceted && !h.across) expect.soft(r.distance, key + h.label).toBeLessThanOrEqual(1.1 * baseline[j / 2]);
      if (key === 'dirtBike' && h.faceted && h.surface === 'dirt') {
        const coarse = downhillBrake(specs[key], mode, h, 1 / 60);
        expect.soft(coarse.stopped && Math.abs(coarse.distance / r.distance - 1) <= 0.1).toBe(true);
      }
    }
    for (const h of descents) {
      const r = downhillHold(specs[key], mode, h);
      const late = r.samples.filter((s) => s.t > 2);
      const mean = late.reduce((a, s) => a + s.speed, 0) / late.length;
      expect.soft(r.maxBeta <= 30 && Math.abs(mean - 10) <= 2, [key, i, h.label, r.maxBeta, mean].join(' ')).toBe(true);
    }
  }
});
it('drops the previous force and slip while airborne and measures new contact again', () => {
  const bike = new Car(specs.dirtBike),
    world = flatWorld();
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  bike.body.velocity = bike.body.forward.scale(10);
  bike.controls.brake = 0.4;
  const rec = new Recorder(bike, true);
  const step = () => {
    bike.step(1 / 120, world);
    return rec.record(rec.samples.length / 120, 1 / 120).wheels;
  };
  expect(step()[0].use).toBeGreaterThan(0);
  bike.body.position.y += 0.3;
  for (const w of step()) expect(w).toMatchObject({ load: 0, slip: null, use: 0, longitudinal: 0, lateral: 0 });
  expect(Array.from({ length: 60 }, step).some((ws) => ws.every((w) => w.load > 0 && w.slip !== null && w.use > 0))).toBe(true);
});
it.each(bikeStyles)('%s launches, turns, recenters and stops in both Physical setups', (key) => {
  for (const mode of modes) {
    const car = new Car(specs[key]),
      world = flatWorld();
    car.aids = mode;
    car.driven = true;
    car.place(world, 0, 0, 0);
    car.body.wake();
    const ride = (frames: number) => {
      for (let i = 0; i < frames; i++) car.step(1 / 120, world);
    };
    car.controls.throttle = 1;
    for (let i = 0; i < 600 && car.speed < 6; i++) ride(1);
    expect(car.speed).toBeGreaterThan(5);
    car.controls.throttle = 0;
    car.controls.steer = 0.2;
    ride(36);
    expect(car.steerAngle).toBeGreaterThan(0);
    expect(car.pathRate).not.toBe(0);
    car.controls.steer = 0;
    ride(48);
    expect(car.steerAngle).toBeCloseTo(0);
    car.controls.brake = 1;
    ride(360);
    expect(car.body.velocity.length()).toBeLessThan(0.3);
    expect(car.wheels.every((w) => w.contact)).toBe(true);
    expect(car.body.up.y).toBeGreaterThan(0.95);
  }
});

it.each(bikeStyles)('%s transfers brake demand with the load and respects manual rear lock', (key) => {
  const world = flatWorld({ slope: 0.2, surface: 'dirt' });
  for (const mode of modes) {
    const bike = new Car(specs[key]);
    bike.aids = mode;
    bike.place(world, 0, 0, Math.PI);
    bike.body.wake();
    bike.driven = true;
    bike.body.velocity = bike.body.forward.scale(10);
    bike.controls.brake = 0.7;
    const rec = new Recorder(bike, true);
    const sample = () => {
      bike.step(1 / 120, world);
      return rec.record((rec.samples.length + 1) / 120, 1 / 120).wheels;
    };
    const before = sample();
    const after = Array.from({ length: 36 }, sample).at(-1)!;
    for (const [i, w] of after.entries()) {
      expect(w.load).toBeGreaterThan(0);
      expect(w.requestedBrake / w.load).toBeCloseTo(before[i].requestedBrake / before[i].load);
      expect(w.deliveredBrake).toBeGreaterThan(0);
      expect(w.deliveredBrake).toBeLessThanOrEqual(w.requestedBrake);
      expect(w.use).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(after[0].requestedBrake / after[0].load).toBeGreaterThan(after[2].requestedBrake / after[2].load);
    bike.controls.brake = 0;
    bike.controls.handbrake = true;
    sample();
    for (const wheel of bike.wheels) expect(wheel.rate === 0).toBe(!wheel.front);
  }
});

// Reverse the same mapped descents. The rider enters at 6 m/s, then
// has to maintain progress through the steep bends under power.
it.each(['mountainBike', 'dirtBike'] as const)('%s climbs the three steep paths', (key) => {
  for (const mode of modes) {
    for (const d of map.descents.slice(3)) {
      const r = trailRun(specs[key], mode, map.world, d.points.slice().reverse(), 6);
      expect(r.finished, d.label).toBe(true);
    }
  }
});

it('rider aids preserve enough drive for the dirt bike on steep fire-road bends', () => {
  // Fire road 1 reaches 84% locally. Stalling there is acceptable.
  for (const mode of modes) {
    for (const d of map.descents.slice(1, 3)) {
      const r = trailRun(specs.dirtBike, mode, map.world, d.points.slice().reverse(), 6);
      expect.soft(r.finished, d.label).toBe(true);
    }
  }
});
