import { describe, expect, it } from 'vitest';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { haloRadius, navLights, navRules, navState } from '../../src/gameplay/nav-lights';
import { planeModel } from '../../src/world/models';

const planes = Object.values(specs).filter((s): s is PlaneSpec & { nav: NonNullable<PlaneSpec['nav']> } => s.kind === 'plane' && Boolean(s.nav));

describe('where the lights are', () => {
  it.each(planes.map((s) => [s.name, s] as const))('%s: red left tip, green right, white tail, a red beacon', (_, spec) => {
    const lights = navLights(spec);
    const red = lights.find((l) => l.kind === 'position' && l.color === 'red')!;
    const green = lights.find((l) => l.kind === 'position' && l.color === 'green')!;
    const tail = lights.find((l) => l.kind === 'position' && l.color === 'white')!;
    const reach = spec.nav.reach ?? spec.wingspan / 2;
    expect(red.at[0]).toBeLessThan(0);
    expect(green.at[0]).toBeGreaterThan(0);
    expect(Math.abs(Math.abs(red.at[0]) - reach)).toBeLessThan(0.15);
    expect(green.at[0]).toBeCloseTo(-red.at[0], 6);
    // Behind the middle of the aircraft, on its centerline.
    expect(tail.at[0]).toBe(0);
    expect(tail.at[2]).toBeGreaterThan(spec.length * 0.3);
    expect(lights.filter((l) => l.kind === 'beacon' && l.color === 'red').length).toBeGreaterThan(0);
    expect(lights.filter((l) => l.kind === 'strobe' && l.color === 'white')).toHaveLength(2);
  });

  it.each(planes.map((s) => [s.name, s] as const))('%s: every lens sits on the model', (_, spec) => {
    const model = planeModel(spec);
    const { min, max } = model.body.bounds();
    const nav = model.navLights!;
    for (const l of nav.lights)
      for (let k = 0; k < 3; k++) {
        expect(l.at[k]).toBeGreaterThan(min[k] - 0.15);
        expect(l.at[k]).toBeLessThan(max[k] + 0.15);
      }
    for (const mesh of [nav.position, nav.beacon, nav.strobe]) expect(mesh.vertexCount).toBeGreaterThan(0);
    // The left lens glows red: its vertices are red-dominant.
    const p = nav.position.positions,
      c = nav.position.colors;
    for (let i = 0; i < p.length / 3; i++) {
      if (p[i * 3] < -1) expect(c[i * 4]).toBeGreaterThan(c[i * 4 + 1] + 100);
      if (p[i * 3] > 1) expect(c[i * 4 + 1]).toBeGreaterThan(c[i * 4] + 100);
    }
  });
});

describe('how they flash', () => {
  const sample = (powered: boolean, airborne: boolean, seconds = 12) => {
    const out: ReturnType<typeof navState>[] = [];
    for (let t = 0; t < seconds; t += 0.005) out.push(navState(t, powered, airborne));
    return out;
  };
  const flashes = (states: boolean[]) => states.filter((on, i) => on && !states[i - 1]).length;

  it('stays dark with nobody aboard and the engine off', () => {
    expect(sample(false, false).some((s) => s.position || s.beacon || s.strobe)).toBe(false);
  });

  it('shows steady position lights and one beacon flash a second when powered', () => {
    const s = sample(true, false);
    expect(s.every((x) => x.position)).toBe(true);
    expect(flashes(s.map((x) => x.beacon))).toBeGreaterThanOrEqual(11);
    expect(flashes(s.map((x) => x.beacon))).toBeLessThanOrEqual(13);
    const lit = s.filter((x) => x.beacon).length / s.length;
    expect(lit).toBeCloseTo(navRules.beaconOn / navRules.beaconPeriod, 1);
  });

  it('keeps the strobes for the air, where they double-flash', () => {
    expect(sample(true, false).some((x) => x.strobe)).toBe(false);
    const s = sample(true, true);
    // 12 s at 1.2 s a period, two flashes each.
    expect(flashes(s.map((x) => x.strobe))).toBe(20);
  });

  it('flashes aircraft out of step with a phase', () => {
    const a = navState(0.05, true, true, 0),
      b = navState(0.05, true, true, 0.4);
    expect(a.beacon).toBe(true);
    expect(b.beacon).toBe(false);
  });

  it('grows night halos with distance, within limits', () => {
    expect(haloRadius(0)).toBe(navRules.haloMin);
    expect(haloRadius(1000)).toBeGreaterThan(haloRadius(300));
    expect(haloRadius(1e6)).toBe(navRules.haloMax);
  });
});
