// Curbs along built-up streets (specs/07-low-poly-look.md#curbs), on the real map.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addCurbs, curbRules, curbRuns } from '../../src/world/curbs';
import { MeshData } from '../../src/world/lowpoly';
import { Kind, parseMap, roadLift, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const downtown = world.edges.filter((e) => e.name === 'Miller Avenue' && Math.hypot(e.points[0].x, e.points[0].z) < 700);
const total = (edges: typeof world.edges) => edges.reduce((sum, e) => sum + curbRuns(world, e).reduce((s, r) => s + r.to - r.from, 0), 0);

it('edges the streets downtown, and no trail, fire road, highway, bridge or country road', () => {
  expect(total(downtown)).toBeGreaterThan(0.8 * downtown.reduce((s, e) => s + e.length, 0));
  expect(total(world.edges.filter((e) => e.kind === Kind.Motorway || e.kind > Kind.Residential || e.unpaved || !!e.deck))).toBe(0);
  const panoramic = world.edges.filter((e) => e.name === 'Panoramic Highway' && !e.deck);
  expect(total(panoramic)).toBeLessThan(0.5 * panoramic.reduce((s, e) => s + e.length, 0));
});

it('leaves other roads, drives and crossings open', () => {
  for (const e of world.edges.filter((e) => Math.hypot(e.points[0].x, e.points[0].z) < 700))
    for (const run of curbRuns(world, e)) {
      expect(run.to - run.from).toBeGreaterThanOrEqual(curbRules.least);
      for (let d = run.from; d <= run.to; d += curbRules.step) {
        const p = world.along(e, d),
          off = (e.width / 2 + 0.05) * run.side;
        const other = world.roadAt(p.x - p.dz * off, p.z + p.dx * off);
        if (other) expect([Kind.Path, Kind.Footway]).toContain(other.kind);
      }
    }
});

it('stands a little over the road, faces the road and the sky, and slopes away at its ends', () => {
  const e = downtown.find((e) => curbRuns(world, e).length > 1)!;
  const run = curbRuns(world, e)[0];
  const mesh = new MeshData();
  addCurbs(mesh, world, e);
  expect(mesh.vertexCount).toBeGreaterThan(0);
  let up = 0;
  for (let v = 0; v < mesh.vertexCount; v++) {
    const [x, y, z] = mesh.positions.slice(v * 3, v * 3 + 3);
    const over = y - world.terrain.heightAt(x, z) - roadLift[e.kind];
    expect(over).toBeLessThan(curbRules.height + 0.12);
    expect(mesh.normals[v * 3 + 1]).toBeGreaterThan(-0.3);
    if (mesh.normals[v * 3 + 1] > 0.9) up++;
    // Concrete on a road line's layer, the bank on a road's.
    expect([255 - 14, 255 - 4]).toContain(mesh.colors[v * 4 + 3]);
  }
  expect(up).toBeGreaterThan(mesh.vertexCount / 5);
  // Laid in two pieces, it's the same curb.
  const halves = new MeshData();
  const mid = (run.from + run.to) / 2;
  addCurbs(halves, world, e, { from: 0, to: mid });
  addCurbs(halves, world, e, { from: mid, to: e.length });
  const ys = (m: MeshData) => Math.max(...m.positions.filter((_, i) => i % 3 === 1));
  expect(ys(halves)).toBeCloseTo(ys(mesh), 1);
});
