import { expect, it } from 'vitest';
import { closeScale, closeEnough, CloseGroup, KeptModels } from '../../src/engine/close-models';
import { carModel, closeRoadWheel, planeModel, vehicleModel } from '../../src/world/models/vehicles';
import { bladeSweep } from '../../src/world/models/blade-sweep';
import { specs } from '../../src/gameplay/vehicles';
import { budget } from '../fixtures/vehicles/project';
import { expectWellFormed } from './well-formed';

it('picks close meshes by apparent size and keeps a wider exit band', () => {
  const scale = closeScale(60);
  expect(closeEnough(scale, 12, 2, false)).toBe(true);
  expect(closeEnough(scale, 18, 2, false)).toBe(false);
  expect(closeEnough(scale, 18, 2, true)).toBe(true);
  expect(closeEnough(scale, 24, 2, true)).toBe(false);
  // Zoomed in, from farther off, but not without end.
  expect(closeEnough(closeScale(30), 18, 2, false)).toBe(true);
  expect(closeScale(1)).toBe(2);
});

it('reserves close detail for the most prominent actors and clears stale choices', () => {
  const group = new CloseGroup<number>(2);
  group.begin(1);
  group.offer(1, 9, 2);
  group.offer(2, 6, 2);
  group.offer(3, 12, 4);
  expect([1, 2, 3].map(id => group.has(id))).toEqual([false, true, true]);
  group.begin(1);
  group.offer(3, 36, 4);
  expect(group.has(3)).toBe(true);
  expect(group.has(2)).toBe(false);
  group.begin(0);
  group.offer(3, 0, 4);
  expect(group.has(3)).toBe(false);
});

it('keeps the detailed models in use and the last few that were, and lets the rest go', () => {
  const gone: string[] = [];
  let held = '';
  const kept = new KeptModels(2, (key) => key !== held && !!gone.push(key));
  // Two of a: one leaving it doesn't let it go, however many follow.
  for (const key of ['a', 'a', 'b', 'c', 'd']) kept.use(key);
  for (const key of ['a', 'b', 'c']) kept.leave(key);
  expect(gone).toEqual([]);
  // Back to b and away again: now c was left longest ago.
  kept.use('b');
  kept.leave('b');
  kept.leave('d');
  expect(gone).toEqual(['c']);
  // One that can't go yet stays, and is tried again next time.
  held = 'b';
  kept.leave('a');
  expect(gone).toEqual(['c', 'd']);
  held = '';
  kept.use('e');
  kept.leave('e');
  expect(gone).toEqual(['c', 'd', 'b']);
  // Let go, it starts afresh.
  kept.use('c');
  kept.leave('c');
  expect(gone).toEqual(['c', 'd', 'b', 'a']);
});

it('keeps sharp and blurred Rich spinners on the same shaft', () => {
  const base = vehicleModel(specs.plane), rich = planeModel(specs.plane, undefined, true);
  expect(rich.propeller!.hub).toEqual(base.propeller!.hub);
  expect(budget(rich).passes).toBe(budget(base).passes);
  expect(budget(rich).total).toBeGreaterThan(budget(base).total);
  expect(rich.body.triangleCount).toBeLessThan(14_000);
  expectWellFormed(rich.body);
  const sweep = rich.propeller!.sweep;
  const blur = bladeSweep(rich.propeller!.mesh, sweep);
  expectWellFormed(blur);
  expect(blur.bounds().min[2]).toBeCloseTo(rich.propeller!.mesh.bounds().min[2]);
});

it('rounds the player road wheels without changing tire clearance or contact', () => {
  for (const spec of [specs.sedan, specs.pickup]) {
    const wheel = carModel(spec).wheel;
    const rich = closeRoadWheel(spec);
    expectWellFormed(rich);
    expect(rich.triangleCount).toBeGreaterThan(wheel.triangleCount);
    expect(rich.triangleCount).toBeLessThan(wheel.triangleCount + 180);
    expect(rich.bounds()).toEqual(wheel.bounds());
  }
});

import { closePersonModel, heroLook, personModel, randomLook } from '../../src/world/models/people';
import { bindPerson } from '../../src/gameplay/skinning';

it('fits richer faces, hair and clothes to the same rest pose and eye bones', () => {
  for (const look of [heroLook, randomLook(() => 0.46, true), randomLook(() => 0.79)]) {
    const plain = personModel(look), rich = closePersonModel(look);
    const base = bindPerson(plain, true), next = bindPerson(rich, true);
    expect(next.mesh.triangleCount).toBeGreaterThan(base.mesh.triangleCount);
    expect(next.mesh.triangleCount).toBeLessThan(base.mesh.triangleCount + 1100);
    expectWellFormed(next.mesh);
    expect(next.joints.length).toBe(next.mesh.vertexCount * 4);
    expect(Math.max(...next.joints)).toBe(Math.max(...base.joints));
    expect(rich.eyes?.brows).toHaveLength(2);
    expect(rich.eyes?.spans).toHaveLength(2);
    expect(next.mesh.bounds().min[1]).toBeCloseTo(base.mesh.bounds().min[1]);
    expect(Object.values(rich.parts).map(p => p.pivot)).toEqual(Object.values(plain.parts).map(p => p.pivot));
  }
});
