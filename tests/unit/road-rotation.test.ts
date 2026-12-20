// Spec 81, wave 3. The catalog, independently of the aid setting, selects each axle.
import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { rig, step } from '../../src/lab/maneuvers';
import { defaultAids, minimumBrake } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';

it.each([
  ['sedan', { frontDiff: 'open' }],
  ['compact', { frontDiff: 'open' }],
  ['maluch', { rearDiff: 'open' }],
  ['police', { rearDiff: 'mild' }],
  ['minivan', { frontDiff: 'open' }],
  ['wagon', { frontDiff: 'open' }],
  ['suv', { frontDiff: 'open', rearDiff: 'open' }],
  ['rstron', { frontDiff: 'open', rearDiff: 'sport' }],
  ['webcar', { frontDiff: 'open', rearDiff: 'sport' }],
] as const)('%s explicitly selects independent wheel rotation and the correct differentials', (model, expected) => {
  const spec = specs[model];
  expect(spec.physical?.rotation).toMatchObject(expected);
  for (const enabled of [true, false]) {
    const r = rig(spec, defaultAids(enabled), flatWorld(), 0, 0, 0, 14, 1 / 120);
    r.car.controls = { player: true, playerKeys: true, throttle: 1, brake: minimumBrake, steer: 0, handbrake: false };
    for (let i = 0; i < 12; i++) step(r);
    for (const w of r.car.wheels) {
      expect(w.rotation?.inertia).toBeGreaterThan(0);
      expect(w.rotation?.ratio).toBeTypeOf('number');
      const driven = spec.drive === 'all' || (w.front ? spec.drive === 'front' : spec.drive === 'rear');
      if (driven) expect(w.rotation?.drive).toBeGreaterThan(0);
      else expect(w.rotation?.drive).toBe(0);
    }
  }
});
