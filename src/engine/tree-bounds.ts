// One conservative local box per nonempty instanced draw. Compute this once when
// the buffers are built, including yaw, non-uniform scale and the tilt of fallen trees.
import { BoundingBox, Mat4, type MeshInstance } from 'playcanvas';

export function treeBounds(model: BoundingBox, matrices: readonly number[]) {
  const group = new BoundingBox(), tree = new BoundingBox(), m = new Mat4();
  for (let i = 0; i < matrices.length; i += 16) {
    for (let j = 0; j < 16; j++) m.data[j] = matrices[i + j];
    tree.setFromTransformedAabb(model, m);
    if (i === 0) group.copy(tree);
    else group.add(tree);
  }
  return group;
}

// Assign after attaching the render component. Its meshInstances setter clears
// individual bounds. The draw list and the matrix groups have the same insertion order.
export function boundTreeDraws(instances: MeshInstance[], groups: Iterable<{ matrices: number[] }>) {
  let i = 0;
  for (const { matrices } of groups) {
    const instance = instances[i++];
    instance.setCustomAabb(treeBounds(instance.mesh!.aabb, matrices));
  }
}
