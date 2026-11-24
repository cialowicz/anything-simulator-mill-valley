import { describe, expect, it } from 'vitest';
import { Ripples, waveAmplitude, waveHeight, waveSet, waveShaderSource, waveUniforms } from '../../src/gameplay/water';

describe('waves', () => {
  it('never rise above their summed amplitudes, which grow with the wind', () => {
    for (const wind of [2, 6, 11, 16]) {
      const set = waveSet(wind, 0);
      const total = set.reduce((s, w) => s + w.amp, 0);
      expect(total).toBeCloseTo(waveAmplitude(wind), 6);
      expect(waveAmplitude(wind)).toBeCloseTo(0.08 + 0.035 * wind, 6);
      for (let k = 0; k < 400; k++) {
        const h = waveHeight(k * 7.3, k * 3.1, k * 0.37, set, 20);
        expect(Math.abs(h)).toBeLessThanOrEqual(total + 1e-9);
      }
    }
    expect(waveAmplitude(16)).toBeGreaterThan(waveAmplitude(2) * 3);
  });

  it('travel at deep-water speed with the wind, and calm down in the shallows', () => {
    const set = waveSet(11, 0);
    expect(set).toHaveLength(4);
    for (const w of set) {
      const lambda = (2 * Math.PI) / w.k;
      expect(w.omega / w.k).toBeCloseTo(Math.sqrt((9.81 * lambda) / (2 * Math.PI)), 6);
      // Within 60° of the wind (blowing toward +x when the direction is 0).
      expect(w.dx).toBeGreaterThan(0.45);
    }
    let deep = 0,
      shallow = 0;
    for (let k = 0; k < 200; k++) {
      deep = Math.max(deep, Math.abs(waveHeight(k * 1.7, k * 2.3, k * 0.21, set, 10)));
      shallow = Math.max(shallow, Math.abs(waveHeight(k * 1.7, k * 2.3, k * 0.21, set, 0.5)));
    }
    expect(shallow).toBeLessThanOrEqual(deep * 0.25 + 1e-9);
  });

  it('feeds the shader the very same numbers', () => {
    const set = waveSet(9, 0.3);
    const glsl = waveShaderSource();
    expect(glsl).toContain('uniform vec4 uWaves[4]');
    expect(glsl).toContain('uniform vec4 uRipples[16]');
    // Evaluating the shader's formula on the packed uniforms gives the game's wave height.
    const u = waveUniforms(set);
    const shader = (x: number, z: number, t: number, depth: number) => {
      let h = 0;
      for (let i = 0; i < 4; i++) h += u.waves[i * 4 + 3] * Math.sin(u.waves[i * 4] * x + u.waves[i * 4 + 1] * z - u.waves[i * 4 + 2] * t + u.phases[i]);
      return h * Math.max(0, Math.min(1, depth / 2));
    };
    for (let k = 0; k < 50; k++) expect(shader(k * 3.3, k * 1.9, k * 0.4, 1 + (k % 4))).toBeCloseTo(waveHeight(k * 3.3, k * 1.9, k * 0.4, set, 1 + (k % 4)), 9);
  });
});

describe('ripples', () => {
  it('keeps the newest 16, each fading out over 3 s', () => {
    const r = new Ripples();
    r.add(0, 0, 0, 1);
    expect(r.height(0.5, 0, 0.2)).not.toBe(0);
    expect(r.height(0.5, 0, 3.01)).toBe(0);
    for (let i = 1; i <= 16; i++) r.add(i * 10, 0, 1, 1);
    expect(r.active(1)).toHaveLength(16);
    expect(r.active(1).some((p) => p.x === 0)).toBe(false);
  });
});

import { V3 } from '../../src/physics/math';
import { dt, testGame } from './helpers';
import type { Simulation } from '../../src/gameplay/simulation';

/** Land west of x = 20, a beach down to x = 30, then 12 m of water. */
const bay = (x: number) => (x < 20 ? 0.5 : x < 30 ? 0.5 - (x - 20) * 1.25 : -12);
function swimmer(surface = (_x: number, _z: number, _t: number) => 0) {
  const game = testGame({ height: (x) => bay(x), waterLevel: 0 }, [
    { id: 'maluch', model: 'maluch', x: 12, z: 0, yaw: -Math.PI / 2 },
    { id: 'plane', model: 'plane', x: -200, z: 0, yaw: 0 },
  ]);
  game.resume();
  game.water = { surface };
  return game;
}
const hold = (game: Simulation, keys: string[], seconds: number, each?: () => void) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, set);
    each?.();
  }
};

describe('swimming and diving', () => {
  it('floats on the waves', () => {
    const game = swimmer((_x, _z, t) => 0.3 * Math.sin(t * 2));
    Object.assign(game.walker, { x: 60, z: 0, y: -1.25 });
    let worst = 0;
    hold(game, [], 4, () => {
      if (game.time > 1) worst = Math.max(worst, Math.abs(game.walker.y + 1.25 - 0.3 * Math.sin(game.time * 2)));
    });
    expect(game.walker.swimming).toBe(true);
    expect(worst).toBeLessThan(0.08);
  });

  it('dives with C to the floor, and floats back up when let go', () => {
    const game = swimmer();
    Object.assign(game.walker, { x: 60, z: 0, y: -1.25 });
    hold(game, ['KeyC'], 10);
    expect(game.walker.y).toBeLessThan(-11.5);
    expect(game.walker.underwater).toBe(true);
    hold(game, [], 22);
    expect(game.walker.y).toBeGreaterThan(-1.4);
    expect(game.walker.underwater).toBe(false);
  });

  it('holds its breath for 25 s, refills it in 5 s, and drowning hurts and knocks you out', () => {
    const game = swimmer();
    // 10 s on the bottom costs 10 s of breath.
    Object.assign(game.walker, { x: 60, z: 0, y: -6 });
    hold(game, ['KeyC'], 10);
    expect(game.breath).toBeCloseTo(15, 0);
    // Back at the surface it refills at 5 a second.
    Object.assign(game.walker, { y: -1.25 });
    hold(game, [], 3);
    expect(game.breath).toBeGreaterThan(24.9);
    const health = game.health;
    Object.assign(game.walker, { y: -8 });
    hold(game, ['KeyC'], 28);
    expect(game.health).toBeLessThan(health - 10);
    hold(game, ['KeyC'], 20);
    expect(game.knockedOut > 0 || game.health === 100).toBe(true);
  });
});

describe('vehicles in the water', () => {
  it('a car driven into the bay floods and sinks slowly, the driver runs out of air, and E gets them out swimming', () => {
    const game = swimmer();
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    let fastest = 0;
    hold(game, ['KeyW'], 6);
    hold(game, [], 30, () => (fastest = Math.min(fastest, game.car!.body.velocity.y)));
    expect(game.car!.flooded).toBe(true);
    // Well under, on the sloping bay floor.
    expect(game.car!.body.position.y).toBeLessThan(-3);
    expect(fastest).toBeGreaterThan(-0.6);
    expect(game.breath).toBeLessThan(25);
    expect(game.notice).toContain('Sinking');
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.swimming).toBe(true);
    expect(game.walker.y).toBeLessThan(-3);
  });

  it('an airplane that hits the water at 30 m/s crashes', () => {
    const game = swimmer();
    const plane = game.entry('plane')!.physics;
    plane.place(game.world, 100, 0, 0);
    plane.body.wake();
    plane.body.position = new V3(100, 3, 0);
    plane.body.velocity = new V3(0, -10, -28);
    hold(game, [], 2);
    expect((plane as import('../../src/physics/plane').Plane).crashed).toBe(true);
    expect((plane as import('../../src/physics/plane').Plane).crashReason).toBe('Crashed into the water');
  });
});
