import { describe, expect, it } from 'vitest';
import { dinoModel } from '../../src/world/models/dinosaurs';
import { treeMaterial } from '../../src/engine/meshes';
import { rexSkin } from '../../src/engine/rex-skin';
import { labOptions } from '../../src/engine/render-lab';

describe('performance experiments', () => {
  it('only requests WebGPU explicitly, with WebGL 2 as fallback', () => {
    expect(labOptions('').deviceTypes).toEqual(['webgl2']);
    expect(labOptions('?backend=invalid').deviceTypes).toEqual(['webgl2']);
    expect(labOptions('?backend=webgpu')).toEqual({
      deviceTypes: ['webgpu', 'webgl2'],
      glslangUrl: './glslang.js',
      twgslUrl: './twgsl.js',
    });
    expect(labOptions('')).not.toHaveProperty('glslangUrl');
  });

  it('preserves each vertex and pivot in the single-draw rigid control', () => {
    const model = dinoModel('rex');
    const skin = rexSkin(model, false);
    expect(skin.names).toEqual(model.parts.map(p => p.name));
    let n = 0;
    for (const [i, part] of model.parts.entries()) {
      const parent = skin.rest[skin.names.indexOf(part.parent ?? '')] ?? { x: 0, y: 0, z: 0 };
      const at = skin.rest[i];
      expect(at).toEqual({ x: parent.x + part.pivot[0], y: parent.y + part.pivot[1], z: parent.z + part.pivot[2] });
      for (let j = 0; j < part.mesh.vertexCount; j++, n++) {
        const [x, y, z] = part.mesh.positions.slice(3 * j, 3 * j + 3);
        expect(skin.mesh.positions.slice(3 * n, 3 * n + 3)).toEqual([x + at.x, y + at.y, z + at.z]);
        expect(skin.joints[4 * n]).toBe(i);
        expect(skin.weights.slice(4 * n, 4 * n + 4)).toEqual([1, 0, 0, 0]);
      }
    }
    expect(skin.mesh.vertexCount).toBe(n);
    expect(skin.mesh.colors).toEqual(model.parts.flatMap(p => p.mesh.colors));
    expect(skin.mesh.normals).toEqual(model.parts.flatMap(p => p.mesh.normals));
  });

  it('blends only the roots of the neck, tail and thighs, keeping the jaw and feet rigid', () => {
    const model = dinoModel('rex');
    const skin = rexSkin(model, true);
    const blended = new Set<string>();
    for (let i = 0; i < skin.weights.length; i += 4) {
      const [a, b, c, d] = skin.weights.slice(i, i + 4);
      expect(a + b + c + d).toBeCloseTo(1);
      expect(a).toBeGreaterThanOrEqual(0.5);
      if (b > 0) {
        const part = model.parts[skin.joints[i]];
        blended.add(part.name);
        expect(skin.names[skin.joints[i + 1]]).toEqual(part.parent);
      }
    }
    expect(blended).toEqual(new Set(['neck1', 'tail1', 'tail2', 'blu', 'bru']));
  });
});

it('does not emit the WGSL reserved word target for autumn leaves', () => {
  for (const detail of ['close', 'usual'] as const) {
    const shader = treeMaterial(detail, true).getShaderChunks('glsl').get('diffusePS');
    expect(shader).toContain('vAutumnTint');
    expect(shader).not.toMatch(/\btarget\b/);
  }
});
