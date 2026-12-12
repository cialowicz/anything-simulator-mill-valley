import { expect, it } from 'vitest';
import { propModel } from '../../src/world/models/props';

it('reads STOP from the approaching side, within the old 86 triangles', () => {
  const sign = propModel('stopSign');
  expect(sign.triangleCount).toBeLessThanOrEqual(86);
  // Sample each stroke and gap head-on from -Z. Screen right is model -X.
  const ink = (col: number, row: number) => {
    const x = (7 - col) * 0.036, y = 2.5 + (2 - row) * 0.036;
    const p = sign.positions;
    for (let i = 0; i < p.length; i += 9) {
      if (p[i + 2] >= -0.05 || sign.normals[i + 2] > -0.99) continue;
      const inside = [0, 3, 6].every((j) => {
        const a = i + j, b = i + (j + 3) % 9;
        return (p[b] - p[a]) * (y - p[a + 1]) <= (p[b + 1] - p[a + 1]) * (x - p[a]) + 1e-9;
      });
      if (inside) return '#';
    }
    return '.';
  };
  expect(Array.from({ length: 5 }, (_, row) => Array.from({ length: 15 }, (_, col) => ink(col, row)).join(''))).toEqual([
    '###.###.###.###',
    '#....#..#.#.#.#',
    '###..#..#.#.###',
    '..#..#..#.#.#..',
    '###..#..###.#..',
  ]);
});
