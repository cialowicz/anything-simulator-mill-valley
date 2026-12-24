import { describe, expect, it } from 'vitest';
import { hornOf, horns, sirenOf, sirenOn, sirens, styleOf, wail } from '../../src/audio/horns';
import { specs, type CarStyle } from '../../src/gameplay/vehicles';

const styles = [...new Set(Object.values(specs).flatMap((s) => (s.kind === 'car' ? [s.style] : [])))];
const lowest = (style: CarStyle) => Math.min(...hornOf(style).notes);

describe('horns and sirens (specs/10-sound.md#horns-and-sirens)', () => {
  // Every vehicle beeped the same two notes, the scooter and the fire engine alike.
  it('gives a truck a deep air horn, a car two notes and a small one a thin one', () => {
    for (const truck of ['bus', 'schoolBus', 'transporter', 'plow', 'fireEngine', 'wildland'] as const) {
      expect(hornOf(truck).air, truck).toBe(true);
      expect(lowest(truck), truck).toBeLessThan(200);
    }
    expect(hornOf('sedan')).toBe(horns.car);
    expect(hornOf(undefined)).toBe(horns.car);
    expect(hornOf('maluch').notes).toHaveLength(1);
    expect(hornOf('maluch').low).toBeGreaterThan(hornOf('sedan').low);
    expect(lowest('scooter')).toBeGreaterThan(lowest('sedan'));
    expect(lowest('pickup')).toBeLessThan(lowest('sedan'));
    expect(hornOf('fireEngine').level).toBeGreaterThan(hornOf('bus').level);
  });

  it('has notes a horn can sound, under its cutoff, for every car, truck and bike', () => {
    for (const style of styles) {
      const h = hornOf(style);
      expect(h.notes.length, style).toBeGreaterThan(0);
      for (const n of h.notes) expect(n > 100 && n < h.cutoff, style).toBe(true);
      expect(h.low, style).toBeLessThan(h.cutoff);
    }
  });

  it("winds a fire engine's siren slowly up from far lower than a cruiser's wail", () => {
    expect(sirenOf('fireEngine')).toBe('fire');
    expect(sirenOf('wildland')).toBe('fire');
    expect(wail(0, 'fire')).toBeCloseTo(sirens.fire.low, 6);
    expect(wail(sirens.fire.period / 2, 'fire')).toBeCloseTo(sirens.fire.high, 6);
    expect(sirens.fire.low).toBeLessThan(sirens.police.low / 2);
    expect(sirens.fire.period).toBeGreaterThan(2 * sirens.police.period);
  });

  it('sounds none from a school bus or a snowplow, or with the lights off', () => {
    expect(sirenOf('schoolBus')).toBeNull();
    expect(sirenOf('plow')).toBeNull();
    expect(sirenOn(true, 'police')).toBe('police');
    expect(sirenOn(false, 'police')).toBeNull();
    expect(sirenOn(true, undefined)).toBeNull();
    // Another player's vehicle comes as its model's name; an airplane or a name we don't know has no style.
    expect(styleOf('fireEngine')).toBe('fireEngine');
    for (const other of ['plane', 'toString', 'hovercraft', undefined]) expect(styleOf(other)).toBeUndefined();
  });
});
