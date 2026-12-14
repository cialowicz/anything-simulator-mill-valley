import { describe, expect, it } from 'vitest';
import { paintLayers } from '../../src/world/road-mesh';
import { ShadowBuffer, shadowRules, type ShadowBlob } from '../../src/world/ground-shadows';

const blob = (more: Partial<ShadowBlob> = {}): ShadowBlob => ({ x: 100, z: -50, ground: 12, above: 0, yaw: 0, length: 4, width: 2, ...more });

/** Each vertex of the buffer's first `count` triangles: position, color and alpha. */
function vertices(b: ShadowBuffer) {
  const out: { x: number; y: number; z: number; shade: number; alpha: number }[] = [];
  for (let i = 0; i < b.used; i++)
    out.push({ x: b.positions[i * 3], y: b.positions[i * 3 + 1], z: b.positions[i * 3 + 2], shade: b.colors[i * 4], alpha: b.colors[i * 4 + 3] });
  return out;
}

describe('ground shadows', () => {
  it('darken the ground under something most at its middle, easing out to nothing at the edge', () => {
    const b = new ShadowBuffer();
    b.fill([blob()]);
    const v = vertices(b);
    expect(v.length).toBe(shadowRules.vertsPerBlob);
    const r = (p: { x: number; z: number }) => Math.hypot(p.x - 100, p.z + 50);
    const middle = v.filter((p) => r(p) < 0.01);
    expect(middle.length).toBeGreaterThan(0);
    for (const p of middle) expect(p.shade).toBeLessThan(170);
    // The rim leaves the ground as it is: white multiplies by one.
    const rim = Math.max(...v.map(r));
    for (const p of v.filter((p) => r(p) > rim - 0.01)) expect(p.shade).toBe(255);
    // Gray, never tinted, on the ground's decal layer so it doesn't flicker into it.
    for (let i = 0; i < b.used; i++) expect(b.colors[i * 4]).toBe(b.colors[i * 4 + 1]);
    for (const p of v) expect(p.alpha).toBe(255 - shadowRules.layer);
  });

  it('is as long as the thing along its heading and as wide across it, a little over the ground', () => {
    const b = new ShadowBuffer();
    // Facing east: forward is (−sin yaw, −cos yaw).
    b.fill([blob({ yaw: -Math.PI / 2 })]);
    const v = vertices(b);
    const xs = v.map((p) => p.x - 100),
      zs = v.map((p) => p.z + 50);
    expect(Math.max(...xs)).toBeCloseTo((4 / 2) * shadowRules.spread, 2);
    expect(Math.max(...zs)).toBeCloseTo((2 / 2) * shadowRules.spread, 2);
    for (const p of v) expect(p.y).toBeCloseTo(12 + shadowRules.lift, 5);
  });

  it('shades the outer wheel tracks without growing past the vehicle footprint and stays above road paint', () => {
    const b = new ShadowBuffer();
    b.fill([blob({ vehicle: true })]);
    const v = vertices(b);
    // Each corner has a shaded point near the tires, with a white rim beyond.
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      expect(v.some(p => (p.x - 100) * side > 0.78 && (p.z + 50) * end > 1.2 && p.shade < 165)).toBe(true);
    }
    expect(Math.max(...v.map(p => Math.abs(p.x - 100)))).toBeCloseTo(shadowRules.spread, 3);
    expect(Math.max(...v.map(p => Math.abs(p.z + 50)))).toBeCloseTo(2 * shadowRules.spread, 3);
    expect(shadowRules.layer).toBeGreaterThan(Math.max(...paintLayers));
  });

  it('lies along a slope', () => {
    const b = new ShadowBuffer();
    // Rising 0.2 m per m eastward.
    b.fill([blob({ slope: { x: 0.2, z: 0 } })]);
    for (const p of vertices(b)) expect(p.y).toBeCloseTo(12 + shadowRules.lift + (p.x - 100) * 0.2, 5);
  });

  it('fades as the thing rises off the ground, and is gone past the fade height', () => {
    const shade = (above: number) => {
      const b = new ShadowBuffer();
      b.fill([blob({ above })]);
      return b.used ? Math.min(...vertices(b).map((p) => p.shade)) : 255;
    };
    expect(shade(1)).toBeGreaterThan(shade(0));
    expect(shade(shadowRules.fadeHeight * 0.9)).toBeGreaterThan(shade(1));
    expect(shade(shadowRules.fadeHeight + 0.1)).toBe(255);
  });

  it('keeps the same size buffer whatever the count, drawing the rest as nothing', () => {
    const b = new ShadowBuffer();
    const size = b.positions.length;
    b.fill(Array.from({ length: shadowRules.max + 40 }, (_, i) => blob({ x: i })));
    expect(b.positions.length).toBe(size);
    expect(b.used).toBe(shadowRules.max * shadowRules.vertsPerBlob);
    b.fill([blob()]);
    expect(b.used).toBe(shadowRules.vertsPerBlob);
    // Past what's used, every vertex is at one point, so its triangles have no area.
    for (let i = b.used; i < b.positions.length / 3; i++) for (let j = 0; j < 3; j++) expect(b.positions[i * 3 + j]).toBe(b.positions[b.used * 3 + j]);
  });

  it('draws each oval from the same fixed triangles, every index within its own oval', () => {
    const { indices } = new ShadowBuffer();
    const per = shadowRules.indicesPerBlob;
    expect(indices.length).toBe(shadowRules.max * per);
    for (let k = 0; k < shadowRules.max; k += 17)
      for (let i = k * per; i < (k + 1) * per; i++) {
        expect(indices[i]).toBeGreaterThanOrEqual(k * shadowRules.vertsPerBlob);
        expect(indices[i]).toBeLessThan((k + 1) * shadowRules.vertsPerBlob);
      }
  });
});
