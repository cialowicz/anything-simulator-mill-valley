import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { buildEdge, Kind } from '../../src/world/map';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { aimSpeed, footPace, type Simulation } from '../../src/gameplay/simulation';
import { specs } from '../../src/gameplay/vehicles';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { dt, hold, testGame } from './helpers';
import { SharedTown, type TownSystems } from '../../src/net/shared-town';
import type { LobbyClient } from '../../src/net/client';
import type { NetTakenCar } from '../../src/net/town-net';

function inMaluch(game: Simulation, speed: number) {
  game.resume();
  game.interact();
  expect(game.mode).toBe('maluch');
  const body = game.car!.body;
  body.wake();
  body.velocity = body.forward.scale(speed);
}

describe('health', () => {
  it('takes damage once per grace period and regenerates after resting', () => {
    const game = testGame();
    game.resume();
    game.hurt(30);
    expect(game.health).toBe(70);
    game.hurt(30);
    expect(game.health).toBe(70);
    hold(game, [], 2);
    game.hurt(10);
    expect(game.health).toBe(60);
    hold(game, [], 4.5);
    expect(game.health).toBe(60);
    hold(game, [], 2);
    expect(game.health).toBeGreaterThan(60);
    expect(game.health).toBeLessThan(64);
    hold(game, [], 60);
    expect(game.health).toBe(100);
  });

  it('counts a harder hit inside the grace period, by what it adds (finding 4.20)', () => {
    const game = testGame();
    game.resume();
    // A scrape, then something much worse: the scrape no longer shields you from it.
    game.hurt(5);
    expect(game.health).toBe(95);
    game.hurt(40);
    expect(game.health).toBe(60);
    // Smaller or equal hits in the same window still count once.
    game.hurt(40);
    game.hurt(20);
    expect(game.health).toBe(60);
    // The window runs from the first hit, not the harder one.
    hold(game, [], 1.6);
    game.hurt(10);
    expect(game.health).toBe(50);
  });

  it('keeps you safe for the grace period after waking up', () => {
    const game = testGame();
    game.resume();
    game.hurt(200);
    hold(game, [], 3.2);
    expect(game.knockedOut).toBe(0);
    game.hurt(60);
    expect(game.health).toBe(100);
  });

  it('knocks you out at zero and wakes you on the starting sidewalk', () => {
    const game = testGame();
    inMaluch(game, 0);
    hold(game, ['KeyW'], 2);
    game.hurt(200);
    expect(game.health).toBe(0);
    expect(game.knockedOut).toBeGreaterThan(0);
    expect(game.notice).toMatch(/knocked out/i);
    hold(game, [], 3.2);
    expect(game.knockedOut).toBe(0);
    expect(game.mode).toBe('foot');
    expect(game.health).toBe(100);
    expect(Math.hypot(game.walker.x - 5, game.walker.z)).toBeLessThan(1.5);
  });

  it('hurts the driver who crashes a car into a wall hard', () => {
    const game = testGame({ boxes: [[-10, -40, 20, -35, 6]] });
    inMaluch(game, 20);
    hold(game, [], 2);
    expect(game.health).toBeLessThan(100);
    expect(game.health).toBeGreaterThan(0);
  });
});

describe('getting out at speed', () => {
  it('steps out at walking pace without a scratch', () => {
    const game = testGame();
    inMaluch(game, 2);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.tumble).toBeNull();
    expect(game.health).toBe(100);
  });

  it('sets the parking brake stepping out of a car rolling slowly, so it stays put on a hill', () => {
    for (const slope of [0, 0.15, 0.3])
      for (const speed of [0, 1, 3]) {
        const game = testGame({ slope });
        game.resume();
        game.interact();
        const car = game.entry('maluch')!.physics;
        car.body.wake();
        // Rolling downhill (+z), not quite stopped.
        car.body.velocity = new V3(0, 0, speed);
        hold(game, [], 0.05);
        if (Math.hypot(car.body.velocity.x, car.body.velocity.z) > 0.5) game.interact();
        game.interact();
        expect(game.mode, `slope ${slope}, ${speed} m/s`).toBe('foot');
        expect(game.walker.tumble).toBeNull();
        const left = car.body.position.clone();
        hold(game, [], 6);
        // Stopped within a couple of meters and held there.
        expect(car.body.position.sub(left).length(), `slope ${slope}, ${speed} m/s`).toBeLessThan(2);
        expect(Math.abs(car.speed), `slope ${slope}, ${speed} m/s`).toBeLessThan(0.05);
      }
  });

  it('ragdolls at 8 m/s, then gets up and walks again while the car coasts on', () => {
    const game = testGame();
    inMaluch(game, 8);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.tumble?.mode).toBe('flop');
    expect(game.walker.tumble?.doll).toBeDefined();
    expect(game.health).toBeCloseTo(100 - 0.45 * 16, 0);
    // Out the driver's (left) door.
    expect(game.walker.x).toBeLessThan(game.entry('maluch')!.physics.body.position.x);
    hold(game, [], 0.5);
    expect(game.entry('maluch')!.physics.speed).toBeGreaterThan(5);
    let lowest = Infinity;
    for (let t = 0; t < 8 && game.walker.tumble; t += dt) {
      game.step(dt, new Set(['KeyW']));
      if (game.walker.tumble) lowest = Math.min(lowest, game.walker.tumble.center.y);
    }
    // The doll's pelvis (0.1 m thick) stays over the ground.
    expect(lowest).toBeGreaterThan(0.05);
    expect(game.walker.tumble).toBeNull();
    hold(game, [], 1.2);
    const z = game.walker.z;
    hold(game, ['KeyW'], 1);
    expect(Math.abs(game.walker.z - z) + Math.abs(game.walker.x)).toBeGreaterThan(0);
    expect(game.walker.speed).toBeGreaterThan(3);
  });

  it('ragdolls at 20 m/s and the damage knocks you out', () => {
    const game = testGame();
    inMaluch(game, 20);
    game.interact();
    game.interact();
    expect(game.walker.tumble?.mode).toBe('flop');
    expect(game.health).toBe(0);
    expect(game.knockedOut).toBeGreaterThan(0);
  });

  it('settles a ragdoll flat on its back or front before getting up', () => {
    for (const seed of [0.4, 1.3, 2.9]) {
      const game = testGame();
      game.resume();
      game.time = seed;
      game.tumble(new V3(14, 3, -2), 'flop');
      for (let t = 0; t < 8 && game.walker.tumble; t += dt) game.step(dt, new Set());
      expect(game.walker.tumble).toBeNull();
      // The body's up axis (head to hips) lies along the ground, and so does the line through
      // its shoulders: on its back or front, not propped on one side.
      expect(Math.abs(game.walker.lying!.rotate(new V3(0, 1, 0)).y)).toBeLessThan(0.35);
      expect(Math.abs(game.walker.lying!.rotate(new V3(1, 0, 0)).y)).toBeLessThan(0.35);
    }
  });

  it('goes down as a rag doll when a car hits you, even a slow one', () => {
    const game = testGame();
    game.resume();
    game.tumble(new V3(0, 0, -5), 'flop', { velocity: new V3(0, 0, -5), away: new V3(1, 0, 0) });
    expect(game.walker.tumble?.mode).toBe('flop');
    expect(game.walker.tumble?.doll).toBeDefined();
    for (let t = 0; t < 9 && game.walker.tumble; t += dt) game.step(dt, new Set());
    expect(game.walker.tumble).toBeNull();
    expect(game.walker.lyingDoll?.settled).toBe(true);
    hold(game, [], 1.2);
    expect(game.walker.getUp).toBe(1);
    expect(game.walker.lyingDoll).toBeNull();
  });

  it('ragdolls out of a car at 20 m/s and gets up after waking', () => {
    const game = testGame();
    inMaluch(game, 20);
    game.interact();
    game.interact();
    expect(game.walker.tumble?.doll).toBeDefined();
    for (let t = 0; t < 12 && (game.walker.tumble || game.walker.getUp < 1); t += dt) game.step(dt, new Set());
    expect(game.walker.tumble).toBeNull();
    expect(game.walker.getUp).toBe(1);
  });

  it('stops a tumble on a hill and gets you up within 5 s, not at the bottom', () => {
    for (const slope of [0.2, 0.35, 0.5, 0.7])
      for (const speed of [6, 9, 14]) {
        const game = testGame({ slope });
        game.resume();
        // Downhill is +z.
        game.tumble(new V3(0, 1.5, speed));
        expect(game.walker.tumble?.mode).toBe('flop');
        let t = 0;
        for (; t < 10 && (game.walker.tumble || game.walker.getUp < 1); t += dt) game.step(dt, new Set());
        // 4 s at most down, then a second to get up.
        expect(t, `slope ${slope}, ${speed} m/s`).toBeLessThan(5.1);
        expect(game.walker.z, `slope ${slope}, ${speed} m/s`).toBeLessThan(40);
      }
  });

  it('stops a tuck and roll on a slope too', () => {
    const game = testGame({ slope: 0.35 });
    game.resume();
    game.tumble(new V3(0, 2.5, 6), 'tuck');
    let t = 0;
    for (; t < 10 && game.walker.tumble; t += dt) game.step(dt, new Set());
    expect(game.walker.tumble).toBeNull();
    expect(t).toBeLessThan(4.1);
    expect(game.walker.z).toBeLessThan(25);
  });

  it('gets you up at once with a move key once the tumble has slowed, but not in its first second', () => {
    const settle = (keys: string[]) => {
      const game = testGame();
      game.resume();
      game.time = 0.4;
      game.tumble(new V3(0, 1.5, 9));
      let t = 0;
      for (; t < 10 && game.walker.tumble; t += dt) game.step(dt, new Set(keys));
      return { t, game };
    };
    const waited = settle([]).t;
    const pressed = settle(['KeyW']);
    expect(pressed.t).toBeGreaterThanOrEqual(1);
    expect(pressed.t).toBeLessThan(waited - 0.3);
    // Up within a second after, and walking.
    hold(pressed.game, ['KeyW'], 1.2);
    expect(pressed.game.walker.getUp).toBe(1);
    // Knocked out, a key doesn't wake you.
    const game = testGame();
    game.resume();
    game.tumble(new V3(0, 1.5, 9));
    game.knockedOut = 5;
    hold(game, ['KeyW'], 3);
    expect(game.walker.tumble).not.toBeNull();
  });

  it('tumbles off walls instead of through them', () => {
    const game = testGame({ boxes: [[-3, -14, 3, -12, 4]] });
    game.resume();
    Object.assign(game.walker, { x: 0, z: 0 });
    game.tumble(new V3(0, 2, -15));
    let closest = Infinity;
    for (let t = 0; t < 8 && game.walker.tumble; t += dt) {
      game.step(dt, new Set());
      closest = Math.min(closest, game.walker.z);
    }
    // The rag doll's pelvis (0.1 m thick) rests against the wall, never past it.
    expect(closest).toBeGreaterThan(-12 + 0.05);
    expect(game.walker.tumble).toBeNull();
  });

  it('still asks you to land and stop before leaving an airplane', () => {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    game.plane!.body.velocity = new V3(0, 0, -3);
    game.interact();
    expect(game.mode).toBe('plane');
    expect(game.notice).toMatch(/stop/i);
  });
});

describe('bailing out', () => {
  it('jumps out of an airplane in flight with double E, and E again opens the parachute', () => {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    const p = game.plane!;
    p.body.wake();
    p.body.position = p.body.position.add(new V3(0, 400, 0));
    p.body.velocity = new V3(0, 0, -50);
    p.airborne = true;
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    const w = game.walker;
    expect(w.fall).toMatchObject({ opened: false });
    expect(Math.abs(w.y - p.body.position.y)).toBeLessThan(4);
    expect(Math.hypot(w.x - p.body.position.x, w.z - p.body.position.z)).toBeGreaterThan(1.5);
    expect(game.entry('plane')!.autopilot).toBeTruthy();
    hold(game, [], 1);
    expect(w.fall!.opened).toBe(false);
    game.interact();
    expect(game.walker.fall!.opened).toBe(true);
    expect(game.mode).toBe('foot');
  });

  it('can’t bail out of a crashed airplane into free fall', () => {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    game.plane!.crash('Crashed into the ground');
    game.interact();
    expect(game.walker.fall).toBeNull();
  });
});

describe('crashed aircraft', () => {
  it('hurts the pilot, lets you climb out, and resets when you climb back in', () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint('plane', -1));
    game.interact();
    game.plane!.crash('Crashed into the ground');
    game.step(dt, new Set());
    expect(game.health).toBe(70);
    game.interact();
    expect(game.mode).toBe('foot');
    hold(game, [], 0.5);
    Object.assign(game.walker, game.entryPoint('plane', 1));
    expect(game.nearby()).toBe('plane');
    game.interact();
    expect(game.mode).toBe('plane');
    game.reset();
    expect(game.plane!.crashed).toBe(false);
  });
});

describe('yoke-style flying', () => {
  it('pulling the mouse back raises the aim, gently', () => {
    const game = testGame();
    game.flight = 'aim';
    game.resume();
    Object.assign(game.walker, game.entryPoint('plane', -1));
    game.interact();
    const pitch = game.aimPitch,
      yaw = game.aimYaw;
    game.look(0, 100);
    expect(game.aimPitch).toBeCloseTo(pitch + 100 * aimSpeed);
    game.look(0, -200);
    expect(game.aimPitch).toBeCloseTo(pitch - 100 * aimSpeed);
    game.look(100, 0);
    expect(game.aimYaw).toBeCloseTo(yaw - 100 * aimSpeed);
    expect(aimSpeed).toBeCloseTo(0.0016);
    game.step(dt, new Set(['ArrowDown']));
    expect(game.plane!.controls.pitch).toBe(1);
    game.step(dt, new Set(['ArrowUp']));
    expect(game.plane!.controls.pitch).toBe(-1);
  });
});

describe('placing a taken car', () => {
  it('sets it down level on the road it was driving on, even beside a bridge overhead', () => {
    // A deck 6 m up covers x < 1; the road below is flat at y = 0.
    const base = flatWorld();
    const world = {
      ...base,
      ground(x: number, z: number, fromY: number) {
        if (x < 1 && fromY > 6.5) return { y: 6, normal: new V3(0, 1, 0), surface: 'pavement' as const };
        return base.ground(x, z, fromY);
      },
    };
    const car = new Car(specs.sedan);
    car.place(world, 1.2, 0, 0, 1.5);
    expect(car.body.up.y).toBeGreaterThan(0.999);
    expect(car.body.position.y).toBeLessThan(2);
  });
});

describe('carjacking', () => {
  const street = (): RoadNetwork => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -600 },
    ];
    return { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 7)] };
  };

  function withTraffic(cars = 0) {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 200, z: 0, yaw: 0 }]);
    game.resume();
    const traffic = new Traffic(street(), game.world, { cars, people: 0, seed: 4 });
    game.npcs = traffic;
    Object.assign(game.walker, { x: 30, z: 0 });
    return { game, traffic };
  }

  it('takes a stopped car, keeps its look and motion, and sends the driver off on foot', () => {
    const { game, traffic } = withTraffic();
    const car = traffic.addCar(traffic.network.edges[0], true, 100, 'cautious');
    car.stunned = 1e9;
    game.step(dt, new Set());
    const door = traffic.driverDoor(car);
    Object.assign(game.walker, { x: door.x, z: door.z });
    const target = game.nearby();
    expect(target).toBe('npc:' + car.id);
    expect(game.targetName(target!)).toBe(specs[car.style].name);
    game.interact();
    const taken = game.current!;
    expect(taken.spec.kind === 'car' && taken.spec.style).toBe(car.style);
    expect(taken.paint).toBe(car.paint);
    expect(taken.taken).toBe(true);
    expect(Math.hypot(game.active.x - car.x, game.active.z - car.z)).toBeLessThan(0.3);
    expect(traffic.cars).not.toContain(car);
    expect(traffic.people.some((p) => Math.hypot(p.x - car.x, p.z - car.z) < 6)).toBe(true);
    expect(game.notice).toMatch(/my car/i);
  });

  it('refills traffic and keeps at most eight taken cars, dropping the farthest', () => {
    const { game, traffic } = withTraffic(3);
    traffic.spawnAll(game.walker, 0, 700);
    for (let k = 0; k < 9; k++) {
      const car = traffic.addCar(traffic.network.edges[0], true, 60 + k * 20, 'cautious');
      car.stunned = 1e9;
      game.step(dt, new Set());
      const door = traffic.driverDoor(car);
      Object.assign(game.walker, { x: door.x, z: door.z });
      game.interact();
      expect(game.mode).toMatch(/^taken-/);
      game.current!.physics.body.velocity = new V3();
      hold(game, [], 0.1);
      game.interact();
      expect(game.mode).toBe('foot');
    }
    const taken = game.vehicles.filter((v) => v.taken);
    expect(taken).toHaveLength(8);
    // The first, taken nearest the start of the street and farthest from you now, went.
    expect(taken.map((v) => v.id)).not.toContain('taken-1');
    hold(game, [], 0.5);
    expect(traffic.cars.length).toBeGreaterThanOrEqual(3);
  });

  it('cannot take a car driving past at speed', () => {
    const { game, traffic } = withTraffic();
    const car = traffic.addCar(traffic.network.edges[0], true, 100, 'bold');
    car.speed = 8;
    game.step(dt, new Set());
    const door = traffic.driverDoor(car);
    Object.assign(game.walker, { x: door.x, z: door.z });
    expect(game.nearby()).toBeUndefined();
  });

  // Two players taking one car at once: the server gives it to the first, and the second's copy
  // stayed on their screen, a duplicate of the car the first drives (specs/31-multiplayer.md#one-town-for-everyone).
  it('in the shared town, gives the car up when the server says someone else got it first', () => {
    const { game, traffic } = withTraffic();
    const sent: { k: string }[] = [];
    // No snapshots: the device's own traffic stands in for the server's.
    const client = { town: { at: () => null }, serverNow: () => 0, townEvent: (e: { k: string }) => sent.push(e) } as unknown as LobbyClient;
    const shared = new SharedTown({ traffic } as unknown as TownSystems, () => client, game);
    game.npcs = shared;
    const take = () => {
      const car = traffic.addCar(traffic.network.edges[0], true, 100, 'cautious');
      // The server runs traffic: stopped here by hand.
      car.speed = 0;
      game.step(dt, new Set());
      const door = traffic.driverDoor(car);
      Object.assign(game.walker, { x: door.x, z: door.z });
      game.interact();
      return { car, taken: game.current! };
    };
    // One the server agrees to: nothing changes.
    const first = take();
    expect(sent).toContainEqual({ k: 'take', id: first.car.id, why: 'carjack' });
    shared.took(first.car.id, { i: first.car.id } as unknown as NetTakenCar);
    expect(game.current).toBe(first.taken);
    first.taken.physics.body.velocity = new V3();
    game.interact();
    expect(game.mode).toBe('foot');
    // One someone else got first: out beside it, and it goes.
    const second = take();
    expect(game.mode).toBe(second.taken.id);
    const at = second.taken.physics.body.position;
    shared.took(second.car.id, null);
    expect(game.mode).toBe('foot');
    expect(game.vehicles).not.toContain(second.taken);
    expect(Math.hypot(game.walker.x - at.x, game.walker.z - at.z)).toBeLessThan(4);
    expect(game.notice).toMatch(/first/);
    // A taken car you've already left goes too; the first, the server's answer for it given, stays.
    const third = take();
    third.taken.physics.body.velocity = new V3();
    game.interact();
    shared.took(third.car.id, null);
    expect(game.vehicles).not.toContain(third.taken);
    expect(game.vehicles).toContain(first.taken);
  });
});

// Two players claiming one town vehicle at once (specs/31-multiplayer.md#vehicles-everyone-shares).
describe('a town vehicle someone else claimed first', () => {
  it('puts you out beside it with word of who has it, and leaves it to go elsewhere', () => {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    expect(game.putOut('maluch', 'Sam got in first')).toBe(false);
    game.enterVehicle('maluch');
    hold(game, [], 0.2);
    const car = game.current!;
    // Its copy here can't go while you drive it.
    expect(game.driveElsewhere('maluch')).toBe(false);
    expect(game.putOut('maluch', 'Sam got in first')).toBe(true);
    expect(game.mode).toBe('foot');
    expect(game.notice).toBe('Sam got in first');
    const p = car.physics.body.position;
    expect(Math.hypot(game.walker.x - p.x, game.walker.z - p.z)).toBeLessThan(3.5);
    expect(game.driveElsewhere('maluch')).toBe(true);
    expect(game.vehicles).not.toContain(car);
  });
});

// Walking and running in snow (specs/48-seasons.md#walking-and-running-in-snow).
describe('on foot in snow', () => {
  it('slows you in snow deeper than 10 cm: 80% at 30 cm, 55% at 60 cm, and snowshoes keep you at 95%', () => {
    expect(footPace(null, false)).toBe(1);
    expect(footPace({ condition: 'packed', depth: 0.08 }, false)).toBe(1);
    expect(footPace({ condition: 'powder', depth: 0.3 }, false)).toBeCloseTo(0.8, 6);
    expect(footPace({ condition: 'powder', depth: 0.6 }, false)).toBeCloseTo(0.55, 6);
    expect(footPace({ condition: 'powder', depth: 0.9 }, false)).toBeCloseTo(0.55, 6);
    expect(footPace({ condition: 'powder', depth: 0.6 }, true)).toBe(0.95);
    // Snowshoes clump on bare ground and pavement.
    expect(footPace(null, true)).toBe(0.85);
  });

  it('runs at 55% of your usual speed through 60 cm of powder', () => {
    const run = (deep: boolean) => {
      const game = testGame(deep ? { surface: 'grass', snow: { condition: 'powder', depth: 0.6 } } : { surface: 'grass' });
      game.resume();
      const w = game.walker;
      const z0 = w.z;
      hold(game, ['KeyW', 'ShiftLeft'], 1);
      const z1 = w.z;
      hold(game, ['KeyW', 'ShiftLeft'], 1);
      return Math.abs(w.z - z1) + 0 * z0;
    };
    expect(run(true) / run(false)).toBeCloseTo(0.55, 1);
  });
});
