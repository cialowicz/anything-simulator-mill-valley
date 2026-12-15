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

it('brings the F30 backlight down to a short, flatter rear deck', () => {
  const { cabin, top } = carShape(specs.sedan);
  expect(cabin.at(-1)![1]).toBeLessThanOrEqual(1.10);
  expect(cabin.at(-1)![1] - top.at(-1)![1]).toBeLessThan(0.065);
  const scores = denseScores('sedan', vehicleModel(scoringSpec(specs.sedan)));
  expect(scores[2].glass).toBeGreaterThan(0.5);
});

it('gives the GT4 wing a swept support and a rising trailing edge', () => {
  const { body } = carModel(specs.sport);
  const heights = new Set<number>();
  const p = body.positions;
  for (let i = 0; i < p.length; i += 3)
    if (p[i + 2] > 1.5 && p[i + 1] > 0.97 && Math.abs(p[i]) > 0.7) heights.add(p[i + 1]);
  expect(heights.size).toBeGreaterThan(4);
});

it.each(['rs6', 'suv'] as const)('%s roof rails follow the roof at the front, centre and rear', id => {
  const spec = specs[id];
  const grid = draw(carModel(spec), 'side', 768);
  // From the top of the rail down to the glass the profile is solid.
  const front = spec.frontOverhang + spec.wheelbase / 2 + spec.cgBehind;
  for (const z of [0.4, 0.9, 1.6]) {
    const x = Math.floor((front + z) * grid.w / spec.length);
    const column = grid.cells.filter((_, i) => i % grid.w === x);
    const first = column.findIndex(Boolean);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(column.slice(first, first + 24).every(Boolean)).toBe(true);
  }
});

it('keeps the Sienna hood continuous into the windshield and seats the rear lenses', () => {
  const s = carShape(specs.minivan);
  const [base, belt] = s.cabin[0];
  expect(Math.max(...s.top.filter(([z]) => z < base).map(([, y]) => y))).toBeLessThanOrEqual(belt);
  const [z, h] = s.lampsAt!.back!;
  const [a, b] = s.top.slice(-2);
  const surface = a[0] + (h - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
  expect(z - surface).toBeLessThan(0.01);
});

it.each(['rs6', 'wagon', 'minivan', 'hatchback', 'suv'] as const)('%s door pulls line up with its window divisions', id => {
  const s = carShape(specs[id]);
  const posts = s.slantPillars?.map(([base]) => base[0]) ?? s.pillars;
  const firstDoor = id === 'minivan' ? 1 : 0;
  const pulls = s.doors?.pulls ?? [];
  expect(pulls.length).toBe(id === 'hatchback' ? 1 : 2);
  for (const [i, z] of pulls.entries()) {
    const sliding = id === 'minivan' && i === 1;
    expect(Math.abs(posts[firstDoor + (sliding ? 0 : i)] - z + (sliding ? 0.155 : -0.155))).toBeLessThan(0.08);
  }
});

it.each(['coupe', 'sedan', 'sport', 'rs6', 'minivan', 'compact', 'wagon', 'suv', 'hatchback', 'maluch'] as const)('%s nose and rear apron meet the shell in profile', id => {
  const grid = draw(carModel(specs[id]), 'side', 768);
  // The lights and the ends of the bumper must not make an isolated
  // island in any horizontal slice through the front or rear body.
  for (let y = Math.ceil(grid.h * 0.47); y < Math.floor(grid.h * 0.76); y++) {
    const row = grid.cells.slice(grid.w * y, grid.w * (y + 1));
    const span = row.slice(row.findIndex(Boolean), row.length - row.slice().reverse().findIndex(Boolean));
    expect(span.every(Boolean), `gap at row ${y}`).toBe(true);
  }
});

it('keeps the full Sienna spring travel available under the shaped front fenders', () => {
  for (const mount of carModel(specs.minivan).wheels)
    expect(mount.bump).toBeGreaterThanOrEqual(specs.minivan.travel);
});
