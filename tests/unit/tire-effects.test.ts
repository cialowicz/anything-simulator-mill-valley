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

describe("what's heard of the tires (specs/10-sound.md#tires)", () => {
  const rolling: TireContact = { ...spinning, skidding: false, slide: 0 };
  const four = (each: TireContact) => [0, 1, 2, 3].map((i) => ({ ...each, front: i < 2 }));

  it('drums on pavement by how much of the car rolls on it: none in the air, on dirt or in snow', () => {
    expect(tireSound(four(rolling), 20).tires.rolling).toBeCloseTo(1, 6);
    expect(tireSound([...four(rolling).slice(0, 2), ...four(dirt).slice(2)], 20).tires.rolling).toBeCloseTo(0.5, 6);
    for (const off of [{ ...rolling, contact: false }, dirt, { ...rolling, snow: { condition: 'packed' as const, depth: 0.1 } }]) expect(tireSound(four(off), 20).tires.rolling).toBe(0);
  });

  it('tells which end slides, and how fast', () => {
    const wheels = four(rolling).map((w) => (w.front ? w : { ...w, skidding: true, slide: 6 }));
    const { tires, skid } = tireSound(wheels, 20);
    expect(tires.front.amount).toBe(0);
    expect(tires.rear.amount).toBeCloseTo(skid, 6);
    expect(tires.rear.slip).toBeCloseTo(0.5, 6);
    // All four flat out are no louder than an axle's.
    const all = tireSound(four(spinning), 20);
    expect(all.tires.front.amount + all.tires.rear.amount).toBeCloseTo(1, 6);
  });

  it('sings near its grip without sliding, and is hushed by a wet road', () => {
    const near = tireSound(four({ ...rolling, effort: 1 }), 20);
    expect(near.tires.front.amount).toBeGreaterThan(0);
    expect(near.tires.front.slip).toBe(0);
    // Only a song: it was louder than the engine on light gas.
    expect(near.skid).toBeLessThan(0.3 * tireSound(four(spinning), 20).skid);
    const wet = tireSound(four({ ...spinning, wetness: 1 }), 20);
    expect(wet.skid).toBeLessThan(0.5 * tireSound(four(spinning), 20).skid);
    expect(wet.tires.wet).toBeCloseTo(1, 6);
  });
});
