import { expect, it } from 'vitest';
import { cloudMesh } from '../../src/world/cloud-mesh';

it.each([false, true])('varies cloud silhouettes at the existing shadow centers and cover threshold (deck %s)', flat => {
  const c = { x: 450, y: 1100, z: -670, size: 300, appear: 0.4, flat };
  const m = cloudMesh(Array(8).fill(c));
  expect(m.triangleCount).toBeLessThanOrEqual(8 * 128);
  expect(m.positions).toEqual(cloudMesh(Array(8).fill(c)).positions);
  const widths = new Set<number>();
  for (let i = 0; i < 8; i++) {
    const p = m.positions.slice(i * m.positions.length / 8, (i + 1) * m.positions.length / 8);
    const xs = p.filter((_, j) => j % 3 === 0);
    const ys = p.filter((_, j) => j % 3 === 1);
    const span = Math.max(...xs) - Math.min(...xs);
    widths.add(Math.round(span));
    expect(span).toBeGreaterThan(c.size * 1.4);
    expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - c.x)).toBeLessThan(c.size * 0.25);
    expect(Math.max(...ys) - c.y).toBeLessThan(c.size * (flat ? 0.33 : 0.82));
  }
  expect(widths.size).toBeGreaterThan(4);
  expect(new Set(m.colors.filter((_, i) => i % 4 === 3))).toEqual(new Set([153]));
});
