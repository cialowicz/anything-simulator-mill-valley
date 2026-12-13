// One conservative local box per nonempty instanced draw. Compute this once when
// the buffers are built, including yaw, non-uniform scale and the tilt of fallen trees.
import { BoundingBox, Mat4, type MeshInstance } from 'playcanvas';

export function treeBounds(model: BoundingBox, matrices: readonly number[], sway = 0) {
  const group = new BoundingBox(), tree = new BoundingBox(), expanded = new BoundingBox(), m = new Mat4();
  for (let i = 0; i < matrices.length; i += 16) {
    for (let j = 0; j < 16; j++) m.data[j] = matrices[i + j];
    // Redwoods pack width delta and lean in the affine row. Droop stays inside
    // the original height. Keep both the unmodified trunk and displaced crown.
    const extra = Math.max(0, m.data[3]), lean = Math.abs(m.data[11]);
    if (extra || lean) {
      expanded.copy(model);
      const r = expanded.halfExtents, c = expanded.center;
      r.x += extra * (r.x + Math.abs(c.x)) + lean * (r.y + c.y);
      r.z += extra * (r.z + Math.abs(c.z));
      m.data[3] = m.data[7] = m.data[11] = 0;
      m.data[15] = 1;
      tree.setFromTransformedAabb(expanded, m);
    } else tree.setFromTransformedAabb(model, m);
    if (i === 0) group.copy(tree);
    else group.add(tree);
  }
  group.halfExtents.x += sway;
  group.halfExtents.z += sway;
  return group;
}

// Assign after attaching the render component. Its meshInstances setter clears
// individual bounds. The draw list and the matrix groups have the same insertion order.
export function boundTreeDraws(instances: MeshInstance[], groups: Iterable<{ matrices: number[] }>, sway = 0) {
  let i = 0;
  for (const { matrices } of groups) {
    const instance = instances[i++];
    instance.setCustomAabb(treeBounds(instance.mesh!.aabb, matrices, sway));
  }
}
