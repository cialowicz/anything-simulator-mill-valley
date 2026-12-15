import type { GraphNode, MeshInstance, RenderPass } from 'playcanvas';

/**
 * Ultra's extra depth pass feeds only SSAO. In PlayCanvas 2.24.2 (ssao-ps.js
 * and render-pass-ssao.js), a tap must be within radius AND its component
 * along the unit normal must exceed 0.001 times the receiver's view depth.
 * Beyond radius / 0.001 that is impossible. Keep an extra radius for the
 * occluder and a margin for rounding and the blur at the boundary.
 */
export function limitContactDepth(
  pass: Pick<RenderPass, 'execute'>,
  visible: () => { opaque: MeshInstance[] },
  camera: GraphNode,
  radius: number,
) {
  const reach = radius / 0.001 + radius + 10;
  const nearby: MeshInstance[] = [];
  const execute = pass.execute;
  pass.execute = function () {
    const list = visible();
    const full = list.opaque;
    const eye = camera.getPosition(), f = camera.forward;
    const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z);
    try {
      for (const draw of full) {
        // An uncullable draw (e.g. a moving instance buffer) or one with
        // custom visibility need not have a reliable world-space box.
        if (draw.cull && !draw.isVisibleFunc) {
          const { center: c, halfExtents: r } = draw.aabb;
          const depth = (c.x - eye.x) * f.x + (c.y - eye.y) * f.y + (c.z - eye.z) * f.z;
          if (depth - r.x * ax - r.y * ay - r.z * az > reach) continue;
        }
        nearby.push(draw);
      }
      // The forward pass shares this result of camera culling. Never
      // truncate or reorder its array, even if the device is lost.
      list.opaque = nearby;
      execute.call(this);
    } finally {
      list.opaque = full;
      nearby.length = 0;
    }
  };
}
