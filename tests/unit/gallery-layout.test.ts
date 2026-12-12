import { expect, it } from 'vitest';
import { galleryLayout, overlapsLabel } from '../../src/gallery-layout';

it('places every gallery entry once, including additions and items wider than a row', () => {
  const sizes = [
    { width: 2, depth: 5 },
    { width: 4, depth: 1 },
    { width: 15, depth: 3 },
    { width: 3, depth: 4 },
  ];
  const { centers, width, depth } = galleryLayout(sizes, 10);
  expect(centers).toHaveLength(sizes.length);
  expect(centers[0].z).toBe(centers[1].z);
  expect(width).toBeGreaterThanOrEqual(15);
  centers.forEach(({ x, z }, i) => {
    expect(Math.abs(x) + sizes[i].width / 2).toBeLessThanOrEqual(width / 2);
    expect(z - sizes[i].depth / 2).toBeGreaterThanOrEqual(0);
    expect(z + sizes[i].depth / 2).toBeLessThanOrEqual(depth);
    for (let j = 0; j < i; j++) {
      const gapX = Math.abs(x - centers[j].x) - (sizes[i].width + sizes[j].width) / 2;
      const gapZ = Math.abs(z - centers[j].z) - (sizes[i].depth + sizes[j].depth) / 2;
      expect(Math.max(gapX, gapZ)).toBeGreaterThan(0);
    }
  });
});

it('keeps the first label when two would cover one another', () => {
  const first = { x: 10, y: 20, width: 50, height: 15 };
  expect(overlapsLabel(first, { ...first, x: 40, width: 20 })).toBe(true);
  expect(overlapsLabel(first, { ...first, x: 70 })).toBe(false);
  expect(overlapsLabel(first, { ...first, y: 40 })).toBe(false);
});
