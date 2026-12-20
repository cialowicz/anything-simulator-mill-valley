import { describe, expect, it } from 'vitest';
import { mixFor, silentState } from '../../src/audio/mix';
import { wheelDebris } from '../../src/gameplay/graphics';
import { tireSound, tireTrace, type TireContact } from '../../src/gameplay/tire-effects';

const spinning: TireContact = {
  contact: true, load: 3000, preload: 0.1, stiffness: 30000,
  slide: 12, skidding: true, surface: 'pavement', snow: null, wetness: 0,
};
const dirt: TireContact = { ...spinning, surface: 'dirt' };
const hear = (wheels: TireContact[], speed = 0) => mixFor({
  ...silentState, mode: 'car', speed, ...tireSound(wheels, speed),
});

describe('independently turning tires at the ground', () => {
  it('can smoke and squeal at walking pace but a stationary handbrake cannot', () => {
    const spin = tireTrace(spinning, 0)!;
    expect(spin.marking).toBe(true);
    expect(spin.smoke).toBeGreaterThan(0);
    expect(hear([spinning]).squeal).toBeGreaterThan(0);
    const still = { ...spinning, slide: 0, skidding: false };
    expect(tireTrace(still, 0)).toMatchObject({ marking: false, smoke: 0 });
    expect(hear([still]).squeal).toBe(0);
  });

  it('needs a loaded contact for every ground effect, including rolling debris and sound', () => {
    for (const off of [{ load: 0 }, { contact: false }]) {
      expect(tireTrace({ ...spinning, ...off }, 20)).toBeNull();
      expect(hear([{ ...spinning, ...off }, { ...dirt, ...off }], 20)).toMatchObject({ squeal: 0, crunch: 0 });
    }
  });

  it('follows the actual skidding tire on mixed surfaces and respects diminishing load and slip', () => {
    const both = hear([spinning, dirt]);
    expect(both.squeal).toBeGreaterThan(0);
    expect(both.crunch).toBeGreaterThan(0);
    expect(hear([dirt]).squeal).toBe(0);
    expect(hear([{ ...spinning, skidding: false }]).squeal).toBe(0);
    for (const lighter of [{ load: 600 }, { slide: 3 }]) {
      const partial = { ...spinning, ...lighter };
      expect(hear([partial]).squeal).toBeGreaterThan(0);
      expect(hear([partial]).squeal).toBeLessThan(both.squeal);
      expect(tireTrace(partial, 0)!.smoke).toBeLessThan(tireTrace(spinning, 0)!.smoke);
    }
  });

  it('throws dirt from wheelspin at rest, preserves rolling debris and suppresses smoke off dry asphalt', () => {
    const dig = tireTrace(dirt, 0)!;
    expect(wheelDebris(dirt.surface, dig.speed, 0).dust).toBeGreaterThan(0);
    expect(tireTrace({ ...dirt, skidding: false }, 8)!.speed).toBe(8);
    expect(dig).toMatchObject({ smoke: 0, marking: false });
    expect(tireTrace({ ...spinning, wetness: 1 }, 20)!.smoke).toBe(0);
    const snow: TireContact = { ...spinning, snow: { condition: 'packed', depth: 0.1 } };
    expect(tireTrace(snow, 20)).toMatchObject({ smoke: 0, marking: false });
    expect(hear([snow]).squeal).toBe(0);
    expect(tireTrace({ ...spinning, slide: 500 }, 0)!.smoke).toBeLessThanOrEqual(10);
  });
});
