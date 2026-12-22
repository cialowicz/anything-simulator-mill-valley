// The rooms behind the shops' display glass (specs/35-graphics.md#shop-windows).
import { expect, it } from 'vitest';
import { darkWindowMaterial, lowPolyMaterial, windowMaterial } from '../../src/engine/meshes';
import { shopRoomPS } from '../../src/engine/shop-windows';
import { addDetailedBuilding } from '../../src/world/building-mesh';
import { displayOffset, displayPane, LitWindows } from '../../src/world/lit-windows';
import { decalLayer, MeshData } from '../../src/world/lowpoly';
import type { Building } from '../../src/world/map';

const shop = {
  ring: [{ x: 0, z: 0 }, { x: 14, z: 0 }, { x: 14, z: 10 }, { x: 0, z: 10 }],
  type: 'commercial', height: 5, base: 0, top: 5, minX: 0, minZ: 0, maxX: 14, maxZ: 10,
} as Building;

it('marks the top and bottom of each display pane, for the room behind it to line up with the floor', () => {
  const lit = new LitWindows();
  addDetailedBuilding(new MeshData(), shop, 5, { rich: true, lit, front: { x: 7, z: -20 } });
  const { mesh } = lit.sorted();
  const layer = decalLayer(displayOffset);
  const heights = new Map<number, Set<number>>();
  for (let v = 0; v < mesh.vertexCount; v++) {
    const at = 255 - mesh.colors[v * 4 + 3];
    if (!heights.has(at)) heights.set(at, new Set());
    heights.get(at)!.add(Math.round(mesh.positions[v * 3 + 1] * 100) / 100);
  }
  expect([...heights.get(layer)!]).toHaveLength(1);
  expect([...heights.get(layer + 1)!]).toHaveLength(1);
  expect([...heights.get(layer + 1)!][0] - [...heights.get(layer)!][0]).toBeCloseTo(displayPane.high - displayPane.low, 2);
});

it('draws the rooms with lit and dark glass alike, by their own switch, and leaves the shared material be', () => {
  for (const m of [windowMaterial(), darkWindowMaterial()]) expect(m.getShaderChunks('glsl').get('emissivePS')).toBe(shopRoomPS);
  expect(lowPolyMaterial().getShaderChunks('glsl').get('emissivePS')).not.toBe(shopRoomPS);
  expect(shopRoomPS).toContain('uDetail.w > 0.5 && vShop.x > 0.5');
  expect(shopRoomPS).not.toContain('sampler');
  expect(shopRoomPS).toMatch(/^[\x00-\x7f]*$/);
});

it('leaves the awning canvas plain: it slopes like a roof, but has no shingles', () => {
  const mesh = new MeshData();
  addDetailedBuilding(mesh, shop, 5, { rich: true, front: { x: 7, z: -20 } });
  let canvas = 0;
  for (let v = 0; v < mesh.vertexCount; v++) {
    const [y, up, layer] = [mesh.positions[v * 3 + 1], mesh.normals[v * 3 + 1], 255 - mesh.colors[v * 4 + 3]];
    // Where the canvas meets the wall: the stays under it are thinner and lower.
    if (Math.abs(y - 2.95) > 0.01 || up < 0.35 || up > 0.98) continue;
    canvas++;
    expect(layer).toBeGreaterThan(0);
  }
  expect(canvas).toBeGreaterThan(0);
});
