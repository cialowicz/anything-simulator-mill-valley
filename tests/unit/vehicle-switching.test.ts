import { describe, expect, it } from 'vitest';
import type { ParkingSpot } from '../../src/gameplay/fleet';
import { Quat, V3 } from '../../src/physics/math';
import { hold, testGame, testLayout } from './helpers';

const twins: ParkingSpot[] = [
  { id: 'first', model: 'compact', x: 100, z: 12, yaw: 0 },
  { id: 'second', model: 'compact', x: 100, z: 20, yaw: 0 },
];

describe('reversing', () => {
  it('backs up past 6 m/s within 2.5 s of holding S from a stop, topping out near 20 mph', () => {
    const g = testGame({}, [twins[0]]);
    g.resume();
    Object.assign(g.walker, g.entryPoint('first', -1));
    g.interact();
    hold(g, ['KeyS'], 2.5);
    expect(-g.car!.speed).toBeGreaterThan(6);
    hold(g, ['KeyS'], 5);
    expect(-g.car!.speed).toBeGreaterThan(8);
    expect(-g.car!.speed).toBeLessThan(9.3);
  });
});

describe('driving on the arrow keys', () => {
  const driving = () => {
    const g = testGame({}, [twins[0]]);
    g.resume();
    Object.assign(g.walker, g.entryPoint('first', -1));
    g.interact();
    return g;
  };
  const controls = (...keys: string[]) => {
    const g = driving();
    hold(g, keys, 0.5);
    return g.car!.controls;
  };

  it('does what WASD does, one for one', () => {
    for (const [arrow, letter] of [['ArrowUp', 'KeyW'], ['ArrowDown', 'KeyS'], ['ArrowLeft', 'KeyA'], ['ArrowRight', 'KeyD']])
      expect(controls(arrow), arrow).toEqual(controls(letter));
    expect(controls('ArrowUp', 'ArrowLeft')).toMatchObject({ throttle: 1, steer: -1 });
    expect(controls('ArrowUp', 'ArrowRight')).toMatchObject({ throttle: 1, steer: 1 });
  });

  it('mixes with WASD: both keys for one thing count once, and opposites cancel', () => {
    expect(controls('KeyW', 'ArrowUp', 'KeyA', 'ArrowLeft')).toMatchObject({ throttle: 1, steer: -1 });
    expect(controls('KeyW', 'ArrowRight')).toMatchObject({ throttle: 1, steer: 1 });
    expect(controls('KeyW', 'ArrowDown', 'KeyA', 'ArrowRight')).toMatchObject({ throttle: 0, steer: 0 });
  });

  it('brakes on the down arrow, then reverses', () => {
    const g = driving();
    hold(g, ['ArrowUp'], 3);
    expect(g.car!.speed).toBeGreaterThan(5);
    hold(g, ['ArrowDown'], 0.1);
    expect(g.car!.controls).toMatchObject({ throttle: 0, brake: 1 });
    hold(g, ['ArrowDown'], 5);
    expect(g.car!.speed).toBeLessThan(-5);
  });
});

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

  it('turning between two parked vehicles changes both the prompt and the vehicle E enters', () => {
    const g = testGame({}, [twins[0], { ...twins[1], x: 104, z: 12 }]);
    g.resume();
    Object.assign(g.walker, g.entryPoint('first', 1), { yaw: Math.PI / 2 });
    expect(g.nearby()).toBe('first');
    // Stand on the first door marker, looking across the gap to the other car.
    g.walker.yaw = -Math.PI / 2;
    expect(g.nearby()).toBe('second');
    g.interact();
    expect(g.mode).toBe('second');
  });

  it('prefers the more directly faced car when both are ahead and uses distance when looking away', () => {
    const g = testGame({}, [twins[0], { ...twins[1], x: 104, z: 12 }]);
    Object.assign(g.walker, { x: 101.7, z: 14, yaw: -Math.PI / 4 });
    expect(g.nearby()).toBe('second');
    g.walker.yaw = Math.PI;
    expect(g.nearby()).toBe('first');
    g.walker.yaw = -Math.PI / 4;
    g.entry('second')!.physics.body.velocity = new V3(0, 0, 1);
    expect(g.nearby()).toBe('first');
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
    // Drive north past the origin before braking, allowing for the compact's launch rate.
    for (let i = 0; i < 40 && g.active.z >= 0; i++) hold(g, ['KeyW'], 0.1);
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

  it('resets beside an occupied spot, and refuses only when nowhere nearby is clear', () => {
    const g = testGame({}, twins);
    g.resume();
    g.mode = 'first';
    const first = g.entry('first')!.physics.body;
    first.position = new V3(60, first.position.y + 1, first.position.z);
    first.orientation = Quat.fromYawPitchRoll(0, 0, Math.PI);
    const second = g.entry('second')!.physics.body;
    second.position = new V3(100, second.position.y, 12);
    g.reset();
    // Set down upright beside its spot, clear of the car parked in it, which stays put.
    const gap = Math.hypot(first.position.x - 100, first.position.z - 12);
    expect(gap).toBeGreaterThan(3);
    expect(gap).toBeLessThan(16);
    expect(first.orientation.rotate(new V3(0, 1, 0)).y).toBeGreaterThan(0.99);
    expect(second.position.x).toBe(100);
    expect(second.position.z).toBe(12);
    expect(g.notice).toBe('');
    hold(g, [], 1);
    expect(Math.hypot(second.position.x - 100, second.position.z - 12)).toBeLessThan(0.05);

    // Walled in on every side: both stay where they are.
    const boxed = testGame({ boxes: [[70, -20, 130, 9, 6], [70, 15, 130, 40, 6], [70, 9, 97, 15, 6], [103, 9, 130, 15, 6]] }, twins);
    boxed.resume();
    boxed.mode = 'first';
    const a = boxed.entry('first')!.physics.body;
    a.position = new V3(60, a.position.y, a.position.z);
    const b = boxed.entry('second')!.physics.body;
    b.position = new V3(100, b.position.y, 12);
    boxed.reset();
    expect(a.position.x).toBe(60);
    expect(boxed.notice).toMatch(/occupied/i);
  });

  it('climbs out of an upside-down motorcycle or car', () => {
    for (const model of ['dirtBike', 'scooter', 'compact'] as const) {
      const g = testGame({}, [{ id: 'm', model, x: 100, z: 12, yaw: 0 }]);
      g.resume();
      g.mode = 'm';
      const body = g.entry('m')!.physics.body;
      body.position = new V3(110, body.position.y + 1.5, 12);
      body.orientation = Quat.fromYawPitchRoll(0.3, 0, Math.PI);
      body.wake();
      hold(g, [], 4);
      expect(body.orientation.rotate(new V3(0, 1, 0)).y).toBeLessThan(-0.9);
      g.interact();
      expect(g.mode, model).toBe('foot');
      expect(Math.hypot(g.walker.x - body.position.x, g.walker.z - body.position.z)).toBeLessThan(4);
      expect(g.walker.y).toBeLessThan(0.1);
    }
  });

  // On its roof a car never counted as resting, and its roof's grip faded out at a crawl:
  // it crept downhill for good.
  it('comes to rest on its roof on a slope, and stays put', () => {
    const g = testGame({ slope: 0.15 }, [{ id: 'm', model: 'compact', x: 100, z: 12, yaw: 0 }]);
    g.resume();
    const body = g.entry('m')!.physics.body;
    body.position = new V3(100, body.position.y + 1.5, 12);
    body.orientation = Quat.fromYawPitchRoll(0.3, 0, Math.PI);
    body.wake();
    hold(g, [], 6);
    const at = { x: body.position.x, z: body.position.z };
    hold(g, [], 10);
    expect(Math.hypot(body.position.x - at.x, body.position.z - at.z)).toBeLessThan(0.1);
    expect(body.sleeping).toBe(true);
  });

  // A boat had R to turn it back over; a car had only Backspace, back to its parking spot.
  it('turns a car back onto its wheels with R, where it lies', () => {
    const g = testGame({}, [{ id: 'm', model: 'compact', x: 100, z: 12, yaw: 0 }]);
    g.resume();
    g.mode = 'm';
    const body = g.entry('m')!.physics.body;
    expect(g.rightCar()).toBe(false);
    body.position = new V3(110, body.position.y + 1.5, 12);
    body.orientation = Quat.fromYawPitchRoll(0.3, 0, Math.PI);
    body.wake();
    hold(g, [], 4);
    expect(g.rightCar()).toBe(true);
    hold(g, [], 1);
    expect(body.orientation.rotate(new V3(0, 1, 0)).y).toBeGreaterThan(0.95);
    expect(Math.hypot(body.position.x - 110, body.position.z - 12)).toBeLessThan(3);
    expect(g.mode).toBe('m');
  });

  it('crawls out of a vehicle on its side even with the upper door in the air', () => {
    // Lying on its left side between a wall and nothing: the right door points at the sky.
    const g = testGame({ boxes: [[85, 0, 98.9, 30, 5]] }, twins);
    g.resume();
    g.mode = 'first';
    const body = g.entry('first')!.physics.body;
    body.position = new V3(100, body.position.y + 0.3, 12);
    body.orientation = Quat.fromYawPitchRoll(0, 0, Math.PI / 2);
    body.wake();
    hold(g, [], 3);
    g.interact();
    expect(g.mode).toBe('foot');
    expect(g.walker.x).toBeGreaterThan(99);
  });

  it('keeps flight and landing state with each aircraft, bails out in the air, and rejects unsafe exits', () => {
    const g = testGame();
    g.resume();
    g.mode = 'jet';
    const jet = g.plane!;
    jet.airborne = true;
    g.interact();
    g.interact();
    expect(g.mode).toBe('foot');
    expect(g.walker.fall).not.toBeNull();
    g.walker.fall = null;
    g.mode = 'jet';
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
});
