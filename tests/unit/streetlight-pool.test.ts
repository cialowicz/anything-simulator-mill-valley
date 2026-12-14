import { expect, it } from 'vitest';
import { lightPool, streetlightPool } from '../../src/world/building-mesh';
import { MeshData } from '../../src/world/lowpoly';
import { streetlightSurface } from '../../src/world/street';
import { paintLayers } from '../../src/world/road-mesh';

it('samples each point in the 12-sector streetlight once, shares its height and clears lane markings', () => {
  const mesh = new MeshData();
  let calls = 0;
  const ground = (x: number, z: number) => x * 0.1 + z * 0.2;
  lightPool(mesh, 1, 0, 2, streetlightPool, 0x6e5e44, (x, z) => {
    calls++;
    return ground(x, z);
  }, 'street');
  expect(calls).toBe(1 + 7 * 12);
  expect(mesh.triangleCount).toBe(156);
  for (let i = 0; i < mesh.vertexCount; i++) {
    const [x, y, z] = mesh.positions.slice(i * 3, i * 3 + 3);
    expect(y).toBeCloseTo(ground(x, z) + 0.12);
    expect(255 - mesh.colors[i * 4 + 3]).toBeGreaterThan(Math.max(...paintLayers));
  }
});

it('keeps a warm shoulder on the road after sRGB decoding while fading to zero at the rim', () => {
  const mesh = new MeshData();
  lightPool(mesh, 0, 0, 0, streetlightPool, 0x6e5e44, () => 0, 'street');
  const brightness = (share: number) => {
    for (let i = 0; i < mesh.vertexCount; i++) {
      const r = Math.hypot(mesh.positions[3 * i], mesh.positions[3 * i + 2]);
      if (Math.abs(r - share * streetlightPool) < 0.001) return (mesh.colors[i * 4] / 0x6e) ** 2.2;
    }
    throw Error('Missing ring');
  };
  expect(brightness(0)).toBe(1);
  expect(brightness(0.22)).toBeGreaterThan(0.4);
  expect(brightness(0.22)).toBeLessThan(0.5);
  expect(brightness(0.52)).toBeCloseTo(0.11, 2);
  expect(brightness(1)).toBe(0);
});

it('keeps street light continuous across a road edge and above a raised deck', () => {
  const shoulder = streetlightSurface(10, 10);
  const lane = streetlightSurface(10, 10.15);
  expect(lane).toBeCloseTo(shoulder);
  expect(shoulder).toBeGreaterThanOrEqual(10.15);
  expect(shoulder).toBeLessThanOrEqual(10.16);
  expect(streetlightSurface(10, 15)).toBe(15);
});

it('clears a shallow 10 cm terrain crest across a light pool facet', () => {
  const mesh = new MeshData();
  lightPool(mesh, 0, 0, 0, streetlightPool, 0xffffff, () => 10.16, 'street');
  // Ground plus a 10 cm crest, a 14 cm street and 2 cm of paint.
  expect(mesh.positions[1]).toBeGreaterThan(10.26);
  expect(mesh.positions[1]).toBeLessThanOrEqual(10.28);
});
