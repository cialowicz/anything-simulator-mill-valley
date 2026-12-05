// Retractable landing gear (specs/05-flight.md#retractable-gear).
import { describe, expect, it } from 'vitest';
import { Plane } from '../../src/physics/plane';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { gearRules, foldPoint } from '../../src/gameplay/gear';
import { planeModel } from '../../src/world/models/vehicles';
import { parsePose, type RidePose } from '../../src/net/presence';
import { Quat, V3 } from '../../src/physics/math';
import { dt as gameDt, hold, testGame } from './helpers';

const dt = 1 / 120;
const rad = Math.PI / 180;

function step(plane: Plane, world: PhysicsWorld, seconds: number) {
  for (let t = 0; t < seconds; t += dt) plane.step(dt, world);
}

/** A plane flying level at `speed`, `altitude` above flat ground. */
function flying(spec: PlaneSpec, speed: number, altitude = 400) {
  const world = flatWorld();
  const plane = new Plane(spec);
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  plane.body.position = new V3(0, altitude, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  // A first step lifts the wheels off the ground they were placed on.
  plane.step(dt, world);
  return { plane, world };
}

describe('which aircraft retract', () => {
  it('the A-37B in 5 s and the C-130 in 8 s; the rest are fixed', () => {
    expect(specs.jet.retract).toBe(5);
    expect(specs.spooky.retract).toBe(8);
    expect(specs.f16.retract).toBe(4);
    for (const id of ['plane', 'cub', 'beaver', 'md500'] as const) expect((specs[id] as PlaneSpec).retract, id).toBeUndefined();
  });
});

describe('the gear in flight', () => {
  it('stays down on the ground, and fixed gear never moves', () => {
    const world = flatWorld();
    const jet = new Plane(specs.jet);
    jet.place(world, 0, 0, 0);
    expect(jet.toggleGear()).toBe('ground');
    step(jet, world, 1);
    expect(jet.gear).toBe(1);
    const { plane: cessna, world: air } = flying(specs.plane, 50);
    expect(cessna.toggleGear()).toBe('fixed');
    step(cessna, air, 1);
    expect(cessna.gear).toBe(1);
  });

  it.each([
    ['A-37B', specs.jet, 100],
    ['C-130', specs.spooky, 90],
  ] as const)('the %s raises and lowers it in its time, and turns it around mid-way', (_, spec, speed) => {
    const { plane, world } = flying(spec, speed);
    const time = spec.retract!;
    expect(plane.toggleGear()).toBe('up');
    step(plane, world, time * 0.5);
    expect(plane.gear).toBeGreaterThan(0.4);
    expect(plane.gear).toBeLessThan(0.6);
    expect(plane.wheels.every((w) => w.stowed)).toBe(true);
    step(plane, world, time * 0.5 + 0.1);
    expect(plane.gear).toBe(0);
    expect(plane.toggleGear()).toBe('down');
    step(plane, world, time * 0.25);
    // Turned around a quarter of the way down: back up in another quarter.
    expect(plane.toggleGear()).toBe('up');
    step(plane, world, time * 0.25 + 0.1);
    expect(plane.gear).toBe(0);
    plane.toggleGear();
    step(plane, world, time + 0.1);
    expect(plane.gear).toBe(1);
    expect(plane.wheels.some((w) => w.stowed)).toBe(false);
  });

  it('cuts the drag when up', () => {
    // Energy per kilogram, so a climb or dive along the way doesn't count.
    const glide = (up: boolean) => {
      const { plane, world } = flying(specs.jet, 100);
      if (up) {
        plane.toggleGear();
        plane.gear = 0;
      }
      plane.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
      step(plane, world, 5);
      return plane.airspeed ** 2 / 2 + 9.81 * plane.body.position.y;
    };
    expect(glide(true)).toBeGreaterThan(glide(false) + 50);
    expect(gearRules.dragCut).toBe(0.2);
  });
});

describe('touching down', () => {
  function touchDown(up: boolean) {
    const world = flatWorld();
    const plane = new Plane(specs.jet);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    if (up) {
      plane.airborne = true;
      plane.toggleGear();
      plane.gear = 0;
    }
    plane.body.orientation = Quat.fromYawPitchRoll(0, 3 * rad, 0);
    plane.body.position = new V3(0, specs.jet.cgHeight + 0.6, 0);
    plane.body.velocity = new V3(0, -1.2, -50);
    plane.airborne = true;
    plane.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
    step(plane, world, 3);
    return plane;
  }

  it('lands on the wheels with the gear down', () => {
    const plane = touchDown(false);
    expect(plane.crashed).toBe(false);
    expect(plane.landed).toBe(true);
  });

  it('belly-lands with the gear up', () => {
    const plane = touchDown(true);
    expect(plane.crashed).toBe(true);
    expect(plane.crashReason).toBe('Belly-landed with the gear up');
  });
});

describe('in the game', () => {
  /** The test town's A-37B, flying north at `height` with the player aboard. */
  function inTheJet() {
    const game = testGame();
    game.flight = 'aim';
    game.resume();
    const door = game.entryPoint('jet', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe('jet');
    return game;
  }

  function launch(game: ReturnType<typeof testGame>, height: number, sink: number) {
    const p = game.plane!;
    p.body.wake();
    p.body.position = new V3(80, height, -400);
    p.body.velocity = new V3(0, -sink, -90);
    p.body.orientation = Quat.fromYawPitchRoll(0, 0, 0);
    p.airborne = true;
    p.engine = 0.6;
    p.controls = { ...p.controls, throttle: 0.6 };
    hold(game, [], gameDt);
  }

  it('says why it stays down on the ground and in a fixed-gear airplane', () => {
    const game = inTheJet();
    game.toggleGear();
    expect(game.notice).toBe('Gear stays down on the ground');
    const cessna = testGame();
    cessna.resume();
    const door = cessna.entryPoint('plane', -1);
    Object.assign(cessna.walker, { x: door.x, z: door.z });
    cessna.interact();
    cessna.toggleGear();
    expect(cessna.notice).toBe('Fixed gear');
  });

  it('warns when sinking low with the gear up, and Delete brings it back down', () => {
    const game = inTheJet();
    launch(game, 300, 3);
    game.toggleGear();
    expect(game.notice).toBe('Raising the gear');
    hold(game, [], 0.5);
    expect(game.gearWarning).toBe(false);
    launch(game, 40, 3);
    expect(game.gearWarning).toBe(true);
    // Climbing: no warning.
    launch(game, 40, -3);
    expect(game.gearWarning).toBe(false);
    // Gear down: no warning.
    game.toggleGear();
    hold(game, [], specs.jet.retract! + 0.2);
    launch(game, 40, 3);
    expect(game.plane!.gear).toBe(1);
    expect(game.gearWarning).toBe(false);
    game.toggleGear();
    hold(game, [], 1);
    expect(game.plane!.gear).toBeLessThan(1);
    game.reset();
    expect(game.plane!.gear).toBe(1);
    expect(game.plane!.wheels.some((w) => w.stowed)).toBe(false);
  });
});

describe('the models', () => {
  it.each([
    ['A-37B', specs.jet],
    ['C-130', specs.spooky],
  ] as const)('the %s folds each leg up into the airplane', (_, spec) => {
    const model = planeModel(spec);
    expect(model.gear?.length).toBe(spec.gear.length);
    model.wheels.forEach((w, i) => {
      const leg = model.gear![i];
      const folded = foldPoint(leg, w.position, 0);
      expect(folded[1] - w.position[1], `leg ${i}`).toBeGreaterThan(1.5 * spec.wheelRadius);
      // Down, nothing moves.
      expect(foldPoint(leg, w.position, 1)).toEqual(w.position);
    });
  });

  it('fixed-gear models have no folding legs', () => {
    expect(planeModel(specs.plane).gear).toBeUndefined();
  });
});

describe('multiplayer', () => {
  it("carries the gear's position, down when it's missing", () => {
    const pose = {
      k: 'ride',
      model: 'jet',
      paint: null,
      x: 0,
      y: 10,
      z: 0,
      q: [0, 0, 0, 1],
      yaw: 0,
      speed: 50,
      steer: 0,
      siren: false,
      ramp: 0,
    };
    expect((parsePose({ ...pose, gr: 0.25 }) as RidePose).gr).toBe(0.25);
    expect((parsePose(pose) as RidePose).gr).toBeUndefined();
    expect(parsePose({ ...pose, gr: 2 })).toBeNull();
  });
});
