import { expect, it } from 'vitest';
import { animalModel } from '../../src/world/models/animals';
import { seaModel } from '../../src/world/models/sealife';
import { closeSwimmer, swimAngles, swimSkin, swimLimit } from '../../src/world/models/swim';
import { expectWellFormed } from './well-formed';

it.each(['golden', 'chestnut'] as const)('tapers the %s foot to a bevel with a flat sole', species => {
  const model = animalModel(species);
  const foot = model.parts.frontLeftLower.mesh;
  const bottom = foot.bounds().min[1], sole = new Set<string>();
  for (let i = 0; i < foot.positions.length; i += 3) {
    const [x, y, z] = foot.positions.slice(i, i + 3);
    if (Math.abs(y - bottom) < 1e-6) sole.add([x, z].join());
  }
  expect(sole.size).toBeGreaterThanOrEqual(6);
  expect(bottom + model.hip * 0.48).toBeCloseTo(0, 5);
  expect(Object.values(model.parts).reduce((n, p) => n + p.mesh.triangleCount, 0)).toBeLessThan(900);
});

it('uses projected size, separate entry and exit sizes, and a fixed actor limit', () => {
  expect(swimLimit).toBe(6);
  expect(closeSwimmer('ray', 15, 1000, false)).toBe(true);
  expect(closeSwimmer('ray', 20, 1000, false)).toBe(false);
  expect(closeSwimmer('ray', 20, 1000, true)).toBe(true);
  expect(closeSwimmer('ray', 26, 1000, true)).toBe(false);
  expect(closeSwimmer('ray', 8, 0, true)).toBe(false);
  expect(closeSwimmer('fish', 0.2, 1000, false)).toBe(false);
});

it.each([['shark', 500], ['seal', 400], ['ray', 120]] as const)('keeps the %s in one continuous deforming mesh', (kind, cap) => {
  const { mesh, weights, joints } = swimSkin(kind);
  expectWellFormed(mesh, kind);
  expect(mesh.triangleCount).toBeGreaterThan(seaModel(kind).triangleCount);
  expect(mesh.triangleCount).toBeLessThanOrEqual(cap);
  const seen = new Map<string, number[]>();
  let left = 0, right = 0;
  for (let v = 0; v < mesh.vertexCount; v++) {
    const p = mesh.positions.slice(3 * v, 3 * v + 3);
    const at = v * 4;
    const w = weights.slice(at, at + 4);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const keyed = w.map((n, k) => n * joints[at + k]);
    const key = p.join();
    if (seen.has(key)) expect(keyed).toEqual(seen.get(key));
    seen.set(key, keyed);
    if (kind === 'ray' ? Math.abs(p[0]) < 0.1 : p[2] < -0.1) expect(w[0]).toBe(1);
    left = Math.max(left, w[1]);
    right = Math.max(right, w[2]);
  }
  expect(left).toBeGreaterThan(0.65);
  expect(right).toBeGreaterThan(0.65);
});

it('lifts both ray tips together, trails the tail, and stills wildlife when down', () => {
  const ray = swimAngles('ray', 0.6, false);
  expect(ray[0]).toBeCloseTo(-ray[1]);
  expect(Math.abs(ray[1])).toBeGreaterThan(10);
  const shark = swimAngles('shark', 0, false);
  expect(shark[0]).toBeCloseTo(0);
  expect(Math.abs(shark[1])).toBeGreaterThan(8);
  expect(swimAngles('seal', 0.4, true)).toEqual([0, 0]);
});

it('paints the fawn spots flush with both flanks', () => {
  const { parts } = animalModel('fawn');
  const { positions, normals, colors } = parts.body.mesh;
  const sides = new Set<number>();
  for (let v = 0; v < positions.length / 3; v++) {
    if (colors[v * 4 + 3] === 255) continue;
    expect(Math.abs(normals[v * 3])).toBeGreaterThan(0.5);
    sides.add(Math.sign(positions[v * 3]));
  }
  expect(sides.size).toBe(2);
  expect(parts.body.mesh.triangleCount).toBeLessThan(155);
});

it.each(['golden', 'blackLab'] as const)('folds the %s ears from the crown down beside the cheek', kind => {
  const head = animalModel(kind).parts.head.mesh;
  for (const side of [-1, 1]) {
    const heights = new Set<number>();
    for (let i = 0; i < head.vertexCount; i++) {
      const [x, y] = head.positions.slice(3 * i, 3 * i + 2);
      if (side * x > 0.135) heights.add(y);
    }
    expect(Math.max(...heights)).toBeGreaterThan(0.075);
    expect(Math.min(...heights)).toBeLessThan(-0.1);
    expect(heights.size).toBeGreaterThanOrEqual(4);
  }
});

it.each(['chestnut', 'blaze'] as const)('runs a swept mane down the %s neck with a tapered forelock', kind => {
  const { neck, head } = animalModel(kind).parts;
  const sectionHeights = new Set(neck.mesh.positions.filter((_, i) => i % 3 === 1));
  expect(sectionHeights.size).toBeGreaterThan(20);
  const lock = head.mesh.positions.some((x, i, p) => i % 3 === 0 && x > 0.03 && p[i + 1] > 0.115 && p[i + 2] < -0.18);
  expect(lock).toBe(true);
});
