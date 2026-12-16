import { expect, it } from 'vitest';
import { WorldRenderer } from '../../src/engine/world-render';
import { StandardMaterial } from 'playcanvas';
import { skyDome } from '../../src/world/cloud-mesh';

it('closes the last sky ring at one shared zenith without degenerate triangles', () => {
  const mesh = skyDome(9000, 18);
  const p = mesh.positions;
  let caps = 0;
  for (let i = 0; i < p.length; i += 9) {
    const apex = [i, i + 3, i + 6].filter(j => p[j] === 0 && p[j + 1] === 9000 && p[j + 2] === 0);
    if (apex.length) {
      expect(apex).toHaveLength(1);
      expect(mesh.normals[i + 1]).toBeGreaterThan(0.95);
      caps++;
    }
  }
  expect(caps).toBe(18);
  expect(mesh.triangleCount).toBeLessThanOrEqual(324);
});

it('gives the cloud bank the same linear overcast color and blend as its backdrop, including when clearing', () => {
  const skyMaterial = new StandardMaterial(), cloudMaterial = new StandardMaterial();
  const scene = Object.assign(Object.create(WorldRenderer.prototype) as object, { skyMaterial, cloudMaterial });
  let previous: number[] | undefined;
  for (const share of [1, 0.55, 0]) {
    WorldRenderer.prototype.setSkyDeck.call(scene as unknown as WorldRenderer, [0.7, 0.6, 0.5], share);
    const deck = (skyMaterial.getParameter('uSkyDeck') as { data: number[] }).data;
    if (previous) expect(deck).toBe(previous);
    previous = deck;
    expect(deck[3]).toBe(share);
    expect(deck[0]).toBeCloseTo(0.7 ** 2.2);
    expect((cloudMaterial.getParameter('uSkyDeck') as { data: number[] }).data).toEqual(deck);
  }
});
