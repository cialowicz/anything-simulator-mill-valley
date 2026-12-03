// Hal's plow route arrows (specs/48-seasons.md#the-snowplow): hovering over the road, see-through, never snowed on.
import { describe, expect, it } from 'vitest';
import { arrowMaterial, arrowMesh } from '../../src/engine/plow-arrows';
import { plowRunRules } from '../../src/gameplay/plow-runs';
import { MeshData } from '../../src/world/lowpoly';

describe('the plow route arrows', () => {
  it('hover over the road under every corner, following its slope', () => {
    const data = new MeshData();
    // A road climbing 10% to the east.
    const height = (x: number, z: number) => 50 + 0.1 * x + 0 * z;
    arrowMesh(data, { x: 10, z: 5, dx: 1, dz: 0 }, height);
    expect(data.vertexCount).toBeGreaterThan(0);
    for (let i = 0; i < data.vertexCount; i++) {
      const [x, y, z] = data.positions.slice(i * 3, i * 3 + 3);
      expect(y).toBeCloseTo(height(x, z) + plowRunRules.arrowHover, 6);
      // Facing up.
      expect(data.normals[i * 3 + 1]).toBeGreaterThan(0.9);
    }
    // In their orange.
    expect(data.colors.slice(0, 3)).toEqual([0xf0, 0x7a, 0x18]);
  });

  it('are drawn see-through and unlit, with no snow in their shader', () => {
    expect(plowRunRules.arrowHover).toBe(0.35);
    const m = arrowMaterial();
    expect(m.opacity).toBe(0.7);
    expect(m.useLighting).toBe(false);
    expect(m.depthWrite).toBe(false);
    expect(m.getShaderChunks('glsl').get('diffusePS') ?? '').not.toContain('uSnow');
  });
});
