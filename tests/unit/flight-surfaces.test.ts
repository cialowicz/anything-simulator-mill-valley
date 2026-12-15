import { budget } from '../fixtures/vehicles/project';
import { closerFit, denseScores, limitFor, scoringSpec } from '../fixtures/vehicles/sheets';
import { expect, it } from 'vitest';
import { Quat, Vec3 } from 'playcanvas';
import { expectWellFormed } from './well-formed';
import { closeCessna } from '../../src/world/models/close-vehicle';
import { specs } from '../../src/gameplay/vehicles';
import { planeModel } from '../../src/world/models/vehicles';
import { deflection, type Panel } from '../../src/world/models/flight-surfaces';

const neutral = { pitch: 0, roll: 0, yaw: 0, steer: 0 };
const fleet = ['tanker', 'plane', 'spooky', 'cub', 'beaver', 'jet', 'f16', 'gyro'] as const;
it.each(fleet)('%s hinges rigid panels on the correct side and preserves independent flaps', id => {
  const panels: Panel[] = [];
  const { body, flaps } = planeModel(specs[id], panels);
  expectWellFormed(body);
  expect(flaps?.length ?? 0).toBe(id === 'gyro' ? 0 : 2);
  expect(panels.filter(p => p.kind === 'rudder')).toHaveLength(1);
  expect(panels.filter(p => p.kind === 'water')).toHaveLength(id === 'cub' || id === 'beaver' ? 2 : 0);
  for (const kind of ['aileron', id === 'f16' ? 'stabilator' : 'elevator']) {
    expect(panels.filter(p => p.kind === kind).map(p => p.side).sort()).toEqual(id === 'gyro' ? [] : [-1, 1]);
  }
  const fixed = new Set<string>();
  for (let i = 0; i < body.vertexCount; i++) {
    if (!panels.some(p => i >= p.first && i < p.end)) fixed.add(body.positions.slice(i * 3, i * 3 + 3).join());
  }
  for (const p of panels) {
    expect(p.first).toBeLessThan(p.end);
    expect(p.end).toBeLessThanOrEqual(body.vertexCount);
    const key = p.kind === 'water' ? 'steer' : p.kind === 'rudder' ? 'yaw' : p.kind === 'aileron' ? 'roll' : 'pitch';
    const command = (v: number) => deflection(p, { ...neutral, [key]: v });
    expect(command(0)).toBeCloseTo(0);
    expect(command(0.5)).toBeCloseTo(command(1) / 2);
    expect(command(-1)).toBeCloseTo(-command(1));
    expect(command(4)).toBeCloseTo(command(1));
    expect(Math.abs(command(1))).toBeGreaterThan(10);
    const pivot = new Vec3(...p.from);
    const axis = new Vec3(...p.to).sub(pivot);
    const q = new Quat().setFromAxisAngle(axis.clone().normalize(), command(1));
    expect(q.transformVector(axis).distance(axis)).toBeLessThan(0.001);
    let aft = pivot;
    for (let i = p.first; i < p.end; i++) {
      const v = body.positions.slice(i * 3, i * 3 + 3);
      if (v[2] > aft.z) aft = new Vec3(v);
    }
    expect(fixed.has([aft.x, aft.y, aft.z].join())).toBe(false);
    const delta = q.transformVector(aft.clone().sub(pivot)).add(pivot).sub(aft);
    if (key === 'yaw' || key === 'steer') expect(delta.x).toBeGreaterThan(0);
    else expect(delta.y * (key === 'roll' ? p.side : 1)).toBeGreaterThan(0);
    if (p.kind === 'stabilator') {
      const mixed = deflection(p, { ...neutral, pitch: 1, roll: p.side });
      expect(mixed).toBeLessThan(command(1));
      expect(mixed).toBeGreaterThanOrEqual(-25);
    }
    expect(command(0)).toBeCloseTo(0);
  }
});

it.each(['tanker', 'spooky'] as const)('%s frames the flight deck and rounds four nacelles only up close', id => {
  const spec = specs[id];
  const base = planeModel(spec);
  const close = planeModel(spec, undefined, true);
  const points = (test: (x: number, y: number, z: number) => boolean) => {
    const v = close.body.positions;
    let count = 0;
    for (let i = 0; i < v.length; i += 3) if (test(v[i], v[i+1], v[i+2])) count++;
    return count;
  };
  expect(points((x, y, z) => Math.abs(x) < 0.06 && y > 4.6 && z < -spec.length / 2 + 3.7)).toBeGreaterThan(5);
  for (const [x, y, z] of spec.propellers!) {
    expect(points((a, b, c) => Math.abs(a - x) < 0.7 && b < y - 0.45 && c > z && c < z + 1)).toBeGreaterThan(20);
  }
  expect(close.body.triangleCount - base.body.triangleCount).toBeLessThan(1100);
  expect(close.propellers).toEqual(base.propellers);
  expectWellFormed(close.body);
});

it('fairs the Cessna lift struts and frames the rear window on both sides up close', () => {
  const plain = planeModel(specs.plane);
  const close = closeCessna(plain);
  for (const side of [-1, 1]) {
    const count = (test: (x: number, y: number, z: number) => boolean) => {
      const v = close.body.positions;
      let n = 0;
      for (let i = 0; i < v.length; i += 3) if (test(v[i] * side, v[i+1], v[i+2])) n++;
      return n;
    };
    expect(count((x, y, z) => x > 2.55 && x < 2.7 && y > 1.8 && z < -0.52)).toBeGreaterThan(35);
    expect(count((x, y, z) => x > 0.18 && x < 0.27 && y > 1.71 && z > 0.53 && z < 1.13)).toBeGreaterThan(15);
  }
});

it('keeps 122 ahead of the rudder hinge, with no floating digits on deflection', () => {
  for (const rich of [false, true]) {
    const panels: Panel[] = [];
    const { body } = planeModel(specs.tanker, panels, rich);
    const { from, to, end } = panels.find(p => p.kind === 'rudder')!;
    let clearance = Infinity;
    for (let i = end * 3; i < body.positions.length; i += 3) {
      const [, y, z] = body.positions.slice(i, i + 3);
      if (y < 7 || z < 10) continue;
      const hinge = from[2] + (to[2] - from[2]) * (y - from[1]) / (to[1] - from[1]);
      clearance = Math.min(clearance, hinge - z);
    }
    expect(clearance).toBeGreaterThan(0.04);
    expect(clearance).toBeLessThan(0.6);
  }
});

it('narrows the Hercules nose cap and tapers the main gear fairings at both ends', () => {
  const spec = specs.tanker;
  const { body } = planeModel(spec, undefined, true);
  let nose = 0;
  const widths = new Set<number>();
  for (let i = 0; i < body.positions.length; i += 3) {
    const [x, y, z] = body.positions.slice(i, i + 3);
    if (z < -spec.length / 2 + 1.25) nose = Math.max(nose, Math.abs(x));
    if (x > 2.16 && y < 2.25 && z > -2 && z < 5) widths.add(x);
  }
  expect(nose).toBeGreaterThan(0.9);
  expect(nose).toBeLessThan(1.08);
  expect(widths.size).toBeGreaterThan(6);
});

it.each(['plane', 'spooky', 'cub', 'beaver'] as const)('%s keeps the close piloted aircraft within its three reference views', id => {
  const spec = scoringSpec(specs[id]);
  if (spec.kind !== 'plane') throw Error(id);
  const fitted = planeModel(spec, [], true);
  const model = id === 'plane' ? closeCessna(fitted) : fitted;
  if (id === 'plane') expect(budget(model).total).toBeLessThan(3100);
  const fit = closerFit[id];
  denseScores(id, model, fit).forEach((view, i) => {
    for (const k of ['outline', 'glass'] as const) {
      const limit = limitFor(fit[k], i);
      if (limit !== null) expect(view[k], view.view + ' ' + k).toBeGreaterThanOrEqual(limit);
    }
  });
});

it.each(['cub', 'beaver'] as const)('%s carries its tip trim on the aileron and connects each float rudder to the stern', id => {
  const spec = specs[id], panels: Panel[] = [];
  const base = planeModel(spec);
  const { body } = planeModel(spec, panels, true);
  expectWellFormed(body);
  expect(body.triangleCount - base.body.triangleCount).toBeLessThan(680);
  for (const p of panels.filter(p => p.kind === 'aileron')) {
    const span = body.positions.slice(p.first * 3, p.end * 3).filter((_, i) => i % 3 === 0);
    expect(new Set(span).size).toBeGreaterThanOrEqual(4);
  }
  const f = spec.floats!;
  for (const side of [-1, 1]) {
    const v = body.positions;
    let hinge = 0;
    for (let i = 0; i < v.length; i += 3) {
      if (Math.abs(v[i] - side * f.x) < 0.05 && Math.abs(v[i+2] - f.back) < 0.05 &&
        v[i+1] >= f.depth * 0.7) hinge++;
    }
    expect(hinge).toBeGreaterThan(16);
  }
});
