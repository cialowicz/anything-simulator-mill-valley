import { expect, it } from 'vitest';
import { closeScale, closeEnough, CloseGroup } from '../../src/engine/close-models';
import { closeCessna } from '../../src/world/models/close-vehicle';
import { carModel, closeRoadWheel, vehicleModel } from '../../src/world/models/vehicles';
import { bladeSweep } from '../../src/world/models/blade-sweep';
import { specs } from '../../src/gameplay/vehicles';
import { budget } from '../fixtures/vehicles/project';
import { expectWellFormed } from './well-formed';

it('gates close meshes by preset and apparent size and keeps a wider exit band', () => {
  for (const q of ['low', 'medium'] as const) expect(closeEnough(closeScale(q, 30), 0, 2, true)).toBe(false);
  for (const q of ['high', 'ultra'] as const) {
    const scale = closeScale(q, 60);
    expect(closeEnough(scale, 12, 2, false)).toBe(true);
    expect(closeEnough(scale, 18, 2, false)).toBe(false);
    expect(closeEnough(scale, 18, 2, true)).toBe(true);
    expect(closeEnough(scale, 24, 2, true)).toBe(false);
    expect(closeEnough(closeScale(q, 30), 18, 2, false)).toBe(true);
  }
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

it('keeps sharp and blurred Rich spinners on the same shaft and reuses stock wheels', () => {
  const base = vehicleModel(specs.plane), rich = closeCessna(base);
  expect(rich.wheel).toBe(base.wheel);
  expect(rich.propeller!.hub).toBe(base.propeller!.hub);
  expect(budget(rich).passes).toBe(budget(base).passes);
  expect(budget(rich).total).toBeGreaterThan(budget(base).total);
  expect(budget(rich).total).toBeLessThan(3100);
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
