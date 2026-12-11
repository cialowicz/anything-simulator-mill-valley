import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { axisOf, bindings, held, keyLabel, keyOf, pressHandlers, type Action } from '../../src/controls/bindings';
import { aimLaw, gliderLaw, heliAim, heliLaw, readPilot, throttleLaw, yokeLaw, type PilotInput } from '../../src/gameplay/flight-laws';
import { touchActions, touchButtons, type TouchSituation } from '../../src/controls/touch-layout';
import { Plane, mouseAim } from '../../src/physics/plane';
import { Helicopter, heliRules } from '../../src/physics/helicopter';
import { flatWorld } from '../../src/physics/world';
import { specs } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { yokeToPitch } from '../../src/gameplay/simulation';

// The layers between input and an aircraft (specs/59-flight-controls.md).

const keysOf = (...codes: string[]) => new Set(codes);
const still = { roll: 0, pitch: 0, trim: 0 };
const pilot = (keys: Set<string>, over: Partial<Parameters<typeof readPilot>[0]> = {}) =>
  readPilot({ keys, stick: null, yoke: still, pullToClimb: true, ...over });

describe('bindings', () => {
  it('match the table in the spec', () => {
    expect(bindings).toEqual({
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
    expect(menu.find((m) => m.id === 'gear')?.key).toBe(keyOf('gear'));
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
