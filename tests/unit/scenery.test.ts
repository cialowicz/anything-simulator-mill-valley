import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MeshData } from '../../src/world/lowpoly';
import { Kind, parseMap, type Building, type MapJson } from '../../src/world/map';
import { addBuilding } from '../../src/world/building-mesh';
import { addJunction, addRoad, lift } from '../../src/world/road-mesh';
import { terrainChunk } from '../../src/world/terrain-mesh';
import { triangulate, signedArea } from '../../src/world/triangulate';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readFileSync('public/data/mill-valley.bin');
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

function normalsY(mesh: MeshData) {
  const out: number[] = [];
  for (let i = 1; i < mesh.normals.length; i += 9) out.push(mesh.normals[i]);
  return out;
}

describe('triangulation', () => {
  it('covers concave polygons with triangles of the same winding', () => {
    const L = [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 1 },
      { x: 1, z: 1 },
      { x: 1, z: 2 },
      { x: 0, z: 2 },
    ];
    for (const ring of [L, L.slice().reverse()]) {
      const tris = triangulate(ring);
      expect(tris).toHaveLength(4);
      const total = tris.reduce((s, [a, b, c]) => s + signedArea([ring[a], ring[b], ring[c]]), 0);
      expect(total).toBeCloseTo(signedArea(ring));
      for (const [a, b, c] of tris) expect(Math.sign(signedArea([ring[a], ring[b], ring[c]]))).toBe(Math.sign(signedArea(ring)));
    }
  });
});

describe('buildings', () => {
  const box = (ring: { x: number; z: number }[], type = 'house'): Building => ({
    ring,
    type,
    height: 6,
    base: 0,
    top: 6,
    minX: 0,
    maxX: 10,
    minZ: 0,
    maxZ: 8,
  });
  const rect = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 8 },
    { x: 0, z: 8 },
  ];

  it.each([
    ['clockwise', rect],
    ['counter-clockwise', rect.slice().reverse()],
  ])('faces walls outward and roofs upward for %s footprints', (_, ring) => {
    for (const type of ['house', 'commercial']) {
      const mesh = new MeshData();
      addBuilding(mesh, box(ring, type), 3);
      const p = mesh.positions,
        n = mesh.normals;
      for (let i = 0; i < p.length; i += 9) {
        const cx = (p[i] + p[i + 3] + p[i + 6]) / 3,
          cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3,
          cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
        if (cy > 6.001 || Math.abs(n[i + 1]) > 0.5) expect(n[i + 1]).toBeGreaterThan(0);
        else expect((cx - 5) * n[i] + (cz - 4) * n[i + 2]).toBeGreaterThan(0);
      }
      expect(mesh.triangleCount).toBeGreaterThan(12);
    }
  });

  it('keeps real Mill Valley buildings within a sensible triangle budget', () => {
    const mesh = new MeshData();
    world.buildings.slice(0, 2000).forEach((b, i) => addBuilding(mesh, b, i));
    expect(mesh.triangleCount / 2000).toBeLessThan(45);
  });
});

describe('roads and terrain', () => {
  it('drapes roads just above the ground with upward faces', () => {
    const edge = world.edges.find((e) => e.name === 'Throckmorton Avenue' && !e.deck)!;
    const mesh = new MeshData();
    addRoad(mesh, world, edge);
    expect(normalsY(mesh).every((y) => y > 0.6)).toBe(true);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const ground = world.terrain.heightAt(mesh.positions[i], mesh.positions[i + 2]);
      expect(mesh.positions[i + 1] - ground).toBeGreaterThan(lift[edge.kind] - 0.05);
      expect(mesh.positions[i + 1] - ground).toBeLessThan(0.4);
    }
  });

  it('never lets the hillside poke through a road, even on steep slopes', () => {
    // Every road triangle lies within one terrain triangle at the road's height above it, so
    // the surface everywhere inside it (sampled at its centroid and edge midpoints) is
    // exactly the terrain plus the road's lift.
    const hilly = world.edges
      .filter((e) => !e.deck && e.kind <= Kind.Residential)
      .map((e) => {
        const p = e.points[e.points.length >> 1];
        const n = world.terrain.normalAt(p.x, p.z);
        return { e, steep: 1 - n.y };
      })
      .sort((a, b) => b.steep - a.steep)
      .slice(0, 25);
    let checked = 0;
    for (const { e } of hilly) {
      const mesh = new MeshData();
      addRoad(mesh, world, e);
      const p = mesh.positions;
      for (let t = 0; t < p.length; t += 9) {
        const v = [0, 1, 2].map((k) => [p[t + k * 3], p[t + k * 3 + 1], p[t + k * 3 + 2]]);
        const samples = [
          [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3],
          ...[0, 1, 2].map((k) => {
            const a = v[k],
              b = v[(k + 1) % 3];
            return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          }),
        ];
        for (const [x, y, z] of samples) {
          expect(y - world.terrain.heightAt(x, z)).toBeGreaterThan(lift[e.kind] - 0.012);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('draws junction patches facing up, on the ground', () => {
    const counts = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) counts.set(n, (counts.get(n) ?? 0) + 1);
    const node = [...counts].find(([n, c]) => c >= 3 && Math.hypot(world.nodes[n].x, world.nodes[n].z) < 300)![0];
    const mesh = new MeshData();
    addJunction(mesh, world, world.nodes[node], world.edges.filter((e) => e.a === node || e.b === node));
    expect(mesh.triangleCount).toBeGreaterThan(0);
    expect(normalsY(mesh).every((y) => y > 0.6)).toBe(true);
  });

  it('builds terrain chunks whose triangles match the physics ground exactly', () => {
    const g = terrainChunk(world.terrain, 4, 5, 1);
    const p = g.positions;
    for (let k = 0; k < 2000; k += 7) {
      const [a, b, c] = [g.indices[k * 3], g.indices[k * 3 + 1], g.indices[k * 3 + 2]];
      // Centroid of each triangle lies on the physics surface.
      const x = (p[a * 3] + p[b * 3] + p[c * 3]) / 3,
        y = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3,
        z = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      expect(world.terrain.heightAt(x, z)).toBeCloseTo(y, 3);
      // Counter-clockwise from above: the winding normal points up.
      const ux = p[b * 3] - p[a * 3],
        uz = p[b * 3 + 2] - p[a * 3 + 2],
        vx = p[c * 3] - p[a * 3],
        vz = p[c * 3 + 2] - p[a * 3 + 2];
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });
});
