import { expect, it } from 'vitest';
import { mesozoicModel, storySizes } from '../../src/world/models/mesozoic';
import { stableModel } from '../../src/world/models/stable';
import type { MeshData } from '../../src/world/lowpoly';
import { expectWellFormed } from './well-formed';

// Cast through the front of the prop. Intersect triangles in the xy plane.
function covered(m: MeshData, x: number, y: number) {
  const p = m.positions;
  for (let i = 0; i < p.length; i += 9) {
    const side = (a: number, b: number) => (p[i + a] - x) * (p[i + b + 1] - y) - (p[i + b] - x) * (p[i + a + 1] - y);
    const signs = [side(0, 3), side(3, 6), side(6, 0)];
    if (signs.every(v => v > 0) || signs.every(v => v < 0)) return true;
  }
  return false;
}

it('gives the can an open grip with supports and a crossbar inside the old spout height', () => {
  const m = mesozoicModel('fuelCan');
  const h = storySizes.fuelCan[1];
  expectWellFormed(m);
  expect(covered(m, -0.06, h + 0.034)).toBe(false);
  expect(covered(m, -0.06, h + 0.082)).toBe(true);
  for (const x of [-0.135, 0.015]) expect(covered(m, x, h + 0.034)).toBe(true);
  expect(m.bounds().max[1]).toBeLessThan(h + 0.13);
  expect(m.triangleCount).toBeLessThanOrEqual(100);
});

it('sets water below a raised trough rim and keeps the yard pieces in budget', () => {
  const m = stableModel('trough');
  const { max } = m.bounds();
  const top = m.positions.filter((y, i, p) => i % 3 === 1 && Math.abs(p[i-1]) < 0.86 && Math.abs(p[i + 1]) < 0.31 && y > 0.45 && y < max[1] - 0.04);
  expect(top.length).toBeGreaterThanOrEqual(6);
  expect(max[1]).toBeLessThanOrEqual(0.621);
  expectWellFormed(m);
  expect(m.triangleCount).toBeLessThanOrEqual(60);
  const bales = stableModel('hayBales');
  expectWellFormed(bales);
  expect(bales.triangleCount).toBeLessThanOrEqual(150);
});
