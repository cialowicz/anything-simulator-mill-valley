import { describe, expect, it } from 'vitest';
import { NestFx, nestRules, type NestView } from '../../src/gameplay/nest-fight';

// What each device makes of the nest fight it's sent (specs/22-story.md#the-nest-fight): the
// lobs' rings and landings, the puddles they leave, and the slams, against its own player.
const nest = { x: 0, z: 0 };
const view = (more: Partial<NestView> = {}): NestView => ({ stage: 2, pods: 0, lobs: [], puddles: [], slams: 0, ...more });
const foot = (x: number, z: number) => ({ x, z, foot: true });

describe("the nest fight, on a player's device", () => {
  it('lands a lob after its flight: within 3 m it hits you, farther it misses', () => {
    const fx = new NestFx();
    const lob = { id: 1, x: 40, z: 0 };
    expect(fx.step(10, view({ lobs: [lob] }), foot(40, 0), nest)).toEqual({ landed: [] });
    // In the air: a ring where it'll land, filling up.
    expect(fx.rings(10.75)).toEqual([{ x: 40, z: 0, radius: nestRules.lob.radius, done: 0.5 }]);
    expect(fx.step(10 + nestRules.lob.flight - 0.05, view({ lobs: [lob] }), foot(40, 0), nest).hit).toBeUndefined();
    const landed = fx.step(10 + nestRules.lob.flight + 0.01, view({ lobs: [lob] }), foot(41, 2), nest);
    expect(landed.hit).toEqual({ x: 40, z: 0 });
    expect(landed.landed).toEqual([{ x: 40, z: 0 }]);
    // Once only, though the server still lists it a moment.
    expect(fx.step(12, view({ lobs: [lob] }), foot(40, 0), nest)).toEqual({ landed: [] });
    expect(fx.rings(12)).toEqual([]);
    const miss = new NestFx();
    miss.step(10, view({ lobs: [lob] }), foot(40, 0), nest);
    expect(miss.step(12, view({ lobs: [lob] }), foot(44, 0), nest).hit).toBeUndefined();
  });

  it('keeps a puddle slippery for 10 s from when it is first seen', () => {
    const fx = new NestFx();
    fx.step(20, view({ puddles: [{ id: 3, x: 10, z: 10 }] }), foot(90, 0), nest);
    expect(fx.grip(10, 10, 20)).toBe(nestRules.puddle.grip);
    expect(fx.grip(10 + nestRules.puddle.radius + 0.5, 10, 20)).toBe(1);
    expect(fx.grip(10, 10, 20 + nestRules.puddle.life + 0.1)).toBe(1);
    expect(fx.puddles(25)).toEqual([{ x: 10, z: 10, radius: nestRules.puddle.radius, left: 5 }]);
  });

  it('swells, then slams: only those within 9 m are thrown back', () => {
    const near = new NestFx();
    near.step(1, view(), foot(5, 0), nest);
    expect(near.step(2, view({ slams: 1 }), foot(5, 0), nest).slam).toBeUndefined();
    expect(near.swelling(2.5)).toBeCloseTo(0.5, 5);
    expect(near.step(2 + nestRules.slam.warn + 0.01, view({ slams: 1 }), foot(5, 0), nest).slam).toEqual({ x: 1, z: 0 });
    expect(near.swelling(3.5)).toBe(0);
    const far = new NestFx();
    far.step(1, view(), foot(5, 0), nest);
    far.step(2, view({ slams: 1 }), foot(5, 0), nest);
    expect(far.step(3.1, view({ slams: 1 }), foot(nestRules.slam.reach + 1, 0), nest).slam).toBeUndefined();
  });

  it('leaves you be while you are down and for 3 s after you are up, on foot only', () => {
    const lobAt = (id: number) => view({ lobs: [{ id, x: 40, z: 0 }] });
    const down = { ...foot(40, 0), helpless: true };
    const flight = nestRules.lob.flight + 0.01;
    // Goo landing while you're down, and just after, does nothing, but still lands.
    const fx = new NestFx();
    fx.step(10, lobAt(1), down, nest);
    const first = fx.step(10 + flight, lobAt(1), down, nest);
    expect(first.hit).toBeUndefined();
    expect(first.landed).toHaveLength(1);
    fx.step(12, lobAt(2), foot(40, 0), nest);
    expect(fx.step(12 + flight, lobAt(2), foot(40, 0), nest).hit).toBeUndefined();
    // Past the grace since you were last down, it counts again.
    const later = 10 + flight + nestRules.grace + 0.1;
    fx.step(later, lobAt(3), foot(40, 0), nest);
    expect(fx.step(later + flight, lobAt(3), foot(40, 0), nest).hit).toEqual({ x: 40, z: 0 });
    // Nor does a slam.
    const slam = new NestFx();
    slam.step(1, view(), { ...foot(5, 0), helpless: true }, nest);
    slam.step(2, view({ slams: 1 }), foot(5, 0), nest);
    expect(slam.step(3.1, view({ slams: 1 }), foot(5, 0), nest).slam).toBeUndefined();
    // Your vehicle has no such luck.
    const car = new NestFx();
    car.step(9.9, view(), { ...foot(40, 0), helpless: true }, nest);
    car.step(10, lobAt(1), { x: 40, z: 0, foot: false }, nest);
    expect(car.step(10 + flight, lobAt(1), { x: 40, z: 0, foot: false }, nest).hit).toBeDefined();
  });

  it('starts from what it is sent, not from slams it missed before joining', () => {
    const fx = new NestFx();
    fx.step(1, view({ slams: 7 }), foot(5, 0), nest);
    expect(fx.step(3, view({ slams: 7 }), foot(5, 0), nest).slam).toBeUndefined();
  });
});
