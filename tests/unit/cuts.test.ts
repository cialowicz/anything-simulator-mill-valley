import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { cutThrough } from '../../scripts/cuts.mjs';

/** A 5 m grid 600 m square: a ridge 60 m high running east to west across the middle. */
function ridge() {
  const cols = 121,
    rows = 121,
    cell = 5;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) heights[r * cols + c] = 10 + 60 * Math.exp(-(((r * cell - 300) / 90) ** 2)) + c * 0.01;
  return { heights, cols, rows, minX: 0, minZ: 0, cell };
}
const at = (g: ReturnType<typeof ridge>, x: number, z: number) => g.heights[Math.round(z / g.cell) * g.cols + Math.round(x / g.cell)];

describe('an open cut where a tunnel was', () => {
  const grid = ridge();
  const original = grid.heights.slice();
  // The tunnel runs north to south under the ridge, from 10 m at one portal to 13 m at the other.
  const line = [
    { x: 300, z: 100 },
    { x: 300, z: 500 },
  ];
  const ends = [10 + 3 * 0.01 * 60, 13];
  const { lowered } = cutThrough(grid, [{ points: line, from: ends[0], to: ends[1], half: 12 }], { bank: 1.2 });

  it('lowers the road bed to an even grade between the portals', () => {
    for (let z = 100; z <= 500; z += 10) {
      const t = (z - 100) / 400;
      const y = ends[0] + (ends[1] - ends[0]) * t;
      expect(at(grid, 300, z)).toBeLessThanOrEqual(y + 0.05);
      // Only cut, never filled: where the ground was already lower, it stays.
      expect(at(grid, 300, z)).toBeGreaterThanOrEqual(Math.min(y, original[Math.round(z / 5) * grid.cols + 60]) - 0.05);
    }
    expect(at(grid, 300, 300)).toBeCloseTo((ends[0] + ends[1]) / 2, 0);
  });

  it('cuts banks no steeper than allowed, and leaves the ground beyond them alone', () => {
    // Walking east from the road at the ridge top, the bank climbs at most 1.2 m per meter.
    for (let x = 300 + 15; x < 600; x += 5) expect(at(grid, x, 300) - at(grid, x - 5, 300)).toBeLessThanOrEqual(1.2 * 5 + 0.05);
    expect(at(grid, 420, 300)).toBe(original[60 * grid.cols + 84]);
    expect(lowered[60 * grid.cols + 60]).toBe(1);
    expect(lowered[60 * grid.cols + 110]).toBe(0);
  });
});
