import { describe, expect, it } from 'vitest';
import { crashLayers } from '../../src/audio/events';

const fixed = () => 0.5;

describe('crashes', () => {
  it('crunches metal over a low thud even for a light knock, without glass or debris', () => {
    const light = crashLayers(6, fixed);
    expect(light.hits.map((h) => h.sample)).toEqual(['crash']);
    expect(light.thud).toBeGreaterThan(0);
  });

  it('adds breaking glass, falling debris and a second crumple as hits get harder', () => {
    const names = (impact: number) => crashLayers(impact, fixed).hits.map((h) => h.sample);
    expect(names(9)).toContain('debris');
    expect(names(9)).not.toContain('glass');
    expect(names(14)).toContain('glass');
    expect(names(25).filter((n) => n === 'crash')).toHaveLength(2);
    // Debris falls after the hit, not with it.
    for (const h of crashLayers(25, fixed).hits) if (h.sample === 'debris') expect(h.delay).toBeGreaterThan(0.05);
  });

  it('is louder and heavier for harder hits, and never too loud', () => {
    const soft = crashLayers(6, fixed),
      hard = crashLayers(15, fixed);
    expect(hard.hits[0].level).toBeGreaterThan(soft.hits[0].level);
    expect(hard.thud).toBeGreaterThan(soft.thud);
    for (const impact of [5, 10, 30, 100]) {
      const c = crashLayers(impact, Math.random);
      expect(c.thud).toBeLessThanOrEqual(1);
      for (const h of c.hits) {
        expect(h.level).toBeGreaterThan(0);
        expect(h.level).toBeLessThanOrEqual(1);
        expect(h.delay).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
