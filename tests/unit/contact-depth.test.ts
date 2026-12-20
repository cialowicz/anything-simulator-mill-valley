import { BoundingBox, GraphNode, type Material, type MeshInstance, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { limitContactDepth, markContactSurface } from '../../src/engine/contact-depth';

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

it('draws the marked see-through surfaces into the depth pass, after the solid ones, and only then', () => {
  const camera = new GraphNode();
  const solid = draw(0, -10);
  const surface = (marked: boolean, depthWrite = true) => {
    const material = { depthWrite } as Material;
    if (marked) markContactSurface(material);
    // A big flat sheet far off: the bay out to the horizon.
    return { ...draw(0, -5000, 6000), material } as MeshInstance;
  };
  const water = surface(true),
    glass = surface(false),
    puff = surface(true, false);
  const opaque = [solid],
    transparent = [glass, water, puff];
  const visible = { opaque, transparent };
  const seen: MeshInstance[][] = [];
  const pass = { execute() {
    seen.push([...visible.opaque]);
    expect(visible.transparent).toBe(transparent);
  } };
  limitContactDepth(pass, () => visible, camera, 0.65);
  pass.execute();
  expect(seen[0]).toEqual([solid, water]);
  expect(visible.opaque).toBe(opaque);
  expect(opaque).toEqual([solid]);
  expect(transparent).toEqual([glass, water, puff]);
  // Restored after an error as well.
  pass.execute = function (this: unknown) {
    throw Error('lost context');
  };
  limitContactDepth(pass, () => visible, camera, 0.65);
  expect(() => pass.execute()).toThrow('lost context');
  expect(visible.opaque).toBe(opaque);
});
