import type { Point } from './map';

const area2 = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

/** Twice the signed area in x/z: positive when the ring winds from +x toward +z. */
export function signedArea(ring: Point[]) {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += ring[j].x * ring[i].z - ring[i].x * ring[j].z;
  return s;
}

/**
 * Ear-clipping triangulation of a simple polygon. Returns index triples into `ring`, each
 * wound the same way as the ring itself.
 */
export function triangulate(ring: Point[]): [number, number, number][] {
  const n = ring.length;
  if (n < 3) return [];
  const sign = Math.sign(signedArea(ring)) || 1;
  const left = Array.from({ length: n }, (_, i) => i);
  const out: [number, number, number][] = [];
  let guard = 0;
  while (left.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let i = 0; i < left.length; i++) {
      const ia = left[(i - 1 + left.length) % left.length],
        ib = left[i],
        ic = left[(i + 1) % left.length];
      const a = ring[ia],
        b = ring[ib],
        c = ring[ic];
      if (area2(a, b, c) * sign <= 1e-9) continue;
      let blocked = false;
      for (const k of left) {
        if (k === ia || k === ib || k === ic) continue;
        const p = ring[k];
        if (area2(a, b, p) * sign >= 0 && area2(b, c, p) * sign >= 0 && area2(c, a, p) * sign >= 0) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      out.push([ia, ib, ic]);
      left.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  else
    // Degenerate leftovers: fan them so the shape is still closed.
    for (let i = 1; i + 1 < left.length; i++) out.push([left[0], left[i], left[i + 1]]);
  return out;
}
