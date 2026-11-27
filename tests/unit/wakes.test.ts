// Boat wakes (specs/20-water.md#wakes): rings from each hull's stern that line up into a
// Kelvin V, sized by the hull, felt by everyone but their own hull at first, drawn by the
// water shader from the same numbers.
import { describe, expect, it } from 'vitest';
import { Wakes, wakeProfile, wakeRules, wakeShaderSource, wakeSize, wakeSpread, wakeWidth } from '../../src/gameplay/wakes';

/** A hull driven straight along −z from the origin at `v` m/s for `seconds`; returns where it is. */
function drive(wakes: Wakes, owner: string, mass: number, v: number, seconds: number, x = 0) {
  const step = 1 / 60;
  for (let t = 0; t <= seconds + 1e-9; t += step) wakes.trail(owner, x, -v * t, v, mass, t);
  return { x, z: -v * seconds, t: seconds };
}

/** The highest wake crest across the path, between 15 m and 30 m behind the hull. */
function armCrest(wakes: Wakes, at: { x: number; z: number; t: number }) {
  let top = 0;
  for (let back = 15; back <= 30; back += 1) for (let lat = 0; lat <= 30; lat += 0.2) top = Math.max(top, wakes.height(at.x + lat, at.z + back, at.t));
  return top;
}

describe('a wake ring', () => {
  it('spreads at a third of the hull speed, rises over 0.6 s and is gone after 8 s', () => {
    expect(wakeSpread(15)).toBeCloseTo(5, 9);
    expect(wakeSpread(0.5)).toBeGreaterThan(0);
    expect(wakeWidth(0)).toBeCloseTo(1.2, 9);
    expect(wakeWidth(15)).toBeCloseTo(0.6 + 0.18 * 15, 9);
    expect(wakeWidth(40)).toBeCloseTo(4, 9);
    const wakes = new Wakes();
    wakes.add('a', 0, 0, 0, 0.3, 15);
    // Its crest sits at the ring's radius.
    const crestAt = (t: number) => {
      let best = { d: 0, h: -Infinity };
      for (let d = 0; d < 60; d += 0.05) {
        const h = wakes.height(d, 0, t);
        if (h > best.h) best = { d, h };
      }
      return best;
    };
    expect(crestAt(2).d).toBeCloseTo(wakeSpread(15) * 2, 0);
    expect(crestAt(4).d).toBeCloseTo(wakeSpread(15) * 4, 0);
    expect(crestAt(0.1).h).toBeLessThan(crestAt(0.6).h * 0.2);
    expect(crestAt(wakeRules.life - 0.05).h).toBeLessThan(0.01);
    expect(wakes.active(wakeRules.life + 0.01)).toHaveLength(0);
    for (let d = 0; d < 80; d += 0.5) expect(wakes.height(d, 0, wakeRules.life + 0.01)).toBe(0);
  });

  it('is a crest with a shallower trough inside it', () => {
    expect(wakeProfile(0)).toBeGreaterThan(0.9);
    let trough = 0;
    for (let u = -4.5; u < 0; u += 0.01) trough = Math.min(trough, wakeProfile(u));
    expect(trough).toBeLessThan(-0.2);
    expect(-trough).toBeLessThan(wakeProfile(0));
    expect(wakeProfile(3.01)).toBe(0);
    expect(wakeProfile(-4.51)).toBe(0);
  });

  it('grows with the cube root of the hull, and to full size by 6 m/s', () => {
    expect(wakeSize(8000) / wakeSize(1000)).toBeCloseTo(2, 6);
    const slow = new Wakes(),
      fast = new Wakes();
    slow.trail('a', 0, 0, 3, 1300, 0);
    fast.trail('a', 0, 0, 9, 1300, 0);
    expect(slow.active(0)[0].amp).toBeCloseTo(fast.active(0)[0].amp / 2, 6);
    expect(fast.active(0)[0].amp).toBeCloseTo(wakeSize(1300), 6);
  });
});

describe('a wake behind a hull', () => {
  it('drops sources at most 6 m apart and at least every 0.6 s, and none slower than 2 m/s', () => {
    const wakes = new Wakes();
    drive(wakes, 'fast', 1300, 25, 6);
    const zs = wakes
      .active(6)
      .map((s) => s.z)
      .sort((a, b) => a - b);
    for (let i = 1; i < zs.length; i++) expect(zs[i] - zs[i - 1]).toBeLessThanOrEqual(6 + 0.5);
    const slow = new Wakes();
    drive(slow, 'slow', 1300, 2.5, 6);
    const ts = slow
      .active(6)
      .map((s) => s.t0)
      .sort((a, b) => a - b);
    for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeLessThanOrEqual(0.6 + 1 / 60 + 1e-9);
    const idle = new Wakes();
    drive(idle, 'idle', 1300, 1.5, 6);
    expect(idle.active(6)).toHaveLength(0);
  });

  it('forms arms 19.5° off its path', () => {
    const wakes = new Wakes();
    const at = drive(wakes, 'boat', 1300, 15, 12);
    for (const back of [30, 45, 60]) {
      let best = { lat: 0, h: -Infinity };
      for (let lat = 0; lat <= 40; lat += 0.1) {
        const h = wakes.height(at.x + lat, at.z + back, at.t);
        if (h > best.h) best = { lat, h };
      }
      const angle = (Math.atan2(best.lat, back) * 180) / Math.PI;
      expect(angle).toBeGreaterThan(19.5 - 3);
      expect(angle).toBeLessThan(19.5 + 3);
    }
    // Nothing outside the V, well clear of the arms.
    for (let lat = 25; lat <= 40; lat += 1) expect(Math.abs(wakes.height(at.x + lat, at.z + 30, at.t))).toBeLessThan(0.01);
  });

  it.each([
    ['jet ski', 450, 25, 0.25],
    ['bowrider', 1300, 15, 0.35],
    ['cruiser', 12000, 15, 0.7],
    ['sailboat', 1600, 3, 0.1],
  ])('stands about as high as the table behind a %s', (_, mass, v, crest) => {
    const wakes = new Wakes();
    const at = drive(wakes, 'boat', mass, v, 12);
    const top = armCrest(wakes, at);
    expect(top).toBeGreaterThan(crest * 0.6);
    expect(top).toBeLessThan(crest * 1.4);
  });

  it("isn't felt by its own hull for 1.5 s, but older rings catch up with it", () => {
    const wakes = new Wakes();
    wakes.add('mine', 0, 0, 0, 0.3, 6);
    const young = 1,
      old = 2;
    const r = (t: number) => wakeSpread(6) * t;
    expect(wakes.height(r(young), 0, young, 'mine')).toBe(0);
    expect(wakes.height(r(young), 0, young, 'theirs')).toBeGreaterThan(0.05);
    expect(wakes.height(r(old), 0, old, 'mine')).toBeGreaterThan(0.05);
    expect(wakes.height(r(old), 0, old, 'mine')).toBeCloseTo(wakes.height(r(old), 0, old), 9);
  });

  it('keeps the newest 256 sources', () => {
    const wakes = new Wakes();
    for (let i = 0; i < 300; i++) wakes.add('a', i, 0, i * 0.001, 0.1, 10);
    const left = wakes.active(0.3);
    expect(left).toHaveLength(wakeRules.max);
    expect(left.some((s) => s.x < 300 - wakeRules.max)).toBe(false);
  });

  it('forgets a hull it no longer tracks, so a towed boat starts a fresh trail', () => {
    const wakes = new Wakes();
    wakes.trail('a', 0, 0, 10, 1300, 0);
    wakes.forget('a');
    // Far away and only just after: a new trail starts there rather than bridging the gap.
    wakes.trail('a', 500, 0, 10, 1300, 0.01);
    expect(wakes.active(0.01).filter((s) => s.x === 500)).toHaveLength(1);
  });
});

describe('the wake shader', () => {
  it('draws the 48 sources nearest the camera, with the same height the game uses', () => {
    const wakes = new Wakes();
    // Two boats: one near the camera, one 600 m off.
    drive(wakes, 'near', 1300, 15, 8);
    drive(wakes, 'far', 12000, 15, 8, 600);
    const far = drive(wakes, 'farther', 12000, 15, 8, -700);
    const t = far.t;
    const eye = { x: 0, z: -100 };
    const u = wakes.uniforms(t, eye);
    expect(u.rings).toHaveLength(wakeRules.drawn * 4);
    expect(u.shape).toHaveLength(wakeRules.drawn * 4);
    const glsl = wakeShaderSource();
    expect(glsl).toContain(`uniform vec4 uWakes[${wakeRules.drawn}]`);
    expect(glsl).toContain(`uniform vec4 uWakeShape[${wakeRules.drawn}]`);
    expect(glsl).toContain('float wakeHeight(vec2 p)');
    // The shader's formula on the packed uniforms.
    const shader = (x: number, z: number) => {
      let h = 0;
      for (let i = 0; i < wakeRules.drawn; i++) {
        const [cx, cz, radius, amp] = u.rings.slice(i * 4, i * 4 + 4);
        if (amp === 0) continue;
        h += amp * wakeProfile((Math.hypot(x - cx, z - cz) - radius) / u.shape[i * 4]);
      }
      return h;
    };
    // Near the camera every source is drawn, so the drawn wake is the game's wake.
    for (let k = 0; k < 60; k++) {
      const x = (k % 10) * 4 - 20,
        z = -60 - Math.floor(k / 10) * 9;
      expect(shader(x, z)).toBeCloseTo(wakes.height(x, z, t), 6);
    }
    // There were more sources than slots: the far boat's went first.
    expect(wakes.active(t).length).toBeGreaterThan(wakeRules.drawn);
    const drawnX = Array.from({ length: wakeRules.drawn }, (_, i) => u.rings[i * 4]).filter((_, i) => u.rings[i * 4 + 3] !== 0);
    expect(drawnX.filter((x) => Math.abs(x) < 300).length).toBe(wakes.active(t).filter((s) => s.owner === 'near').length);
  });

  it('leaves unused slots flat', () => {
    const u = new Wakes().uniforms(0, { x: 0, z: 0 });
    for (let i = 0; i < wakeRules.drawn; i++) {
      expect(u.rings[i * 4 + 3]).toBe(0);
      expect(u.wash[i * 4 + 3]).toBe(0);
    }
  });

  it('churns a white band behind the stern, from each source to the next and the newest to the stern', () => {
    const wakes = new Wakes();
    const at = drive(wakes, 'boat', 1300, 15, 3);
    // Still moving: the stern has gone on a little past the newest source.
    wakes.trail('boat', at.x, at.z - 1, 15, 1300, at.t + 1 / 60);
    const u = wakes.uniforms(at.t + 1 / 60, at);
    expect(wakeShaderSource()).toContain(`uniform vec4 uWakeWash[${wakeRules.drawn}]`);
    const slots = Array.from({ length: wakeRules.drawn }, (_, i) => ({
      x: u.rings[i * 4],
      z: u.rings[i * 4 + 1],
      amp: u.rings[i * 4 + 3],
      to: { x: u.wash[i * 4], z: u.wash[i * 4 + 1] },
      halfWidth: u.wash[i * 4 + 2],
      white: u.wash[i * 4 + 3],
    })).filter((s) => s.amp > 0);
    const newest = slots.reduce((a, b) => (b.z < a.z ? b : a));
    expect(newest.to).toEqual({ x: at.x, z: at.z - 1 });
    for (const s of slots) {
      if (s === newest) continue;
      // To the next source along the path, at most 6 m on.
      expect(s.to.z).toBeLessThan(s.z);
      expect(s.z - s.to.z).toBeLessThanOrEqual(6 + 1e-6);
      expect(slots.some((o) => o.z === s.to.z)).toBe(true);
    }
    // White behind the stern, fading within 2 s, and narrow.
    expect(newest.white).toBeGreaterThan(0.5);
    expect(newest.halfWidth).toBeLessThan(2);
    for (const s of slots) if (at.t - (-s.z / 15) > 2.05) expect(s.white).toBe(0);
  });
});
