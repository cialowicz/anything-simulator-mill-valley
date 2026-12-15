import { expect, it } from 'vitest';
import { boughWeights } from '../../src/world/redwood-groves';
import { fernModel } from '../../src/world/muir-woods-mesh';
import { treeFarModel, treeParts } from '../../src/world/models/nature';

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

it('varies the seven fern fans and keeps their tips lighter than their stems on both faces', () => {
  const m = fernModel();
  expect(m.triangleCount).toBe(28);
  // Both sides of the bent leaf must share the same diagonal.
  for (let i = 0; i < m.vertexCount; i += 12) {
    const point = (j: number) => m.positions.slice(3 * (i + j), 3 * (i + j + 1));
    expect(point(0)).toEqual(point(6));
    expect(point(2)).toEqual(point(8));
    expect(m.normals[3 * i + 1]).toBeGreaterThan(0);
    expect(m.normals[3 * (i + 6) + 1]).toBeLessThan(0);
  }
  const widths = new Set<number>();
  for (let i = 0; i < m.vertexCount; i += 6) {
    const leaf = Array.from({ length: 6 }, (_, j) => {
      const k = i + j;
      const [x, y, z] = m.positions.slice(3 * k, 3 * k + 3);
      return { x, y, z, r: Math.hypot(x, z), green: m.colors[4 * k + 1] };
    }).sort((a, b) => a.r - b.r);
    expect(leaf[5].green - leaf[0].green).toBeGreaterThan(30);
    const mid = leaf.filter(p => p.y > 0.32);
    const a = mid[0], b = mid[mid.length - 1];
    widths.add(Math.round(Math.hypot(a.x - b.x, a.z - b.z) * 100));
  }
  expect(widths.size).toBeGreaterThanOrEqual(4);
});

it('streaks the bases of redwoods without changing the trunk across detail levels', () => {
  for (let v = 0; v < 4; v++) {
    const { trunk } = treeParts('redwood', v);
    const roots = new Set<number>();
    for (let i = 0; i < trunk.vertexCount; i++) {
      if (trunk.positions[3 * i + 1] < 0) roots.add(trunk.colors[i * 4]);
    }
    expect(roots.size).toBeGreaterThanOrEqual(4);
    expect(Math.max(...roots)).toBeLessThan(100);
    expect(trunk.triangleCount).toBe(26);
    expect(boughWeights(trunk).every(weight => weight === 0)).toBe(true);
    expect(trunk.colors).toEqual(treeParts('redwood', v, true).trunk.colors);
  }
});

it('carries cool sky fill into the shaded redwood skirts through the three crown meshes', () => {
  for (let v = 0; v < 4; v++) {
    for (const m of [treeParts('redwood', v).crown, treeParts('redwood', v, true).crown, treeFarModel('redwood', v)]) {
      const greens: number[] = [];
      for (let i = 0; i < m.colors.length; i += 4) {
        const [r, g, b] = m.colors.slice(i, i + 3);
        if (r >= g) continue; // the far mesh includes the trunk
        if (g < 68) expect(b).toBeGreaterThan(r + 10);
        greens.push(g);
      }
      expect(Math.min(...greens)).toBeGreaterThanOrEqual(52);
      expect(Math.max(...greens) - Math.min(...greens)).toBeGreaterThan(30);
    }
  }
});

it('keeps redwood bark grooves visible above eye level and shades the underside of sprays', () => {
  for (let v = 0; v < 4; v++) {
    const { trunk, crown } = treeParts('redwood', v, true);
    const bark = new Set<number>();
    for (let i = 0; i < trunk.vertexCount; i++) if (trunk.positions[i * 3 + 1] > 1) bark.add(trunk.colors[i * 4]);
    expect(bark.size).toBeGreaterThan(5);
    const shades = new Map<string, Set<number>>();
    for (let i = 0; i < crown.vertexCount; i++) {
      const key = crown.positions.slice(i * 3, i * 3 + 3).join();
      if (!shades.has(key)) shades.set(key, new Set());
      shades.get(key)!.add(crown.colors[i * 4 + 1]);
    }
    expect([...shades.values()].filter(tones => tones.size > 1).length).toBeGreaterThan(36);
  }
});
