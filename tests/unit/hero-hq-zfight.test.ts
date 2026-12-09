// Hero Headquarters draws no two surfaces in one plane over each other in different paint: they
// flicker as the camera moves (the garage's ceiling and the lobby slab's underside did, and the
// lounge's floor). Triangles are grouped by plane first, so the whole model checks in seconds.
import { describe, expect, it } from 'vitest';
import { heroHQModel } from '../../src/world/hero-hq';
import { heroHQFloor } from '../../src/world/hero-hq-site';
import type { MeshData } from '../../src/world/lowpoly';

type Tri = { n: number[]; d: number; pts: number[][]; color: number[]; layer: number; from: string };

function triangles(mesh: MeshData, from: string): Tri[] {
  const p = mesh.positions,
    c = mesh.colors;
  const out: Tri[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const a = [p[i], p[i + 1], p[i + 2]],
      b = [p[i + 3], p[i + 4], p[i + 5]],
      e = [p[i + 6], p[i + 7], p[i + 8]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-6) continue;
    const unit = n.map((x) => x / len);
    const k = (i / 3) * 4;
    out.push({ n: unit, d: unit[0] * a[0] + unit[1] * a[1] + unit[2] * a[2], pts: [a, b, e], color: Array.from(c.slice(k, k + 3)), layer: c[k + 3], from });
  }
  return out;
}

function overlap(s: Tri, t: Tri, tolerance: number) {
  for (const tri of [s, t])
    for (let j = 0; j < 3; j++) {
      const q = tri.pts[j],
        r = tri.pts[(j + 1) % 3];
      const edge = [r[0] - q[0], r[1] - q[1], r[2] - q[2]];
      const axis = [s.n[1] * edge[2] - s.n[2] * edge[1], s.n[2] * edge[0] - s.n[0] * edge[2], s.n[0] * edge[1] - s.n[1] * edge[0]];
      const l = Math.hypot(axis[0], axis[1], axis[2]);
      if (l < 1e-12) continue;
      const proj = (x: Tri) => x.pts.map((q) => (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) / l);
      const ps = proj(s),
        pt = proj(t);
      if (Math.min(Math.max(...ps), Math.max(...pt)) - Math.max(Math.min(...ps), Math.min(...pt)) < tolerance) return false;
    }
  return true;
}

/** A face turned down and lying in a floor (the bottom of something standing on it): never seen. */
function resting(t: Tri) {
  if (t.n[1] > -0.99) return false;
  const c = [0, 1, 2].map((k) => (t.pts[0][k] + t.pts[1][k] + t.pts[2][k]) / 3);
  const floor = heroHQFloor(c[0], c[2], c[1] + 0.3);
  return floor !== null && c[1] >= floor.y - 0.25 && c[1] <= floor.y + 0.05;
}

/** Overlapping, facing the same way, within `gap` m of one plane, in different paint (or the same paint and layer but no matter). */
export function fights(meshes: Record<string, MeshData>, gap = 0.005, tolerance = 0.01, minArea = 0) {
  const all = Object.entries(meshes).flatMap(([name, m]) => triangles(m, name));
  const buckets = new Map<string, Tri[]>();
  const key = (t: Tri, dd: number) => `${t.n.map((x) => Math.round(x * 200)).join(',')}|${Math.round(t.d / 0.02) + dd}`;
  for (const t of all) {
    const k = key(t, 0);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(t);
  }
  const found: string[] = [];
  const seen = new Set<string>();
  for (const t of all)
    for (const dd of [0, 1]) {
      const list = buckets.get(key(t, dd)) ?? [];
      for (const s of list) {
        if (s === t || s.layer !== t.layer) continue;
        if (Math.abs(s.d - t.d) > gap || s.n[0] * t.n[0] + s.n[1] * t.n[1] + s.n[2] * t.n[2] < 0.9999) continue;
        if (Math.max(...s.color.map((x, k) => Math.abs(x - t.color[k]))) <= 16) continue;
        if (resting(t)) continue;
        if (!overlap(s, t, tolerance)) continue;
        const area = (x: Tri) => {
          const [a, b, e] = x.pts;
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
            v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
          return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        };
        const size = Math.min(area(s), area(t));
        if (size < minArea) continue;
        const where = t.pts[0].map((x) => x.toFixed(1)).join(',');
        const id = [s, t].map((x) => `${x.from}#${x.color.join('/')}`).sort().join(' vs ') + ` n ${t.n.map((x) => x.toFixed(2)).join(',')} d ${t.d.toFixed(2)}`;
        if (!seen.has(id)) {
          seen.add(id);
          found.push(`${size.toFixed(1)} m² ${id} at ${where}`);
        }
      }
    }
  return found;
}

describe('Hero Headquarters’ surfaces', () => {
  it('has no two in one plane over each other in different paint', () => {
    const { solid, glass, inside } = heroHQModel((x, z) => -0.02 * Math.hypot(x, z));
    // Triangles of 1 m² and up: smaller overlaps are details at arm's length, sorted out by depth.
    expect(fights({ solid, inside, glass }, 0.005, 0.01, 1)).toEqual([]);
  });
});
