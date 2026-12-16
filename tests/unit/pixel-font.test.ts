// The pixel font for signs in the world (src/world/pixel-font.ts).
import { describe, expect, it } from 'vitest';
import { MeshData } from '../../src/world/lowpoly';
import { pixelText, textWidth } from '../../src/world/pixel-font';

/** The least and greatest x of the corners in `positions`. */
function span(positions: number[]) {
  const xs = positions.filter((_, i) => i % 3 === 0);
  return { min: Math.min(...xs), max: Math.max(...xs) };
}

describe('pixel font', () => {
  it('measures a word with one pixel between letters', () => {
    expect(textWidth('I')).toBe(3);
    expect(textWidth('MUIR')).toBe(5 + 1 + 3 + 1 + 3 + 1 + 3);
    expect(textWidth('')).toBe(0);
  });

  it('runs toward −x, so it reads left to right from −z, the side it faces', () => {
    const alone = pixelText(new MeshData(), 'I', 0, 0, 0, 0.1, 0xffffff).positions.length;
    const word = pixelText(new MeshData(), 'IL', 0, 0, 0, 0.1, 0xffffff).positions;
    // The I is drawn first, on the +x side; the L after it, toward −x.
    const i = span(word.slice(0, alone)),
      l = span(word.slice(alone));
    expect(i.min).toBeGreaterThanOrEqual(l.max - 1e-9);
    // Centered on cx, 7 pixels wide.
    expect(i.max).toBeCloseTo(0.35, 6);
    expect(l.min).toBeCloseTo(-0.35, 6);
  });

  it('prints flat directional signs with only the visible face of each stroke', () => {
    const arrow = pixelText(new MeshData(), '>', 0, 0, 0, 0.1, 0xffffff, 0);
    expect(arrow.vertexCount).toBe(5 * 6);
    expect(arrow.normals.filter((_, i) => i % 3 === 2).every(z => z === -1)).toBe(true);
  });

  it('draws an unknown character as a space', () => {
    expect(pixelText(new MeshData(), '#', 0, 0, 0, 0.1, 0).positions.length).toBe(0);
  });
});
