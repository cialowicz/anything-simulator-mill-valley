// The minimap turns with you, heading up (specs/13-navigation.md#on-screen). Plain math, so it
// can be tested: the HUD turns its drawing by the same angle.

/**
 * Where a point `dx` m east and `dz` m south of you lands on the heading-up minimap, facing
 * `yaw` (0 north, positive turning left): `x` to the right and `y` down, in meters. The way
 * you face comes out straight up. The canvas turns by `yaw` to match.
 */
export function headingUp(dx: number, dz: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: dx * c - dz * s, y: dx * s + dz * c };
}

/** Where the **N** sits on a `width` × `height` minimap turned to `yaw`: on its rim, `inset` pixels inside the edge, toward north. */
export function northMarker(yaw: number, width: number, height: number, inset: number) {
  const d = headingUp(0, -1, yaw);
  const hx = width / 2 - inset,
    hy = height / 2 - inset;
  const t = Math.min(Math.abs(d.x) > 1e-9 ? hx / Math.abs(d.x) : Infinity, Math.abs(d.y) > 1e-9 ? hy / Math.abs(d.y) : Infinity);
  return { x: width / 2 + d.x * t, y: height / 2 + d.y * t };
}

/** Points turned about `me` as the heading-up minimap shows them, so north-up layout (like the edge tabs) works on the turned map. */
export function turnAround<T extends { x: number; z: number }>(me: { x: number; z: number }, points: T[], yaw: number): T[] {
  return points.map((p) => {
    const t = headingUp(p.x - me.x, p.z - me.z, yaw);
    return { ...p, x: me.x + t.x, z: me.z + t.y };
  });
}
