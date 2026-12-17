// Real descents for the dynamics lab: the steepest stretches of the map's trails and fire roads
// (specs/67-dynamics-lab.md#real-trails).

export interface TrailEdge {
  index: number;
  kind: number;
  points: { x: number; z: number }[];
  lengths: number[];
  length: number;
}

export interface Descent {
  edge: number;
  kind: number;
  /** Downhill, a point every 2 m. */
  points: [number, number][];
  /** Mean grade over it: drop over horizontal length. */
  grade: number;
  /** Total heading change over it, degrees. */
  turning: number;
}

/** The point `s` metres along an edge. */
function along(e: TrailEdge, s: number): [number, number] {
  let i = 1;
  while (i < e.lengths.length - 1 && e.lengths[i] < s) i++;
  const s0 = e.lengths[i - 1],
    s1 = e.lengths[i];
  const f = Math.min(1, Math.max(0, (s - s0) / (s1 - s0 || 1)));
  const a = e.points[i - 1],
    b = e.points[i];
  return [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f];
}

/**
 * The steepest `length`-metre stretch of each edge of the given kinds, downhill, the `count`
 * steepest of them (one per edge), no steeper than `most` and bending no more than `turning` degrees.
 */
export function steepestDescents(
  edges: TrailEdge[],
  height: (x: number, z: number) => number,
  options: { kinds: number[]; length: number; count: number; most?: number; turning?: number; near?: { x: number; z: number; within: number } },
): Descent[] {
  const found: Descent[] = [];
  for (const e of edges) {
    if (!options.kinds.includes(e.kind) || e.length < options.length) continue;
    if (options.near) {
      const p = e.points[0];
      if (Math.hypot(p.x - options.near.x, p.z - options.near.z) > options.near.within) continue;
    }
    let best: Descent | null = null;
    for (let s = 0; s + options.length <= e.length; s += 10) {
      const pts: [number, number][] = [];
      for (let d = 0; d <= options.length; d += 2) pts.push(along(e, s + d));
      const h0 = height(...pts[0]),
        h1 = height(...pts[pts.length - 1]);
      const grade = Math.abs(h1 - h0) / options.length;
      if (grade > (options.most ?? 0.45)) continue;
      if (!best || grade > best.grade) {
        if (h1 > h0) pts.reverse();
        let turning = 0;
        for (let i = 2; i < pts.length; i++) {
          const a = Math.atan2(pts[i - 1][0] - pts[i - 2][0], pts[i - 1][1] - pts[i - 2][1]);
          const b = Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          turning += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
        }
        // Hairpin after hairpin is more than the lab's driver can follow.
        if (options.turning !== undefined && (turning * 180) / Math.PI > options.turning) continue;
        best = { edge: e.index, kind: e.kind, points: pts, grade, turning: (turning * 180) / Math.PI };
      }
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => b.grade - a.grade).slice(0, options.count);
}
