import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { axisOf, bindings, held, keyLabel, keyOf, pressHandlers, type Action } from '../../src/controls/bindings';
import { aimLaw, arcadeLaw, arcadeRules, freshHold, gliderLaw, heliAim, heliLaw, heliYokeLaw, leverLaw, readPilot, throttleLaw, yokeLaw, type ArcadeHold, type PilotInput } from '../../src/gameplay/flight-laws';
import { touchActions, touchButtons, type TouchSituation } from '../../src/controls/touch-layout';
import { Plane, mouseAim } from '../../src/physics/plane';
import { Helicopter, heliRules } from '../../src/physics/helicopter';
import { flatWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { yokeToPitch } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';
import { situationOf } from '../../src/controls/touch';

// The layers between input and an aircraft (specs/59-flight-controls.md).

const keysOf = (...codes: string[]) => new Set(codes);
const still = { roll: 0, pitch: 0, trim: 0 };
const pilot = (keys: Set<string>, over: Partial<Parameters<typeof readPilot>[0]> = {}) =>
  readPilot({ keys, stick: null, yoke: still, pullToClimb: true, ...over });

describe('bindings', () => {
  it('match the table in the spec', () => {
    expect(bindings).toEqual({
      driveAhead: ['KeyW', 'ArrowUp'],
      driveBack: ['KeyS', 'ArrowDown'],
      steerRight: ['KeyD', 'ArrowRight'],
      steerLeft: ['KeyA', 'ArrowLeft'],
      throttleUp: ['KeyW'],
      throttleDown: ['KeyS'],
      pedalRight: ['KeyD'],
      pedalLeft: ['KeyA'],
      pull: ['ArrowDown'],
      push: ['ArrowUp'],
      brake: ['Space'],
      hover: ['Space'],
      center: ['KeyC', 'Mouse1'],
      look: ['Mouse2'],
      trimUp: ['BracketRight'],
      trimDown: ['BracketLeft'],
      primary: ['Mouse0'],
      secondary: ['KeyQ'],
      drop: ['KeyQ'],
      flaps: ['KeyF'],
      heroCar: ['KeyF'],
      gear: ['KeyG'],
      ramp: ['KeyB'],
      binoculars: ['KeyB'],
      gunner: ['KeyK'],
      radioPower: ['Slash'],
      radioBefore: ['Comma'],
      radioAfter: ['Period'],
    });
  });

  it('give every action a key', () => {
    for (const [action, codes] of Object.entries(bindings)) expect(codes.length, action).toBeGreaterThan(0);
  });

  it('hold an action while any of its keys is down', () => {
    expect(held(keysOf('Mouse1'), 'center')).toBe(true);
    expect(held(keysOf('KeyC'), 'center')).toBe(true);
    expect(held(keysOf('KeyX'), 'center')).toBe(false);
    expect(axisOf(keysOf('KeyW'), 'throttleUp', 'throttleDown')).toBe(1);
    expect(axisOf(keysOf('KeyW', 'KeyS'), 'throttleUp', 'throttleDown')).toBe(0);
    expect(axisOf(keysOf('KeyS'), 'throttleUp', 'throttleDown')).toBe(-1);
  });

  it('name keys as the HUD does', () => {
    expect(keyOf('secondary')).toBe('KeyQ');
    const labels: [Action, string][] = [
      ['primary', 'Click'],
      ['look', 'Right button'],
      ['brake', 'Space'],
      ['secondary', 'Q'],
      ['heroCar', 'F'],
      ['gear', 'G'],
      ['pull', '↓'],
      ['push', '↑'],
      ['trimUp', ']'],
      ['trimDown', '['],
    ];
    for (const [action, label] of labels) expect(keyLabel(action), action).toBe(label);
  });

  it('try a key’s press actions in the table’s order until one takes it', () => {
    const calls: string[] = [];
    let dropping = true;
    const keys = pressHandlers({
      drop: () => (calls.push('drop'), dropping),
      heroCar: () => (calls.push('heroCar'), true),
      gear: () => (calls.push('gear'), true),
    });
    keys.KeyQ();
    expect(calls).toEqual(['drop']);
    keys.KeyF();
    expect(calls).toEqual(['drop', 'heroCar']);
    dropping = false;
    keys.KeyQ();
    expect(calls).toEqual(['drop', 'heroCar', 'drop']);
    keys.KeyG();
    expect(calls.at(-1)).toBe('gear');
    // Keys with no press action get no handler.
    expect(keys.KeyW).toBeUndefined();
  });
});

describe('pilot input', () => {
  it('reads the power, pedals and pitch keys', () => {
    const p = pilot(keysOf('KeyW', 'KeyA', 'ArrowDown', 'Space', 'Mouse2'));
    expect(p.power).toBe(1);
    expect(p.pedals).toBe(-1);
    expect(p.nose).toBe(1);
    expect(p.brake).toBe(true);
    expect(p.hover).toBe(true);
    expect(p.looking).toBe(true);
    expect(p.center).toBe(false);
  });

  it('swaps ↓ and ↑ with Pull back to climb off', () => {
    expect(pilot(keysOf('ArrowDown'), { pullToClimb: false }).nose).toBe(-1);
  });

  it('takes the touch stick’s sideways push for the pedals while a finger is on it', () => {
    expect(pilot(keysOf('KeyD'), { stick: { x: 0.3, y: 0.5 } }).pedals).toBe(0.3);
    // Centered sideways, the keys still count, as before.
    expect(pilot(keysOf('KeyD'), { stick: { x: 0, y: 0.5 } }).pedals).toBe(1);
  });
});

describe('the throttle', () => {
  it('moves half its range a second and holds where it is left', () => {
    const p = pilot(keysOf('KeyW'));
    expect(throttleLaw(0.2, p, 0.5)).toBeCloseTo(0.45);
    expect(throttleLaw(0.9, p, 1)).toBe(1);
    expect(throttleLaw(0.4, pilot(keysOf()), 1)).toBe(0.4);
  });
});

describe('the yoke law', () => {
  const yoke = { roll: 0.4, pitch: 0.5, trim: 0.2 };

  it('passes the yoke through, the trim setting where its center sits', () => {
    const c = yokeLaw(pilot(keysOf('KeyD'), { yoke }), false);
    expect(c).toEqual({ pitch: yokeToPitch(0.5, 0.2), roll: 0.4, yaw: 1, steer: 0 });
  });

  it('steers the nose wheel only on the ground', () => {
    expect(yokeLaw(pilot(keysOf('KeyA'), { yoke }), true).steer).toBe(-1);
  });

  it('lets ↓ and ↑ override the pitch', () => {
    expect(yokeLaw(pilot(keysOf('ArrowUp'), { yoke }), false).pitch).toBe(-1);
    expect(yokeLaw(pilot(keysOf('ArrowUp'), { yoke, pullToClimb: false }), false).pitch).toBe(1);
  });
});

function cruising(speed = 50) {
  const plane = new Plane(specs.plane);
  const world = flatWorld();
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  plane.body.position = new V3(0, 500, 0);
  // A step up there lifts the wheels off the ground they were placed on.
  plane.step(1 / 120, world);
  plane.body.position = new V3(0, 500, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  expect(plane.onGround).toBe(false);
  return plane;
}

describe('the arcade law', () => {
  const deg = Math.PI / 180;
  /** Flies the Cessna by the arcade law for `seconds`, the yoke as `yoke(t)` says; `each` sees it every step. */
  function arcade(plane: Plane, seconds: number, yoke: (t: number) => { roll: number; pitch: number }, each?: (t: number) => void, start = 0) {
    const world = flatWorld();
    let hold: ArcadeHold = freshHold();
    for (let t = start; t < start + seconds; t += 1 / 120) {
      const out = arcadeLaw(plane, pilot(keysOf(), { yoke: { ...yoke(t), trim: 0 } }), hold, 1 / 120);
      hold = out.hold;
      plane.controls = { ...plane.controls, ...out.controls, throttle: 0.7, brake: 0 };
      plane.engine = 0.7;
      plane.step(1 / 120, world);
      each?.(t);
    }
  }
  const bank = (p: Plane) => -Math.asin(Math.max(-1, Math.min(1, p.body.right.y)));
  const path = (p: Plane) => Math.asin(p.body.velocity.y / p.body.velocity.length());
  const slip = (p: Plane) => {
    const local = p.body.orientation.unrotate(p.body.velocity);
    return Math.atan2(local.x, -local.z);
  };

  function peakPull(spec: PlaneSpec, speed: number, mode: 'pro' | 'arcade', stick = 1) {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.position = new V3(0, 800, 0);
    plane.body.velocity = new V3(0, 0, -speed);
    const alpha = plane.angleFor((spec.mass * 9.81) / (plane.dynamicPressure(speed) * spec.wingArea));
    plane.body.orientation = Quat.fromYawPitchRoll(0, alpha);
    const input = stick === 1 ? pilot(keysOf('ArrowDown')) : pilot(keysOf(), { yoke: { roll: 0, pitch: stick, trim: plane.pitchFor(alpha) } });
    plane.airborne = true;
    if (plane.spec.retract) {
      plane.gearDown = false;
      plane.gear = 0;
    }
    plane.engine = 1;
    let hold = freshHold();
    let peak = 0,
      stalled = false,
      maxPath = 0;
    const seconds = mode === 'arcade' ? 10 : 2;
    for (let i = 0; i < seconds * 120; i++) {
      const out = mode === 'arcade' ? arcadeLaw(plane, input, hold, 1 / 120) : { controls: yokeLaw(input, false), hold };
      hold = out.hold;
      plane.controls = { ...out.controls, throttle: 1, brake: 0 };
      plane.step(1 / 120, world);
      maxPath = Math.max(maxPath, path(plane));
      if (i < 2 * 120) peak = Math.max(peak, plane.normalG);
      stalled ||= plane.stalled;
    }
    if (mode === 'arcade') {
      expect(stalled).toBe(false);
      expect(maxPath).toBeLessThan(arcadeRules.maxPath + deg);
    }
    return peak;
  }

  it.each([
    ['jet', 150, 6.5], ['jet', 190, 6.5],
    ['f16', 225, 9], ['f16', 260, 9],
  ] as const)('the %s reaches its limit on a full pull at %i m/s', (id, speed, limit) => {
    for (const mode of ['pro', 'arcade'] as const) {
      const peak = peakPull(specs[id], speed, mode);
      expect(Math.abs(peak - limit), mode + ' peak ' + peak).toBeLessThan(0.1);
    }
  });

  it.each([['jet', 90, 4.5], ['f16', 160, 7]] as const)('a slow pull in the %s stays lift-limited', (id, speed, ceiling) => {
    for (const mode of ['pro', 'arcade'] as const) expect(peakPull(specs[id], speed, mode)).toBeLessThan(ceiling);
  });

  it.each([['plane', 56], ['cub', 45.5], ['beaver', 64]] as const)('the %s has a stronger full pull but stays gentler in Arcade', (id, speed) => {
    const assisted = peakPull(specs[id], speed, 'arcade');
    const direct = peakPull(specs[id], speed, 'pro');
    expect(assisted).toBeGreaterThan(2.1);
    expect(assisted).toBeLessThan(2.8);
    expect(direct).toBeGreaterThan(3.3);
    expect(direct).toBeLessThan(3.7);
  });

  it.each([
    ['plane', 56, 1.67, 2.68],
    ['cub', 45.5, 1.53, 2.47],
    ['beaver', 64, 1.78, 2.70],
  ] as const)('the %s retains its half-stick response', (id, speed, assisted, direct) => {
    expect(peakPull(specs[id], speed, 'arcade', 0.5)).toBeCloseTo(assisted, 1);
    expect(peakPull(specs[id], speed, 'pro', 0.5)).toBeCloseTo(direct, 1);
  });

  it.each(['tanker', 'spooky'] as const)('the %s keeps its existing full pull at 245 kt indicated', (id) => {
    expect(peakPull(specs[id], 131, 'arcade')).toBeCloseTo(2.71, 1);
    expect(peakPull(specs[id], 131, 'pro')).toBeCloseTo(2.79, 1);
  });

  it('holds level flight hands off', () => {
    const plane = cruising(50);
    arcade(plane, 20, () => ({ roll: 0, pitch: 0 }));
    expect(Math.abs(plane.body.position.y - 500)).toBeLessThan(10);
    expect(Math.abs(bank(plane))).toBeLessThan(2 * deg);
  });

  it('holds the climb a pull leaves it in, the stick let go', () => {
    const plane = cruising(50);
    let settled = 0;
    arcade(plane, 10, (t) => ({ roll: 0, pitch: t < 1 ? 0.5 : 0 }), (t) => {
      if (Math.abs(t - 4) < 1 / 240) settled = path(plane);
    });
    expect(settled).toBeGreaterThan(3 * deg);
    expect(Math.abs(path(plane) - settled)).toBeLessThan(1 * deg);
  });

  it('holds the bank it is rolled to, and its height, in a coordinated turn', () => {
    const plane = cruising(50);
    let rolled = 0,
      worstSlip = 0;
    arcade(plane, 12, (t) => ({ roll: t < 0.8 ? 0.6 : 0, pitch: 0 }), (t) => {
      if (Math.abs(t - 2) < 1 / 240) rolled = bank(plane);
      if (t > 1) worstSlip = Math.max(worstSlip, Math.abs(slip(plane)));
    });
    expect(rolled).toBeGreaterThan(15 * deg);
    expect(Math.abs(bank(plane) - rolled)).toBeLessThan(3 * deg);
    expect(Math.abs(plane.body.position.y - 500)).toBeLessThan(15);
    expect(worstSlip).toBeLessThan(1.5 * deg);
    // It turned right.
    expect(plane.body.velocity.x).toBeGreaterThan(10);
  });

  it(`banks no further than ${Math.round(67)}°, the stick held over`, () => {
    const plane = cruising(55);
    let most = 0;
    arcade(plane, 5, () => ({ roll: 1, pitch: 0 }), () => (most = Math.max(most, bank(plane))));
    expect(arcadeRules.maxBank).toBeCloseTo(67 * deg, 6);
    expect(most).toBeLessThan(70 * deg);
    expect(most).toBeGreaterThan(60 * deg);
  });

  it.each([
    ['jet', 90],
    ['f16', 150],
    ['spooky', 100],
  ] as const)('the %s holds a turn and its height too', (id, speed) => {
    const world = flatWorld();
    const plane = new Plane(specs[id] as PlaneSpec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.step(1 / 120, world);
    plane.body.position = new V3(0, 800, 0);
    plane.body.velocity = new V3(0, 0, -speed);
    plane.airborne = true;
    plane.gear = 0;
    let rolled = 0,
      worstSlip = 0;
    let hold: ArcadeHold = freshHold();
    let rolling = true;
    for (let t = 0; t < 12; t += 1 / 120) {
      // Rolled in to 20° (the C-130 rolls slower than the jets), then let go.
      rolling &&= bank(plane) < 20 * deg;
      const out = arcadeLaw(plane, pilot(keysOf(), { yoke: { roll: rolling ? 0.6 : 0, pitch: 0, trim: 0 } }), hold, 1 / 120);
      hold = out.hold;
      plane.controls = { ...plane.controls, ...out.controls, throttle: 0.8, brake: 0 };
      plane.engine = 0.8;
      plane.step(1 / 120, world);
      if (Math.abs(t - 3) < 1 / 240) rolled = bank(plane);
      if (t > 1.5) worstSlip = Math.max(worstSlip, Math.abs(slip(plane)));
    }
    expect(rolled).toBeGreaterThan(10 * deg);
    expect(Math.abs(bank(plane) - rolled)).toBeLessThan(4 * deg);
    expect(Math.abs(plane.body.position.y - 800)).toBeLessThan(25);
    expect(worstSlip).toBeLessThan(2 * deg);
  });

  it('never stalls, however hard it is pulled', () => {
    const plane = cruising(30);
    let stalled = false;
    arcade(plane, 8, () => ({ roll: 0, pitch: 1 }), () => (stalled ||= plane.stalled));
    expect(stalled).toBe(false);
  });

  // Run out of speed in a climb, it sank, and Arcade took the sinking path as the one to hold: it
  // dived ever faster, hands off.
  it.each(['plane', 'cub'] as const)('let go in a climb with the engine idle, the %s settles into a glide, not a dive', (id) => {
    const world = flatWorld();
    const plane = new Plane(specs[id] as PlaneSpec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.step(1 / 120, world);
    plane.body.position = new V3(0, 1500, 0);
    plane.body.velocity = new V3(0, 0, -plane.stallSpeed * 1.8);
    plane.airborne = true;
    let hold: ArcadeHold = freshHold();
    for (let t = 0; t < 40; t += 1 / 120) {
      const out = arcadeLaw(plane, pilot(keysOf(), { yoke: { roll: 0, pitch: t < 3 ? 1 : 0, trim: 0 } }), hold, 1 / 120);
      hold = out.hold;
      plane.controls = { ...plane.controls, ...out.controls, throttle: 0, brake: 0 };
      plane.step(1 / 120, world);
    }
    expect(plane.crashed).toBe(false);
    expect(plane.body.velocity.length()).toBeLessThan(plane.stallSpeed * 1.8);
    expect(-plane.body.velocity.y).toBeLessThan(8);
  });

  it('is the yoke on the ground', () => {
    const world = flatWorld();
    const plane = new Plane(specs.plane);
    plane.place(world, 0, 0, 0);
    plane.step(1 / 120, world);
    expect(plane.onGround).toBe(true);
    const input = pilot(keysOf('KeyD'), { yoke: { roll: 0.3, pitch: 0.4, trim: 0 } });
    expect(arcadeLaw(plane, input, freshHold(), 1 / 120).controls).toEqual(yokeLaw(input, true));
  });
});

describe('lifting off (specs/05-flight.md#lift-off)', () => {
  const deg = Math.PI / 180;
  /** On the pavement at `pace` times its stall speed, rolling. */
  function rolling(spec: PlaneSpec, pace: number, engine = 0.5) {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.velocity = new V3(0, 0, -pace * plane.stallSpeed);
    plane.engine = engine;
    return { plane, world };
  }
  const pulled = (pitch: number) => pilot(keysOf(), { yoke: { roll: 0, pitch, trim: 0 } });
  const aimed = (up: number) => new V3(0, Math.sin(up), -Math.cos(up));

  it.each(
    ([['plane', 1.35], ['jet', 1.35], ['spooky', 1.35], ['f16', 1.45]] as const).flatMap(([key, pace]) => (['arcade', 'aim'] as const).map((law) => [key, pace, law] as const)),
  )('the %s at %f times its stall speed comes off the pavement on a slight pull (%s)', (key, pace, law) => {
    const { plane, world } = rolling(specs[key] as PlaneSpec, pace);
    const speed = pace * plane.stallSpeed;
    let arc = freshHold(),
      off = Infinity,
      power = 0.4,
      climb = 0,
      nose = 0,
      back = false;
    for (let t = 0; t < 8; t += 1 / 120) {
      const out = law === 'arcade' ? arcadeLaw(plane, pulled(t > 1 ? 0.1 : 0), arc, 1 / 120) : null;
      if (out) arc = out.hold;
      const error = speed - plane.airspeed;
      power = Math.min(1, Math.max(0, power + error * 0.15 * (1 / 120)));
      const c = out?.controls ?? mouseAim(plane, aimed(t > 1 ? 3 * deg : 0));
      plane.controls = { ...plane.controls, ...c, throttle: Math.min(1, Math.max(0.2, power + error * 0.4)), brake: 0 };
      plane.step(1 / 120, world);
      if (plane.airborne && off === Infinity) off = t - 1;
      if (t - 1 < off + 1) climb = Math.max(climb, plane.body.velocity.y);
      if (plane.clearance < 2) nose = Math.max(nose, Math.asin(plane.body.forward.y));
      back ||= plane.onGround && off < Infinity;
    }
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(3.5);
    expect(climb).toBeLessThan(5);
    expect(nose).toBeLessThan(12.5 * deg);
    expect(back).toBe(false);
    expect(plane.crashed).toBe(false);
  });

  it.each([
    ['slow', 0.8, 0.5, 0.1],
    ['the yoke centered', 1.35, 0.5, 0],
    ['the engine idle', 1.35, 0, 0.1],
  ] as const)('leaves the yoke law alone: %s', (_, pace, engine, pull) => {
    for (const key of ['plane', 'jet', 'f16', 'spooky'] as const) {
      const { plane } = rolling(specs[key] as PlaneSpec, pace, engine);
      expect(arcadeLaw(plane, pulled(pull), freshHold(), 1 / 120).controls).toEqual(yokeLaw(pulled(pull), true));
      const aim = aimed(pull * 30 * deg);
      expect(mouseAim(plane, aim).pitch).toBeCloseTo(plane.pitchFor(pull * 30 * deg), 9);
    }
  });

  it('a harder pull never asks for less', () => {
    for (const key of ['plane', 'jet', 'f16', 'spooky'] as const)
      for (const pace of [0.9, 1.1, 1.2, 1.3, 1.5, 2]) {
        const { plane } = rolling(specs[key] as PlaneSpec, pace);
        let last = -1;
        for (let pull = 0; pull <= 1; pull += 0.05) {
          const { pitch } = arcadeLaw(plane, pulled(pull), freshHold(), 1 / 120).controls;
          expect(pitch, `${key} at ${pace}, pulled ${pull}`).toBeGreaterThanOrEqual(last - 1e-9);
          last = pitch;
        }
      }
  });
});

describe('what Arcade holds, in the game', () => {
  const start = { x: 0, z: 0, yaw: 0, y: 400, speed: 45 };
  /** Off in the Cessna from a challenge's start in the air, then left climbing in a bank. */
  function climbingAway() {
    const game = testGame();
    game.flight = game.heliFlight = 'arcade';
    game.resume();
    game.startFlight('plane', start);
    const fly = (seconds: number) => hold(game, [], seconds);
    game.yokePitch = 0.8;
    game.yokeRoll = 0.5;
    fly(1);
    game.centerYoke();
    fly(1);
    const p = game.plane!;
    expect(Math.abs(p.body.right.y)).toBeGreaterThan(0.15);
    expect(p.body.velocity.y).toBeGreaterThan(2);
    return { game, p, fly };
  }

  it('is forgotten when a challenge starts again: it flies off level', () => {
    const { game, p, fly } = climbingAway();
    game.startFlight('plane', start);
    fly(4);
    expect(Math.abs(p.body.right.y)).toBeLessThan(0.05);
    expect(Math.abs(p.body.position.y - 400)).toBeLessThan(8);
  });

  it('is forgotten flying Pro for a while: back on Arcade, it holds what it finds', () => {
    const { game, p, fly } = climbingAway();
    game.flight = 'pro';
    fly(0.1);
    // Leveled off by hand.
    p.body.orientation = Quat.fromYawPitchRoll(0);
    p.body.velocity = new V3(0, 0, -45);
    p.body.angular = new V3();
    game.flight = 'arcade';
    const y = p.body.position.y;
    fly(4);
    expect(Math.abs(p.body.right.y)).toBeLessThan(0.05);
    expect(Math.abs(p.body.position.y - y)).toBeLessThan(8);
  });
});

describe('the throttle lever (touch, Pro and Arcade)', () => {
  it('sets the throttle above idle and the brakes below it, on the ground only', () => {
    expect(leverLaw(0.6, true)).toEqual({ throttle: 0.6, brake: 0 });
    expect(leverLaw(-0.5, true)).toEqual({ throttle: 0, brake: 0.5 });
    expect(leverLaw(-0.5, false)).toEqual({ throttle: 0, brake: 0 });
  });

  it('is the pedals, pushed sideways, while a finger is on it', () => {
    expect(pilot(keysOf('KeyA'), { lever: { power: 0.5, rudder: 0.4 } }).pedals).toBe(0.4);
    expect(pilot(keysOf('KeyA'), { lever: { power: 0.5, rudder: 0 } }).pedals).toBe(-1);
  });
});

describe('touch, Pro and Arcade (specs/59-flight-controls.md#steps)', () => {
  /** The test town's Cessna, boarded by touch, flying as `flight` says. */
  function aboard(flight: 'pro' | 'arcade' = 'pro') {
    const game = testGame();
    game.touch = true;
    game.flight = game.heliFlight = flight;
    game.resume();
    const door = game.entryPoint('plane', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe('plane');
    expect(game.yoking).toBe(true);
    // Boarding centers the yoke and sets the lever at the airplane's throttle.
    hold(game, [], 1 / 60);
    return game;
  }

  it('the stick is the yoke, centered when let go', () => {
    const game = aboard();
    game.stick = { x: 0.5, y: -0.4 };
    hold(game, [], 1 / 60);
    expect(game.yokeRoll).toBeCloseTo(0.5, 6);
    // Pulled toward you (down the screen), the nose comes up.
    expect(game.yokePitch).toBeCloseTo(0.4, 6);
    expect(game.plane!.controls.roll).toBeCloseTo(0.5, 6);
    // Not the pedals or the throttle, as it is by mouse aim.
    expect(game.plane!.controls.steer).toBe(0);
    expect(game.plane!.controls.throttle).toBe(0);
    game.stick = null;
    hold(game, [], 1 / 60);
    expect(game.yokeRoll).toBe(0);
    expect(game.yokePitch).toBe(0);
  });

  it('the lever sets the throttle above idle and brakes below, and pushed sideways steers', () => {
    const game = aboard('arcade');
    game.lever = { power: -0.5, rudder: 0 };
    hold(game, [], 1 / 60);
    expect(game.plane!.controls.throttle).toBe(0);
    expect(game.plane!.controls.brake).toBeCloseTo(0.5, 6);
    game.lever = { power: 0.6, rudder: 0.4 };
    hold(game, [], 1 / 60);
    expect(game.plane!.controls.throttle).toBeCloseTo(0.6, 6);
    expect(game.plane!.controls.brake).toBeLessThan(0.05);
    expect(game.plane!.controls.steer).toBeCloseTo(0.4, 6);
    // W moves it too, as it does the throttle.
    game.lever = { power: 0.6, rudder: 0 };
    hold(game, ['KeyW'], 0.5);
    expect(game.lever.power).toBeGreaterThan(0.8);
  });

  it('starts each airplane at its own throttle', () => {
    const game = aboard();
    game.lever = { power: 0.7, rudder: 0 };
    hold(game, [], 1 / 60);
    game.interact();
    expect(game.mode).toBe('foot');
    const again = game.entryPoint('jet', -1);
    Object.assign(game.walker, { x: again.x, z: again.z });
    game.interact();
    hold(game, [], 1 / 60);
    expect(game.lever.power).toBe(0);
  });

  it('a drag to look around turns the view, not the yoke, and lets it spring back', () => {
    const game = aboard();
    game.touchLooking = true;
    hold(game, [], 1 / 60);
    game.look(60, 0);
    expect(game.yokeRoll).toBe(0);
    game.touchLooking = false;
    hold(game, [], 1 / 60);
    expect(game.yokeRoll).toBe(0);
  });

  it('shows the throttle lever by the yoke, and not by mouse aim', () => {
    const game = aboard('arcade');
    expect(situationOf(game, false).lever).toBe(true);
    // In any airplane, not just the one whose id is "plane".
    game.interact();
    const jet = game.entryPoint('jet', -1);
    Object.assign(game.walker, { x: jet.x, z: jet.z });
    game.interact();
    expect(game.mode).toBe('jet');
    expect(situationOf(game, false).lever).toBe(true);
    game.flight = game.heliFlight = 'aim';
    expect(situationOf(game, false).lever).toBe(false);
  });

  function glider(flight: 'arcade' | 'pro' | 'aim', airborne = true) {
    const game = testGame({}, [{ id: 'glider', model: 'glider', x: 0, z: -20, yaw: 0 }]);
    game.flight = flight;
    game.touch = true;
    game.resume();
    game.startFlight('glider', { x: 0, z: -20, yaw: 0, ...(airborne ? { y: 200, speed: 18 } : {}) });
    hold(game, [], 0.1);
    expect(situationOf(game, false).lever).toBe(false);
    return game;
  }

  it.each(['arcade', 'pro'] as const)('touch glider in %s banks and pitches on the stick even while looking', (flight) => {
    const game = glider(flight);
    const level = game.plane!.controls.pitch;
    game.stick = { x: 0.6, y: -0.8 };
    game.touchLooking = true;
    game.look(-80, -40);
    hold(game, ['KeyD', 'KeyS'], 0.1);
    expect(game.plane!.controls.roll).toBeGreaterThan(0.3);
    expect(game.plane!.controls.pitch).toBeGreaterThan(level);
    expect(game.yokePitch).toBe(0.8);
    expect(game.plane!.controls.yaw).toBe(0);
    game.stick = null;
    game.touchLooking = false;
    hold(game, [], 0.05);
    expect([game.yokeRoll, game.yokePitch]).toEqual([0, 0]);
    game.yoke = false;
    game.stick = { x: -0.5, y: 0.6 };
    hold(game, [], 0.05);
    expect(game.yokePitch).toBe(0.6);
    expect(game.plane!.controls.roll).toBeLessThan(0);
  });

  it('runs and turns on the launch without pushing the nose down at lift-off', () => {
    const game = glider('arcade', false);
    game.stick = { x: 0.4, y: 1 };
    hold(game, ['KeyW', 'KeyD'], 0.1);
    expect(game.plane!.controls).toMatchObject({ throttle: 1, steer: 0.4 });
    game.plane!.body.position.y += 100;
    hold(game, ['KeyW', 'KeyD'], 0.4);
    expect(game.plane!.airborne).toBe(true);
    expect(game.yokePitch).toBe(0);
    game.stick = null;
    hold(game, [], 0.05);
    game.stick = { x: 0, y: 1 };
    hold(game, ['KeyW'], 0.05);
    expect(game.yokePitch).toBe(-1);
  });

  it('a drag steers the touch glider in Mouse aim', () => {
    const game = glider('aim');
    const level = game.plane!.controls.pitch;
    game.touchLooking = true;
    game.look(150, 100);
    hold(game, [], 0.1);
    expect(game.yoking).toBe(false);
    expect(game.plane!.controls.roll).toBeGreaterThan(0);
    expect(game.plane!.controls.pitch).toBeGreaterThan(level);
  });
});

describe('helicopters, Pro and Arcade (specs/59-flight-controls.md#helicopters-pro-and-arcade)', () => {
  const deg = Math.PI / 180;
  const md500 = specs.md500 as PlaneSpec;
  /** The MD 500 hovering `height` m up, level, facing north, at `speed` m/s ahead. */
  function hovering(height = 120, speed = 0) {
    const world = flatWorld();
    const h = new Helicopter(md500);
    h.place(world, 0, 0, 0);
    h.driven = true;
    h.body.wake();
    h.controls.throttle = 1;
    h.rotor = 1;
    h.body.position = new V3(0, height, 0);
    h.body.velocity = new V3(0, 0, -speed);
    h.airborne = true;
    h.command = { collective: 1 / heliRules.maxThrust, pitch: 0, side: 0, heading: 0 };
    return { h, world };
  }
  /** Flies it by `mode` for `seconds`, the yoke and keys as `at(t)` says. */
  function fly(h: Helicopter, world: ReturnType<typeof flatWorld>, mode: 'pro' | 'arcade', seconds: number, at: (t: number) => { roll?: number; pitch?: number; keys?: string[] }, each?: (t: number) => void) {
    for (let t = 0; t < seconds; t += 1 / 120) {
      const a = at(t);
      const input = pilot(keysOf(...(a.keys ?? [])), { yoke: { roll: a.roll ?? 0, pitch: a.pitch ?? 0, trim: 0 } });
      h.command = heliYokeLaw(h, input, mode, 1 / 120);
      h.step(1 / 120, world);
      each?.(t);
    }
  }
  const tilt = (h: Helicopter) => h.attitude;

  it('reads the yoke as the cyclic, A and D as the pedals and W and S as the collective', () => {
    const { h } = hovering();
    const c = heliYokeLaw(h, pilot(keysOf('KeyW', 'KeyD'), { yoke: { roll: 0.3, pitch: -0.4, trim: 0 } }), 'arcade', 0.5);
    expect(c.cyclic).toEqual({ mode: 'tilt', roll: 0.3, pitch: -0.4, pedals: 1 });
    expect(c.collective).toBeCloseTo(1 / heliRules.maxThrust + 0.2, 6);
    expect(c.hover).toBeUndefined();
    expect(heliYokeLaw(h, pilot(keysOf()), 'pro', 0.1).cyclic?.mode).toBe('rate');
    // ↓ pulls fully, over the yoke.
    expect(heliYokeLaw(h, pilot(keysOf('ArrowDown'), { yoke: { roll: 0, pitch: -0.4, trim: 0 } }), 'pro', 0.1).cyclic?.pitch).toBe(1);
    // The touch lever sets the collective directly above idle; at or below it, the collective is down.
    expect(heliYokeLaw(h, pilot(keysOf(), { lever: { power: 0.7, rudder: 0.2 } }), 'pro', 0.1, 0.7).collective).toBe(0.7);
    expect(heliYokeLaw(h, pilot(keysOf(), { lever: { power: -0.5, rudder: 0 } }), 'pro', 0.1, -0.5).collective).toBe(0);
    // Space hovers in the air only.
    expect(heliYokeLaw(h, pilot(keysOf('Space')), 'pro', 0.1).hover).toBe(0);
    h.airborne = false;
    expect(heliYokeLaw(h, pilot(keysOf('Space')), 'pro', 0.1).hover).toBeUndefined();
  });

  it('Arcade: pushed half forward it holds 30° nose down and speeds up', () => {
    const { h, world } = hovering();
    fly(h, world, 'arcade', 4, () => ({ pitch: -0.5 }));
    expect(tilt(h).pitch).toBeGreaterThan(-33 * deg);
    expect(tilt(h).pitch).toBeLessThan(-27 * deg);
    expect(-h.body.velocity.z).toBeGreaterThan(15);
  });

  it(`Arcade: fully over it banks to ${60}° and no further, and centered it levels`, () => {
    const { h, world } = hovering();
    let most = 0;
    fly(h, world, 'arcade', 3, () => ({ roll: 1, keys: ['KeyW'] }), () => (most = Math.max(most, tilt(h).bank)));
    expect(most).toBeGreaterThan(55 * deg);
    expect(most).toBeLessThan(63 * deg);
    fly(h, world, 'arcade', 3, () => ({}));
    expect(Math.abs(tilt(h).bank)).toBeLessThan(3 * deg);
    expect(Math.abs(tilt(h).pitch)).toBeLessThan(3 * deg);
  });

  it('Arcade: slow and centered, it settles into a hover', () => {
    const { h, world } = hovering(120, 4);
    fly(h, world, 'arcade', 8, () => ({}));
    expect(Math.hypot(h.body.velocity.x, h.body.velocity.z)).toBeLessThan(1);
  });

  it('Arcade: banked at speed it turns that way, coordinated, holding its height', () => {
    const { h, world } = hovering(300, 40);
    // Nose down for cruise, the collective up to hold the height.
    h.command.collective = 0.8;
    h.body.orientation = Quat.fromYawPitchRoll(0, -8 * deg);
    let worst = 0;
    const y0 = h.body.position.y;
    fly(
      h,
      world,
      'arcade',
      6,
      () => ({ roll: 0.5, pitch: -0.14 }),
      (t) => {
        if (t < 1.5) return;
        const v = h.body.velocity,
          f = h.body.forward;
        const slip = Math.atan2(v.x * -f.z - v.z * -f.x, v.x * f.x + v.z * f.z);
        worst = Math.max(worst, Math.abs(slip));
      },
    );
    expect(h.body.yaw).toBeLessThan(-0.5);
    expect(worst).toBeLessThan(5 * deg);
    expect(Math.abs(h.body.position.y - y0)).toBeLessThan(40);
  });

  it('Pro: a full pull held loops it', () => {
    const { h, world } = hovering(300, 40);
    h.command.collective = 0.9;
    let over = false;
    fly(h, world, 'pro', 4, () => ({ pitch: 1 }), () => (over ||= h.body.up.y < -0.5));
    expect(over).toBe(true);
  });

  it('Pro: centered after a tilt, it holds the attitude', () => {
    const { h, world } = hovering();
    fly(h, world, 'pro', 0.4, () => ({ pitch: -0.6, roll: 0.4 }));
    // Let go, it stops turning within a moment.
    fly(h, world, 'pro', 0.3, () => ({}));
    expect(Math.hypot(h.body.angular.x, h.body.angular.z)).toBeLessThan(0.02);
    const held = { ...tilt(h) };
    expect(held.pitch).toBeLessThan(-10 * deg);
    fly(h, world, 'pro', 2, () => ({}));
    expect(Math.abs(tilt(h).pitch - held.pitch)).toBeLessThan(2 * deg);
    expect(Math.abs(tilt(h).bank - held.bank)).toBeLessThan(2 * deg);
  });

  it('Pro: nothing keeps the blades clear near the ground; Arcade holds them level there', () => {
    for (const [mode, past] of [
      ['pro', true],
      ['arcade', false],
    ] as const) {
      // 2 m up, a little more than a hover's collective: Arcade allows 10° there.
      const { h, world } = hovering(2);
      let most = 0;
      fly(h, world, mode, 0.5, () => ({ roll: 0.6, keys: [] }), () => (most = Math.max(most, tilt(h).bank)));
      expect(most > 12 * deg, `${mode}: ${most / deg}°`).toBe(past);
    }
  });

  it('the pedals turn it at up to 1.2 rad/s either way', () => {
    for (const [key, sign] of [
      ['KeyA', 1],
      ['KeyD', -1],
    ] as const) {
      const { h, world } = hovering();
      fly(h, world, 'pro', 2, () => ({ keys: [key] }));
      const rate = h.body.angular.y;
      expect(Math.sign(rate)).toBe(sign);
      expect(Math.abs(rate)).toBeGreaterThan(1);
      expect(Math.abs(rate)).toBeLessThan(1.25);
    }
  });

  it('at speed, the tail fin turns the nose into a slide', () => {
    const { h, world } = hovering(300);
    // 40 m/s, 15° off to the right of the nose.
    h.body.velocity = new V3(Math.sin(15 * deg) * 40, 0, -Math.cos(15 * deg) * 40);
    h.command.collective = 0.8;
    fly(h, world, 'pro', 3, () => ({}));
    const v = h.body.velocity,
      f = h.body.forward;
    const slip = Math.atan2(v.x * -f.z - v.z * -f.x, v.x * f.x + v.z * f.z);
    expect(Math.abs(slip)).toBeLessThan(5 * deg);
  });
});

describe('helicopters in the game, Pro and Arcade', () => {
  function aboardHeli(flight: 'pro' | 'arcade' | 'aim', touch = false) {
    const game = testGame({}, [{ id: 'heli', model: 'md500', x: 0, z: -30, yaw: 0 }]);
    game.flight = game.heliFlight = flight;
    game.touch = touch;
    game.resume();
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe('heli');
    hold(game, [], 1 / 60);
    return game;
  }

  it('flies by the yoke: the mouse moves the cyclic', () => {
    const game = aboardHeli('pro');
    expect(game.yoking).toBe(true);
    game.look(100, 0);
    hold(game, [], 1 / 60);
    expect(game.yokeRoll).toBeGreaterThan(0.2);
    const h = game.plane as Helicopter;
    expect(h.command.cyclic).toMatchObject({ mode: 'rate' });
    expect(h.command.cyclic!.roll).toBeCloseTo(game.yokeRoll, 6);
  });

  it('the right button looks around without moving the cyclic, the view springing back after', () => {
    const game = aboardHeli('arcade');
    hold(game, ['Mouse2'], 1 / 60);
    game.look(100, 40);
    hold(game, ['Mouse2'], 1 / 60);
    expect(game.yokeRoll).toBe(0);
    expect(game.lookYaw).not.toBe(0);
    hold(game, [], 1 / 60);
    expect(game.lookYaw).toBe(0);
    expect(game.lookPitch).toBe(0);
  });

  it('on touch the stick is the cyclic and the lever the collective', () => {
    const game = aboardHeli('arcade', true);
    expect(situationOf(game, false).lever).toBe(true);
    game.stick = { x: -0.5, y: 0.3 };
    game.lever = { power: 0.6, rudder: 0.4 };
    hold(game, [], 1 / 60);
    const h = game.plane as Helicopter;
    expect(h.command.cyclic).toMatchObject({ mode: 'tilt', roll: -0.5, pitch: -0.3, pedals: 0.4 });
    expect(h.command.collective).toBeCloseTo(0.6, 6);
  });

  it('by mouse aim, the look flies it as before', () => {
    const game = aboardHeli('aim');
    expect(game.yoking).toBe(false);
    hold(game, [], 1 / 60);
    expect((game.plane as Helicopter).command.cyclic).toBeUndefined();
  });
});

describe('the mouse-aim law', () => {
  const aim = new V3(0.3, 0.1, -1);

  it('is the autopilot with no keys', () => {
    const plane = cruising();
    const { controls, aimYaw } = aimLaw(plane, aim, pilot(keysOf()));
    expect(controls).toEqual(mouseAim(plane, aim));
    expect(aimYaw).toBeUndefined();
  });

  it('yaws on the pedals in the air, and the aim follows the flight path', () => {
    const plane = cruising();
    plane.body.velocity = new V3(-10, 0, -50);
    const { controls, aimYaw } = aimLaw(plane, aim, pilot(keysOf('KeyD')));
    expect(controls.yaw).toBe(1);
    expect(aimYaw).toBeCloseTo(Math.atan2(10, 50));
  });

  it('leaves the aim alone for a touch stick held a little off straight', () => {
    const plane = cruising();
    const { controls, aimYaw } = aimLaw(plane, aim, pilot(keysOf(), { stick: { x: 0.2, y: 1, side: 0.2 } }));
    expect(controls.yaw).toBe(0.2);
    expect(aimYaw).toBeUndefined();
  });

  it('steers and yaws on the ground, turning the aim with the nose', () => {
    const plane = new Plane(specs.plane);
    const world = flatWorld();
    plane.place(world, 0, 0, 0.7);
    for (let i = 0; i < 60; i++) plane.step(1 / 120, world);
    expect(plane.onGround).toBe(true);
    const { controls, aimYaw } = aimLaw(plane, aim, pilot(keysOf('KeyA')));
    expect(controls.steer).toBe(-1);
    expect(controls.yaw).toBe(-1);
    expect(aimYaw).toBeCloseTo(plane.body.yaw);
  });

  it('lets ↓ and ↑ override the pitch', () => {
    expect(aimLaw(cruising(), aim, pilot(keysOf('ArrowDown'))).controls.pitch).toBe(1);
  });
});

describe('the hang glider law', () => {
  const base = { pitch: 0.3, roll: 0.2, yaw: 0.5, steer: 0, throttle: 0, brake: 0 };

  it('runs on W and stands still on its feet', () => {
    expect(gliderLaw(base, pilot(keysOf('KeyW', 'KeyD')), true, 0)).toEqual({ ...base, throttle: 1, yaw: 0, steer: 1, brake: 0 });
    expect(gliderLaw(base, pilot(keysOf()), true, 1).brake).toBe(1);
    expect(gliderLaw(base, pilot(keysOf()), true, 5).brake).toBe(0);
  });

  it('runs and brakes with W and S both held', () => {
    expect(gliderLaw(base, pilot(keysOf('KeyW', 'KeyS')), true, 0)).toMatchObject({ throttle: 1, brake: 1 });
  });

  it('has no rudder in the air, and S or Space stop it', () => {
    const c = gliderLaw(base, pilot(keysOf('KeyD', 'Space')), false, 10);
    expect(c.yaw).toBe(0);
    expect(c.steer).toBe(0);
    expect(c.brake).toBe(1);
  });
});

describe('the helicopter law', () => {
  function hovering(speed = 0) {
    const h = new Helicopter(specs.md500);
    h.place(flatWorld(), 0, 0, 0);
    h.body.position = new V3(0, 100, 0);
    h.body.velocity = new V3(0, 0, -speed);
    h.airborne = true;
    return h;
  }
  const r = heliRules;

  it('tilts by the look past its dead band, full at its edge', () => {
    const h = hovering();
    const at = (pitch: number) => heliLaw(h, pilot(keysOf()), { yaw: 0, pitch }, 1 / 60).command.pitch;
    expect(at(heliAim.dead / 2)).toBe(0);
    expect(at(heliAim.full)).toBeCloseTo(r.backTilt);
    expect(at(-heliAim.full)).toBeCloseTo(-r.maxTilt);
    expect(heliLaw(h, pilot(keysOf('ArrowUp')), { yaw: 0, pitch: 0 }, 1 / 60).command.pitch).toBeCloseTo(-r.maxTilt);
  });

  it('sidesteps in a hover and swings the heading at speed', () => {
    const slow = heliLaw(hovering(), pilot(keysOf('KeyD')), { yaw: 0.5, pitch: 0 }, 1 / 60);
    expect(slow.command.side).toBeCloseTo(r.sidestep);
    expect(slow.aimYaw).toBe(0.5);
    const fast = heliLaw(hovering(40), pilot(keysOf('KeyD')), { yaw: 0.5, pitch: 0 }, 1 / 60);
    expect(fast.command.side).toBe(0);
    expect(fast.aimYaw).toBeLessThan(0.5);
    expect(fast.command.heading).toBe(fast.aimYaw);
  });

  it('raises the collective on W and hovers on Space only in the air', () => {
    const h = hovering();
    h.command.collective = 0.5;
    const up = heliLaw(h, pilot(keysOf('KeyW', 'Space')), { yaw: 0, pitch: 0 }, 0.5);
    expect(up.command.collective).toBeCloseTo(0.7);
    expect(up.command.hover).toBe(0);
    h.airborne = false;
    expect(heliLaw(h, pilot(keysOf('Space')), { yaw: 0, pitch: 0 }, 0.5).command.hover).toBeUndefined();
  });
});

describe('wired through', () => {
  const flying: TouchSituation = { mode: 'plane', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };

  it('touch buttons press the actions’ keys', () => {
    const armed = touchButtons({ ...flying, armed: 'missiles' });
    expect(armed.find((b) => b.id === 'fire')?.key).toBe(keyOf('primary'));
    expect(armed.find((b) => b.id === 'aim')?.key).toBe(keyOf('secondary'));
    // The primary always in Fire's place, the secondary in Aim's, named for what they do.
    expect(touchButtons({ ...flying, retardant: true }).find((b) => b.id === 'fire')).toMatchObject({ label: 'Retardant', key: keyOf('primary') });
    expect(touchButtons({ ...flying, drop: true }).find((b) => b.id === 'aim')).toMatchObject({ label: 'Drop', key: keyOf('drop') });
    expect(touchButtons({ ...flying, gunship: true, drop: true }).map((b) => b.id)).toEqual(expect.arrayContaining(['fire', 'aim']));
    const menu = touchActions({ ...flying, gear: true, ramp: true, gunship: true });
    expect(touchButtons({ ...flying, gear: true }).find((m) => m.id === 'gear')?.key).toBe(keyOf('gear'));
    expect(menu.find((m) => m.id === 'ramp')?.key).toBe(keyOf('ramp'));
    expect(menu.find((m) => m.id === 'gunner')?.key).toBe(keyOf('gunner'));
  });

  it('the Controls tab names every aircraft action’s key', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const start = html.indexOf('<dt>Flying</dt>');
    const flyingText = html.slice(start, html.indexOf('<dt>Boats</dt>', start)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const named: [Action, RegExp][] = [
      ['gear', new RegExp(`${keyLabel('gear')} gear`)],
      ['flaps', new RegExp(`${keyLabel('flaps')} flaps`)],
      ['ramp', new RegExp(`${keyLabel('ramp')} the cargo ramp`)],
      ['gunner', new RegExp(`${keyLabel('gunner')} takes the gunner's seat`)],
      ['primary', new RegExp(`${keyLabel('primary')}[^.]*retardant`, 'i')],
      ['drop', new RegExp(`${keyLabel('drop')} drops? a crate`)],
      ['secondary', new RegExp(`${keyLabel('secondary')}[^.]*(missile|Sidewinder|rocket)`, 'i')],
    ];
    for (const [action, pattern] of named) expect(flyingText, action).toMatch(pattern);
  });
});

// Keep the type in use: a law's input is the pilot's, whatever the device.
export type { PilotInput };
