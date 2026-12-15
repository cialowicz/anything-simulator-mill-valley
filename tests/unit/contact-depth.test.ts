import { BoundingBox, GraphNode, type MeshInstance, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { limitContactDepth } from '../../src/engine/contact-depth';

function draw(x: number, z: number, extent = 1) {
  return { cull: true, aabb: new BoundingBox(new Vec3(x, 0, z), new Vec3(extent, extent, extent)) } as MeshInstance;
}

it('keeps the whole nearer box, even at a wide angle, only during contact depth', () => {
  const camera = new GraphNode();
  camera.setPosition(0, 0, 20);
  const side = draw(900, -500), crossing = draw(0, -700, 80), distant = draw(0, -800);
  const unbounded = draw(0, -2000);
  unbounded.cull = false;
  const custom = draw(0, -2000);
  custom.isVisibleFunc = () => true;
  const original = [side, distant, crossing, unbounded, custom];
  const visible = { opaque: original, transparent: [distant] };
  const snapshots: MeshInstance[][] = [];
  const pass = { execute() {
    snapshots.push([...visible.opaque]);
    expect(visible.transparent).toEqual([distant]);
  } };
  limitContactDepth(pass, () => visible, camera, 0.65);
  pass.execute();
  expect(snapshots[0]).toEqual([side, crossing, unbounded, custom]);
  expect(visible.opaque).toBe(original);
  camera.setPosition(0, 0, -500);
  pass.execute();
  expect(snapshots[1]).toEqual(original);
  camera.setLocalEulerAngles(0, -90, 0);
  pass.execute();
  expect(snapshots[2]).toEqual([distant, crossing, unbounded, custom]);
  expect(visible.opaque).toBe(original);
  expect(original).toHaveLength(5);
});

it('scales with the radius and restores the main camera list even on a render error', () => {
  const original = [draw(0, -820), draw(0, -1200)];
  const visible = { opaque: original };
  const pass = { execute() {
    expect(visible.opaque).toEqual([original[0]]);
    throw Error('lost context');
  } };
  limitContactDepth(pass, () => visible, new GraphNode(), 1);
  expect(() => pass.execute()).toThrow('lost context');
  expect(visible.opaque).toBe(original);
});
