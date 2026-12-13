import { expect, it } from 'vitest';
import { treeParts } from '../../src/world/models/nature';

it('leaves the eucalyptus fork visible under the canopy at both levels', () => {
  for (let v = 0; v < 4; v++) {
    for (const close of [false, true]) {
      const { crown, trunk } = treeParts('eucalyptus', v, close);
      const { min, max } = crown.bounds();
      expect(min[1] / max[1]).toBeGreaterThanOrEqual(0.605);
      expect(min[1]).toBeLessThan(trunk.bounds().max[1]);
    }
  }
});

it('breaks up the repeated spacing of the seven redwood tiers while keeping their tips at both levels', () => {
  for (let v = 0; v < 4; v++) {
    const usual = treeParts('redwood', v).crown;
    const close = treeParts('redwood', v, true).crown;
    const heights: number[] = [];
    for (let tier = 0; tier < 7; tier++) {
      const base = tier * 12 * 9;
      let y = 0;
      for (let b = 0; b < 6; b++) {
        const tip = base + b * 9;
        const rich = tier * 48 * 9 + b * 6 * 9;
        for (let k = 0; k < 3; k++) expect(usual.positions[tip + k]).toBeCloseTo(close.positions[rich + k]);
        y += usual.positions[tip + 1] / 6;
      }
      heights.push(y);
    }
    const gaps = heights.slice(1).map((h, i) => h - heights[i]);
    expect(Math.min(...gaps)).toBeGreaterThan(0);
    expect(Math.max(...gaps)).toBeGreaterThan(1.65 * Math.min(...gaps));
  }
});

it('separates cool shade from sunlit green on the oak and bay crowns at both levels', () => {
  for (const kind of ['oak', 'bay'] as const) for (let v = 0; v < 4; v++) for (const close of [false, true]) {
    const { crown } = treeParts(kind, v, close);
    const colors = crown.colors;
    const shade = Array.from({ length: crown.vertexCount }, (_, i) => i * 4).sort((a, b) => colors[a + 1] - colors[b + 1])[0];
    expect(colors[shade + 2]).toBeGreaterThan(colors[shade]);
  }
});
