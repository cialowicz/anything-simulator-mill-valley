// The gamepad's layout, words and menu moves (specs/87-gamepad.md).
import { describe, expect, it } from 'vitest';
import { nearestWay, padButtons, padDrive, padMenu, padName, padPrompt, padRules, padSpeech, padStick, padStrip, padTrigger, type PadButton } from '../../src/controls/pad-layout';
import { namesKeys, touchButtons, type TouchSituation } from '../../src/controls/touch-layout';

const base: TouchSituation = { mode: 'foot', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };
const hero = { id: 'steelsuit' as const, power: 'blaster' as const, powers: ['Blaster', 'Missiles'], airborne: false, flying: false, gliding: false, carrying: false };
const situations: Record<string, TouchSituation> = {
  foot: base,
  rifle: { ...base, weapon: 'rifle' },
  retry: { ...base, retry: true, sneak: true },
  swimming: { ...base, swimming: true, weapon: 'pistol' },
  falling: { ...base, freeFall: true },
  jetpack: { ...base, jetpack: { flying: true }, retry: true },
  hero: { ...base, hero },
  flyingHero: { ...base, hero: { ...hero, flying: true }, heroCar: 'nightcar' },
  dino: { ...base, dino: 'rex' },
  horse: { ...base, horse: 'riding', oneHanded: true, weapon: 'pistol' },
  runner: { ...base, racing: true },
  cannon: { ...base, cannon: true },
  passenger: { ...base, mode: 'passenger', gunnerSeat: true },
  car: { ...base, mode: 'car', retry: true },
  police: { ...base, mode: 'car', police: true, mounted: true },
  upsideDown: { ...base, mode: 'car', capsized: true, retry: true },
  motorbike: { ...base, mode: 'car', oneHanded: true, weapon: 'pistol', retry: true },
  mountainBike: { ...base, mode: 'car', bicycle: true, mountainBike: true, airborne: true },
  boat: { ...base, mode: 'car', boat: 'power', mounted: true, nextLeg: true, retry: true },
  sail: { ...base, mode: 'car', boat: 'sail' },
  plane: { ...base, mode: 'plane', flaps: true, lever: true, retry: true },
  fighter: { ...base, mode: 'plane', flaps: true, gear: true, armed: 'missiles', burner: true },
  tanker: { ...base, mode: 'plane', flaps: true, gear: true, ramp: true, retardant: true, drop: true },
  gunship: { ...base, mode: 'plane', flaps: true, gear: true, ramp: true, gunship: true, gunner: true },
  helicopter: { ...base, mode: 'plane', helicopter: true, armed: 'rockets' },
};
const by = (s: TouchSituation) => Object.fromEntries(padButtons(s).map((b) => [b.button, b])) as Partial<Record<PadButton, ReturnType<typeof padButtons>[number]>>;

describe('sticks and triggers', () => {
  it('say nothing near the middle, everything near the rim, and grow evenly between', () => {
    expect(padStick(0.1, -0.1)).toEqual({ x: 0, y: 0 });
    expect(padStick(0, -0.96).y).toBeCloseTo(-1);
    expect(padStick(0.55, 0).x).toBeCloseTo(0.5);
    const d = padStick(0.8, 0.8);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(padTrigger(0.05)).toBe(0);
    expect(padTrigger(1)).toBe(1);
    expect(padTrigger(0.54)).toBeCloseTo(0.5);
  });

  it('drive: the stick steers by its sideways push alone, the triggers are gas and brakes', () => {
    expect(padDrive(0, 0.95, 0, 0)).toEqual({ x: 0, y: 0, side: 0 });
    const half = padDrive(0.55, -0.9, 0.54, 0);
    expect(half.side).toBeCloseTo(0.5);
    expect(half.x).toBeGreaterThan(0.2);
    expect(half.x).toBeLessThan(0.5);
    expect(half.y).toBeCloseTo(0.5);
    expect(padDrive(-1, 0, 0, 1)).toMatchObject({ x: -1, y: -1, side: -1 });
  });
});

describe('buttons', () => {
  it.each(Object.entries(situations))('%s: one thing on each button, and every touch button has a place', (_, s) => {
    const buttons = padButtons(s);
    expect(new Set(buttons.map((b) => b.button)).size).toBe(buttons.length);
    // Afterburner is the throttle pressed again at full power, on RT as on W.
    const wanted = touchButtons(s).filter((b) => b.id !== 'burner' && b.id !== 'actions').map((b) => b.label);
    expect(buttons.map((b) => b.label)).toEqual(expect.arrayContaining(wanted));
    const used = buttons.map((b) => b.button);
    if (s.mode !== 'foot' && s.mode !== 'passenger') expect(used).not.toEqual(expect.arrayContaining(['rt']));
    if (s.mode === 'plane') expect(used.filter((b) => b === 'lb' || b === 'rb' || b === 'lt')).toEqual([]);
  });

  it('match the spec', () => {
    expect(by(base)).toMatchObject({ a: { key: 'Space', press: 'hold' }, y: { key: 'KeyE' }, rt: { key: 'Mouse0' }, up: { key: 'KeyB' }, r3: { key: 'KeyV' }, back: { key: 'Tab' } });
    // Aiming holds on a trigger, where the touch button toggles.
    expect(by(situations.rifle)).toMatchObject({ lt: { key: 'Mouse2', press: 'hold' }, x: { key: 'KeyR' }, rb: { label: 'Weapon' } });
    expect(by(situations.police)).toMatchObject({ a: { label: 'Handbrake' }, rb: { label: 'Fire' }, up: { key: 'KeyL' }, y: { key: 'KeyE' } });
    expect(by(situations.car)).toMatchObject({ b: { key: 'KeyH' }, down: { key: 'Backspace' } });
    expect(by(situations.upsideDown)).toMatchObject({ down: { key: 'KeyR' } });
    expect(by(situations.fighter)).toMatchObject({ a: { key: 'Mouse0' }, x: { key: 'KeyQ' }, b: { key: 'Space' }, up: { key: 'KeyG' }, right: { key: 'KeyF' } });
    // A hop is a tap: held, every hop would become a trick.
    expect(by(situations.mountainBike).a).toMatchObject({ press: 'tap' });
  });

  it('More holds the rest, with a way to the journal, and nothing that opens another menu but the choices', () => {
    const ids = padMenu(situations.tanker).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['ramp', 'reset', 'quit', 'journal', 'sound']));
    expect(ids).not.toContain('pause');
    // Not under a quick press of A: they can't be taken back.
    for (const s of Object.values(situations)) expect(padMenu(s)[0].id).not.toMatch(/reset|quit/);
    expect(ids.slice(-2)).toEqual(['reset', 'quit']);
    expect(padMenu(base).map((i) => i.id)).toContain('weapons');
    expect(padMenu({ ...base, lobby: true }).map((i) => i.id)).toContain('emotes');
  });
});

describe('words', () => {
  it("name the buttons as the gamepad's maker does", () => {
    expect(padName('a', 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)')).toBe('A');
    expect(padName('a', 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('✕');
    expect(padName('rt', '054c-09cc-Wireless Controller')).toBe('R2');
    // Nintendo's B is at the bottom, where Xbox has A.
    expect(padName('a', 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('B');
    expect(padName('up', '')).toBe('D-pad ↑');
  });

  it.each([
    ['E · Enter the Maluch', 'Y · Enter the Maluch'],
    ['🔥 On fire! Get out · E', '🔥 On fire! Get out · Y'],
    ['Delete · Race again', 'D-pad ↓ · Race again'],
    ['R · Turn the boat upright', 'D-pad ↓ · Turn the boat upright'],
    ['Engine wrecked · Delete to tow', 'Engine wrecked · Reset (D-pad ←) to tow'],
    ['⚠ Gear up! · G', '⚠ Gear up! · D-pad ↑'],
    ['Space · Climb out', 'A · Climb out'],
    ['Q · Drop the crate', 'X · Drop the crate'],
    ['Ramp open · B raises it', 'Ramp open · Ramp in More (D-pad ←) raises it'],
    ['G · Hang it on the rack', 'D-pad ← · Hang it on the rack'],
    ['Brake to a stop · Space', 'Brake to a stop · hold B'],
    ['Contain the fire · 2 left · Hold click to drop retardant', 'Contain the fire · 2 left · Hold A to drop'],
  ])('%s → %s', (keys, pad) => expect(padPrompt(keys, false, '')).toBe(pad));

  it('leave no key or touch word behind, flying either way', () => {
    for (const text of ['Taxi out · W throttle', 'Afloat · W throttle · A/D water rudders', 'Raise the collective to lift off · W', 'Throttle back and settle to a stop · S', 'Run off the launch · hold W', 'Landed! · S to stop · E to unclip', 'Press N for night vision'])
      for (const yoke of [true, false]) {
        const said = padPrompt(text, yoke, '');
        expect(namesKeys(said.replace(/\b(LT|RT|LB|RB)\b|\b[ABXY]\b/g, '')), said).toBe(false);
        expect(said, said).not.toMatch(/lever|Tap|⋯|drag/i);
      }
  });

  it('are said by people too', () => {
    expect(padSpeech('Open the door and press E at the desk.', false, '')).toContain('press Y');
    expect(padSpeech('Just hold C to dive.', false, '')).toContain('hold B');
    expect(padSpeech('Space burns full, Shift holds your height, and W, A, S and D lean you.', false, '')).toBe('A burns full, B holds your height, and the left stick leans you.');
    expect(padSpeech('Now throttle up and pull back on the mouse!', true, '')).toMatch(/hold RT .* stick back/);
  });

  it('fill the strip from the same buttons', () => {
    expect(padStrip(situations.car, '')).toMatch(/^RT gas · LT brake · Left stick steers · A Handbrake/);
    expect(padStrip(situations.plane, '')).toContain('LB / RB rudder');
    expect(padStrip(base, '')).toContain('Start Pause');
  });
});

describe('menus', () => {
  const box = (left: number, top: number, width = 100, height = 30) => ({ left, top, right: left + width, bottom: top + height });
  it('go to the nearest button that way, keeping to the row or column', () => {
    // A row of three over a wide one.
    const boxes = [box(0, 0), box(120, 0), box(240, 0), box(0, 60, 340)];
    expect(nearestWay(boxes, 0, 'right')).toBe(1);
    expect(nearestWay(boxes, 1, 'right')).toBe(2);
    expect(nearestWay(boxes, 2, 'right')).toBeNull();
    expect(nearestWay(boxes, 2, 'down')).toBe(3);
    expect(nearestWay(boxes, 1, 'left')).toBe(0);
    expect(nearestWay(boxes, 3, 'down')).toBeNull();
  });

  it('prefer what lines up over what is a little nearer off to the side', () => {
    const boxes = [box(0, 0), box(300, 40), box(0, 90)];
    expect(nearestWay(boxes, 0, 'down')).toBe(2);
  });

  it('repeat when held, not too soon', () => {
    expect(padRules.repeat.first).toBeGreaterThan(padRules.repeat.next);
  });
});
