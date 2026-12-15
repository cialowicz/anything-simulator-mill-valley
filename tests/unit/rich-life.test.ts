import { expect, it } from 'vitest';
import { animalKinds, animalModel, horseKinds, type AnimalKind } from '../../src/world/models/animals';
import { dinoModel } from '../../src/world/models/dinosaurs';
import { closeDinosaur } from '../../src/world/models/close-dinosaur';
import { cameraDistance } from '../../src/engine/close-models';
import { expectWellFormed } from './well-formed';

function checkAnimal(kind: AnimalKind, limit: number) {
  const base = animalModel(kind), rich = animalModel(kind, true);
  const total = (m: typeof base) => Object.values(m.parts).reduce((sum, p) => sum + p.mesh.triangleCount, 0);
  expect(total(rich)).toBeGreaterThan(total(base));
  expect(total(rich)).toBeLessThanOrEqual(limit);
  expect(rich.ears).toEqual(base.ears);
  expect(rich.muzzle).toEqual(base.muzzle);
  const original = Object.values(base.parts);
  for (const [i, part] of Object.values(rich.parts).entries()) {
    expectWellFormed(part.mesh, kind);
    expect(part.parent).toBe(original[i].parent);
    expect(part.pivot).toEqual(original[i].pivot);
    if (part.parent?.endsWith('Upper')) expect(part.mesh.bounds().min[1]).toBeCloseTo(original[i].mesh.bounds().min[1], 5);
  }
}

it.each(animalKinds.filter(k => !horseKinds.some(h => h === k)))('retains the %s gait, ear spans, muzzle and contacts', kind => checkAnimal(kind, 1900));

it.each(['rex', 'brachio'] as const)('uses the reviewed %s shapes with the live mouth, legs and tail joints', species => {
  const base = dinoModel(species);
  const rich = closeDinosaur(base);
  expect(rich.legs).toBe(base.legs);
  expect(rich.mouth).toBe(base.mouth);
  expect(rich.parts.map(p => [p.name, p.parent, p.pivot])).toEqual(base.parts.map(p => [p.name, p.parent, p.pivot]));
  expect(rich.parts.reduce((sum, p) => sum + p.mesh.triangleCount, 0)).toBe(species === 'rex' ? 3798 : 2412);
  expect(closeDinosaur(dinoModel('trike'))).toBe(dinoModel('trike'));
});

it.each(horseKinds)('keeps %s mounted on the same rig and in its own coat', kind => checkAnimal(kind, 3000));

it('keeps the different horse coats, socks and patterned flanks visible', () => {
  const colors = horseKinds.map(kind => animalModel(kind, true).parts.body.mesh.colors.slice(0, 3).join());
  expect(new Set(colors).size).toBe(horseKinds.length);
  const size = (kind: AnimalKind) => animalModel(kind, true).parts.body.mesh.triangleCount;
  expect(size('pinto')).toBeGreaterThan(size('bay'));
  expect(size('blueRoan')).toBeGreaterThan(size('bay'));
  expect(Math.max(...animalModel('blaze', true).parts.backLeftLower.mesh.colors.filter((_, i) => i % 4 !== 3))).toBeGreaterThan(210);
});

it('uses the full camera height for flying views but accepts map-only positions', () => {
  const at = { x: 0, y: 650, z: 0 };
  expect(cameraDistance({ x: 3, z: 4 }, at)).toBe(5);
  expect(cameraDistance({ x: 3, y: 638, z: 4 }, at)).toBe(13);
  expect(cameraDistance({ x: 0, y: 0, z: 0 }, at)).toBe(650);
});
