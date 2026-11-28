import { describe, expect, it } from 'vitest';
import {
  knobOffset,
  menuItems,
  stickKeys,
  touchActions,
  touchButtons,
  touchPrompt,
  touchRules,
  type TouchSituation,
} from '../../src/controls/touch-layout';

const r = touchRules.radius;
const onFoot: TouchSituation = { mode: 'foot', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };
const ids = (list: { id: string }[]) => list.map((b) => b.id);
const label = (list: { id: string; label: string }[], id: string) => list.find((b) => b.id === id)?.label;

describe('the movement stick', () => {
  it('does nothing inside the dead zone', () => {
    expect(stickKeys(0, 0, r)).toEqual([]);
    expect(stickKeys(r * 0.2, -r * 0.1, r)).toEqual([]);
  });

  it('walks in the four directions (screen y grows downward)', () => {
    expect(stickKeys(0, -r * 0.6, r)).toEqual(['KeyW']);
    expect(stickKeys(0, r * 0.6, r)).toEqual(['KeyS']);
    expect(stickKeys(-r * 0.6, 0, r)).toEqual(['KeyA']);
    expect(stickKeys(r * 0.6, 0, r)).toEqual(['KeyD']);
  });

  it('walks diagonally between them', () => {
    expect(stickKeys(r * 0.5, -r * 0.5, r).sort()).toEqual(['KeyD', 'KeyW']);
    expect(stickKeys(-r * 0.5, r * 0.5, r).sort()).toEqual(['KeyA', 'KeyS']);
  });

  it('keeps nearly straight pushes straight', () => {
    expect(stickKeys(r * 0.1, -r * 0.7, r)).toEqual(['KeyW']);
  });

  it('runs when pushed all the way forward, even past the rim', () => {
    expect(stickKeys(0, -r, r).sort()).toEqual(['KeyW', 'ShiftLeft']);
    expect(stickKeys(r * 0.3, -r * 3, r).sort()).toEqual(['KeyW', 'ShiftLeft']);
    expect(stickKeys(0, r, r)).toEqual(['KeyS']);
    expect(stickKeys(0, -r * 0.7, r)).toEqual(['KeyW']);
  });

  it('holds the knob within the rim', () => {
    expect(knobOffset(10, 5, r)).toEqual({ x: 10, y: 5 });
    const far = knobOffset(r * 3, -r * 4, r);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(r);
    expect(far.x / far.y).toBeCloseTo(-0.75);
  });
});

describe('the buttons', () => {
  it('on foot: Jump, Use, Punch, Weapon and Actions, with no weapon in hand', () => {
    const b = touchButtons(onFoot);
    expect(ids(b).sort()).toEqual(['actions', 'fire', 'jump', 'use', 'weapon']);
    expect(label(b, 'jump')).toBe('Jump');
    expect(label(b, 'fire')).toBe('Punch');
    // No punching while swimming.
    expect(ids(touchButtons({ ...onFoot, swimming: true }))).not.toContain('fire');
  });

  it('with a gun: Fire, Aim and Reload; with the bat, Swing only', () => {
    expect(ids(touchButtons({ ...onFoot, weapon: 'pistol' }))).toEqual(expect.arrayContaining(['fire', 'aim', 'reload']));
    const bat = touchButtons({ ...onFoot, weapon: 'bat' });
    expect(label(bat, 'fire')).toBe('Swing');
    expect(ids(bat)).not.toContain('aim');
    expect(ids(bat)).not.toContain('reload');
  });

  it('swimming: Up and Dive', () => {
    const b = touchButtons({ ...onFoot, swimming: true });
    expect(label(b, 'jump')).toBe('Up');
    expect(ids(b)).toContain('dive');
  });

  it('as Brooding Benevolent Billionaire or Webshot on foot: a button taps F to call his car', () => {
    const bat = touchButtons({ ...onFoot, heroCar: 'nightcar' });
    expect(bat.find((x) => x.id === 'car')).toMatchObject({ label: 'Nightcar', key: 'KeyF', press: 'tap' });
    expect(label(touchButtons({ ...onFoot, heroCar: 'webcar' }), 'car')).toBe('Webcar');
    // Not without a hero's car, nor swimming, falling or already in a vehicle.
    expect(ids(touchButtons(onFoot))).not.toContain('car');
    expect(ids(touchButtons({ ...onFoot, heroCar: 'nightcar', swimming: true }))).not.toContain('car');
    expect(ids(touchButtons({ ...onFoot, heroCar: 'nightcar', freeFall: true }))).not.toContain('car');
    expect(ids(touchButtons({ ...onFoot, heroCar: 'nightcar', mode: 'car' }))).not.toContain('car');
    expect(ids(touchButtons({ ...onFoot, heroCar: 'webcar', mode: 'passenger' }))).not.toContain('car');
  });

  it('in free fall: Chute', () => {
    expect(label(touchButtons({ ...onFoot, freeFall: true }), 'jump')).toBe('Chute');
  });

  it('in a car: Brake, Horn and Use, no weapons', () => {
    const b = touchButtons({ ...onFoot, mode: 'car' });
    expect(label(b, 'jump')).toBe('Brake');
    expect(ids(b).sort()).toEqual(['actions', 'horn', 'jump', 'use']);
    expect(label(touchButtons({ ...onFoot, mode: 'car', bicycle: true }), 'horn')).toBe('Bell');
  });

  it('in a car with a mounted weapon, Fire takes the place of Horn', () => {
    const b = touchButtons({ ...onFoot, mode: 'car', mounted: true });
    expect(ids(b)).toContain('fire');
    expect(ids(b)).not.toContain('horn');
  });

  it('in a car with a time trial to race again: Retry', () => {
    const b = touchButtons({ ...onFoot, mode: 'car', retry: true });
    expect(b.find((x) => x.id === 'retry')).toMatchObject({ label: 'Retry', key: 'KeyR', press: 'tap' });
    expect(ids(touchButtons({ ...onFoot, retry: true }))).not.toContain('retry');
  });

  it('in a plane: Brake, Use and Actions', () => {
    const b = touchButtons({ ...onFoot, mode: 'plane' });
    expect(ids(b).sort()).toEqual(['actions', 'jump', 'use']);
    expect(label(b, 'jump')).toBe('Brake');
  });

  it('in a boat: no brake or horn on a powerboat, Motor on a sailboat, and Upright once capsized', () => {
    const power = touchButtons({ ...onFoot, mode: 'car', boat: 'power' });
    expect(ids(power).sort()).toEqual(['actions', 'use']);
    const sail = touchButtons({ ...onFoot, mode: 'car', boat: 'sail' });
    expect(ids(sail).sort()).toEqual(['actions', 'jump', 'use']);
    expect(label(sail, 'jump')).toBe('Motor');
    const over = touchButtons({ ...onFoot, mode: 'car', boat: 'power', capsized: true });
    expect(label(over, 'retry')).toBe('Upright');
  });

  it('in a helicopter: Space is Hover', () => {
    const b = touchButtons({ ...onFoot, mode: 'plane', helicopter: true });
    expect(ids(b).sort()).toEqual(['actions', 'jump', 'use']);
    expect(label(b, 'jump')).toBe('Hover');
  });

  it('in an armed aircraft: Fire holds the click, and a second button holds F for rockets or missiles', () => {
    for (const [armed, second] of [
      ['rockets', 'Rockets'],
      ['missiles', 'Missile'],
    ] as const) {
      const b = touchButtons({ ...onFoot, mode: 'plane', helicopter: armed === 'rockets', armed });
      expect(b.find((x) => x.id === 'fire')).toMatchObject({ key: 'Mouse0', press: 'hold' });
      expect(b.find((x) => x.id === 'aim')).toMatchObject({ label: second, key: 'KeyF', press: 'hold' });
    }
    expect(ids(touchButtons({ ...onFoot, mode: 'plane' }))).not.toContain('fire');
  });

  it('presses keys: Jump, Fire and Dive are held; Aim toggles', () => {
    const b = touchButtons({ ...onFoot, weapon: 'rifle', swimming: true });
    const of = (id: string) => b.find((x) => x.id === id)!;
    expect(of('jump')).toMatchObject({ key: 'Space', press: 'hold' });
    expect(of('fire')).toMatchObject({ key: 'Mouse0', press: 'hold' });
    expect(of('dive')).toMatchObject({ key: 'KeyC', press: 'hold' });
    expect(of('aim')).toMatchObject({ key: 'Mouse2', press: 'toggle' });
    expect(of('use')).toMatchObject({ key: 'KeyE', press: 'tap' });
  });

  it('Reload presses R', () => {
    expect(touchButtons({ ...onFoot, weapon: 'pistol' }).find((x) => x.id === 'reload')).toMatchObject({ key: 'KeyR', press: 'tap' });
  });
});

describe('the menus', () => {
  it('actions on foot: view, reset, photo, end activity and the weapons', () => {
    const a = ids(touchActions(onFoot));
    expect(a).toEqual(expect.arrayContaining(['view', 'reset', 'photo', 'binoculars', 'quit', 'holster', 'bat', 'pistol', 'shotgun', 'rifle', 'rpg']));
    expect(touchActions(onFoot).find((x) => x.id === 'binoculars')!.key).toBe('KeyB');
    expect(a).not.toContain('siren');
    expect(a).not.toContain('horn');
    expect(touchActions(onFoot).find((x) => x.id === 'reset')!.key).toBe('Backspace');
  });

  it('playing together, actions on foot offer the emotes', () => {
    const items = touchActions({ ...onFoot, lobby: true });
    for (const [id, label] of [['wave', 'Wave'], ['point', 'Point'], ['cheer', 'Cheer'], ['handsUp', 'Hands up']])
      expect(items.find((x) => x.id === 'emote-' + id)).toMatchObject({ label, key: 'Emote:' + id });
    expect(ids(touchActions(onFoot)).some((id) => id.startsWith('emote-'))).toBe(false);
    expect(ids(touchActions({ ...onFoot, mode: 'car', lobby: true })).some((id) => id.startsWith('emote-'))).toBe(false);
  });

  it('actions in vehicles follow the vehicle', () => {
    expect(ids(touchActions({ ...onFoot, mode: 'car', police: true }))).toContain('siren');
    expect(ids(touchActions({ ...onFoot, mode: 'plane', ramp: true }))).toContain('ramp');
    expect(ids(touchActions({ ...onFoot, mode: 'plane', gear: true }))).toContain('gear');
    expect(ids(touchActions({ ...onFoot, mode: 'plane' }))).not.toContain('gear');
    expect(ids(touchActions({ ...onFoot, mode: 'car', mounted: true }))).toContain('horn');
    expect(ids(touchActions({ ...onFoot, mode: 'car' }))).not.toContain('bat');
    expect(ids(touchActions({ ...onFoot, mode: 'car' }))).not.toContain('binoculars');
  });

  it('the options menu offers Chat only in the lobby', () => {
    expect(ids(menuItems(onFoot))).toEqual(['map', 'journal', 'sound', 'pause']);
    expect(ids(menuItems({ ...onFoot, lobby: true }))).toEqual(['map', 'journal', 'chat', 'sound', 'pause']);
  });

  it('every action and item presses a key', () => {
    for (const s of [onFoot, { ...onFoot, mode: 'car' as const, police: true, mounted: true }, { ...onFoot, mode: 'plane' as const, ramp: true, gear: true, lobby: true }])
      for (const item of [...touchActions(s), ...menuItems(s)]) expect(item.key).toMatch(/^(Key[A-Z]|Digit\d|Tab|Backspace)$|^pause$/);
  });
});

describe('prompts name buttons, not keys', () => {
  it.each([
    ['E · Enter the Sedan', 'Use · Enter the Sedan'],
    ['E · Take the Pickup', 'Use · Take the Pickup'],
    ['Delete · Tow the car back', 'Reset · Tow the car back'],
    ['E · Open the parachute', 'Use · Open the parachute'],
    ['Engine wrecked · Delete to tow', 'Engine wrecked · Reset to tow'],
    ['Ramp open · B raises it', 'Ramp open · Ramp in ⋯ raises it'],
    ['⚠ Gear up! · G', '⚠ Gear up! · Gear in ⋯'],
    ['A/D turn · W faster · S slower', 'Stick: turn, faster, slower'],
    ['R · Race again', 'Retry · Race again'],
    ['Space · Climb out', 'Jump · Climb out'],
    ['Miller Avenue Sprint: 1:42.3 · Gold medal! · R to race again', 'Miller Avenue Sprint: 1:42.3 · Gold medal! · Retry to race again'],
    ['⚠ Stall! Lower the nose and add throttle', '⚠ Stall! Lower the nose and add throttle'],
    ['', ''],
  ])('%s', (text, shown) => {
    expect(touchPrompt(text)).toBe(shown);
  });
});
