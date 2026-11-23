import { describe, expect, it } from 'vitest';
import type { ParkingSpot } from '../../src/gameplay/fleet';
import { V3 } from '../../src/physics/math';
import { hold, testGame, testLayout } from './helpers';

const twins: ParkingSpot[] = [
  { id: 'first', model: 'compact', x: 100, z: 12, yaw: 0 },
  { id: 'second', model: 'compact', x: 100, z: 20, yaw: 0 },
];

describe('parked vehicle handoffs', () => {
  it('places thirteen unique instances and makes each reachable from its entry point', () => {
    const g = testGame();
    g.resume();
    const fleet = testLayout().vehicles;
    expect(new Set(fleet.map((v) => v.id)).size).toBe(13);
    for (const v of fleet) {
      Object.assign(g.walker, g.entryPoint(v.id, 1));
      expect(g.nearby()).toBe(v.id);
      g.interact();
      expect(g.mode).toBe(v.id);
      g.interact();
      expect(g.mode).toBe('foot');
    }
  });

  it('selects the closest door within three meters with stable ties', () => {
    const g = testGame({}, twins);
    const door = g.entryPoint('first', 1);
    Object.assign(g.walker, { x: door.x + 3, z: door.z });
    expect(g.nearby()).toBe('first');
    g.walker.x += 0.01;
    expect(g.nearby()).toBeUndefined();
    // Move the second car so its door is a little closer.
    g.walker.x -= 0.02;
    const second = g.entry('second')!.physics.body;
    second.position = new V3(second.position.x + 0.5, second.position.y, 12);
    expect(g.nearby()).toBe('second');
    second.velocity = new V3(0, 0, -0.6);
    expect(g.nearby()).toBe('first');
  });

  it('parks a moved instance and leaves its identical sibling at its own spot', () => {
    const g = testGame({}, twins);
    g.resume();
    g.toggleView();
    Object.assign(g.walker, g.entryPoint('first', 1));
    g.interact();
    // Drive away north, then stop.
    hold(g, ['KeyW'], 1.5);
    hold(g, ['Space'], 3);
    const parked = { ...g.active };
    expect(parked.z).toBeLessThan(0);
    g.interact();
    expect(g.mode).toBe('foot');
    expect(g.firstPerson).toBe(true);
    hold(g, [], 2);
    expect(g.entry('first')!.physics.body.sleeping).toBe(true);
    expect(g.entry('first')!.physics.body.position.z).toBeCloseTo(parked.z + g.entry('first')!.physics.cgHeight * 0, 0);
    Object.assign(g.walker, g.entryPoint('second', -1));
    g.interact();
    expect(g.mode).toBe('second');
    g.reset();
    expect(g.active.x).toBeCloseTo(100, 1);
    expect(g.active.z).toBeCloseTo(20, 1);
    g.interact();
    Object.assign(g.walker, g.entryPoint('first', 1));
    g.interact();
    expect(g.mode).toBe('first');
  });

  it('tries the clear side, and explains when neither side works', () => {
    const walls: [number, number, number, number, number][] = [
      [101.4, 0, 104, 30, 5],
      [96, 0, 98.6, 30, 5],
    ];
    const g = testGame({ boxes: walls }, twins);
    g.resume();
    g.mode = 'first';
    g.entry('first')!.physics.driven = true;
    g.interact();
    expect(g.mode).toBe('first');
    expect(g.notice).toMatch(/room/i);
    const open = testGame({ boxes: [walls[0]] }, twins);
    open.resume();
    open.mode = 'first';
    open.interact();
    expect(open.mode).toBe('foot');
    expect(open.walker.x).toBeLessThan(100);
  });

  it('bumps a parked car instead of driving through it', () => {
    const g = testGame({}, twins);
    g.resume();
    g.mode = 'second';
    g.entry('second')!.physics.driven = true;
    let closest = Infinity;
    for (let t = 0; t < 3; t += 1 / 60) {
      g.step(1 / 60, new Set(['KeyW']));
      const a = g.entry('first')!.physics.body.position,
        b = g.entry('second')!.physics.body.position;
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(closest).toBeGreaterThan(3.0);
    expect(g.entry('first')!.physics.body.position.z).toBeLessThan(11.5);
  });

  it('refuses an occupied reset spot and preserves both vehicles', () => {
    const g = testGame({}, twins);
    g.resume();
    g.mode = 'first';
    const first = g.entry('first')!.physics.body;
    first.position = new V3(60, first.position.y, first.position.z);
    const second = g.entry('second')!.physics.body;
    second.position = new V3(100, second.position.y, 12);
    g.reset();
    expect(first.position.x).toBe(60);
    expect(second.position.z).toBe(12);
    expect(g.notice).toMatch(/occupied/i);
  });

  it('keeps flight and landing state with each aircraft and rejects unsafe exits', () => {
    const g = testGame();
    g.resume();
    g.mode = 'jet';
    const jet = g.plane!;
    jet.airborne = true;
    g.interact();
    expect(g.mode).toBe('jet');
    expect(g.notice).toMatch(/land/i);
    jet.airborne = false;
    jet.landed = true;
    g.entry('jet')!.complete = true;
    jet.controls.throttle = 0.3;
    g.interact();
    expect(g.mode).toBe('foot');
    expect(jet.controls.throttle).toBe(0);
    g.mode = 'plane';
    g.reset();
    expect(g.entry('plane')!.complete).toBe(false);
    expect(g.entry('jet')!.complete).toBe(true);
    g.plane!.body.velocity = new V3(0, 0, -1);
    g.interact();
    expect(g.notice).toMatch(/stop/i);
  });

  it('only the designated race pickup advances an active attempt', () => {
    const layout = testLayout();
    const g = testGame({}, [...layout.vehicles, { id: 'other-truck', model: 'pickup', x: 300, z: 80, yaw: 0 }]);
    g.resume();
    g.mode = 'pickup';
    g.gate(0);
    g.mode = 'other-truck';
    g.step(1, new Set());
    g.gate(1);
    expect(g.nextGate).toBe(1);
    expect(g.elapsed).toBeCloseTo(1);
    g.mode = 'pickup';
    g.gate(1);
    expect(g.nextGate).toBe(2);
  });
});
