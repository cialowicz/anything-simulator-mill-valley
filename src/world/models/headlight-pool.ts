// The soft pool of light a car's or motorcycle's headlights throw on the road ahead, drawn
// rather than lit (see specs/35-graphics.md#headlights). In the model frame: on the ground,
// ahead of the front (−z), widening away from the car and fading to black (adding no light)
// at its far edge and sides.
import { MeshData, mix, type Vec3 } from '../lowpoly';

export const headlightPoolRules = {
  /** How far ahead of the front it reaches, m. */
  reach: 18,
  /** It widens by this much per meter ahead, each side (about 23°). */
  spread: 0.42,
  /** Brightest this far ahead, m. */
  peak: 5,
  lift: 0.06,
  color: 0xfff0d6,
};

/** The pool ahead of a vehicle whose most forward point is at `front` (z), lamps `halfWidth` apart. */
export function headlightPool(front: number, halfWidth: number) {
  const r = headlightPoolRules;
  const mesh = new MeshData();
  const rows = [0.3, 1.5, 3, 5, 7.5, 10.5, 14, r.reach];
  const cols = [-1, -0.6, -0.25, 0, 0.25, 0.6, 1];
  const at = (d: number, u: number): Vec3 => [u * (halfWidth + d * r.spread), r.lift, front - d];
  // Rises to its peak a few meters out, then fades to nothing at the far edge.
  const along = (d: number) => (d <= r.peak ? 0.45 + 0.55 * (d / r.peak) : Math.max(0, 1 - (d - r.peak) / (r.reach - r.peak)) ** 1.4);
  // Fading to nothing at the sides.
  const across = (u: number) => Math.max(0, 1 - u * u);
  const color = (d: number, u: number) => mix(0x000000, r.color, along(d) * across(u) * 0.6);
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j + 1 < cols.length; j++) {
      const d0 = rows[i],
        d1 = rows[i + 1],
        u0 = cols[j],
        u1 = cols[j + 1];
      mesh.polygon([at(d0, u0), at(d0, u1), at(d1, u1), at(d1, u0)], [color(d0, u0), color(d0, u1), color(d1, u1), color(d1, u0)], 6);
    }
  return mesh;
}

/** The most forward (−z) point of a mesh. */
export function frontOf(mesh: MeshData) {
  let front = Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) front = Math.min(front, mesh.positions[i]);
  return front;
}

/** The halos round a vehicle's lamps at night: a white one at each headlight, a red one at each taillight. */
export const headTailHalos = { head: { radius: 0.55, color: 0x8a8470 }, tail: { radius: 0.45, color: 0x540b04 } };

/** Keep the brightest running light below half the linear luminance of the
 * dimmest brake light. Explicit gradients avoid darkening the brake's lower edge. */
export const rearLamps = {
  running: { bottom: 0x790907, top: 0x980e0a },
  braking: { bottom: 0xf9281b, top: 0xff4436 },
};
