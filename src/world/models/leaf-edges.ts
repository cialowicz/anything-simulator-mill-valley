// What the shader needs to give a close tree a ragged, leafy outline (specs/23-parks-and-trees.md#leafy-edges):
// four numbers a corner. The first three are the way out of the crown there, rounded over its
// facets, so the shader can tell where the crown turns away from the eye. The fourth is 1 along the
// rim of a redwood's boughs, where their tops meet their undersides, and 0 elsewhere. All are 0 on wood.
import { treeParts, type TreeKind } from './nature';

export function leafEdges(kind: TreeKind, variant: number): Float32Array {
  const { trunk, crown } = treeParts(kind, variant, true);
  const out = new Float32Array((trunk.vertexCount + crown.vertexCount) * 4);
  const p = crown.positions;
  const key = (v: number) => `${Math.round(p[v * 3] * 1000)},${Math.round(p[v * 3 + 1] * 1000)},${Math.round(p[v * 3 + 2] * 1000)}`;
  // Every face round a corner: their way out added up, and whether some look up and some down.
  const corners = new Map<string, { sum: [number, number, number]; up: boolean; down: boolean }>();
  // The faces' own directions: the crown's normals are rounded over the whole tree, so the
  // underside of a low bough can look outward by them.
  let face: [number, number, number] = [0, 0, 0];
  for (let v = 0; v < crown.vertexCount; v++) {
    if (v % 3 === 0) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(v * 3, v * 3 + 9);
      const u = [bx - ax, by - ay, bz - az],
        w = [cx - ax, cy - ay, cz - az];
      face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...face) || 1;
      face = [face[0] / l, face[1] / l, face[2] / l];
    }
    const k = key(v);
    let c = corners.get(k);
    if (!c) corners.set(k, (c = { sum: [0, 0, 0], up: false, down: false }));
    for (let i = 0; i < 3; i++) c.sum[i] += face[i];
    if (face[1] > 0) c.up = true;
    if (face[1] < 0) c.down = true;
  }
  for (let v = 0; v < crown.vertexCount; v++) {
    const { sum, up, down } = corners.get(key(v))!;
    const at = (trunk.vertexCount + v) * 4;
    if (kind === 'redwood') out[at + 3] = up && down ? 1 : 0;
    else {
      const l = Math.hypot(...sum) || 1;
      for (let i = 0; i < 3; i++) out[at + i] = sum[i] / l;
    }
  }
  return out;
}
