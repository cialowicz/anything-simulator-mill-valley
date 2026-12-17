import { it, expect } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { rideBends, landing } from '../../src/lab/riding';

for (const mode of [physicalAids(), physicalRaw()]) {
  for (const key of ['mountainBike', 'dirtBike'] as const) {
    it.each([-1, 1])(`${key} links bends under braking (aids ${mode.steering}, direction %i)`, (sign) => {
      const r = rideBends(specs[key], mode, 'linked', sign);
      expect(r.finished).toBe(true);
      expect(r.minSpeed).toBeGreaterThan(0.3);
      expect(r.drift).toBeLessThan(2);
      expect(r.exitSlip).toBeLessThan(5);
      expect(sign * r.firstTurn).toBeGreaterThan(0);
      expect(sign * r.secondTurn).toBeLessThan(0);
    });
    it.each([-5, 5])(`${key} lands on the lower wheel first (aids ${mode.steering}, pitch %i°)`, (pitch) => {
      const r = landing(specs[key], mode, pitch);
      expect((r.front - r.rear) * pitch).toBeGreaterThan(0);
      expect(Math.abs(r.front - r.rear)).toBeLessThan(0.5);
      expect(Math.abs(r.heading)).toBeLessThan(5);
      expect(r.relaunch).toBe(false);
      expect(r.speed).toBeGreaterThan(5);
    });
  }
  it(`dirt bike straightens after a tight bend with and without power (aids ${mode.steering})`, () => {
    const coast = rideBends(specs.dirtBike, mode, 'coast');
    const power = rideBends(specs.dirtBike, mode, 'power');
    for (const r of [coast, power]) {
      expect(r.finished).toBe(true);
      expect(r.exitSlip).toBeLessThan(5);
      expect(r.drift).toBeLessThan(2);
    }
    expect(power.speed).toBeGreaterThan(coast.speed);
  });
}
