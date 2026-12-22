// White lamps at the back while a car reverses (specs/35-graphics.md#headlights).
import { describe, expect, it } from 'vitest';
import { ReverseLight } from '../../src/gameplay/graphics';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { reverseLamps } from '../../src/world/models/reverse-lamps';
import { carModel } from '../../src/world/models/vehicles';

const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car');
const paired = cars.filter((s) => !s.bike && !s.formula && s.style !== 'snowmobile');

describe('reverse lamps', () => {
  it.each(paired.map((s) => [s.name, s] as const))('%s: a white lens in each brake lamp, just proud of it', (_, spec) => {
    const brakes = carModel(spec).brakes!, { lenses, halos } = reverseLamps(brakes)!;
    for (const side of [-1, 1]) {
      const within = (p: number[], i: number) => p[i * 3] * side > 0;
      const box = (p: number[], n: number) => {
        const r = [Infinity, -Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < n; i++)
          if (within(p, i)) {
            const [x, y, z] = [Math.abs(p[i * 3]), p[i * 3 + 1], p[i * 3 + 2]];
            r[0] = Math.min(r[0], x);
            r[1] = Math.max(r[1], x);
            r[2] = Math.min(r[2], y);
            r[3] = Math.max(r[3], y);
            r[4] = Math.max(r[4], z);
          }
        return r;
      };
      const lamp = box(brakes.positions, brakes.vertexCount), lens = box(lenses.positions, lenses.vertexCount);
      expect(lens[0]).toBeGreaterThanOrEqual(lamp[0] - 1e-6);
      expect(lens[1]).toBeLessThanOrEqual(lamp[1] + 1e-6);
      expect(lens[2]).toBeGreaterThanOrEqual(lamp[2] - 1e-6);
      expect(lens[3]).toBeLessThanOrEqual(lamp[3] + 1e-6);
      // Big enough to see from the chase camera, and leaving some red round it.
      expect(lens[1] - lens[0]).toBeGreaterThan(0.06);
      expect((lens[1] - lens[0]) * (lens[3] - lens[2])).toBeLessThan(0.7 * (lamp[1] - lamp[0]) * (lamp[3] - lamp[2]));
      expect(lens[4]).toBeGreaterThan(lamp[4] - 0.05);
      expect(lens[4]).toBeLessThan(lamp[4] + 0.03);
    }
    // White, and facing back.
    for (let i = 0; i < lenses.vertexCount; i++) {
      for (let c = 0; c < 3; c++) expect(lenses.colors[i * 4 + c]).toBeGreaterThan(225);
      expect(lenses.normals[i * 3 + 2]).toBeGreaterThan(0.5);
    }
    expect(lenses.triangleCount).toBeLessThanOrEqual(4);
    expect(halos.vertexCount).toBeGreaterThan(0);
  });

  it('leaves off bikes, the snowmobile and the Formula 88, as in real life', () => {
    for (const spec of cars) if (!paired.includes(spec)) expect(reverseLamps(carModel(spec).brakes), spec.name).toBeNull();
  });
});

describe('when they light', () => {
  const run = (light: ReverseLight, seconds: number, speed: number, throttle?: number) => {
    let on = false;
    for (let i = 0; i < seconds * 60; i++) on = light.update(1 / 60, speed, throttle);
    return on;
  };

  it('from the moment you back up until you pull forward', () => {
    const light = new ReverseLight();
    expect(run(light, 1, 0, 0)).toBe(false);
    // Holding S still rolling forward is braking, not reversing.
    expect(run(light, 0.5, 6, -1)).toBe(false);
    expect(run(light, 0.1, 0.1, -1)).toBe(true);
    expect(run(light, 2, -4, -1)).toBe(true);
    // Coasting and braking to a stop while still backing up.
    expect(run(light, 1, -2, 0)).toBe(true);
    // Forward gear, even while still rolling back.
    expect(run(light, 0.1, -1, 1)).toBe(false);
  });

  it('go out a moment after you stop and let go', () => {
    const light = new ReverseLight();
    run(light, 1, -3, -1);
    expect(run(light, 0.2, 0, 0)).toBe(true);
    expect(run(light, 0.6, 0, 0)).toBe(false);
  });

  it('stay off sliding or rolling backward out of reverse', () => {
    const spun = new ReverseLight();
    run(spun, 1, 20, 1);
    expect(run(spun, 1, -12, 0)).toBe(false);
    expect(run(spun, 1, -8, 1)).toBe(false);
  });

  it('go by the way it moves for cars whose pedals this screen can’t see', () => {
    const light = new ReverseLight();
    expect(run(light, 1, 5)).toBe(false);
    expect(run(light, 1, -0.3)).toBe(false);
    expect(run(light, 1, -2)).toBe(true);
    expect(run(light, 0.1, -0.3)).toBe(true);
    expect(run(light, 0.1, 0)).toBe(false);
  });
});
