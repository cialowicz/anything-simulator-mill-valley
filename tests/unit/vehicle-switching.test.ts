import { describe, expect, it } from 'vitest';
import { fleet, type ParkingSpot } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';

const twins: ParkingSpot[] = [
  { id: 'first', model: 'compact', x: 100, z: 12, yaw: 0 },
  { id: 'second', model: 'compact', x: 100, z: 20, yaw: 0 },
];

describe('parked vehicle handoffs', () => {
  it('places thirteen unique instances and makes each reachable from its entry point', () => {
    const g = new Simulation();
    g.resume();
    expect(new Set(fleet.map((v) => v.id)).size).toBe(13);
    for (const v of fleet) {
      Object.assign(g.active, g.entryPoint(v.id, 1));
      expect(g.nearby()).toBe(v.id);
      g.interact();
      expect(g.mode).toBe(v.id);
      g.interact();
      expect(g.mode).toBe('foot');
    }
  });

  it('selects the closest door within three meters with stable ties', () => {
    const g = new Simulation(undefined, undefined, undefined, twins);
    Object.assign(g.bodies.second, g.bodies.first);
    const door = g.entryPoint('first', 1);
    Object.assign(g.active, { x: door.x + 3, z: door.z });
    expect(g.nearby()).toBe('first');
    g.active.x += 0.01;
    expect(g.nearby()).toBeUndefined();
    g.active.x -= 0.02;
    g.bodies.second.x += 0.5;
    expect(g.nearby()).toBe('second');
    g.bodies.second.speed = 0.51;
    expect(g.nearby()).toBe('first');
  });

  it('parks a moved instance and leaves its identical sibling at its own spot', () => {
    const g = new Simulation(undefined, undefined, undefined, twins);
    g.resume();
    g.toggleView();
    Object.assign(g.active, g.entryPoint('first', 1));
    g.interact();
    Object.assign(g.active, { x: 80, z: 33, yaw: 1, speed: 0.4 });
    g.interact();
    expect(g.mode).toBe('foot');
    expect(g.firstPerson).toBe(true);
    expect(g.bodies.first).toMatchObject({ x: 80, z: 33, yaw: 1, speed: 0 });
    Object.assign(g.active, g.entryPoint('second', -1));
    g.interact();
    g.reset();
    expect(g.active).toMatchObject({ x: 100, z: 20 });
    expect(g.bodies.first.x).toBe(80);
    g.interact();
    Object.assign(g.active, g.entryPoint('first', 1));
    g.interact();
    expect(g.mode).toBe('first');
  });

  it('tries the clear side, and explains when neither side works', () => {
    let both = true;
    const g = new Simulation((x) => both || x > 100, undefined, undefined, twins);
    g.resume();
    g.mode = 'first';
    g.interact();
    expect(g.mode).toBe('first');
    expect(g.notice).toMatch(/room/i);
    both = false;
    g.interact();
    expect(g.mode).toBe('foot');
    expect(g.active.x).toBeLessThan(100);
  });

  it('stops bumper to bumper with a parked car and keeps the parked car still', () => {
    const g = new Simulation(undefined, undefined, undefined, twins);
    g.resume();
    g.mode = 'second';
    for (let i = 0; i < 180; i++) g.step(1 / 60, new Set(['KeyW']));
    expect(g.bodies.first.z).toBe(12);
    expect(g.active.z - g.bodies.first.z).toBeGreaterThanOrEqual(3.65);
    expect(g.active.z).toBeLessThan(17);
  });

  it('refuses an occupied reset spot and preserves both vehicles', () => {
    const g = new Simulation(undefined, undefined, undefined, twins);
    g.resume();
    g.mode = 'first';
    g.active.x = 60;
    g.bodies.second.z = 12;
    g.reset();
    expect(g.active.x).toBe(60);
    expect(g.bodies.second.z).toBe(12);
    expect(g.notice).toMatch(/occupied/i);
  });

  it('keeps flight and landing state with each aircraft and rejects unsafe exits', () => {
    const g = new Simulation();
    g.resume();
    g.mode = 'jet';
    g.active.airborne = true;
    g.interact();
    expect(g.mode).toBe('jet');
    expect(g.notice).toMatch(/land/i);
    Object.assign(g.active, { airborne: false, landed: true, complete: true, throttle: 0.3 });
    g.interact();
    expect(g.bodies.jet.throttle).toBe(0);
    g.mode = 'plane';
    g.reset();
    expect(g.active.complete).toBe(false);
    expect(g.bodies.jet.complete).toBe(true);
    g.active.speed = 1;
    g.interact();
    expect(g.notice).toMatch(/stop/i);
  });

  it('only the designated race pickup advances an active attempt', () => {
    const g = new Simulation(undefined, undefined, undefined, [
      ...fleet,
      { id: 'other-truck', model: 'pickup', x: 100, z: 80, yaw: 0 },
    ]);
    g.resume();
    g.mode = 'pickup';
    g.gate(0);
    g.interact();
    g.mode = 'other-truck';
    g.step(1, new Set());
    g.gate(1);
    expect([g.nextGate, g.elapsed]).toEqual([1, 1]);
    g.mode = 'pickup';
    g.gate(1);
    expect(g.nextGate).toBe(2);
  });
});
