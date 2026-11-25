// Drapes flat polygons exactly onto the terrain: each polygon is cut along the terrain's
// triangle edges so every piece lies in one terrain triangle, a fixed height above it.
// Roads, paint and creeks drawn this way can never have the hillside poke through them.
import { MeshData, mix, type Color, type Vec3 } from './lowpoly';
import type { Terrain } from './map';

/** A polygon corner on the ground plane, with a 0–1 shade used to blend two colors. */
export interface DrapePoint {
  x: number;
  z: number;
  t: number;
}

type Clip = (p: DrapePoint) => number;

/** Keeps the part of `poly` where `side(p) >= 0` (Sutherland–Hodgman against one line). */
function clipBy(poly: DrapePoint[], side: Clip) {
  const out: DrapePoint[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const da = side(a),
      db = side(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const k = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, t: a.t + (b.t - a.t) * k });
    }
  }
  return out;
}

/**
 * Adds a convex polygon (counter-clockwise seen from above) draped `raise` meters above the
 * terrain, colored from `low` (t = 0) to `high` (t = 1), and with depth layers (see
 * `MeshData.polygon`) blended the same way from `layers[0]` to `layers[1]`.
 */
export function drapePolygon(
  mesh: MeshData,
  terrain: Terrain,
  raise: number,
  poly: DrapePoint[],
  low: Color,
  high: Color,
  layers: readonly [number, number] = [0, 0],
) {
  const s = terrain.cell;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const p of poly) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const c0 = Math.max(0, Math.floor((x0 - terrain.minX) / s)),
    c1 = Math.min(terrain.cols - 2, Math.floor((x1 - terrain.minX) / s));
  const r0 = Math.max(0, Math.floor((z0 - terrain.minZ) / s)),
    r1 = Math.min(terrain.rows - 2, Math.floor((z1 - terrain.minZ) / s));
  const emit = (piece: DrapePoint[]) => {
    if (piece.length < 3) return;
    const pts: Vec3[] = piece.map((p) => [p.x, terrain.heightAt(p.x, p.z) + raise, p.z]);
    // Skip slivers with no area.
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      area += a[0] * b[2] - b[0] * a[2];
    }
    if (Math.abs(area) < 1e-6) return;
    const t = piece.map((p) => Math.max(0, Math.min(1, p.t)));
    mesh.polygon(
      pts,
      t.map((k) => mix(low, high, k)),
      t.map((k) => layers[0] + (layers[1] - layers[0]) * k),
    );
  };
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const ax = terrain.minX + c * s,
        az = terrain.minZ + r * s;
      // The cell, then its two triangles either side of the north-west to south-east diagonal.
      let cell = clipBy(poly, (p) => p.x - ax);
      cell = clipBy(cell, (p) => ax + s - p.x);
      cell = clipBy(cell, (p) => p.z - az);
      cell = clipBy(cell, (p) => az + s - p.z);
      if (cell.length < 3) continue;
      // fx >= fz is the north-east triangle; fx <= fz the south-west one.
      emit(clipBy(cell, (p) => p.x - ax - (p.z - az)));
      emit(clipBy(cell, (p) => p.z - az - (p.x - ax)));
    }
}
