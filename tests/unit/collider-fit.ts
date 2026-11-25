// Measures how well a set of upright collider circles fits a model: slices the model at the
// heights a body or a bumper reaches and finds how far its visible geometry pokes out of the
// colliders (where you would clip into it), and how far each collider reaches past anything
// drawn (an invisible wall).
import type { MeshData } from '../../src/world/lowpoly';
import type { Collider } from '../../src/physics/world';

/** How far (x, z) is outside a collider's outline; negative inside. */
export function outside(c: Collider, x: number, z: number) {
  const dx = x - c.x,
    dz = z - c.z;
  if (!c.box) return Math.hypot(dx, dz) - c.radius;
  const cs = Math.cos(c.box.yaw),
    sn = Math.sin(c.box.yaw);
  const u = Math.abs(dx * cs - dz * sn) - c.box.hx,
    v = Math.abs(dx * sn + dz * cs) - c.box.hz;
  return u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v);
}

/** Points around a collider's outline, in the model's frame. */
export function rim(c: Collider): [number, number][] {
  if (!c.box) return Array.from({ length: 16 }, (_, k): [number, number] => [c.x + Math.cos((k / 16) * Math.PI * 2) * c.radius, c.z + Math.sin((k / 16) * Math.PI * 2) * c.radius]);
  const { hx, hz, yaw } = c.box;
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  const out: [number, number][] = [];
  for (const [u0, v0, u1, v1] of [
    [-hx, -hz, hx, -hz],
    [hx, -hz, hx, hz],
    [hx, hz, -hx, hz],
    [-hx, hz, -hx, -hz],
  ])
    for (let k = 0; k < 6; k++) {
      const u = u0 + ((u1 - u0) * k) / 6,
        v = v0 + ((v1 - v0) * k) / 6;
      out.push([c.x + u * cs + v * sn, c.z - u * sn + v * cs]);
    }
  return out;
}

/** Bumper to head height: where cars and people meet things. Below 0.3 m you step or drive over. */
export const bodyHeights = [0.3, 0.45, 0.65, 0.9, 1.2, 1.5, 1.8];

/** Points along the outline where the mesh crosses height `h`, every ~5 cm. */
export function sliceAt(mesh: MeshData, h: number): [number, number][] {
  const p = mesh.positions;
  const out: [number, number][] = [];
  for (let i = 0; i < p.length; i += 9) {
    const crossings: [number, number][] = [];
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      const ya = p[i + a * 3 + 1],
        yb = p[i + b * 3 + 1];
      if ((ya - h) * (yb - h) > 0 || ya === yb) continue;
      const t = (h - ya) / (yb - ya);
      crossings.push([p[i + a * 3] + (p[i + b * 3] - p[i + a * 3]) * t, p[i + a * 3 + 2] + (p[i + b * 3 + 2] - p[i + a * 3 + 2]) * t]);
    }
    if (crossings.length < 2) continue;
    const [[x0, z0], [x1, z1]] = crossings;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05));
    for (let k = 0; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
  }
  return out;
}

export interface Fit {
  /** Farthest any drawn point at a body height sits outside every collider, m. */
  poke: number;
  where: [number, number, number] | null;
  /** Farthest any collider's rim sits from the drawn geometry, m. */
  phantom: number;
}

/**
 * How well `colliders` fit `mesh` at `heights` (only heights under `top` are checked: above
 * it the model is overhead, out of reach).
 */
export function colliderFit(mesh: MeshData, colliders: Collider[], heights = bodyHeights, top = Infinity): Fit {
  let poke = 0,
    where: Fit['where'] = null;
  const slices = heights.filter((h) => h < top).map((h) => ({ h, points: sliceAt(mesh, h) }));
  for (const { h, points } of slices)
    for (const [x, z] of points) {
      let out = Infinity;
      for (const c of colliders) if (c.height > h && (c.bottom ?? -Infinity) <= h) out = Math.min(out, outside(c, x, z));
      if (out > poke) {
        poke = out;
        where = [x, h, z];
      }
    }
  // Each collider's rim should sit on or inside what's drawn within its height span, seen
  // from above.
  let phantom = 0;
  for (const c of colliders) {
    const triangles = projected(mesh, Math.max(c.bottom ?? -Infinity, 0.05), c.height);
    for (const [rx, rz] of rim(c)) {
      let near = Infinity;
      for (const t of triangles) {
        near = Math.min(near, distanceToTriangle(t, rx, rz));
        if (near === 0) break;
      }
      phantom = Math.max(phantom, near);
    }
  }
  return { poke, where, phantom };
}

/** The mesh's triangles reaching into heights y0–y1, seen from above. */
function projected(mesh: MeshData, y0: number, y1: number) {
  const p = mesh.positions;
  const triangles: [number, number][][] = [];
  for (let i = 0; i < p.length; i += 9) {
    const ys = [p[i + 1], p[i + 4], p[i + 7]];
    if (Math.max(...ys) < y0 || Math.min(...ys) > y1) continue;
    triangles.push([0, 1, 2].map((k): [number, number] => [p[i + k * 3], p[i + k * 3 + 2]]));
  }
  return triangles;
}

/** Distance from (x, z) to a flat triangle; 0 inside it. */
function distanceToTriangle([a, b, c]: [number, number][], x: number, z: number) {
  const side = (p: [number, number], q: [number, number]) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const s0 = side(a, b),
    s1 = side(b, c),
    s2 = side(c, a);
  if ((s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0)) return 0;
  const toSegment = (p: [number, number], q: [number, number]) => {
    const dx = q[0] - p[0],
      dz = q[1] - p[1];
    const l = dx * dx + dz * dz;
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l)) : 0;
    return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t);
  };
  return Math.min(toSegment(a, b), toSegment(b, c), toSegment(c, a));
}
