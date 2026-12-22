import { expect, it } from 'vitest';
import { specs, hullShape } from '../../src/gameplay/vehicles';
import { boatModel } from '../../src/world/models/boats';
import { carModel, planeModel } from '../../src/world/models/vehicles';
import { keepSnowOffGlass, snowless } from '../../src/world/models/glass';
import { budget } from '../fixtures/vehicles/project';
import { closerFit, denseScores, limitFor, scoringSpec, thingScores } from '../fixtures/vehicles/sheets';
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

it.each(['md500', 'apache'] as const)('%s frames the close canopy and keeps both rotors\u2019 hubs and discs without adding draws', id => {
  const spec = specs[id], base = planeModel(spec), close = planeModel(spec, undefined, true);
  const p = close.body.positions;
  const z = id === 'md500' ? -1.34 : -4.15;
  const y = id === 'md500' ? 1.79 : 2.63;
  const nearCrown = (v: number[]) => v.filter((_,i) => i%3 === 0 && Math.abs(v[i+2]-z)<0.05 && Math.abs(v[i+1]-y)<0.055);
  expect(nearCrown(p).length).toBeGreaterThan(nearCrown(base.body.positions).length);
  expectWellFormed(close.body);
  for (const part of ['rotor', 'tailRotor'] as const) {
    const [a, b] = [close[part]!, base[part]!];
    expect(a.hub).toEqual(b.hub);
    expect({ ...a.sweep, bladeVertices: 0 }).toEqual({ ...b.sweep, bladeVertices: 0 });
    expect(a.mesh.triangleCount).toBeLessThan(1500);
  }
  expect(budget(close).passes).toBe(budget(base).passes);
  expect(close.body.triangleCount).toBeLessThan(14_000);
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

it('the sport bike carries two swept daytime and lit lenses clear of the fairing', () => {
  const { lamps, body, wheels } = carModel(specs.sportBike);
  for (const side of [-1, 1]) for (const mesh of [body, lamps!]) {
    const x = new Set<number>();
    for (let i = 0; i < mesh.vertexCount; i++) {
      const [a, y, z] = mesh.positions.slice(i*3, i*3+3);
      if (mesh.colors[i*4] > 190 && a*side > 0 && y > 0.7 && z < wheels[0].position[2]) x.add(a);
    }
    expect(x.size).toBeGreaterThanOrEqual(3);
  }
});

it.each(['cruiser','scooter','dirtBike'] as const)('%s has distinct paired mechanical details below the saddle or tank', id => {
  const { body, wheels } = carModel(specs[id]), p = body.positions;
  const [x, z, low, high] = {
    scooter: [0.218, 1.21, 0.41, 0.61],
    dirtBike: [0.15, 0.72, 0.43, 0.63],
    cruiser: [0.142, 0.76, 0.52, 0.72],
  }[id];
  for (const sign of [-1, 1]) {
    const levels = new Set<number>();
    for (let i = 0; i < p.length; i += 3) {
      if (Math.abs(p[i]*sign-x)<0.018 && Math.abs(p[i+2]-wheels[0].position[2]-z)<0.3 && p[i+1]>low && p[i+1]<high)
        levels.add(p[i+1]);
    }
    expect(levels.size).toBeGreaterThan(5);
  }
});

it.each(['runabout', 'seaPickle', 'speedboat', 'jetski', 'sloop', 'yacht'] as const)('%s has close deck fittings in one hull draw with unchanged moving parts', id => {
  const spec = specs[id], base = boatModel(spec), close = boatModel(spec, true);
  const { body, ...rest } = close;
  expectWellFormed(body);
  expect({ ...rest, body: base.body }).toEqual(base);
  expect(budget(close).passes).toBe(budget(base).passes);
  // The sloop keeps its plain hull; the powerboats have detailed ones (close-vehicles.test.ts).
  if (id === 'sloop') expect(body.triangleCount - base.body.triangleCount).toBeLessThan(480);
  const { stern } = hullShape(spec);
  const p = body.positions;
  const fittings = p.filter((x, i) => {
    if (i % 3) return false;
    const y = p[i+1], z = p[i+2];
    if (id === 'jetski') return z > 0.78 && y > 0.83;
    if (id === 'sloop') return Math.abs(x) > 0.81 && y > spec.depth + 0.24 && y < spec.depth + 0.58;
    if (id === 'yacht') return z > 3.12 && z < 4.5 && x > 0.65 && y > spec.depth + 0.18 && y < spec.depth + 1.25;
    return z > stern + 0.12 && Math.abs(x) > 0.53;
  });
  expect(fittings.length).toBeGreaterThan(12);
  const scored = scoringSpec(spec);
  if (scored.kind !== 'boat') throw Error(id);
  const fit = closerFit[id];
  denseScores(id, boatModel(scored, true), fit).forEach((view, i) => {
    for (const part of ['outline', 'glass', 'black'] as const) {
      const limit = limitFor(fit[part], i);
      if (limit !== null) expect(view[part], view.view + ' ' + part).toBeGreaterThanOrEqual(limit);
    }
  });
});

it('mounts each speedboat drive on the transom with no daylight gap', () => {
  const spec = specs.speedboat, { stern } = hullShape(spec);
  const p = boatModel(spec).body.positions;
  for (const side of [-1, 1]) {
    expect(p.some((x,i) => i%3 === 0 && Math.abs(x*side-0.3)<0.16 && p[i+1] > 0.36 &&
      p[i+1] < 0.6 && p[i+2] > stern && p[i+2] < stern+0.19)).toBe(true);
  }
});
