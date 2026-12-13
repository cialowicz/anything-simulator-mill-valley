import { frontDepth } from './front-depth';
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

it.each([false, true])('beds both seal eyes in the skull (close = %s)', close => {
  const m = seaModel('seal', 0, close);
  for (const side of [-1, 1]) {
    const eye: number[] = [];
    for (let i = 0; i < m.vertexCount; i++) {
      const [x, y, z] = m.positions.slice(i * 3, i * 3 + 3);
      if (side * x > 0 && z < -0.75 && y > 0.1 && m.colors[i * 4] < 30) eye.push(z);
    }
    // The eye must straddle the cheek at its center. Only the body and
    // skull precede the eyes, and their vertices all have lighter paint.
    const start = m.colors.findIndex((r, i) => i % 4 === 0 && r < 30) / 4;
    const cheek = frontDepth(m.positions, side * 0.076, 0.15, start);
    expect(Math.max(...eye)).toBeGreaterThan(cheek);
    expect(Math.min(...eye)).toBeLessThan(cheek);
  }
});
