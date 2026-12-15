import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { carModel, carShape } from '../../src/world/models/vehicles';
import { expectWellFormed } from './well-formed';

// A grip sits outboard of its recess, below the window and just ahead
// of the door's shut line. Both faces must remain on the original body.
it.each([
  ['sedan', [0.54, 1.37], 0.86],
  ['coupe', [0.24], 0.78],
  ['maluch', [0.2], 0.754],
  ['pickup', [0.23], 1.205],
  ['sport', [0.3], 0.79],
] as const)('%s has paired door pulls following its waist on both sides', (id, doors, height) => {
  const spec = specs[id], shape = carShape(spec);
  const model = carModel(spec);
  const [waist, lean] = shape.waist!;
  const tangent = Math.tan(lean * Math.PI / 180);
  const v = model.body.positions;
  for (const z of doors) for (const sign of [-1, 1]) {
    const grip = [], pocket = [];
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i+1], along = v[i+2];
      if (Math.abs(y - height) > 0.04 || Math.abs(z - along) > 0.12) continue;
      const lift = sign * v[i] - spec.width / 2 + (y - waist) * tangent;
      if (lift > 0.011 && lift < 0.032) grip.push(along);
      if (lift > 0.003 && lift < 0.01) pocket.push(along);
    }
    const span = (a: number[]) => Math.max(...a) - Math.min(...a);
    expect(span(grip)).toBeGreaterThan(0.105);
    expect(span(pocket)).toBeGreaterThan(span(grip));
  }
  expectWellFormed(model.body);
});

it.each(['coupe', 'sport'] as const)('%s has a framed, marked plate above its rear bumper', id => {
  const spec = specs[id], { body } = carModel(spec);
  const shape = carShape(spec);
  const marks = new Set<number>();
  for (let i = 0; i < body.vertexCount; i++) {
    const [x, y, z] = body.positions.slice(i * 3, i * 3 + 3);
    if (z > shape.back && Math.abs(x) <= 0.13 && y > 0.4 && body.colors[i * 4] < 90) marks.add(x);
  }
  expect(marks.size).toBeGreaterThanOrEqual(12);
});

it('keeps the Maluch side trim close to the sloping door and rear quarter', () => {
  const spec = specs.maluch, shape = carShape(spec);
  const [waist, lean] = shape.waist!;
  const v = carModel(spec).body.positions;
  for (let i = 0; i < v.length; i += 3) {
    const [x, y, z] = v.slice(i, i + 3);
    if (y < 0.7 || y > 0.81 || z < -1 || z > 1.14) continue;
    expect(Math.abs(x) - spec.width / 2 + (y - waist) * Math.tan(lean * Math.PI / 180)).toBeLessThan(0.03);
  }
});

it('keeps the Si swept headlamps above the bumper and its two-tone tails clear of the reverse lenses', () => {
  const { lamps, brakes } = carModel(specs.coupe);
  const shape = carShape(specs.coupe);
  const [y, h] = shape.bumpers!.front;
  for (const side of [-1, 1]) {
    const points = (mesh: NonNullable<typeof lamps>, end: number) => {
      const p = mesh.positions, out = [];
      for (let i = 0; i < p.length; i += 3) {
        if (p[i] * side > 0 && p[i+2] * end > 0) out.push([side*p[i], p[i+1], end*p[i+2]]);
      }
      return out;
    };
    const headlights = points(lamps!, -1);
    expect(Math.min(...headlights.map(p => p[1]))).toBeGreaterThan(y + h/2);
    expect(Math.max(...headlights.map(p => p[1]))).toBeGreaterThan(0.71);
    expect(new Set(headlights.map(p => p[2])).size).toBeGreaterThan(2);
    for (const mesh of [lamps!, brakes!]) {
      const tail = points(mesh, 1);
      expect(Math.min(...tail.map(p => p[1]))).toBeGreaterThanOrEqual(0.755);
      expect(Math.max(...tail.map(p => p[0]))).toBeGreaterThan(0.73);
      expect(Math.min(...tail.map(p => p[0]))).toBeLessThan(0.4);
    }
  }
});

it('gives the EM1 a longer roof crown and a level, distinct trunk behind the backlight', () => {
  const { cabin, top, sideGlassEnd } = carShape(specs.coupe);
  const high = cabin.filter(([,y]) => y >= 1.32);
  expect(high.at(-1)![0] - high[0][0]).toBeGreaterThan(1.1);
  expect(cabin.at(-1)![0]).toBeGreaterThan(1.58);
  const deck = top.slice(-3).map(([,y]) => y);
  expect(Math.max(...deck) - Math.min(...deck)).toBeLessThan(0.06);
  expect(Array.isArray(sideGlassEnd) && sideGlassEnd[0][0]).toBeLessThan(1.24);
});
