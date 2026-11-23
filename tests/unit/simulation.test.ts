import { describe, it, expect } from 'vitest';
import { Simulation, validTouchdown } from '../../src/gameplay/simulation';

describe('exploration', () => {
  it('starts next to the Maluch and keeps the view through a safe handoff', () => {
    const game = new Simulation();
    game.resume();
    game.toggleView();
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.firstPerson).toBe(true);
    game.active.speed = 4;
    game.interact();
    expect(game.mode).toBe('maluch');
    game.reset();
    game.interact();
    expect(game.mode).toBe('foot');
  });
  it('pauses movement and the race clock', () => {
    const game = new Simulation();
    game.resume();
    game.mode = 'pickup';
    game.gate(0);
    game.pause();
    game.step(1, new Set(['KeyW']));
    expect(game.elapsed).toBe(0);
    expect(game.active.speed).toBe(0);
  });
  it('accepts ordered pickup gates and keeps a best time through reset', () => {
    const game = new Simulation();
    game.resume();
    game.mode = 'maluch';
    game.gate(0);
    expect(game.nextGate).toBe(0);
    game.mode = 'pickup';
    game.gate(0);
    game.gate(4);
    expect(game.nextGate).toBe(1);
    game.step(0.1, new Set());
    for (const i of [1, 2, 3, 4]) game.gate(i);
    expect(game.best).toBeCloseTo(0.1);
    game.reset();
    expect(game.best).toBeCloseTo(0.1);
    expect(game.nextGate).toBe(0);
  });
  it('needs at least 25% more braking distance on mud', () => {
    function stoppingDistance(muddy: boolean) {
      const game = new Simulation(
        () => false,
        () => muddy,
      );
      game.mode = 'pickup';
      game.resume();
      game.active.speed = 20;
      const start = game.active.z;
      for (let i = 0; i < 600 && game.active.speed > 0; i++) game.step(1 / 60, new Set(['Space']));
      expect(game.active.speed).toBe(0);
      return start - game.active.z;
    }
    expect(stoppingDistance(true)).toBeGreaterThanOrEqual(1.25 * stoppingDistance(false));
  });
  it('checks the touchdown limits including the reciprocal runway direction', () => {
    expect(validTouchdown(15, -200, 24, 3, 0, Math.PI)).toBe(true);
    expect(validTouchdown(15, -200, 24, 6, 0, 0)).toBe(false);
    expect(validTouchdown(0, -200, 24, 3, 0, 0)).toBe(false);
    expect(validTouchdown(15, -200, 24, 3, 0, Math.PI / 2)).toBe(false);
  });
  it('requires takeoff speed and nose up', () => {
    const game = new Simulation();
    game.mode = 'plane';
    game.resume();
    game.active.speed = 12;
    game.step(0.02, new Set(['ArrowUp']));
    expect(game.active.airborne).toBe(false);
    game.active.speed = 25;
    game.step(0.02, new Set(['ArrowUp']));
    expect(game.active.airborne).toBe(true);
  });
});

describe('recovery and input', () => {
  it('ignores skipped checkpoints, early finishes and repeated starts', () => {
    const g = new Simulation();
    g.mode = 'pickup';
    g.resume();
    g.gate(0);
    g.step(1, new Set());
    g.gate(2);
    g.gate(4);
    g.gate(0);
    expect([g.nextGate, g.elapsed, g.best]).toEqual([1, 1, null]);
    g.gate(1);
    g.reset();
    expect(g.nextGate).toBe(0);
  });
  it('keeps vehicle heading during mouse look and pauses look input', () => {
    const g = new Simulation();
    g.resume();
    g.interact();
    g.look(100, 10);
    expect(g.lookYaw).not.toBe(0);
    expect(g.active.yaw).toBe(0);
    g.pause();
    const yaw = g.lookYaw;
    g.look(100, 100);
    expect(g.lookYaw).toBe(yaw);
  });
  it('freezes the aircraft after an off-runway touchdown until reset', () => {
    const g = new Simulation();
    g.mode = 'plane';
    g.resume();
    g.active.airborne = true;
    Object.assign(g.active, { x: 45, y: 0.01, speed: 20 });
    g.active.pitch = -6;
    g.step(1 / 60, new Set(['ArrowDown']));
    expect(g.active.crashed).toBe(true);
    const z = g.active.z;
    g.step(1, new Set(['KeyW']));
    expect(g.active.z).toBe(z);
    g.reset();
    expect(g.active.crashed).toBe(false);
    expect(g.active.z).toBe(-163);
  });
});

it('keeps the faster of two successful runs', () => {
  const game = new Simulation();
  game.mode = 'pickup';
  game.resume();
  for (const duration of [13, 11, 14]) {
    game.gate(0);
    game.step(duration, new Set());
    for (const gate of [1, 2, 3, 4]) game.gate(gate);
    expect(game.result).toBe(duration);
  }
  expect(game.best).toBe(11);
});
