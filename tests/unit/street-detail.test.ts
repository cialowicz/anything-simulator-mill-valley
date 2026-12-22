import { expect, it } from 'vitest';
import { addDetailedBuilding } from '../../src/world/building-mesh';
import { MeshData } from '../../src/world/lowpoly';
import { LitWindows } from '../../src/world/lit-windows';
import { cloudProfile } from '../../src/gameplay/cloud-shadows';

function facade(width: number, seed: number, type = 'commercial', rich = false) {
  const mesh = new MeshData(), lit = new LitWindows();
  const ring = [{ x: 0, z: 0 }, { x: width, z: 0 }, { x: width, z: 8 }, { x: 0, z: 8 }];
  addDetailedBuilding(mesh, { ring, type, height: 6, top: 6, base: 0, minX: 0, maxX: width, minZ: 0, maxZ: 8 },
    seed, { front: { x: width / 2, z: -15 }, lit, rich });
  return { mesh, lit };
}

it.each([4, 6, 10, 17, 38])('balances the illuminated shop bays around the entrance for a %i m frontage', width => {
  const { lit } = facade(width, 2);
  const p = lit.mesh.positions, xs: number[] = [];
  for (let i = 0; i < p.length; i += 3)
    if (Math.abs(p[i + 2] + 0.05) < 0.001 && p[i + 1] < 3) xs.push(p[i]);
  expect(xs.length).toBeGreaterThanOrEqual(12);
  for (const x of xs) {
    expect(Math.abs(x - width / 2)).toBeGreaterThanOrEqual(0.75);
    expect(xs.some(other => Math.abs(x + other - width) < 0.001)).toBe(true);
  }
});

it('breaks up the valance with seeded canvas stripes on some shops, keeping solid awnings too', () => {
  const patterns = new Set<number>();
  for (let seed = 0; seed < 20; seed++) {
    const { mesh } = facade(10, seed);
    const colors = new Set<string>();
    for (let i = 0; i < mesh.vertexCount; i++) {
      const p = mesh.positions;
      if (p[i * 3 + 2] < -1.2 && Math.abs(p[i * 3 + 1] - 2.1) < 0.001)
        colors.add(mesh.colors.slice(i * 4, i * 4 + 3).join());
    }
    patterns.add(colors.size);
  }
  expect(patterns.has(1)).toBe(true);
  expect(Math.max(...patterns)).toBeGreaterThan(1);
});

it('gives the front door two inset panels without adding another draw', () => {
  const { mesh } = facade(10, 7, 'house');
  const panels = mesh.positions.filter((z, i) => i % 3 === 2 && Math.abs(z + 0.065) < 0.001 && Math.abs(mesh.positions[i - 2] - 5) < 0.5);
  expect(panels.length).toBe(12);
});

it('varies fair weather crowns deterministically and leaves the deck flatter than the fair sky', () => {
  const fair = Array.from({ length: 20 }, (_, i) => cloudProfile(i, false));
  expect(new Set(fair.map(f => f.rise)).size).toBeGreaterThan(10);
  expect(fair[0]).toEqual(cloudProfile(0, false));
  for (const [i, shape] of fair.entries()) {
    expect(shape.rise).toBeGreaterThan(cloudProfile(i, true).rise);
    expect(shape.rise).toBeLessThan(0.45);
    expect(Math.abs(shape.offset)).toBeLessThan(0.25);
  }
});

it('sets a downhill shop entrance at the sidewalk and carries the step into its foundation', () => {
  const mesh = new MeshData();
  const ring = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }];
  addDetailedBuilding(mesh, { ring, type: 'commercial', height: 7, top: 9, base: -0.3, minX: 0, maxX: 10, minZ: 0, maxZ: 8 },
    2, { front: { x: 5, z: -12 }, terrain: { heightAt: (_x, z) => z > 0 ? 2 : 0.1 } });
  const ys = mesh.positions.filter((_, i, p) => i % 3 === 1 && Math.abs(p[i + 1] + 0.5) < 0.001);
  expect(Math.max(...ys)).toBeCloseTo(0.25);
  expect(Math.min(...ys)).toBeLessThan(0);
});

it.each(['house', 'commercial'])('closes the sides of the %s entrance canopy and grounds both ends', type => {
  const { mesh } = facade(10, 7, type);
  const p = mesh.positions;
  for (const side of [-1, 1]) {
    const x = 5 + side * (type === 'house' ? 1 : 4.7);
    const reach = type === 'house' ? 1.2 : 1.3;
    const triangles = [];
    for (let i = 0; i < p.length; i += 9) {
      const v = [i, i + 3, i + 6];
      if (v.every(n => Math.abs(p[n] - x) < 1e-4 && p[n + 1] > 2 && p[n + 1] < 3) &&
          v.some(n => Math.abs(p[n + 2] + reach) < 0.001) && v.some(n => Math.abs(p[n + 2]) < 0.001))
        triangles.push(i);
    }
    expect(triangles).toHaveLength(2);
  }
});

it('varies display glass along the street with a darker edge on each bay and keeps its closing hour', () => {
  const { lit } = facade(38, 2);
  const { mesh, levels, ends } = lit.sorted();
  const tones = new Set<number>();
  for (const [index, end] of ends.entries()) {
    const start = ends[index - 1] ?? 0;
    if (Math.abs(mesh.positions[start * 3 + 2] + 0.05) > 0.001 || mesh.positions[start * 3 + 1] > 3) continue;
    expect(end - start).toBe(6);
    expect(levels[index]).toBeGreaterThanOrEqual(0.55);
    expect(levels[index]).toBeLessThan(0.6);
    const bottom = new Set<number>();
    for (let i = start; i < end; i++) {
      // The upper corners are a layer nearer, which tells the shader the pane has a room behind it.
      expect(mesh.colors[i * 4 + 3]).toBe(mesh.positions[i * 3 + 1] < 1 ? 245 : 244);
      if (mesh.positions[i * 3 + 1] < 1) bottom.add(mesh.colors[i * 4]);
    }
    expect(bottom.size).toBe(2);
    tones.add(Math.max(...bottom));
  }
  expect(tones.size).toBeGreaterThan(4);
  expect(facade(38, 2).lit.mesh.colors).toEqual(lit.mesh.colors);
});

it.each(['house', 'commercial'])('returns both %s entrance jambs from the casing to the recessed door', type => {
  const { mesh } = facade(10, 7, type);
  for (const x of [4.5, 5.5]) {
    const depths = new Set<number>();
    for (let i = 0; i < mesh.vertexCount; i++) {
      const [px, y, z] = mesh.positions.slice(i * 3, i * 3 + 3);
      if (Math.abs(px - x) < 1e-6 && Math.abs(y - 2.3) < 1e-6) depths.add(-z);
    }
    expect(depths.has(0.05)).toBe(true);
    expect(Math.max(...depths)).toBeGreaterThan(0.12);
  }
});

it('gives rooms separate window tints without adding geometry or changing the light schedule', () => {
  const { lit } = facade(32, 53, 'house');
  const panes = new Set<number>();
  for (let i = 0; i < lit.mesh.vertexCount; i++) panes.add(lit.mesh.colors[4 * i]);
  // One shared lower tint, then two different pairs of upper corners.
  expect(panes.size).toBeGreaterThanOrEqual(5);
  expect(facade(32, 53, 'house').lit.mesh.colors).toEqual(lit.mesh.colors);
});

it('adds depth only to the street side, keeping the same night windows', () => {
  for (const type of ['house', 'commercial']) {
    const base = facade(10, 2, type), rich = facade(10, 2, type, true);
    const extra = rich.mesh.triangleCount - base.mesh.triangleCount;
    expect(extra).toBeGreaterThan(0);
    expect(extra).toBeLessThanOrEqual(40);
    expect(rich.lit.mesh.positions).toEqual(base.lit.mesh.positions);
    expect(rich.lit.mesh.colors).toEqual(base.lit.mesh.colors);
    expect(rich.mesh.positions.every(Number.isFinite)).toBe(true);
  }
});
