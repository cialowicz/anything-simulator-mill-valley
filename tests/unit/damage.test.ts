import { describe, expect, it } from 'vitest';
import { conditionLoss, dent, damageRules, engineAt, enginePower, stage } from '../../src/gameplay/damage';
import { specs } from '../../src/gameplay/vehicles';
import type { Simulation } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';

function crash(speed: number, boxes: [number, number, number, number, number][] = [[-10, -40, 20, -35, 6]]) {
  const game = testGame({ boxes });
  game.resume();
  game.interact();
  const body = game.car!.body;
  body.wake();
  body.velocity = body.forward.scale(speed);
  hold(game, [], 3.5);
  return game;
}
const maluch = (game: Simulation) => game.entry('maluch')!;

describe('condition', () => {
  it('costs 3% per m/s over 4 m/s, and nothing for bumps', () => {
    expect(conditionLoss(10)).toBeCloseTo(18, 6);
    expect(conditionLoss(4)).toBe(0);
    expect(conditionLoss(2)).toBe(0);
  });

  it('wears down in a crash and never goes below zero', () => {
    const game = crash(12);
    const c = maluch(game).condition;
    expect(c).toBeLessThan(90);
    expect(c).toBeGreaterThan(50);
    maluch(game).condition = 5;
    game.car!.body.velocity = game.car!.body.forward.scale(15);
    hold(game, [], 1.5);
    expect(maluch(game).condition).toBeGreaterThanOrEqual(0);
  });

  it('steams, smokes, loses power and finally dies', () => {
    expect(stage(100)).toBe('fine');
    expect(stage(59)).toBe('steam');
    expect(stage(29)).toBe('smoke');
    expect(stage(0)).toBe('wrecked');
    expect(enginePower(70)).toBe(1);
    expect(enginePower(29)).toBe(damageRules.weakPower);
    expect(enginePower(0)).toBe(0);
  });

  it('ignores the gas in a wrecked car, and R tows it back good as new', () => {
    const game = testGame();
    game.resume();
    game.interact();
    const e = maluch(game);
    e.condition = 0;
    hold(game, ['KeyW'], 3);
    expect(Math.abs(game.car!.speed)).toBeLessThan(0.3);
    expect(game.notice || '').not.toBe('');
    e.dents.push({ point: [0, 0.5, -1.5], normal: [0, 0, 1], depth: 0.1 });
    game.reset();
    expect(e.condition).toBe(100);
    expect(e.dents.length).toBe(0);
    hold(game, ['KeyW'], 2);
    expect(game.car!.speed).toBeGreaterThan(3);
  });

  it('records a dent where the car hit, in the car frame', () => {
    const game = crash(12);
    const d = maluch(game).dents;
    expect(d.length).toBeGreaterThan(0);
    // The Maluch drove nose first (-z) into the wall: the dent is at the front, pushed back.
    expect(d[0].point[2]).toBeLessThan(-0.5);
    expect(d[0].normal[2]).toBeGreaterThan(0.7);
  });
});

describe('dents', () => {
  const grid = () => {
    const out: number[] = [];
    for (let x = -2; x <= 2; x += 0.25) for (let y = 0; y <= 1; y += 0.25) out.push(x, y, -2);
    return out;
  };

  it('pushes nearby vertices in along the impact, nearer ones more, and leaves far ones alone', () => {
    const original = grid();
    const positions = original.slice();
    dent(positions, original, { point: [0, 0.5, -2], normal: [0, 0, 1], depth: 0.2 });
    const moved = (i: number) => positions[i * 3 + 2] - original[i * 3 + 2];
    const index = (x: number, y: number) => original.findIndex((_, i) => i % 3 === 0 && Math.abs(original[i] - x) < 1e-6 && Math.abs(original[i + 1] - y) < 1e-6) / 3;
    expect(moved(index(0, 0.5))).toBeCloseTo(0.2, 6);
    expect(moved(index(0.75, 0.5))).toBeGreaterThan(0);
    expect(moved(index(0.75, 0.5))).toBeLessThan(moved(index(0.25, 0.5)));
    expect(moved(index(1.5, 0.5))).toBe(0);
    for (let i = 0; i < positions.length; i += 3) {
      expect(positions[i]).toBe(original[i]);
      expect(positions[i + 1]).toBe(original[i + 1]);
    }
  });

  it('never moves a vertex more than 25 cm, however many crashes', () => {
    const original = grid();
    const positions = original.slice();
    for (let k = 0; k < 20; k++) dent(positions, original, { point: [0, 0.5, -2], normal: [0, 0, 1], depth: 0.2 });
    for (let i = 0; i < positions.length; i += 3) {
      const d = Math.hypot(positions[i] - original[i], positions[i + 1] - original[i + 1], positions[i + 2] - original[i + 2]);
      expect(d).toBeLessThanOrEqual(damageRules.maxDent + 1e-9);
    }
  });

  it('smokes from the Maluch’s rear engine and every other car’s front', () => {
    expect(engineAt(specs.maluch)[2]).toBeGreaterThan(0.5);
    expect(engineAt(specs.sedan)[2]).toBeLessThan(-0.5);
  });
});
