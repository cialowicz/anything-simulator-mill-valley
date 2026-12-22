import { expect, it } from 'vitest';
import { studyParts } from '../../src/geometry-study';
import { animalModel } from '../../src/world/models/animals';
import { planeModel } from '../../src/world/models/vehicles';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { expectWellFormed } from './well-formed';

for (const [subject, current, limit] of [
  ['rex', 1554, 6000], ['brachio', 546, 3500], ['chestnut', 810, 3500], ['plane', 1352, 14_000],
] as const) {
  it(`keeps the ${subject} rig and draw groups through both close levels`, () => {
    const base = studyParts(subject, 'current');
    const snapshot = base.map(p => p.mesh.positions.slice());
    const anchors = base.map(({ mesh: _, ...anchor }) => anchor);
    expect(base.reduce((n, p) => n + p.mesh.triangleCount, 0)).toBe(current);
    let previous: number = current;
    for (const level of ['rich', 'maximum'] as const) {
      const parts = studyParts(subject, level);
      expect(parts.map(({ mesh: _, ...anchor }) => anchor)).toEqual(anchors);
      const total = parts.reduce((n, p) => n + p.mesh.triangleCount, 0);
      // The plane has the one detailed body, the game's own (specs/50-vehicle-silhouettes.md#other-vehicles-up-close).
      if (subject === 'plane' && level === 'maximum') expect(total).toBe(previous);
      else expect(total).toBeGreaterThan(previous);
      expect(total).toBeLessThanOrEqual(limit);
      for (const part of parts) {
        expectWellFormed(part.mesh, part.name);
        const v = part.mesh.positions;
        let smallest = Infinity;
        for (let i = 0; i < v.length; i += 9) {
          const x = v[i + 3] - v[i], y = v[i + 4] - v[i + 1], z = v[i + 5] - v[i + 2];
          const u = v[i + 6] - v[i], w = v[i + 7] - v[i + 1], t = v[i + 8] - v[i + 2];
          smallest = Math.min(smallest, Math.hypot(y * t - z * w, z * u - x * t, x * w - y * u));
        }
        expect(smallest, part.name).toBeGreaterThan(1e-9);
        if (/Lower$|^[bf][lr]l$/.test(part.name)) {
          const original = base.find(p => p.name === part.name)!;
          expect(part.mesh.bounds().min[1]).toBeCloseTo(original.mesh.bounds().min[1], 5);
        }
      }
      previous = total;
    }
    expect(base.map(p => p.mesh.positions)).toEqual(snapshot);
  });
}

it('preserves the moving ear spans and the blades before the fixed spinner', () => {
  const horse = animalModel('chestnut');
  const prop = planeModel(specs.plane as PlaneSpec, undefined, true).propeller!;
  const { radius, bladeVertices } = prop.sweep;
  for (const level of ['rich', 'maximum'] as const) {
    const head = studyParts('chestnut', level).find(p => p.name === 'head')!.mesh;
    for (const { first, end } of horse.ears) {
      expect(head.positions.slice(3 * first, 3 * end)).toEqual(horse.parts.head.mesh.positions.slice(3 * first, 3 * end));
    }
    const rotor = studyParts('plane', level).find(p => p.name === 'blade')!.mesh;
    expect(rotor.positions).toEqual(prop.mesh.positions);
    // The blades come first and reach the disc's edge; the spinner after them stays near the hub.
    const reach = (from: number, to: number) => {
      let far = 0;
      for (let v = from; v < to; v++) far = Math.max(far, Math.hypot(rotor.positions[v * 3], rotor.positions[v * 3 + 1]));
      return far;
    };
    expect(reach(0, bladeVertices)).toBeCloseTo(radius, 1);
    expect(reach(bladeVertices, rotor.vertexCount)).toBeLessThan(radius * 0.3);
  }
});
