import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { bladeSweep, propRate, sweepAmount } from '../../src/world/models/blade-sweep';
import { vehicleModel } from '../../src/world/models/vehicles';
import { expectWellFormed } from './well-formed';

it('progressively sweeps with shaft speed and changes the pattern with collective at governed RPM', () => {
  for (const axis of ['z', 'y', 'x'] as const) {
    const ramp = [0, 0.25, 0.5, 0.75, 1].map(speed => sweepAmount(axis, speed, 0.5));
    expect(ramp[0]).toBe(0);
    expect(ramp.every((n, i) => !i || n > ramp[i - 1])).toBe(true);
    expect(sweepAmount(axis, 2, 0.5)).toBe(ramp[4]);
    expect(sweepAmount(axis, 0, 1)).toBe(0);
    expect(sweepAmount(axis, 0.5, 0.5)).toBe(ramp[2]);
  }
  expect(sweepAmount('y', 1, 1)).toBeGreaterThan(sweepAmount('y', 1, 0) + 0.1);
  expect(sweepAmount('x', 1, 0.5)).toBeGreaterThan(sweepAmount('y', 1, 0.5));
  expect(sweepAmount('z', 1, 1)).toBe(sweepAmount('z', 1, 0));
});

it.each(['plane', 'cub', 'beaver', 'gyro', 'md500', 'apache', 'tanker', 'spooky'] as const)(
  'preserves the %s hub and fits the translucent arcs to the spinning blades', id => {
    const m = vehicleModel(specs[id]);
    const parts = [m.propeller, m.propellers, m.rotor, m.tailRotor].filter(p => !!p);
    expect(parts).toHaveLength(['gyro', 'md500', 'apache'].includes(id) ? 2 : 1);
    for (const part of parts) {
      const { mesh, sweep } = part;
      const blurred = bladeSweep(mesh, sweep);
      expectWellFormed(blurred);
      expect(blurred.triangleCount - mesh.triangleCount).toBeLessThanOrEqual(320);
      const hub = mesh.vertexCount - sweep.bladeVertices;
      expect(hub).toBeGreaterThan(0);
      expect(blurred.positions.slice(-hub * 3)).toEqual(mesh.positions.slice(-hub * 3));
      expect(blurred.colors.slice(-hub * 4)).toEqual(mesh.colors.slice(-hub * 4));
      const radius = (p: number[], i: number) => Math.hypot(...p.slice(i, i + 3).filter((_, k) => 'xyz'[k] !== sweep.axis));
      let extent = 0;
      for (let i = 0; i < sweep.bladeVertices; i++) extent = Math.max(extent, radius(mesh.positions, i * 3));
      expect(Math.abs(extent - sweep.radius)).toBeLessThan(0.025);
      const directions = new Set<string>();
      const steps = new Set<number>();
      for (let i = 0; i < blurred.vertexCount - mesh.vertexCount; i++) {
        const r = radius(blurred.positions, i * 3);
        expect(r).toBeLessThanOrEqual(sweep.radius + 1e-6);
        const tag = blurred.colors[i * 4 + 3];
        steps.add(tag);
        if (tag === 126 && Math.abs(r - sweep.radius) < 0.001) directions.add(blurred.positions.slice(i * 3, i * 3 + 3).join());
      }
      expect(directions.size).toBe(sweep.count);
      expect(steps.size).toBeGreaterThanOrEqual(7);
    }
  },
);

it('stops an unattended parked prop but retains idle spin with a pilot or airflow', () => {
  expect(propRate(0, false)).toBe(0);
  expect(propRate(0, true)).toBe(8);
  expect(propRate(0.5, true)).toBe(43);
  expect(propRate(1, true)).toBe(78);
  expect(propRate(0.1, false)).toBeGreaterThan(0);
});
