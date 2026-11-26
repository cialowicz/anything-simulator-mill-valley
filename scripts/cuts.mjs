// Open cuts: a road that runs through a hill in a tunnel gets the hill cut away instead, since
// the terrain is a height field and can't have a hole through it. The road bed runs at an even
// grade between the portals, and the banks climb back to the natural ground at most `bank`
// meters per meter. Ground already below that is left alone. See specs/03-mill-valley-map.md.

/** Nearest point on a polyline: distance to it and how far along it (0…1). */
function nearest(points, lengths, total, x, z) {
  let best = Infinity,
    along = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) (best = d), (along = (lengths[i - 1] + t * Math.sqrt(L2)) / total);
  }
  return { distance: best, along };
}

/**
 * Cuts each of `cuts` ({ points, from, to, half }: centerline, road heights at its two ends and
 * half the cut's floor width) into `grid.heights`, in place. Returns which points it lowered.
 */
export function cutThrough(grid, cuts, { bank = 1.2 } = {}) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const lowered = new Uint8Array(cols * rows);
  let top = -Infinity;
  for (const h of heights) top = Math.max(top, h);
  for (const cut of cuts) {
    const { points, from, to, half } = cut;
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    const total = lengths[lengths.length - 1] || 1;
    const reach = half + (top - Math.min(from, to)) / bank;
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z);
    const c0 = Math.max(0, Math.floor((Math.min(...xs) - reach - minX) / cell)),
      c1 = Math.min(cols - 1, Math.ceil((Math.max(...xs) + reach - minX) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(...zs) - reach - minZ) / cell)),
      r1 = Math.min(rows - 1, Math.ceil((Math.max(...zs) + reach - minZ) / cell));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const k = r * cols + c;
        const { distance, along } = nearest(points, lengths, total, minX + c * cell, minZ + r * cell);
        const ceiling = from + (to - from) * along + Math.max(0, distance - half) * bank;
        if (heights[k] > ceiling) {
          heights[k] = ceiling;
          lowered[k] = 1;
        }
      }
  }
  return { lowered };
}
