import { expect, it } from 'vitest';
import { BoundingBox, Mat4, Quat, Vec3 } from 'playcanvas';
import { treeBounds } from '../../src/engine/tree-bounds';

it('bounds a single distant tree by its own crown rather than the terrain block', () => {
  const model = new BoundingBox(new Vec3(0, 4, 0), new Vec3(3, 4, 3));
  const at = new Mat4().setTRS(new Vec3(3000, 145, -400), new Quat(), new Vec3(2, 5, 2));
  const bounds = treeBounds(model, [...at.data]);
  expect(bounds.getMin().toArray()).toEqual([2994, 145, -406]);
  expect(bounds.getMax().toArray()).toEqual([3006, 185, -394]);
});

it('covers every corner of asymmetric, scaled, rotated and fallen trees without swallowing the origin', () => {
  const model = new BoundingBox(new Vec3(-1, 15, 2), new Vec3(4, 16, 5));
  const matrices = [0, 1, 2].map(i => new Mat4().setTRS(new Vec3(7170 + i * 8, 70 - i, -412),
    new Quat().setFromEulerAngles(i === 1 ? -86 : 0, 42 * i, i === 2 ? 86 : 0), new Vec3(1.5, 3, 1.5)));
  const box = treeBounds(model, matrices.flatMap(m => [...m.data]));
  expect(box.halfExtents.x).toBeLessThan(90);
  for (const m of matrices)
    for (const x of [-5, 3]) for (const y of [-1, 31]) for (const z of [-3, 7])
      expect(box.containsPoint(m.transformPoint(new Vec3(x, y, z)))).toBe(true);
});

it('includes leaning, widened foliage at the edge of a redwood draw', () => {
  const model = new BoundingBox(new Vec3(0, 15, 0), new Vec3(4, 15, 4));
  const m = new Mat4().setTRS(new Vec3(1234, 150, 4200), new Quat().setFromEulerAngles(0, 36, 0), new Vec3(1.5, 0.9, 1.5));
  const packed = [...m.data];
  packed[3] = 0.9;
  packed[7] = 0.2;
  packed[11] = -0.06;
  const bounds = treeBounds(model, packed);
  for (const x of [-4, 4]) for (const z of [-4, 4])
    expect(bounds.containsPoint(m.transformPoint(new Vec3(x * 1.9 - 20 * 0.06, 10 - 20 * 0.2, z * 1.9)))).toBe(true);
});
