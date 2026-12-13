import { expect, it } from 'vitest';
import { heroLook, personModel } from '../../src/world/models/people';
import { headShape, measureBody } from '../../src/world/models/body-shell';
import { frontDepth } from './front-depth';

it.each([1.25, 1.62, 1.93])('leaves both pupils visible through ordinary glasses at %s m', height => {
  const look = { ...heroLook, height };
  const b = measureBody(look);
  const y = headShape(b).yAt(0.56);
  const depth = (glasses: 'none' | 'round' | 'square' | 'sunglasses', x: number) => {
    const head = personModel({ ...look, glasses }).parts.head.mesh;
    return frontDepth(head.positions, x, y, head.vertexCount);
  };
  for (const side of [-1, 1]) {
    const x = b.rx * 0.38 * side;
    const pupil = depth('none', x);
    expect(depth('round', x)).toBeCloseTo(pupil, 6);
    expect(depth('square', x)).toBeCloseTo(pupil, 6);
    expect(depth('sunglasses', x)).toBeLessThan(pupil);
  }
});

it('sweeps the short crown off center without changing the height', () => {
  const look = { ...heroLook, hairStyle: 'short' as const };
  const head = personModel(look).parts.head.mesh;
  const b = measureBody(look);
  const top = head.bounds().max[1];
  const i = head.positions.findIndex((v, i) => i % 3 === 1 && v === top);
  expect(Math.abs(head.positions[i - 1])).toBeGreaterThan(b.rx * 0.1);
  expect(top + b.shoulderY).toBeCloseTo(b.H, 2);
});

it('leaves the smile visible inside a full beard', () => {
  const y = headShape(measureBody(heroLook)).yAt(0.22);
  const depth = (beard: 'none' | 'full') => {
    const m = personModel({ ...heroLook, beard }).parts.head.mesh;
    return frontDepth(m.positions, 0.001, y, m.vertexCount);
  };
  expect(depth('full')).toBeCloseTo(depth('none'), 6);
});

it('connects the glasses to both temples', () => {
  const b = measureBody(heroLook);
  const y = headShape(b).yAt(0.56);
  const plain = personModel(heroLook).parts.head.mesh;
  const glasses = personModel({ ...heroLook, glasses: 'round' }).parts.head.mesh;
  for (const side of [-1, 1]) {
    const x = side * b.rx * 0.87;
    expect(frontDepth(glasses.positions, x, y, glasses.vertexCount)).toBeLessThan(-b.rz * 0.8);
    expect(frontDepth(plain.positions, x, y, plain.vertexCount)).toBeGreaterThan(-b.rz * 0.8);
  }
});
