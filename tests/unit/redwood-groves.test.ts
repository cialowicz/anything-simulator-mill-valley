import { expect, it } from 'vitest';
import { treeFarModel, treeModel } from '../../src/world/models/nature';
import { canopyRules } from '../../src/world/canopy-line';
import { boughWeights, groveStyle, groveWidth, maxLean } from '../../src/world/redwood-groves';

it('groups neighboring crowns while retaining individual variation and gaps across the watershed', () => {
  let adjacent = 0, distant = 0, open = 0, full = 0;
  const hues = new Set<number>();
  for (let x = -8400; x < -7200; x += 12) for (let z = -4300; z < -3100; z += 12) {
    const style = groveStyle(x, z, 34);
    const { width, droop, lean, tone } = style;
    expect(groveStyle(x, z, 34)).toEqual(style);
    expect(width).toBeLessThanOrEqual(groveWidth);
    expect(Math.abs(lean)).toBeLessThanOrEqual(maxLean);
    expect(droop).toBeGreaterThanOrEqual(0);
    expect(droop).toBeLessThanOrEqual(0.2);
    adjacent += Math.abs(width - groveStyle(x + 12, z, 34).width);
    distant += Math.abs(width - groveStyle(x + 120, z, 34).width);
    if (width < 1.12) open++;
    if (width > 1.6) full++;
    hues.add(Math.round(10 * tone));
  }
  expect(adjacent).toBeGreaterThan(500);
  expect(adjacent).toBeLessThan(distant * 0.75);
  expect(open).toBeGreaterThan(800);
  expect(full).toBeGreaterThan(1500);
  expect(hues.size).toBeGreaterThan(5);
});

it('leaves short trees and the zipline corridor clear', () => {
  const identity = { width: 1, droop: 0, lean: 0, tone: 0 };
  for (const { x, z } of canopyRules.stations) expect(groveStyle(x, z, 50)).toEqual(identity);
  expect(groveStyle(-7800, -3650, 12)).toEqual(identity);
});

it('moves only foliage, with a fixed top and headroom at every detail level', () => {
  for (const v of [0, 1]) for (const m of [treeModel('redwood', v, true), treeModel('redwood', v), treeFarModel('redwood', v)]) {
    const weights = boughWeights(m);
    const h = m.bounds().max[1];
    let foliage = 0;
    for (let i = 0; i < m.vertexCount; i++) {
      const y = m.positions[3 * i + 1];
      const mask = weights[2 * i], offset = weights[2 * i + 1] * y;
      if (m.colors[4 * i] > m.colors[4 * i + 1]) {
        expect(mask).toBe(0);
        expect(offset).toBeCloseTo(0);
      } else {
        foliage++;
        expect(mask).toBe(1);
        expect(offset).toBeCloseTo(h - y);
        expect((y - 0.2 * offset) / h).toBeGreaterThan(0.15);
      }
    }
    expect(foliage).toBeGreaterThan(m.vertexCount / 2);
  }
});
