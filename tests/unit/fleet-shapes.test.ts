import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { carModel, planeModel } from '../../src/world/models/vehicles';
import { keepSnowOffGlass, snowless } from '../../src/world/models/glass';
import { budget } from '../fixtures/vehicles/project';
import { closerFit, limitFor, thingScores } from '../fixtures/vehicles/sheets';
import { expectWellFormed } from './well-formed';

it('seats the Apache mast into the roof and flags both windscreens for snow', () => {
  const model = planeModel(specs.apache);
  keepSnowOffGlass(model);
  const { positions: p, colors } = model.body;
  const panes = new Set<number>();
  let foot = false;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = p.slice(i, i + 3);
    if (Math.abs(z + 0.3) < 0.24 && Math.abs(x) < 0.25 && y < 2.57 && y > 2.35) foot = true;
    if (y > 2 && z < -2 && snowless(colors[i/3*4+3])) panes.add(z);
  }
  expect(foot).toBe(true);
  expect(panes.has(-5)).toBe(true);
  expect(panes.has(-3.3)).toBe(true);
});

it.each(['md500', 'apache'] as const)('%s frames the close canopy without changing either rotor or adding draws', id => {
  const spec = specs[id], base = planeModel(spec), close = planeModel(spec, undefined, true);
  const p = close.body.positions;
  const z = id === 'md500' ? -1.34 : -4.15;
  const y = id === 'md500' ? 1.79 : 2.63;
  const nearCrown = (v: number[]) => v.filter((_,i) => i%3 === 0 && Math.abs(v[i+2]-z)<0.05 && Math.abs(v[i+1]-y)<0.055);
  expect(nearCrown(p).length).toBeGreaterThan(nearCrown(base.body.positions).length);
  expectWellFormed(close.body);
  expect(close.rotor).toEqual(base.rotor);
  expect(close.tailRotor).toEqual(base.tailRotor);
  expect(budget(close).passes).toBe(budget(base).passes);
  expect(budget(close).body - budget(base).body).toBeLessThan(640);
  thingScores(id, planeModel({...spec,paint:0xc83c3c}, undefined, true)).forEach((view, i) => {
    expect(view.outline).toBeGreaterThanOrEqual(limitFor(closerFit[id].outline, i)!);
  });
});

it.each(['fireEngine', 'wildland'] as const)('%s has ribbed roll-up compartments on both flanks', id => {
  const spec = specs[id], { body } = carModel(spec);
  for (const side of [-1, 1]) {
    const levels = new Set<number>();
    for (let i = 0; i < body.positions.length; i += 3) {
      const [x, y, z] = body.positions.slice(i, i+3);
      if (z > 0 && side*x > spec.width/2 - 0.031 && y > 1.32 && y < 2.4) levels.add(y);
    }
    expect(levels.size).toBeGreaterThan(6);
  }
});

it('puts the city bus lamp faces ahead of the skirt and splits both bus doors', () => {
  const spec = specs.bus, { lamps } = carModel(spec);
  const nose = -spec.wheelbase/2 - spec.cgBehind - spec.frontOverhang;
  expect(lamps!.bounds().min[2]).toBeLessThan(nose + 0.085);
  for (const id of ['bus','schoolBus'] as const) {
    const s = specs[id], p = carModel(s).body.positions;
    const z = -s.wheelbase/2 - s.cgBehind - s.frontOverhang + (id === 'bus' ? 0.95 : 0.135*s.length + 0.55);
    expect(p.some((x,i) => i%3 === 0 && x > s.width/2 - 0.03 && Math.abs(p[i+2]-z)<0.05 && p[i+1]<0.9)).toBe(true);
  }
});

it.each(['plow', 'tractor', 'police'] as const)('%s has paired exterior hardware', id => {
  const s = specs[id], { body } = carModel(s);
  const [x, y, z] = {
    plow: [1.12, 1.84, -s.wheelbase/2 - s.cgBehind + 2.17],
    tractor: [0.69, 1.24, -s.wheelbase/2 - s.cgBehind - s.frontOverhang + 0.12],
    police: [s.width/2 + 0.015, 0.86, 0],
  }[id];
  for (const side of [-1, 1]) expect(body.positions.some((v,i,p) => i%3 === 0 && Math.abs(v*side-x)<0.03 &&
    Math.abs(p[i+1]-y)<0.1 && (id === 'police' ? Math.abs(p[i+2]-0.46)<0.13 : Math.abs(p[i+2]-z)<0.13))).toBe(true);
});
