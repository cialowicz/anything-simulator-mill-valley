/**
 * Circles covering a `length` × `width` body from its nose (z = 0) back to z = `length`: a row
 * as wide as the body, plus (with `corners`) a small one tucked into each corner, which the
 * row alone would leave poking out by about 40% of the half-width. A `boxy` body (a tank's
 * square-cornered hull) gets big corner circles instead.
 */
export function bodyCircles(length: number, width: number, corners = true, boxy = false): { x: number; z: number; radius: number }[] {
  const w = width / 2;
  // Close enough that the sides dip in between them by under 1/12 of the half-width.
  // A boxy body's straight sides get a closer row.
  const count = Math.max(2, Math.ceil((length - width) / ((boxy ? 0.6 : 0.8) * w)) + 1);
  const out = Array.from({ length: count }, (_, i) => ({ x: 0, z: w + ((length - 2 * w) * i) / (count - 1), radius: w }));
  if (corners) {
    const r = boxy ? Math.min(0.75, w * 0.4) : Math.min(0.3, w * 0.4);
    for (const x of [-(w - r), w - r]) for (const z of [r, length - r]) out.push({ x, z, radius: r });
  }
  return out;
}
