/** First triangle seen at (x, y) from the front of a model facing -z. */
export function frontDepth(positions: number[], x: number, y: number, vertices: number) {
  let depth = Infinity;
  for (let i = 0; i < vertices * 3; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.slice(i, i + 9);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-10) continue;
    const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
    const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
    if (u >= 0 && v >= 0 && u + v <= 1) depth = Math.min(depth, az + u * (bz - az) + v * (cz - az));
  }
  return depth;
}
