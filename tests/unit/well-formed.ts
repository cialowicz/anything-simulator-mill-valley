// The check every model's meshes pass (tests/unit/models.test.ts, dino-models.test.ts): arrays
// line up, numbers are finite, and every stored normal agrees with its triangle's winding, so
// no face is drawn inside out.
import { expect } from 'vitest';
import type { MeshData } from '../../src/world/lowpoly';

/** Triangles whose stored normal points against their winding (ignoring hairline ones). */
export function invertedFaces(mesh: MeshData) {
  const p = mesh.positions,
    n = mesh.normals;
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const ab = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const ac = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const wind = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const area = Math.hypot(wind[0], wind[1], wind[2]);
    // Quads split from slightly non-planar faces can leave hairline triangles; ignore those.
    if (area > 1e-6 && wind[0] * n[i] + wind[1] * n[i + 1] + wind[2] * n[i + 2] <= 0) out.push(i / 9);
  }
  return out;
}

/** Arrays line up, numbers are finite, and every stored normal agrees with its triangle's winding. */
export function expectWellFormed(mesh: MeshData, what?: string) {
  expect(mesh.vertexCount, what).toBeGreaterThan(0);
  expect(mesh.vertexCount % 3, what).toBe(0);
  expect(mesh.normals.length, what).toBe(mesh.positions.length);
  expect(mesh.colors.length, what).toBe(mesh.vertexCount * 4);
  let bad = 0;
  for (let k = 0; k < mesh.positions.length; k++) if (!Number.isFinite(mesh.positions[k]) || !Number.isFinite(mesh.normals[k])) bad++;
  expect(bad, what).toBe(0);
  expect(invertedFaces(mesh), what).toEqual([]);
}
