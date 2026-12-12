import { expect, it } from 'vitest';
import { seaModel } from '../../src/world/models/sealife';
import { expectWellFormed } from './well-formed';

it('joins the shark tail to its body and paints its markings on the skin', () => {
  const m = seaModel('shark');
  expectWellFormed(m);
  expect(m.triangleCount).toBeLessThan(176);
  // No open water between the end of the body and the fin at 1 m.
  const p = m.positions;
  expect(p.some((z, i) => i % 9 === 2 && Math.min(z, p[i + 3], p[i + 6]) < 0.8 && Math.max(z, p[i + 3], p[i + 6]) > 0.95)).toBe(true);
  const markings = m.colors.filter((alpha, i) => i % 4 === 3 && alpha === 254);
  expect(markings.length).toBeGreaterThanOrEqual(6 * 3);
});

it('closes the ray’s belly all the way round the edge of its wings', () => {
  const m = seaModel('ray');
  expectWellFormed(m);
  const at = (i: number) => m.positions.slice(i, i + 3).join(',');
  const edges = new Map<string, number>();
  for (let i = 0; i < m.positions.length; i += 9) {
    for (const k of [0, 3, 6]) {
      const key = [at(i + k), at(i + (k + 3) % 9)].sort().join('/');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  expect([...edges.values()].filter((n) => n === 1)).toHaveLength(0);
});
