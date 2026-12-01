// Skiing (specs/48-seasons.md#skiing).
import { describe, expect, it } from 'vitest';
import { ski, skiRules } from '../../src/gameplay/winter-gear';
import { hold, testGame } from './helpers';

const deg = Math.PI / 180;
/** A slope `angle` down toward −z (north). */
const slope = (angle: number) => ({ x: 0, y: Math.cos(angle * deg), z: Math.sin(angle * deg) * -1 });

describe('the ski model', () => {
  it('runs you down a slope, faster the steeper', () => {
    let gentle = { vx: 0, vz: 0 },
      steep = { vx: 0, vz: 0 };
    for (let t = 0; t < 5; t += 0.01) {
      gentle = ski(gentle, 0, -1, slope(12), 0, 0, false, true, 0.01);
      steep = ski(steep, 0, -1, slope(30), 0, 0, false, true, 0.01);
    }
    expect(gentle.vz).toBeLessThan(-3);
    expect(Math.abs(steep.vz)).toBeGreaterThan(Math.abs(gentle.vz) * 1.5);
  });

  it('slows you in a snowplow, stops you on bare ground, and poles you along the flat', () => {
    let v = { vx: 0, vz: -10 };
    for (let t = 0; t < 2; t += 0.01) v = ski(v, 0, -1, slope(12), 0, 0, true, true, 0.01);
    expect(Math.abs(v.vz)).toBeLessThan(7);
    let bare = { vx: 0, vz: -10 };
    for (let t = 0; t < 2; t += 0.01) bare = ski(bare, 0, -1, slope(0), 0, 0, false, false, 0.01);
    expect(bare.vz).toBe(0);
    let flat = { vx: 0, vz: 0 };
    for (let t = 0; t < 6; t += 0.01) flat = ski(flat, 0, -1, slope(0), 1, 0, false, true, 0.01);
    expect(Math.abs(flat.vz)).toBeGreaterThan(3);
    expect(Math.abs(flat.vz)).toBeLessThanOrEqual(skiRules.poleTop + 0.1);
  });

  it('carves round with A and D', () => {
    let v = { vx: 0, vz: -10 };
    for (let t = 0; t < 1; t += 0.01) v = ski(v, 0, -1, slope(0), 0, 1, false, true, 0.01);
    expect(Math.abs(v.vx)).toBeGreaterThan(1);
  });
});

describe('skiing in the game', () => {
  it('carries you down a snowy slope on skis, and walks you on it without them', () => {
    const run = (skis: boolean) => {
      const game = testGame({ slope: 0.36, surface: 'grass', snow: { condition: 'powder', depth: 0.3 } });
      game.resume();
      const w = game.walker;
      if (skis) {
        game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
        game.interact();
        expect(game.gear?.kind).toBe('skis');
      }
      // Face downhill (south, +z) and let go.
      w.yaw = Math.PI;
      const z0 = w.z;
      hold(game, [], 4);
      return w.z - z0;
    };
    expect(run(true)).toBeGreaterThan(15);
    expect(Math.abs(run(false))).toBeLessThan(0.5);
  });
});

describe('falling on skis', () => {
  it('knocks you over when you ski into something fast, but slides you along it when slow', () => {
    const crash = (speed: number) => {
      const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 }, boxes: [[-20, -12, 20, -8, 5]] });
      game.resume();
      const w = game.walker;
      game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
      game.interact();
      w.yaw = 0;
      w.slide = { vx: 0, vz: -speed };
      hold(game, [], 3);
      return w.tumble !== null || w.getUp < 1;
    };
    expect(crash(14)).toBe(true);
    expect(crash(3)).toBe(false);
  });
});
