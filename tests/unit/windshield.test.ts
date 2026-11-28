import { describe, expect, it } from 'vitest';
import { Windshield, windshieldRules } from '../../src/gameplay/windshield';

const run = (w: Windshield, seconds: number, s: { rain: number; speed: number; wipers?: boolean }) => {
  for (let t = 0; t < seconds; t += 1 / 30) w.update(1 / 30, { wipers: false, ...s });
};

describe('rain on the windshield', () => {
  it('stays clear without rain, and fills up to its cap in a downpour', () => {
    const dry = new Windshield(1);
    run(dry, 5, { rain: 0, speed: 0 });
    expect(dry.drops.length).toBe(0);
    const wet = new Windshield(1);
    run(wet, 10, { rain: 1, speed: 0 });
    expect(wet.drops.length).toBeGreaterThan(windshieldRules.most / 2);
    expect(wet.drops.length).toBeLessThanOrEqual(windshieldRules.most);
    // Light rain, fewer.
    const light = new Windshield(1);
    run(light, 10, { rain: 0.3, speed: 0 });
    expect(light.drops.length).toBeLessThan(wet.drops.length);
  });

  it('runs down the glass standing still, and is blown up it at speed', () => {
    const still = new Windshield(2);
    run(still, 3, { rain: 1, speed: 0 });
    const sliding = still.drops.filter((d) => d.vy !== 0);
    expect(sliding.length).toBeGreaterThan(0);
    for (const d of sliding) expect(d.vy).toBeGreaterThan(0);
    const fast = new Windshield(2);
    run(fast, 3, { rain: 1, speed: 30 });
    const moving = fast.drops.filter((d) => d.vy !== 0);
    expect(moving.length).toBeGreaterThan(0);
    for (const d of moving) expect(d.vy).toBeLessThan(0);
  });

  it('dries off once the rain stops', () => {
    const w = new Windshield(3);
    run(w, 5, { rain: 1, speed: 0 });
    run(w, windshieldRules.life + 1, { rain: 0, speed: 0 });
    expect(w.drops.length).toBe(0);
  });

  it('wipes the glass clear where the wipers sweep', () => {
    const w = new Windshield(4);
    run(w, 6, { rain: 1, speed: 0 });
    const before = w.drops.filter((d) => d.y > 0.35).length;
    // One full sweep.
    run(w, windshieldRules.wipe, { rain: 0, speed: 0, wipers: true });
    const after = w.drops.filter((d) => d.y > 0.35).length;
    expect(after).toBeLessThan(before * 0.3);
    expect(w.wiper).toBeGreaterThanOrEqual(0);
  });
});
