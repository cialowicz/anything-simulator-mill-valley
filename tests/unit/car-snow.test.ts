import { describe, expect, it } from 'vitest';
import { carSnowRules, stepCarSnow, type CarSnow } from '../../src/gameplay/snow';
import { gradient, mix } from '../../src/world/lowpoly';
import { carModel } from '../../src/world/models/vehicles';
import { isGlass, keepSnowOffGlass, snowless } from '../../src/world/models/glass';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';

// specs/48-seasons.md#snow-on-vehicles
describe('snow on vehicles', () => {
  const run = (s: CarSnow, weather: Parameters<typeof stepCarSnow>[1], seconds: number) => {
    for (let t = 0; t < seconds; t += 0.1) s = stepCarSnow(s, weather, 0.1);
    return s;
  };
  const night = { winter: true, falling: false, sunUp: false, sunny: false };
  const snowing = { ...night, falling: true };

  it('settles only once it has been snowing for 30 s, then covers them', () => {
    let s: CarSnow = { amount: 0, snowingFor: 0 };
    s = run(s, snowing, carSnowRules.settleAfter - 1);
    expect(s.amount).toBe(0);
    s = run(s, snowing, carSnowRules.settle + 2);
    expect(s.amount).toBe(1);
    // A flurry under 30 s leaves nothing: the wait starts over.
    s = run({ amount: 0, snowingFor: 0 }, snowing, 20);
    s = run(s, night, 1);
    s = run(s, snowing, 20);
    expect(s.amount).toBe(0);
  });

  it('stays through the night once it stops, and melts away after sunrise or under a sunny sky', () => {
    const covered: CarSnow = { amount: 1, snowingFor: 0 };
    expect(run(covered, night, 600).amount).toBe(1);
    const morning = run(covered, { ...night, sunUp: true }, carSnowRules.melt / 2);
    expect(morning.amount).toBeGreaterThan(0.3);
    expect(morning.amount).toBeLessThan(0.7);
    expect(run(covered, { ...night, sunUp: true }, carSnowRules.melt + 1).amount).toBe(0);
    expect(run(covered, { ...night, sunny: true }, carSnowRules.melt + 1).amount).toBe(0);
    // Still snowing in the day: it stays.
    expect(run({ amount: 1, snowingFor: 60 }, { ...snowing, sunUp: true }, 120).amount).toBe(1);
  });

  it('is gone in summer', () => {
    expect(stepCarSnow({ amount: 1, snowingFor: 100 }, { ...snowing, winter: false }, 0.1)).toEqual({ amount: 0, snowingFor: 0 });
  });

  const cars = Object.entries(specs).filter(([, s]) => s.kind === 'car') as [string, CarSpec][];
  it.each(cars)('keeps snow off the %s’s glass and cabin interior', (_, spec) => {
    const model = carModel(spec);
    keepSnowOffGlass(model);
    const b = model.body;
    const flagged = (v: number) => snowless(b.colors[v * 4 + 3]);
    for (const p of model.panes ?? []) for (let v = p.start; v < p.end; v++) expect(flagged(v)).toBe(true);
    // Only the panes, glass and upward-facing dark cabin deck may be flagged.
    const inPane = new Set((model.panes ?? []).flatMap((p) => Array.from({ length: p.end - p.start }, (_, i) => p.start + i)));
    const deck = gradient(0x3e3b38);
    let paintUp = 0;
    for (let v = 0; v < b.vertexCount; v++) {
      const glassy = inPane.has(v) || isGlass(b.colors[v * 4], b.colors[v * 4 + 1], b.colors[v * 4 + 2]);
      if (flagged(v)) {
        if (!glassy) {
          const level = (b.positions[v * 3 + 1] - spec.clearance) / (spec.height - spec.clearance);
          const color = mix(deck.bottom, deck.top, level);
          expect(b.colors.slice(v * 4, v * 4 + 3)).toEqual([color >> 16, (color >> 8) & 255, color & 255]);
          expect(b.normals[v * 3 + 1]).toBeGreaterThan(0.8);
          expect(b.positions[v * 3 + 1]).toBeLessThan(spec.eye[1]);
        }
      } else if (b.normals[v * 3 + 1] > 0.95) paintUp++;
    }
    expect(paintUp).toBeGreaterThan(20);
    // Marking twice changes nothing, and the depth layers underneath are kept.
    const before = [...b.colors];
    keepSnowOffGlass(model);
    expect([...b.colors]).toEqual(before);
    for (let v = 0; v < b.vertexCount; v++) expect((255 - b.colors[v * 4 + 3]) % 128).toBeLessThan(64);
  });
});
