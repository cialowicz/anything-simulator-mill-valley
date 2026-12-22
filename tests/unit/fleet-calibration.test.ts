// Game bands, independent of the saved report and separate from published measurements (spec 68).
import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { fleetRun, mph } from '../../src/lab/calibration';
import { rig, step, trailRun } from '../../src/lab/maneuvers';
import { labVehicles } from '../../src/lab/vehicles';
import { flatWorld } from '../../src/physics/world';
import { labTrails } from './lab-trails';

// Launch target mph, min/max seconds, brake entry mph, min/max meters.
const bands = {
  rstron: [60, 3.2, 3.6, 50, 23, 26],
  grpb: [60, 2.8, 3.2, 50, 23, 26],
  wrc: [60, 3.1, 3.6, 50, 23, 26],
  nightcar: [60, 3.5, 4.2, 50, 21, 24],
  coupe: [60, 5.2, 6.2, 50, 24, 27],
  webcar: [60, 3.5, 4, 50, 23, 26],
  rs6: [60, 3.4, 3.8, 50, 24, 26],
  sport: [60, 3.9, 4.4, 50, 22, 25],
  police: [60, 6.4, 7.5, 50, 25, 28],
  sedan: [60, 7, 8.3, 50, 25, 28],
  hatchback: [60, 6, 7.5, 50, 25, 28],
  compact: [60, 9.5, 11.5, 50, 27, 30],
  wagon: [60, 8.3, 9.6, 50, 27, 30],
  maluch: [60, 18, 23, 50, 30, 34],
  minivan: [60, 6.6, 7.6, 50, 28, 30],
  offroad: [60, 6, 8, 50, 29, 33],
  pickup: [60, 5.9, 7, 50, 27, 31],
  suv: [60, 6.7, 8, 50, 27, 30],
  humvee: [40, 6, 8, 40, 19, 23],
  fireEngine: [40, 10, 12, 40, 21, 25],
  wildland: [40, 8, 10, 40, 19, 22],
  plow: [40, 10, 13, 40, 22, 26],
  tractor: [20, 2.4, 3, 20, 5.8, 7],
  bus: [40, 12, 14, 40, 23, 27],
  schoolBus: [40, 12.5, 15, 40, 22, 26],
  transporter: [60, 12, 16, 50, 37, 43],
  formula: [60, 3.2, 4.1, 50, 15, 18],
} as const;

it('covers every wheeled car in the lab', () => {
  const keys = labVehicles().filter(([, s]) => !s.bike && s.style !== 'snowmobile').map(([key]) => key);
  expect(keys.sort()).toEqual(Object.keys(bands).sort());
});

for (const key of Object.keys(bands) as (keyof typeof bands)[]) {
  const spec = specs[key];
  const [launch, minTime, maxTime, brake, minStop, maxStop] = bands[key];
  it(`${key} needs more road to brake on soaked pavement`, () => {
    const distance = (wetness: number) => {
      const r = rig(spec, physicalAids(), flatWorld({ wetness }), 0, 0, 0, Math.min(14, brake * mph), 1 / 120);
      r.car.controls.brake = 1;
      while (r.car.body.velocity.length() > 0.3 && r.t < 10) step(r);
      expect(r.t).toBeLessThan(10);
      return -r.car.body.position.z;
    };
    expect(distance(1)).toBeGreaterThan(distance(0) * (key === 'maluch' ? 1.1 : 1.03));
  });

  for (const mode of [physicalAids(), physicalRaw()]) {
    it(`${key} launch, braking and recovery, aids ${mode.steering}`, () => {
      const result = fleetRun(spec, mode);
      expect(result.launchMph).toBe(launch);
      expect(result.brakeMph).toBe(brake);
      expect(result.seconds).toBeGreaterThanOrEqual(minTime);
      expect(result.seconds).toBeLessThanOrEqual(maxTime);
      expect(result.meters).toBeGreaterThanOrEqual(minStop);
      expect(result.meters).toBeLessThanOrEqual(maxStop);
      expect(result.exitSlip).toBeLessThan(3);
      if (mode.steering) {
        // A held key should produce a usable bend even after the initial response fades.
        const turn = result.turn;
        expect(turn.radius).toBeGreaterThan(0);
        const g = (turn.mph * mph) ** 2 / (9.81 * turn.radius!);
        expect(g).toBeGreaterThan(0.95 * spec.cornering);
        if (key === 'rs6') expect(g).toBeLessThan(1.18);
        if (key === 'minivan') expect(g).toBeLessThan(1);

        expect(result.peakSlip).toBeLessThan(15);
        if (['coupe', 'police', 'nightcar', 'sport'].includes(key)) expect(result.peakSlip).toBeGreaterThan(4);
      }
    });
    it(`${key} pulls away up a 25% grade, aids ${mode.steering}`, () => {
      const r = rig(spec, mode, flatWorld({ slope: 0.25 }), 0, 0, 0, 0, 1 / 120);
      r.car.controls.throttle = 1;
      r.car.controls.brake = 0.02;
      for (let i = 0; i < 720; i++) step(r);
      expect(r.car.body.position.z).toBeLessThan(-10);
    });
  }
}

it('keeps Formula acceleration on warmed tires', () => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    const r = rig(specs.formula, mode, flatWorld(), 0, 0, 0, 0, 1 / 120);
    r.car.heat = 1;
    r.car.controls.throttle = 1;
    while (r.t < 5 && r.car.speed < 100 / 3.6) step(r);
    expect(r.t).toBeGreaterThanOrEqual(2.5);
    expect(r.t).toBeLessThanOrEqual(3.5);
  }
});

it.each(['nightcar', 'coupe', 'police', 'webcar', 'rstron'] as const)('%s leaves a deliberate handbrake slide available', (key) => {
  const r = rig(specs[key], physicalAids(), flatWorld(), 0, 0, 0, 30 * mph, 1 / 120);
  r.car.controls = { throttle: 0, brake: 0.02, handbrake: true, steer: 1 };
  let slide = 0;
  for (let i = 0; i < 96; i++) {
    slide = Math.max(slide, Math.abs(step(r).beta));
    expect(r.car.wheels.filter((w) => w.front).every((w) => w.steer > 0)).toBe(true);
  }
  expect(slide).toBeGreaterThan(Math.PI / 12);
});

it.each(['rstron', 'webcar'] as const)('%s stays controllable between quarter and full lock without aids', (key) => {
  for (const steer of [0.25, 0.35, 0.4, 0.5, 0.75]) {
    const r = rig(specs[key], physicalRaw(), flatWorld(), 0, 0, 0, 50 * mph, 1 / 120);
    r.car.controls = { throttle: 1, brake: 0, steer, handbrake: false };
    let slide = 0;
    for (let i = 0; i < 360; i++) slide = Math.max(slide, Math.abs(step(r).beta));
    expect(slide * 180 / Math.PI, String(steer)).toBeLessThan(18);
  }
});

// Keep the existing clean descents, including the coupe's one unaided finish.
// Use the same six fire-road attempts as the lab, without the six easier descents.
const map = labTrails();
it.each([
  ['coupe', 2, 1],
  ['pickup', 4, 5],
  ['offroad', 4, 4],
  ['humvee', 6, 5],
] as const)('%s keeps control on the steep fire roads', (key, assisted, manual) => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    let clean = 0;
    for (const descent of map.descents.slice(0, 3)) {
      for (const speed of [8, 12]) {
        const run = trailRun(specs[key], mode, map.world, descent.points, speed);
        if (run.finished && run.drift <= 6 && run.maxBeta < 30) clean++;
      }
    }
    expect(clean).toBeGreaterThanOrEqual(mode.steering ? assisted : manual);
  }
}, 30000);

// Match the normal W input, including the small standing brake demand.
// A catalog speed alone doesn't account for tires, brake drag or gearing.
it.each([
  ['bus', 70],
  ['schoolBus', 65],
  ['fireEngine', 65],
  ['wildland', 60],
  ['plow', 60],
  ['tractor', 30],
] as const)('%s reaches and holds %i mph on level pavement', (key, target) => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    const r = rig(specs[key], mode, flatWorld(), 0, 0, 0, 0, 1 / 120);
    r.car.controls = { throttle: 1, brake: 0.02, steer: 0, handbrake: false };
    for (let i = 0; i < 60 * 120; i++) r.car.step(r.dt, r.world);
    expect(Math.round(r.car.speed / mph)).toBe(target);
    for (let i = 0; i < 30 * 120; i++) r.car.step(r.dt, r.world);
    expect(Math.abs(r.car.speed / mph - target)).toBeLessThan(0.25);
  }
});

// The aggregate clean-run count can conceal a regression on a different route. The hatchback's, sports
// car's and sedan's routes are ones they keep clean from any entry speed within 0.2 m/s: on the first
// three fire roads a tenth either way decides it (specs/68-vehicle-calibration.md#top-speeds-against-the-real-cars).
it.each([
  ['coupe', 0, 8, true], ['hatchback', 1, 12, false], ['rs6', 1, 8, true],
  ['rs6', 1, 8, false], ['nightcar', 5, 12, true], ['nightcar', 5, 12, false],
  ['sport', 3, 8, true], ['nightcar', 1, 8, true],
  ['compact', 0, 8, false], ['compact', 1, 8, false], ['minivan', 1, 8, false],
  ['sedan', 1, 12, false], ['suv', 0, 12, false], ['wagon', 1, 8, false],
  ['webcar', 0, 8, false], ['webcar', 1, 12, false],
] as const)('%s retains its line on descent %i at %i m/s, aids %s', (key, route, speed, enabled) => {
  const result = trailRun(specs[key], enabled ? physicalAids() : physicalRaw(), map.world, map.descents[route].points, speed);
  expect(result.finished).toBe(true);
  expect(result.drift).toBeLessThanOrEqual(6);
  expect(result.maxBeta).toBeLessThanOrEqual(30);
});
