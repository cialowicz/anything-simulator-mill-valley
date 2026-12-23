// Glow Watch, the second act's second mission (specs/49-the-tide-things.md#glow-watch): spotting
// the green glows from the air, the calls that point the way, and Pilot Frank riding along.
import { describe, expect, it } from 'vitest';
import { clockPosition, FrankRide, GlowCalls, glowRules, spotGlow, type CallView, type Glow } from '../../src/gameplay/glow-watch';
import type { RideView } from '../../src/gameplay/rides';

const glows: Glow[] = [
  { x: 0, z: -5000, name: 'Muir Beach' },
  { x: -8000, z: 0, name: 'Stinson Beach' },
  { x: -12000, z: 0, name: 'Bolinas Lagoon' },
];

describe('clock positions', () => {
  // Forward is (−sin yaw, −cos yaw): yaw 0 heads to −z.
  const me = { x: 0, z: 0 };
  it('says twelve straight ahead, three to the right, six behind and nine to the left', () => {
    expect(clockPosition(0, me, { x: 0, z: -100 })).toBe(12);
    expect(clockPosition(0, me, { x: 100, z: 0 })).toBe(3);
    expect(clockPosition(0, me, { x: 0, z: 100 })).toBe(6);
    expect(clockPosition(0, me, { x: -100, z: 0 })).toBe(9);
    expect(clockPosition(0, me, { x: 100, z: -173 })).toBe(1);
  });

  it('turns with your heading', () => {
    // Heading to −x (yaw π/2): −z is now on your right.
    expect(clockPosition(Math.PI / 2, me, { x: 0, z: -100 })).toBe(3);
    expect(clockPosition(Math.PI / 2, me, { x: -100, z: 0 })).toBe(12);
  });
});

describe('spotting a glow', () => {
  it('needs you 30 m up and within 600 m across, once each', () => {
    const g = glows[0];
    expect(spotGlow(glows, [], { x: g.x, z: g.z + 100 }, 5)).toBeNull();
    expect(spotGlow(glows, [], { x: g.x, z: g.z + glowRules.spot + 50 }, 200)).toBeNull();
    expect(spotGlow(glows, [], { x: g.x, z: g.z + 500 }, glowRules.above + 1)).toBe(0);
    expect(spotGlow(glows, [0], { x: g.x, z: g.z + 500 }, 200)).toBeNull();
  });
});

describe('the calls', () => {
  const view = (more: Partial<CallView> = {}): CallView => ({ on: true, air: true, busy: false, me: { x: 0, z: 0, yaw: 0 }, glows, spotted: [], aboard: true, ...more });
  const listen = (calls: GlowCalls, seconds: number, v: CallView) => {
    const heard: { t: number; text: string }[] = [];
    for (let t = 0.1; t <= seconds + 1e-9; t += 0.1) {
      const c = calls.update(0.1, v);
      if (c) heard.push({ t, text: c });
    }
    return heard;
  };

  it('come 3 s after you are up, then every 15 s, naming the nearest glow not spotted', () => {
    const calls = new GlowCalls();
    const heard = listen(calls, 34, view());
    expect(heard.map((h) => Math.round(h.t))).toEqual([3, 18, 33]);
    expect(heard[0].text).toBe("Frank: Green glow at twelve o'clock, 5.0 km. That's Muir Beach!");
    // With Muir Beach spotted, Stinson is next.
    const later = new GlowCalls();
    expect(listen(later, 4, view({ spotted: [0] }))[0].text).toBe("Frank: Green glow at nine o'clock, 8.0 km. That's Stinson Beach!");
  });

  it('come over the radio when Frank is not aboard', () => {
    const calls = new GlowCalls();
    expect(listen(calls, 4, view({ aboard: false }))[0].text).toMatch(/^📻 Pilot Frank: Green glow at twelve o'clock/);
  });

  it('say to look down within 600 m', () => {
    const calls = new GlowCalls();
    expect(listen(calls, 4, view({ me: { x: 0, z: -4700, yaw: 0 } }))[0].text).toBe('Frank: Right below us! Muir Beach!');
  });

  it('never come on the ground, before the briefing, or over another message', () => {
    expect(listen(new GlowCalls(), 20, view({ air: false }))).toEqual([]);
    expect(listen(new GlowCalls(), 20, view({ on: false }))).toEqual([]);
    expect(listen(new GlowCalls(), 20, view({ busy: true }))).toEqual([]);
    // Back on the ground and up again: 3 s after you're up.
    const calls = new GlowCalls();
    listen(calls, 5, view());
    listen(calls, 2, view({ air: false }));
    expect(listen(calls, 4, view()).map((h) => Math.round(h.t))).toEqual([3]);
  });

  it('stop once all three are spotted', () => {
    expect(listen(new GlowCalls(), 20, view({ spotted: [0, 1, 2] }))).toEqual([]);
  });
});

describe('Pilot Frank', () => {
  const post = { x: 0, z: 0 };
  const view = (more: Partial<RideView> = {}): RideView => ({ on: true, taken: false, post, you: { x: 10, z: 0 }, driving: null, vehicle: () => null, ...more });
  const craft = (id: string, x: number, z: number, seats = 1, fit = true) => ({ id, x, z, seats, fit });

  it('gets into an aircraft with a free seat within 30 m of him, after the briefing only', () => {
    const frank = new FrankRide();
    expect(frank.step(view({ on: false, driving: craft('plane', 5, 0) })).joined).toBeFalsy();
    expect(frank.step(view({ driving: craft('plane', glowRules.board + 5, 0) })).joined).toBeFalsy();
    expect(frank.step(view({ driving: craft('glider', 5, 0, 0) })).joined).toBeFalsy();
    expect(frank.step(view({ taken: true, driving: craft('plane', 5, 0) })).joined).toBeFalsy();
    expect(frank.with).toBe(false);
    expect(frank.step(view({ driving: craft('plane', 5, 0) })).joined).toBe(true);
    expect(frank.aboard).toBe('plane');
  });

  it('waits in the aircraft you got out of, moves to the next you take near it, and when it is over stays until you get out', () => {
    const frank = new FrankRide();
    frank.step(view({ driving: craft('plane', 5, 0) }));
    // Out on foot: he stays in it.
    const parked = (id: string) => (id === 'plane' ? { x: 5, z: 0, fit: true } : null);
    frank.step(view({ vehicle: parked }));
    expect(frank.aboard).toBe('plane');
    // Into the helicopter beside it.
    frank.step(view({ driving: craft('heli', 20, 0), vehicle: parked }));
    expect(frank.aboard).toBe('heli');
    // The last glow spotted, high over the coast: he's still in his seat.
    expect(frank.step(view({ on: false, driving: craft('heli', 9000, 0) })).stayed).toBe(true);
    expect(frank.aboard).toBe('heli');
    frank.step(view({ on: false, you: { x: 9002, z: 0 }, vehicle: () => ({ x: 9000, z: 0, fit: true }) }));
    expect(frank.with).toBe(false);
    expect(frank.aboard).toBeNull();
  });
});
