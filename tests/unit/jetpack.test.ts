import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { Simulation } from '../../src/gameplay/simulation';
import { jetpackRules, jetpackStep, newPack, type JetControls } from '../../src/gameplay/jetpack';
import { hold, testLayout } from './helpers';
import { parsePose, type FootPose } from '../../src/net/presence';

// The jet pack (specs/43-flight-challenges.md#the-jet-pack).
const dt = 1 / 120;
const g = 9.81;
const still = new V3();

/** Flies a free pack (no ground) for `seconds`, returning its velocity and how far it went. */
function fly(seconds: number, controls: Partial<JetControls> | ((t: number) => Partial<JetControls>), start = new V3(), air = still, each?: (t: number, v: V3) => void) {
  const pack = newPack();
  let v = start;
  let at = new V3();
  for (let t = 0; t < seconds; t += dt) {
    const c = { full: false, hover: false, ahead: 0, side: 0, ...(typeof controls === 'function' ? controls(t) : controls) };
    v = jetpackStep(pack, v, 0, c, air, dt, false);
    at = at.addScaled(v, dt);
    each?.(t, v);
  }
  return { pack, v, at };
}

describe('the jet pack in the air', () => {
  it('climbs at full thrust: faster than 8 m/s after 5 s', () => {
    const { v } = fly(5, { full: true });
    expect(v.y).toBeGreaterThan(8);
  });

  it('settles a fall into a hover at hover thrust, and holds you still from a standstill', () => {
    const { v } = fly(8, { hover: true }, new V3(0, -10, 0));
    expect(Math.abs(v.y)).toBeLessThan(2);
    // Hovering from a standstill: once the thrust has built, it carries exactly your weight.
    const pack = newPack();
    pack.thrust = jetpackRules.hover;
    let u = new V3(),
      y = 0;
    for (let t = 0; t < 10; t += dt) {
      u = jetpackStep(pack, u, 0, { full: false, hover: true, ahead: 0, side: 0 }, still, dt, false);
      y += u.y * dt;
    }
    expect(Math.abs(y)).toBeLessThan(1);
  });

  it('falls with no thrust, no faster than 42 m/s', () => {
    const { v } = fly(30, {});
    expect(v.y).toBeLessThan(-35);
    expect(v.y).toBeGreaterThan(-42);
  });

  it('leaning full forward at full thrust, reaches 25–35 m/s across', () => {
    const { v } = fly(30, { full: true, ahead: 1 });
    const across = Math.hypot(v.x, v.z);
    expect(across).toBeGreaterThan(25);
    expect(across).toBeLessThan(35);
    // Forward is the way it faces: yaw 0 faces north (-z).
    expect(v.z).toBeLessThan(-20);
  });

  it('builds the thrust within 0.3 s, and the lean to 25° in 0.3 s, straightening within 0.5 s', () => {
    const pack = newPack();
    let v = new V3();
    for (let t = 0; t < 0.3; t += dt) v = jetpackStep(pack, v, 0, { full: true, hover: false, ahead: 1, side: 0 }, still, dt, false);
    expect(pack.thrust).toBeCloseTo(jetpackRules.full, 5);
    expect(pack.pitch).toBeCloseTo(jetpackRules.lean, 5);
    for (let t = 0; t < 0.5; t += dt) v = jetpackStep(pack, v, 0, { full: false, hover: false, ahead: 0, side: 0 }, still, dt, false);
    expect(pack.pitch).toBeCloseTo(0, 5);
    expect(pack.thrust).toBe(0);
    expect(jetpackRules.lean).toBeCloseTo((25 * Math.PI) / 180, 6);
  });

  it('empties a full tank in 150 s at full thrust and 225 s hovering, and gives no thrust empty', () => {
    const full = fly(149, { full: true });
    expect(full.pack.fuel).toBeGreaterThan(0);
    const empty = fly(151, { full: true });
    expect(empty.pack.fuel).toBe(0);
    expect(empty.pack.thrust).toBe(0);
    // Hovering still, from a standstill high up.
    const hovering = (s: number) => {
      const pack = newPack();
      pack.thrust = jetpackRules.hover;
      let v = new V3();
      for (let t = 0; t < s; t += dt) v = jetpackStep(pack, v, 0, { full: false, hover: true, ahead: 0, side: 0 }, still, dt, false);
      return pack.fuel;
    };
    expect(hovering(223)).toBeGreaterThan(0);
    expect(hovering(227)).toBe(0);
  });

  it("won't burn in the water", () => {
    const pack = newPack();
    let v = new V3();
    for (let t = 0; t < 1; t += dt) v = jetpackStep(pack, v, 0, { full: true, hover: false, ahead: 0, side: 0 }, still, dt, true);
    expect(pack.thrust).toBe(0);
    expect(pack.fuel).toBe(1);
  });

  it('drifts with moving air', () => {
    const { v } = fly(20, { hover: true }, new V3(), new V3(5, 0, 0));
    expect(v.x).toBeGreaterThan(1.5);
    expect(v.x).toBeLessThan(5);
    expect(g).toBeCloseTo(9.81);
  });
});

describe('wearing the jet pack', () => {
  const rack = { name: 'Airfield', x: 0, z: -6, yaw: 0 };
  const far = { name: 'Hill', x: 200, z: 200, yaw: 0 };
  const game = () => {
    const sim = new Simulation(flatWorld({ surface: 'pavement' }), { ...testLayout(), jetpackRacks: [rack, far] });
    sim.resume();
    return sim;
  };
  /** Walks up to the rack and straps it on. */
  const strapOn = (sim: Simulation) => {
    Object.assign(sim.walker, { x: rack.x, z: rack.z + 1.5 });
    sim.interact();
    expect(sim.jetpack!.worn).toBe(true);
  };

  it('straps on at the rack with E, full of fuel, leaving the rack empty', () => {
    const sim = game();
    expect(sim.jetpack!.worn).toBe(false);
    expect(sim.jetpack!.home).toBe(true);
    strapOn(sim);
    expect(sim.jetpack!.pack.fuel).toBe(1);
    expect(sim.jetpack!.home).toBe(false);
    expect(sim.mode).toBe('foot');
  });

  it('straps on from whichever rack you are beside, leaving only that one empty', () => {
    const sim = game();
    expect([sim.rackHolds(0), sim.rackHolds(1)]).toEqual([true, true]);
    Object.assign(sim.walker, { x: far.x, z: far.z + 1.5 });
    sim.interact();
    expect(sim.jetpack!.worn).toBe(true);
    expect([sim.rackHolds(0), sim.rackHolds(1)]).toEqual([true, false]);
  });

  it("sends the pack you left behind home when you take another rack's", () => {
    const sim = game();
    strapOn(sim);
    Object.assign(sim.walker, { x: 100, z: 100 });
    hold(sim, [], 0.2);
    sim.toggleGear();
    Object.assign(sim.walker, { x: far.x, z: far.z + 1.5 });
    sim.jetpack!.pack.fuel = 0.2;
    sim.interact();
    expect(sim.jetpack!.worn).toBe(true);
    expect(sim.jetpack!.pack.fuel).toBe(1);
    expect(sim.jetpack!.at).toBeNull();
    expect([sim.rackHolds(0), sim.rackHolds(1)]).toEqual([true, false]);
  });

  it('hangs it up with G beside a rack, refueled, ready to strap on again', () => {
    const sim = game();
    strapOn(sim);
    sim.jetpack!.pack.fuel = 0.3;
    Object.assign(sim.walker, { x: far.x + 1.5, z: far.z });
    hold(sim, [], 0.2);
    sim.toggleGear();
    expect(sim.jetpack!.worn).toBe(false);
    expect(sim.jetpack!.at).toBeNull();
    expect([sim.rackHolds(0), sim.rackHolds(1)]).toEqual([true, true]);
    sim.interact();
    expect(sim.jetpack!.pack.fuel).toBe(1);
    expect(sim.rackHolds(1)).toBe(false);
  });

  it("puts weapons away and won't draw one while it's on", () => {
    const sim = game();
    sim.selectWeapon('pistol');
    strapOn(sim);
    expect(sim.armory.current).toBeNull();
    sim.selectWeapon('rifle');
    expect(sim.armory.current).toBeNull();
  });

  it('sets it down with G on the ground, straps it on again with E beside it, and sends it home from 400 m away', () => {
    const sim = game();
    strapOn(sim);
    Object.assign(sim.walker, { x: 50, z: 50 });
    hold(sim, [], 0.2);
    sim.toggleGear();
    expect(sim.jetpack!.worn).toBe(false);
    expect(sim.jetpack!.at).toMatchObject({ x: 50, z: 50 });
    sim.interact();
    expect(sim.jetpack!.worn).toBe(true);
    sim.toggleGear();
    Object.assign(sim.walker, { x: 50, z: 500 });
    hold(sim, [], 0.5);
    expect(sim.jetpack!.at).toBeNull();
    expect(sim.rackHolds(0)).toBe(true);
    expect(sim.jetpack!.home).toBe(true);
    expect(sim.jetpack!.pack.fuel).toBe(1);
  });

  it('sets it down when you get into a car', () => {
    const sim = game();
    strapOn(sim);
    const p = sim.entryPoint('maluch', -1);
    Object.assign(sim.walker, { x: p.x, z: p.z });
    sim.interact();
    expect(sim.mode).toBe('maluch');
    expect(sim.jetpack!.worn).toBe(false);
    expect(sim.jetpack!.at).not.toBeNull();
  });

  it('lifts off with Space and climbs while it is held, burning fuel', () => {
    const sim = game();
    strapOn(sim);
    hold(sim, ['Space'], 3);
    expect(sim.walker.y).toBeGreaterThan(5);
    expect(sim.walker.airborne).toBe(true);
    expect(sim.jetpack!.pack.fuel).toBeLessThan(1);
    // Hovering, and leaning forward to move off.
    const y = sim.walker.y;
    hold(sim, ['ShiftLeft'], 3);
    expect(Math.abs(sim.walker.y - y)).toBeLessThan(25);
    const z = sim.walker.z;
    hold(sim, ['Space', 'KeyW'], 2);
    expect(sim.walker.z).toBeLessThan(z - 5);
  });

  it('walks away from a soft landing, and is knocked flat landing at 15 m/s', () => {
    const soft = game();
    strapOn(soft);
    hold(soft, ['Space'], 1.2);
    hold(soft, ['ShiftLeft'], 6);
    hold(soft, [], 4);
    expect(soft.walker.airborne).toBe(false);
    expect(soft.walker.tumble).toBeNull();
    expect(soft.jetpack!.worn).toBe(true);
    const hard = game();
    strapOn(hard);
    hold(hard, ['Space'], 0.1);
    Object.assign(hard.walker, { y: 30 });
    hard.walker.jet!.velocity = new V3(0, -15, 0);
    hold(hard, [], 3);
    expect(hard.walker.tumble !== null || hard.walker.getUp < 1).toBe(true);
    expect(hard.jetpack!.worn).toBe(true);
  });

  it("burns instead of Steelsuit's flight", () => {
    const sim = game();
    sim.hero = 'steelsuit';
    strapOn(sim);
    hold(sim, ['Space'], 2);
    expect(sim.walker.flight ?? null).toBeNull();
    expect(sim.walker.jet).toBeTruthy();
    expect(sim.walker.y).toBeGreaterThan(2);
  });
});

describe('the jet pack in multiplayer', () => {
  it("sends your pack's thrust, lean and whether you're up on it, and drops a bad one", () => {
    const base: FootPose = { k: 'foot', x: 1, y: 40, z: 2, yaw: 0, fw: 10, sd: 0, vy: 2, air: true, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };
    expect(parsePose({ ...base, jp: [0.8, 0.3, -0.1, 1] })).toMatchObject({ jp: [0.8, 0.3, -0.1, 1] });
    expect(parsePose({ ...base, jp: [3, 0, 0, 1] } as unknown as FootPose)).not.toHaveProperty('jp');
    expect(parsePose({ ...base, jp: [0.5, 0, 0] } as unknown as FootPose)).not.toHaveProperty('jp');
  });
});
