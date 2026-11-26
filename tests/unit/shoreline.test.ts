import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { shapeShore } from '../../scripts/shoreline.mjs';

/**
 * A 5 m grid 1 km square. The coastline runs east along z = 400, land on its left (north)
 * as OpenStreetMap draws it. North of it the land is 5 m up, with a hollow only 0.3 m up
 * behind it. South of it, mud flats 0.3 m up run out 300 m to the bay, 3 m deep.
 */
function shore() {
  const cols = 201,
    rows = 201,
    cell = 5;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = c * cell,
        z = r * cell;
      heights[r * cols + c] = z < 400 ? (x > 600 && x < 800 && z > 100 && z < 250 ? 0.3 : 5) : z < 700 ? 0.3 : -3;
    }
  return { heights, cols, rows, minX: 0, minZ: 0, cell };
}
const square = (x0: number, z0: number, x1: number, z1: number) => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
];

describe('the shore, as the map shows it', () => {
  const grid = shore();
  const at = (x: number, z: number) => grid.heights[Math.round(z / 5) * grid.cols + Math.round(x / 5)];
  const result = shapeShore(grid, {
    coastlines: [
      [
        { x: -20, z: 400 },
        { x: 1020, z: 400 },
      ],
    ],
    beaches: [square(100, 420, 200, 500)],
    marshes: [square(400, 420, 600, 600)],
    tidalWater: [square(480, 450, 520, 600)],
    dry: (x: number) => x > 880 && x < 900,
  });

  it('floods the mud flats on the water side of the coastline', () => {
    for (const [x, z] of [
      [300, 450],
      [700, 650],
      [50, 690],
    ])
      expect(at(x, z), `${x},${z}`).toBeLessThan(0);
    expect(result.flooded[Math.round(650 / 5) * grid.cols + Math.round(700 / 5)]).toBe(1);
  });

  it('keeps the land, and a low hollow behind the coastline, dry', () => {
    expect(at(300, 300)).toBe(5);
    expect(at(700, 180)).toBeCloseTo(0.3, 5);
  });

  it('keeps beaches as sand, and ground by roads and buildings dry', () => {
    expect(at(150, 460)).toBeCloseTo(0.3, 5);
    expect(at(890, 500)).toBeGreaterThanOrEqual(0);
  });

  it('levels salt marsh just above the water, cut by its tidal channels', () => {
    for (const [x, z] of [
      [420, 440],
      [580, 580],
      [450, 520],
    ]) {
      expect(at(x, z), `${x},${z}`).toBeGreaterThan(0.2);
      expect(at(x, z), `${x},${z}`).toBeLessThan(0.5);
    }
    expect(at(500, 520)).toBeLessThan(-0.3);
    expect(result.marsh[Math.round(520 / 5) * grid.cols + Math.round(450 / 5)]).toBe(1);
  });
});
