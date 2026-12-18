import { BoundingBox, GraphNode, type Material, type MeshInstance, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { omitHazed, hazeDetail } from '../../src/engine/haze-culling';

const body = hazeDetail({} as Material);
function draw(x: number, z: number, material = body) {
  return { material, cull: true, aabb: new BoundingBox(new Vec3(x, 0, z), new Vec3(4, 2, 10)) } as MeshInstance;
}

it('only drops opted-in details beyond the haze, using the nearest depth of the whole box', () => {
  const camera = new GraphNode();
  camera.setPosition(0, 0, 20);
  const side = draw(800, -800), crossing = draw(0, -910), distant = draw(0, -911);
  const lamp = draw(0, -5000, {} as Material);
  const custom = draw(0, -3000), unbounded = draw(0, -3000);
  custom.isVisibleFunc = () => true;
  unbounded.cull = false;
  const visible = [side, distant, lamp, crossing, unbounded, custom];
  omitHazed(visible, camera, 900);
  expect(visible).toEqual([side, lamp, crossing, unbounded, custom]);
});

it('uses the current lens direction and haze end every frame', () => {
  const camera = new GraphNode();
  camera.setLocalEulerAngles(0, -90, 0);
  const pane = draw(1500, -300, hazeDetail({} as Material));
  const visible = [pane];
  omitHazed(visible, camera, 2400);
  expect(visible).toEqual([pane]);
  omitHazed(visible, camera, 900);
  expect(visible).toEqual([]);
  camera.setLocalEulerAngles(0, 0, 0);
  visible.push(pane);
  omitHazed(visible, camera, 900);
  expect(visible).toEqual([pane]);
});
