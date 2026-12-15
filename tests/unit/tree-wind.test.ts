import { expect, it } from 'vitest';
import { BoundingBox, Mat4, Vec3 } from 'playcanvas';
import { treeBounds } from '../../src/engine/tree-bounds';
import { treeMaterial } from '../../src/engine/meshes';
import { crownReach, treeWind } from '../../src/engine/tree-wind';

it('sends a bounded wind vector to the close trees and stalls the wave with the clock', () => {
  const data = new Float32Array(4);
  treeWind(data, 2, 0, 0);
  expect(Math.hypot(data[0], data[1])).toBe(0);
  treeWind(data, 2, 6, 0);
  const breeze = data[0];
  expect(breeze).toBeGreaterThan(0);
  treeWind(data, 2, 70, Math.PI / 2);
  expect(data[0]).toBeCloseTo(0);
  expect(data[1]).toBeGreaterThan(breeze);
  expect(data[1]).toBeCloseTo(crownReach);
  const paused = data.slice();
  treeWind(data, 2, 70, Math.PI / 2);
  expect(data).toEqual(paused);
  treeWind(data, 2.2, 70, Math.PI / 2);
  expect(data[2]).not.toBe(paused[2]);
});

it('pads only the moving crown draw and leaves the distant vertex programs alone', () => {
  const m = new BoundingBox(new Vec3(0, 10, 0), new Vec3(2, 10, 3));
  const matrices = Array.from(new Mat4().data);
  const bounds = treeBounds(m, matrices, crownReach);
  expect(bounds.halfExtents.toArray()).toEqual([2 + crownReach, 10, 3 + crownReach]);
  expect(treeBounds(m, matrices).halfExtents.toArray()).toEqual([2, 10, 3]);
  for (const form of ['close', 'usual'] as const) for (const redwood of [false, true]) {
    const shader = treeMaterial(form, false, redwood).getShaderChunks('glsl').get('litUserMainEndVS')!;
    expect(shader.includes('uTreeWind')).toBe(form === 'close');
  }
});

it('lets upper branches trail a gust without adding a third wave or moving the roots', () => {
  const shader = treeMaterial('close').getShaderChunks('glsl').get('litUserMainEndVS')!;
  expect(shader).toContain('phase - 0.85 * bend');
  expect(shader.match(/sin\(/g)).toHaveLength(2);
});
