import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { carModel, carShape, vehicleModel } from '../../src/world/models/vehicles';
import { denseScores, draw, scoringSpec } from '../fixtures/vehicles/sheets';

it('matches the EM1 profile while retaining its broad backlight', () => {
  const scores = denseScores('coupe', vehicleModel(scoringSpec(specs.coupe)));
  expect(scores[1].outline).toBeGreaterThanOrEqual(0.95);
  expect(scores[2].glass).toBeGreaterThan(0.65);
  expect(carShape(specs.coupe).shoulderRound).toBeGreaterThanOrEqual(0.08);
});

it.each(['coupe', 'sedan', 'sport', 'rs6', 'compact', 'hatchback', 'suv', 'minivan', 'wagon', 'police', 'maluch', 'pickup', 'offroad'] as const)('%s shows no sky through the tops of its wheel arches', id => {
  const spec = specs[id];
  const grid = draw(carModel(spec), 'side', 768);
  for (const axle of [spec.frontOverhang, spec.frontOverhang + spec.wheelbase]) {
    for (let dz = -0.08; dz <= 0.08; dz += 0.01) {
      const x = Math.floor((axle + dz) * grid.w / spec.length);
      for (let h = 1.9; h < 2.18; h += 0.01) {
        const y = Math.floor((1 - h * spec.wheelRadius / spec.height) * grid.h);
        expect(grid.cells[y * grid.w + x], `at ${axle} + ${dz}, height ${h} radii`).toBeTruthy();
      }
    }
  }
});
