// The steerable canopy's flight model (specs/54-steerable-canopy.md).
import { describe, expect, it } from 'vitest';
import { canopyLanding, canopyRules, canopyStep, newWing, wingBrakes, type CanopyControls, type Wing } from '../../src/gameplay/canopy';
import { V3 } from '../../src/physics/math';
import { gravity } from '../../src/physics/rigid-body';

const dt = 1 / 60;
const rad = Math.PI / 180;

/** A canopy in flight: its wing, how full it is, your velocity and heading. */
interface Flight {
  wing: Wing;
  open: number;
  velocity: V3;
  yaw: number;
  /** The hardest any step pulled, m/s². */
  peak: number;
}

/** A full canopy settled into its hands-up glide, heading north (−z). */
function gliding(): Flight {
  const f: Flight = { wing: newWing(), open: 1, velocity: new V3(0, -canopyRules.trim.sink, -canopyRules.trim.ahead), yaw: 0, peak: 0 };
  return f;
}

/** Flies `f` for `seconds` on `controls`, in air moving at `air`; calls `each` after every step. */
function fly(f: Flight, controls: CanopyControls, seconds: number, air = new V3(), each?: (t: number) => void) {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    f.open = Math.min(1, f.open + dt / canopyRules.inflate);
    const r = canopyStep(f.wing, f.open, f.velocity, f.yaw, controls, air, dt);
    f.peak = Math.max(f.peak, r.velocity.sub(f.velocity).scale(1 / dt).add(new V3(0, gravity, 0)).length());
    f.velocity = r.velocity;
    f.yaw = r.yaw;
    each?.(t + dt);
  }
  return f;
}

const ahead = (f: Flight) => Math.hypot(f.velocity.x, f.velocity.z);
const sink = (f: Flight) => -f.velocity.y;
const hands = { pull: 0, turn: 0 };

describe('the canopy’s glides', () => {
  it.each([
    ['front risers', -1, canopyRules.risers],
    ['hands up', 0, canopyRules.trim],
    ['full brakes', 1, canopyRules.brakes],
  ] as const)('settles to its glide on %s', (_, pull, want) => {
    const f = fly(gliding(), { pull, turn: 0 }, 12);
    expect(ahead(f)).toBeCloseTo(want.ahead, 0);
    expect(Math.abs(ahead(f) - want.ahead)).toBeLessThan(0.3);
    expect(Math.abs(sink(f) - want.sink)).toBeLessThan(0.3);
  });

  it('the table: 15 and 8 diving, 10 and 4.5 hands up, 4.5 and 3 braked', () => {
    expect(canopyRules.risers).toEqual({ ahead: 15, sink: 8 });
    expect(canopyRules.trim).toEqual({ ahead: 10, sink: 4.5 });
    expect(canopyRules.brakes).toEqual({ ahead: 4.5, sink: 3 });
  });

  it('settles between hands up and full risers with the stick halfway forward', () => {
    const f = fly(gliding(), { pull: -0.5, turn: 0 }, 12);
    expect(ahead(f)).toBeGreaterThan(canopyRules.trim.ahead + 0.5);
    expect(ahead(f)).toBeLessThan(canopyRules.risers.ahead - 0.5);
    expect(sink(f)).toBeGreaterThan(canopyRules.trim.sink + 0.3);
    expect(sink(f)).toBeLessThan(canopyRules.risers.sink - 0.3);
  });

  it('pulls the toggles and risers over 0.4 s', () => {
    const wing = newWing();
    canopyStep(wing, 1, new V3(0, -4.5, -10), 0, { pull: 1, turn: 0 }, new V3(), 0.2);
    expect(wing.pull).toBeCloseTo(0.5, 5);
    canopyStep(wing, 1, new V3(0, -4.5, -10), 0, { pull: 1, turn: 0 }, new V3(), 0.3);
    expect(wing.pull).toBe(1);
  });
});

describe('flaring', () => {
  it('cuts the sink under 1 m/s within 0.8 s of pulling S, then settles to the braked glide', () => {
    const f = gliding();
    let flared = Infinity;
    fly(f, { pull: 1, turn: 0 }, 0.8, new V3(), () => (flared = Math.min(flared, sink(f))));
    expect(flared).toBeLessThan(1);
    fly(f, { pull: 1, turn: 0 }, 3.2);
    expect(Math.abs(sink(f) - canopyRules.brakes.sink)).toBeLessThan(0.3);
  });

  it('climbs for a moment when you flare out of a dive', () => {
    const f = fly(gliding(), { pull: -1, turn: 0 }, 4);
    let up = -Infinity;
    fly(f, { pull: 1, turn: 0 }, 1.5, new V3(), () => (up = Math.max(up, f.velocity.y)));
    expect(up).toBeGreaterThan(0.5);
  });

  it('never stalls, however long S is held', () => {
    const f = fly(gliding(), { pull: 1, turn: 0 }, 60);
    expect(Math.abs(sink(f) - canopyRules.brakes.sink)).toBeLessThan(0.1);
    expect(Math.abs(ahead(f) - canopyRules.brakes.ahead)).toBeLessThan(0.1);
  });
});

describe('turning', () => {
  it('banks and turns right on D, sinking faster', () => {
    const f = fly(gliding(), { pull: 0, turn: 1 }, 5);
    // Forward is (−sin yaw, −cos yaw): turning right makes the yaw go down.
    expect(f.yaw).toBeLessThan(-2.5);
    expect(f.wing.bank).toBeGreaterThan(40 * rad);
    expect(f.wing.bank).toBeLessThanOrEqual(45 * rad + 1e-9);
    expect(sink(f)).toBeGreaterThan(5);
    expect(sink(f)).toBeLessThan(7);
  });

  it('turns left on A', () => {
    const f = fly(gliding(), { pull: 0, turn: -1 }, 3);
    expect(f.yaw).toBeGreaterThan(1);
    expect(f.wing.bank).toBeLessThan(-30 * rad);
  });

  it('builds speed in a diving turn', () => {
    const f = fly(gliding(), { pull: -1, turn: 1 }, 4);
    expect(sink(f)).toBeGreaterThan(9);
  });

  it('banks half as far with the brakes on', () => {
    const f = fly(gliding(), { pull: 1, turn: 1 }, 5);
    expect(f.wing.bank).toBeGreaterThan(20 * rad);
    expect(f.wing.bank).toBeLessThan(25 * rad);
  });

  it('pulls one side’s toggle at a time', () => {
    const wing: Wing = { ...newWing(), pull: 0, turn: 1 };
    expect(wingBrakes(wing)).toEqual({ left: 0, right: 1 });
    expect(wingBrakes({ ...wing, pull: 1, turn: 0 })).toEqual({ left: 1, right: 1 });
    expect(wingBrakes({ ...wing, pull: -1, turn: -1 })).toEqual({ left: 1, right: 0 });
  });
});

describe('opening', () => {
  it('slows you from 120 mph without pulling over 4 g, and settles into the glide', () => {
    const f: Flight = { wing: newWing(), open: 0, velocity: new V3(0, -53.6, 0), yaw: 0, peak: 0 };
    fly(f, hands, 3);
    expect(f.peak).toBeLessThanOrEqual(canopyRules.shock + 1e-6);
    expect(canopyRules.shock).toBeCloseTo(4 * gravity, 5);
    expect(sink(f)).toBeLessThan(6);
    fly(f, hands, 5);
    expect(Math.abs(sink(f) - canopyRules.trim.sink)).toBeLessThan(1);
    expect(Math.abs(ahead(f) - canopyRules.trim.ahead)).toBeLessThan(1);
  });

  it('flies off the way you face when opened falling straight down', () => {
    const f: Flight = { wing: newWing(), open: 0, velocity: new V3(0, -53.6, 0), yaw: Math.PI / 2, peak: 0 };
    fly(f, hands, 6);
    // Facing west (yaw π/2): forward is −x.
    expect(f.velocity.x).toBeLessThan(-5);
    expect(Math.abs(f.velocity.z)).toBeLessThan(0.5);
  });
});

describe('the wind', () => {
  it('faces into the air it flies through, and drifts with the wind', () => {
    // A 5 m/s wind blowing toward the west.
    const air = new V3(-5, 0, 0);
    const f = gliding();
    f.velocity = f.velocity.add(air);
    fly(f, hands, 10, air);
    expect(Math.abs(f.yaw)).toBeLessThan(2 * rad);
    expect(f.velocity.x).toBeCloseTo(-5, 1);
    expect(f.velocity.z).toBeCloseTo(-canopyRules.trim.ahead, 0);
  });

  it('goes backward over the ground into a wind stronger than its glide', () => {
    const air = new V3(0, 0, 16);
    const f = gliding();
    f.velocity = f.velocity.add(air);
    fly(f, hands, 10, air);
    expect(Math.abs(f.yaw)).toBeLessThan(2 * rad);
    expect(f.velocity.z).toBeGreaterThan(5);
  });

  it('rises in a thermal', () => {
    const f = fly(gliding(), hands, 10, new V3(0, 6, 0));
    expect(f.velocity.y).toBeGreaterThan(1);
  });
});

describe('landing', () => {
  it('is unhurt hands up in still air', () => {
    expect(canopyLanding({ open: 1, sink: canopyRules.trim.sink, speed: canopyRules.trim.ahead })).toEqual({ hurt: 0, tumble: false, flare: false });
  });

  it('hurts landing out of a dive, and more out of a diving turn', () => {
    const dive = canopyLanding({ open: 1, sink: 8, speed: 15 });
    expect(dive.tumble).toBe(true);
    expect(dive.hurt).toBeGreaterThan(15);
    expect(dive.hurt).toBeLessThan(40);
    expect(canopyLanding({ open: 1, sink: 10, speed: 15 }).hurt).toBeGreaterThan(60);
  });

  it('calls a touchdown under 2.5 m/s of sink a flare', () => {
    expect(canopyLanding({ open: 1, sink: 1.5, speed: 6 })).toEqual({ hurt: 0, tumble: false, flare: true });
    // Hurt, it isn't one: braked, but downwind in a storm.
    expect(canopyLanding({ open: 1, sink: 1.5, speed: 20 }).flare).toBe(false);
  });

  it('judges a canopy still filling as a free fall', () => {
    expect(canopyLanding({ open: 0.5, sink: 3, speed: 3 })).toEqual({ hurt: 0, tumble: false, flare: false });
    const fast = canopyLanding({ open: 0.5, sink: 3, speed: 15 });
    expect(fast.tumble).toBe(true);
    expect(fast.hurt).toBeCloseTo(0.45 * 11 ** 2, 5);
    expect(canopyLanding({ open: 0, sink: 1, speed: 3 }).flare).toBe(false);
  });
});
