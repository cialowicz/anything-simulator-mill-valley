import { describe, expect, it } from 'vitest';
import { hasPorchLight, litRanges, porchShare, windowShares } from '../../src/gameplay/night-lights';
import { LitWindows } from '../../src/world/lit-windows';
import { MeshData } from '../../src/world/lowpoly';

describe('windows through the night', () => {
  it('stay dark by day', () => {
    for (const h of [8, 10, 13, 16, 18.5]) expect(windowShares(h)).toEqual({ evening: 0, morning: 0 });
  });

  it('come on at dusk, then go out through the night', () => {
    expect(windowShares(19.5).evening).toBeCloseTo(0.3, 1);
    expect(windowShares(21).evening).toBeGreaterThan(0.85);
    expect(windowShares(23).evening).toBeCloseTo(0.6, 1);
    expect(windowShares(0).evening).toBeCloseTo(0.4, 1);
    expect(windowShares(1).evening).toBeCloseTo(0.2, 1);
    expect(windowShares(4).evening).toBeCloseTo(0.08, 2);
    // Only falling from 10 pm to 5 am.
    let last = 1;
    for (let h = 22; h < 29; h += 0.1) {
      const e = windowShares(h % 24).evening;
      expect(e).toBeLessThanOrEqual(last + 1e-9);
      last = e;
    }
  });

  it('light again for early risers before sunrise, and never overlap the evening', () => {
    expect(windowShares(4.9).morning).toBe(0);
    const peak = [5.5, 6, 6.25, 6.5, 7].map((h) => windowShares(h).morning);
    expect(Math.max(...peak)).toBeCloseTo(0.35, 2);
    expect(windowShares(6.25).morning).toBeCloseTo(0.35, 2);
    expect(windowShares(7.5).morning).toBe(0);
    for (let h = 0; h < 24; h += 0.05) {
      const s = windowShares(h);
      expect(s.evening > 0 && s.morning > 0).toBe(false);
    }
  });

  it('lights a prefix of a chunk sorted by bedtime in the evening and a suffix in the morning', () => {
    const levels = [0.05, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95];
    expect(litRanges(levels, { evening: 0.4, morning: 0 })).toEqual({ lit: [0, 3], dark: [[3, 7]] });
    expect(litRanges(levels, { evening: 0, morning: 0.2 })).toEqual({ lit: [5, 7], dark: [[0, 5]] });
    expect(litRanges(levels, { evening: 0, morning: 0 })).toEqual({ lit: [0, 0], dark: [[0, 7]] });
    expect(litRanges(levels, { evening: 1, morning: 0 })).toEqual({ lit: [0, 7], dark: [[7, 7]] });
  });
});

describe('porch lights', () => {
  it('are on about half of houses', () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) if (hasPorchLight(i)) n++;
    expect(n / 2000).toBeGreaterThan(0.42);
    expect(n / 2000).toBeLessThan(0.58);
  });

  it('are all on at 9 pm, a third at 3 am, and none at noon', () => {
    expect(porchShare(21)).toBe(1);
    expect(porchShare(3)).toBeCloseTo(1 / 3, 1);
    expect(porchShare(12)).toBe(0);
    expect(porchShare(23.5)).toBeLessThan(1);
    expect(porchShare(23.5)).toBeGreaterThan(1 / 3);
  });
});

describe('collecting lit windows', () => {
  it('reorders each light by bedtime and keeps its vertices together', () => {
    const lit = new LitWindows();
    const quad = (m: MeshData, x: number) =>
      m.polygon(
        [
          [x, 0, 0],
          [x + 1, 0, 0],
          [x + 1, 1, 0],
          [x, 1, 0],
        ],
        0x808080,
      );
    lit.add(0.7, (m) => quad(m, 0));
    lit.add(0.2, (m) => quad(m, 10));
    lit.add(0.5, (m) => quad(m, 20));
    const sorted = lit.sorted();
    expect(sorted.levels).toEqual([0.2, 0.5, 0.7]);
    const per = 6;
    expect(sorted.ends).toEqual([per, per * 2, per * 3]);
    expect(sorted.mesh.positions[0]).toBe(10);
    expect(sorted.mesh.positions[per * 3]).toBe(20);
    expect(sorted.mesh.positions[per * 2 * 3]).toBe(0);
    expect(sorted.mesh.vertexCount).toBe(per * 3);
  });
});
