import { describe, expect, it } from 'vitest';
import {
  inStickZone,
  isMapTap,
  leverAt,
  leverHit,
  leverPush,
  leverReach,
  leverRules,
  mapTitle,
  knobOffset,
  menuItems,
  stickKeys,
  stickPush,
  stickStart,
  stickTravel,
  steerEase,
  steerEaseAt,
  touchActions,
  touchChoices,
  touchEmotes,
  touchButtons,
  touchPrompt,
  touchRules,
  touchSpeech,
  namesKeys,
  type TouchHero,
  type TouchSituation,
} from '../../src/controls/touch-layout';
import { heroStats, powerStats, type HeroId, type PowerId } from '../../src/gameplay/heroes';

const r = touchRules.radius;
const onFoot: TouchSituation = { mode: 'foot', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };
const hero = (id: HeroId, power: PowerId | null, more: Partial<TouchHero> = {}): TouchSituation => ({
  ...onFoot,
  hero: { id, power, powers: heroStats[id].powers.map((p) => powerStats[p].name), airborne: false, flying: false, gliding: false, carrying: false, ...more },
});
const ids = (list: { id: string }[]) => list.map((b) => b.id);
const label = (list: { id: string; label: string }[], id: string) => list.find((b) => b.id === id)?.label;

describe('the movement stick', () => {
  it('accepts the whole ring even where it extends beyond the usual corner', () => {
    const view = { width: 390, height: 664 };
    const ring = { left: 12, top: 450, width: 201.6 };
    expect(inStickZone(205, 550, view, ring)).toBe(true);
    expect(inStickZone(205, 455, view, ring)).toBe(false);
    expect(inStickZone(10, 300, view, ring)).toBe(true);
    expect(inStickZone(10, 200, view, ring)).toBe(false);
  });

  it.each([56, 70])('spreads the same push over 1.8 times the original %i px reach', (before) => {
    const reach = before * 1.8;
    expect(stickPush(0, -before, reach).y).toBeCloseTo(0.495, 3);
    expect(stickPush(0, -reach, reach).y).toBeCloseTo(1);
    expect(stickKeys(0, -before, reach)).toEqual(['KeyW']);
    expect(stickKeys(0, -reach, reach)).toContain('ShiftLeft');
  });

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

  it('never runs wearing the jet pack, where Shift is Hover, which has its own button', () => {
    expect(stickKeys(0, -r, r, false)).toEqual(['KeyW']);
    expect(stickKeys(r * 0.3, -r * 3, r, false)).toEqual(['KeyW']);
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

  // specs/30-touch-controls.md#how-far-you-push
  it('reads nothing within 12% of its reach, in any direction', () => {
    expect(stickPush(0, 0, r)).toEqual({ x: 0, y: 0, side: 0 });
    expect(stickPush(r * 0.08, -r * 0.08, r)).toEqual({ x: 0, y: 0, side: 0 });
    expect(stickPush(-r * 0.11, 0, r)).toEqual({ x: 0, y: 0, side: 0 });
  });

  it('grows evenly from the dead band to full at the ring, forward and back as they are', () => {
    expect(stickPush(0, -r * 0.56, r).y).toBeCloseTo(0.5, 6);
    expect(stickPush(0, r * 0.56, r).y).toBeCloseTo(-0.5, 6);
    expect(stickPush(0, -r, r).y).toBeCloseTo(1, 6);
    // Past the ring reads as at the ring.
    expect(stickPush(0, -r * 2, r).y).toBeCloseTo(1, 6);
    expect(stickPush(0, -r * 0.56, r).x).toBe(0);
  });

  it('eases sideways: a gentle center, still full at the ring', () => {
    expect(steerEase(0)).toBe(0);
    expect(steerEase(0.5)).toBeCloseTo(0.275, 6);
    expect(steerEase(-0.5)).toBeCloseTo(-0.275, 6);
    expect(steerEase(1)).toBeCloseTo(1, 6);
    expect(stickPush(r * 0.56, 0, r).x).toBeCloseTo(0.275, 6);
    expect(stickPush(-r, 0, r).x).toBeCloseTo(-1, 6);
    expect(stickPush(r * 3, 0, r).x).toBeCloseTo(1, 6);
  });

  // specs/30-touch-controls.md#how-far-you-push: in a car the easing straightens out with speed.
  it('in a car, eases less the faster it goes: as on foot to 10 m/s, 0.7 x + 0.3 x³ by 30', () => {
    for (const v of [0, 5, 10]) for (const x of [-1, -0.5, 0.1, 0.5, 1]) expect(steerEaseAt(x, v)).toBeCloseTo(steerEase(x), 9);
    expect(steerEaseAt(0.5, 30)).toBeCloseTo(0.3875, 6);
    expect(steerEaseAt(-0.5, 30)).toBeCloseTo(-0.3875, 6);
    expect(steerEaseAt(0.5, -30)).toBeCloseTo(0.3875, 6);
    expect(steerEaseAt(0.5, 50)).toBeCloseTo(0.3875, 6);
    // Halfway in speed, halfway between.
    expect(steerEaseAt(0.5, 20)).toBeCloseTo((0.275 + 0.3875) / 2, 6);
    expect(steerEaseAt(1, 30)).toBeCloseTo(1, 9);
    expect(steerEaseAt(0, 30)).toBe(0);
    // Never less than on foot, and always growing with the push.
    let last = 0;
    for (let x = 0.01; x <= 1; x += 0.01) {
      const e = steerEaseAt(x, 25);
      expect(e).toBeGreaterThanOrEqual(steerEase(x));
      expect(e).toBeGreaterThan(last);
      last = e;
    }
  });

  it('says how far it is pushed sideways before easing, for a car to ease by its speed', () => {
    expect(stickPush(r * 0.56, 0, r).side).toBeCloseTo(0.5, 6);
    expect(stickPush(-r, 0, r).side).toBeCloseTo(-1, 6);
    expect(stickPush(0, -r, r).side).toBe(0);
    expect(stickPush(0, 0, r).side).toBe(0);
    // On the diagonal, square: full both ways.
    expect(stickPush(r * Math.SQRT1_2, -r * Math.SQRT1_2, r).side).toBeCloseTo(1, 6);
    // The old stick has no easing: its push is its side.
    expect(stickPush(56 * 0.6, 0, 56, 'old').side).toBeCloseTo(0.45 / 0.85, 6);
  });

  it('is square: the ring within 45° of straight up is full gas, and its diagonal full gas with full lock', () => {
    const at = (deg: number, k = 1) => stickPush(r * k * Math.sin((deg * Math.PI) / 180), -r * k * Math.cos((deg * Math.PI) / 180), r);
    expect(at(45).x).toBeCloseTo(1, 6);
    expect(at(45).y).toBeCloseTo(1, 6);
    expect(at(-45).x).toBeCloseTo(-1, 6);
    // 30° right of up: full gas, and the steering of a push of tan 30° eased.
    expect(at(30).y).toBeCloseTo(1, 6);
    expect(at(30).x).toBeCloseTo(steerEase(Math.tan(Math.PI / 6)), 6);
    // Halfway out on the diagonal: both halfway (the sideways eased).
    expect(at(45, 0.56).y).toBeCloseTo(0.5, 6);
    expect(at(45, 0.56).x).toBeCloseTo(0.275, 6);
    // Back and to the side: brake and steer, at the ring both full.
    expect(at(135).y).toBeCloseTo(-1, 6);
    expect(at(135).x).toBeCloseTo(1, 6);
  });

  it('the old stick (?steer=old): 15% each way, growing evenly and separately', () => {
    const old = (dx: number, dy: number) => stickPush(dx, dy, 56, 'old');
    expect(old(0, 0).x).toBe(0);
    expect(old(56 * 0.15, -56 * 0.8).x).toBe(0);
    expect(old(56 * 0.6, 0).x).toBeCloseTo(0.45 / 0.85, 6);
    expect(old(-56 * 0.6, 0).x).toBeCloseTo(-0.45 / 0.85, 6);
    expect(old(56, 0).x).toBe(1);
    expect(old(-56 * 3, 56).x).toBe(-1);
    expect(old(56 * 0.2, 0).x).toBeCloseTo(0.05 / 0.85, 6);
    expect(old(56 * 0.8, -56 * 0.1).y).toBe(0);
    expect(old(0, -56 * 0.6).y).toBeCloseTo(0.45 / 0.85, 6);
    expect(old(0, 56 * 0.6).y).toBeCloseTo(-0.45 / 0.85, 6);
    expect(old(0, -56 * 2).y).toBe(1);
    // Its ring's diagonal: 66% of each.
    const d = old(56 * Math.SQRT1_2, -56 * Math.SQRT1_2);
    expect(d.x).toBeCloseTo(d.y, 6);
    expect(d.x).toBeCloseTo((Math.SQRT1_2 - 0.15) / 0.85, 6);
  });

  it('starts where the thumb lands, the ring wholly on the screen', () => {
    const view = { width: 1180, height: 820 };
    expect(stickStart(200, 600, 70, view)).toEqual({ x: 200, y: 600 });
    expect(stickStart(10, 600, 70, view)).toEqual({ x: 70, y: 600 });
    expect(stickStart(200, 815, 70, view)).toEqual({ x: 200, y: 750 });
    expect(stickStart(-5, 900, 56, view)).toEqual({ x: 56, y: 764 });
  });

  it('expanding a compact ring keeps the press neutral and full input reachable at the edge', () => {
    const view = { width: 667, height: 320 };
    const start = { x: 66, y: 254 };
    expect(stickTravel(start, start, 100.8, view)).toEqual({ x: 0, y: 0 });
    expect(stickTravel({ x: 96, y: 198 }, start, 100.8, view)).toEqual({ x: 30, y: -56 });
    expect(stickTravel({ x: 0, y: 320 }, start, 100.8, view)).toEqual({ x: -100.8, y: 100.8 });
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
    const bat = touchButtons({ ...hero('billionaire', 'wingblade'), heroCar: 'nightcar' });
    expect(bat.find((x) => x.id === 'car')).toMatchObject({ label: 'Nightcar', key: 'KeyF', press: 'tap' });
    expect(label(touchButtons({ ...hero('webshot', 'web'), heroCar: 'webcar' }), 'car')).toBe('Webcar');
    // Not without a hero's car, nor swimming, falling or already in a vehicle.
    expect(ids(touchButtons(onFoot))).not.toContain('car');
    expect(ids(touchButtons(hero('hangreen', 'smash')))).not.toContain('car');
    expect(ids(touchButtons({ ...hero('billionaire', 'wingblade'), heroCar: 'nightcar', swimming: true }))).not.toContain('car');
    expect(ids(touchButtons({ ...hero('billionaire', 'wingblade'), heroCar: 'nightcar', freeFall: true }))).not.toContain('car');
    expect(ids(touchButtons({ ...hero('billionaire', 'wingblade'), heroCar: 'nightcar', mode: 'car' }))).not.toContain('car');
    expect(ids(touchButtons({ ...hero('webshot', 'web'), heroCar: 'webcar', mode: 'passenger' }))).not.toContain('car');
  });

  it('as a hero, Fire is named for the power picked, and Punch with it put away', () => {
    for (const [id, power, name] of [
      ['webshot', 'web', 'Web'],
      ['wolfclaw', 'claws', 'Slash'],
      ['eyeblast', 'beam', 'Blast'],
      ['steelsuit', 'blaster', 'Fire'],
      ['steelsuit', 'missiles', 'Missile'],
      ['billionaire', 'wingblade', 'Throw'],
      ['billionaire', 'grapple', 'Grapple'],
      ['hangreen', 'smash', 'Smash'],
      ['hangreen', 'pound', 'Pound'],
      ['hangreen', 'throw', 'Grab'],
    ] as const) {
      const b = touchButtons(hero(id, power));
      expect(b.find((x) => x.id === 'fire')).toMatchObject({ label: name, key: 'Mouse0', press: 'hold' });
      expect(label(b, 'weapon')).toBe('Power');
      expect(ids(b)).not.toContain('aim');
      expect(ids(b)).not.toContain('reload');
    }
    expect(label(touchButtons(hero('hangreen', 'throw', { carrying: true })), 'fire')).toBe('Throw');
    expect(label(touchButtons(hero('webshot', null)), 'fire')).toBe('Punch');
    expect(label(touchButtons(onFoot), 'weapon')).toBe('Weapon');
  });

  it('as a hero, Jump says what Space does: fly, glide or leap', () => {
    expect(label(touchButtons(hero('steelsuit', 'blaster')), 'jump')).toBe('Jump');
    expect(label(touchButtons(hero('steelsuit', 'blaster', { airborne: true })), 'jump')).toBe('Fly');
    const flying = touchButtons(hero('steelsuit', 'blaster', { airborne: true, flying: true }));
    expect(label(flying, 'jump')).toBe('Up');
    expect(flying.find((x) => x.id === 'dive')).toMatchObject({ label: 'Down', key: 'KeyC', press: 'hold' });
    expect(ids(touchButtons(hero('steelsuit', 'blaster')))).not.toContain('dive');
    expect(label(touchButtons(hero('billionaire', 'wingblade')), 'jump')).toBe('Jump');
    expect(label(touchButtons(hero('billionaire', 'wingblade', { airborne: true })), 'jump')).toBe('Glide');
    expect(label(touchButtons(hero('billionaire', 'wingblade', { airborne: true, gliding: true })), 'jump')).toBe('Fold');
    expect(label(touchButtons(hero('hangreen', 'smash')), 'jump')).toBe('Leap');
    for (const id of ['webshot', 'wolfclaw', 'eyeblast'] as const) {
      expect(label(touchButtons(hero(id, heroStats[id].powers[0])), 'jump')).toBe('Jump');
      expect(label(touchButtons(hero(id, heroStats[id].powers[0], { airborne: true })), 'jump')).toBe('Jump');
    }
    // Swimming is swimming, whoever you are.
    expect(label(touchButtons({ ...hero('steelsuit', 'blaster'), swimming: true }), 'jump')).toBe('Up');
    expect(label(touchButtons({ ...hero('steelsuit', 'blaster'), swimming: true }), 'dive')).toBe('Dive');
  });

  it('in free fall: Chute', () => {
    expect(label(touchButtons({ ...onFoot, freeFall: true }), 'jump')).toBe('Chute');
  });

  it('in a car: Handbrake, Horn and Use, no weapons', () => {
    const b = touchButtons({ ...onFoot, mode: 'car' });
    expect(b.find((x) => x.id === 'jump')).toMatchObject({ label: 'Handbrake', key: 'Space', press: 'hold' });
    expect(ids(b).sort()).toEqual(['actions', 'horn', 'jump', 'use']);
    expect(label(touchButtons({ ...onFoot, mode: 'car', bicycle: true }), 'horn')).toBe('Bell');
  });

  it('in a car with a mounted weapon, Fire takes the place of Horn', () => {
    const b = touchButtons({ ...onFoot, mode: 'car', mounted: true });
    expect(ids(b)).toContain('fire');
    expect(ids(b)).not.toContain('horn');
  });

  it('with a time trial or challenge to go again: Retry, which presses Delete, in a car or on foot', () => {
    const b = touchButtons({ ...onFoot, mode: 'car', retry: true });
    expect(b.find((x) => x.id === 'retry')).toMatchObject({ label: 'Retry', key: 'Backspace', press: 'tap' });
    // On foot too (unclipped from the glider, or on the Canopy Line), a gun out or not: R only reloads.
    for (const weapon of [null, 'pistol'] as const)
      expect(touchButtons({ ...onFoot, weapon, retry: true }).filter((x) => x.id === 'retry')).toMatchObject([{ label: 'Retry', key: 'Backspace' }]);
    expect(ids(touchButtons(onFoot))).not.toContain('retry');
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

  it('at the helm of a boat with a gun (the Sea Pickle), and in a friend’s gunner’s seat: Fire', () => {
    const pickle = touchButtons({ ...onFoot, mode: 'car', boat: 'power', mounted: true });
    expect(pickle.find((b) => b.id === 'fire')).toMatchObject({ label: 'Fire', key: 'Mouse0', press: 'hold' });
    expect(ids(touchButtons({ ...onFoot, mode: 'passenger' }))).not.toContain('fire');
    const gunner = touchButtons({ ...onFoot, mode: 'passenger', gunnerSeat: true });
    expect(gunner.find((b) => b.id === 'fire')).toMatchObject({ label: 'Fire', key: 'Mouse0', press: 'hold' });
    expect(ids(gunner)).toEqual(['use', 'fire']);
  });

  it('in a car on its side or roof: Upright, in place of Retry', () => {
    const over = touchButtons({ ...onFoot, mode: 'car', capsized: true, retry: true });
    expect(over.filter((b) => b.id === 'retry')).toMatchObject([{ label: 'Upright', key: 'KeyR' }]);
    expect(touchButtons({ ...onFoot, mode: 'car' }).some((b) => b.id === 'retry')).toBe(false);
  });

  it('in a helicopter: Space is Hover', () => {
    const b = touchButtons({ ...onFoot, mode: 'plane', helicopter: true });
    expect(ids(b).sort()).toEqual(['actions', 'jump', 'use']);
    expect(label(b, 'jump')).toBe('Hover');
  });

  it('flying a sleigh: Space throws Presents; on the ground it brakes (specs/48-seasons.md#the-delivery-challenge)', () => {
    const b = touchButtons({ ...onFoot, mode: 'plane', sleigh: 'flying' });
    expect(b.find((x) => x.id === 'jump')).toMatchObject({ label: 'Presents', key: 'Space', press: 'hold' });
    expect(label(touchButtons({ ...onFoot, mode: 'plane', sleigh: 'ground' }), 'jump')).toBe('Brake');
  });

  it('in an armed aircraft: Fire holds the click, and Aim’s place holds Q for rockets or missiles', () => {
    for (const [armed, second] of [
      ['rockets', 'Rockets'],
      ['missiles', 'Missile'],
    ] as const) {
      const b = touchButtons({ ...onFoot, mode: 'plane', helicopter: armed === 'rockets', armed });
      expect(b.find((x) => x.id === 'fire')).toMatchObject({ key: 'Mouse0', press: 'hold' });
      expect(b.find((x) => x.id === 'aim')).toMatchObject({ label: second, key: 'KeyQ', press: 'hold' });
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

describe('a cargo drop', () => {
  it('gives the C-130 a Drop button in Aim’s place while a crate can go out the open ramp', () => {
    const plane: Parameters<typeof touchButtons>[0] = { ...onFoot, mode: 'plane', ramp: true };
    expect(touchButtons(plane).find((x) => x.id === 'aim')).toBeUndefined();
    expect(touchButtons({ ...plane, drop: true }).find((x) => x.id === 'aim')).toMatchObject({ label: 'Drop', key: 'KeyQ', press: 'tap' });
  });
});

describe('the Cal Fire tanker', () => {
  it('holds the click on a Retardant button in Fire’s place, beside the cargo drop in Aim’s', () => {
    const plane: Parameters<typeof touchButtons>[0] = { ...onFoot, mode: 'plane', ramp: true };
    expect(touchButtons(plane).find((x) => x.id === 'fire')).toBeUndefined();
    expect(touchButtons({ ...plane, retardant: true }).find((x) => x.id === 'fire')).toMatchObject({ label: 'Retardant', key: 'Mouse0', press: 'hold' });
    const both = touchButtons({ ...plane, retardant: true, drop: true });
    expect(both.find((x) => x.id === 'aim')).toMatchObject({ label: 'Drop', key: 'KeyQ' });
    expect(both.find((x) => x.id === 'fire')).toMatchObject({ label: 'Retardant' });
  });
});

describe('the jet pack', () => {
  it('burns full on Thrust, hovers on Hover, flies a challenge again on Retry, and comes off from ⋯ on the ground', () => {
    const worn: Parameters<typeof touchButtons>[0] = { ...onFoot, jetpack: { flying: false } };
    const buttons = touchButtons(worn);
    expect(buttons.find((x) => x.id === 'jump')).toMatchObject({ label: 'Thrust', key: 'Space', press: 'hold' });
    expect(buttons.find((x) => x.id === 'dive')).toMatchObject({ label: 'Hover', key: 'ShiftLeft', press: 'hold' });
    expect(buttons.find((x) => x.id === 'fire')).toBeUndefined();
    expect(touchButtons({ ...worn, retry: true }).filter((x) => x.id === 'retry')).toMatchObject([{ key: 'Backspace' }]);
    expect(touchActions(worn).find((x) => x.id === 'pack')).toMatchObject({ key: 'KeyG' });
    expect(touchActions({ ...worn, jetpack: { flying: true } }).find((x) => x.id === 'pack')).toBeUndefined();
  });
});

describe('winter gear', () => {
  it('comes off from ⋯ with G: skis, skates or snowshoes, named', () => {
    expect(touchActions({ ...onFoot, wearing: 'skis' }).find((x) => x.id === 'gearOff')).toMatchObject({ label: 'Take off the skis', key: 'KeyG' });
    expect(touchActions({ ...onFoot, wearing: 'skates' }).find((x) => x.id === 'gearOff')).toMatchObject({ label: 'Take off the skates' });
    expect(touchActions(onFoot).find((x) => x.id === 'gearOff')).toBeUndefined();
  });
});

describe('the AC-130', () => {
  it('offers the gunner’s seat in ⋯, and a Fire button flying it and at the gun', () => {
    const plane: Parameters<typeof touchButtons>[0] = { ...onFoot, mode: 'plane', gunship: true };
    expect(touchActions(plane).find((x) => x.id === 'gunner')).toMatchObject({ label: 'Gunner', key: 'KeyK' });
    expect(touchButtons(plane).find((x) => x.id === 'fire')).toMatchObject({ key: 'Mouse0', press: 'hold' });
    const seated = { ...plane, gunner: true };
    expect(touchActions(seated).find((x) => x.id === 'gunner')).toMatchObject({ label: 'Fly', key: 'KeyK' });
    expect(touchButtons(seated).find((x) => x.id === 'fire')).toMatchObject({ key: 'Mouse0', press: 'hold' });
    // Jo's cargo drops fly in it too: Drop shows in Aim's place beside Fire while flying, not at the gun.
    expect(touchButtons({ ...plane, drop: true }).find((x) => x.id === 'aim')).toMatchObject({ label: 'Drop', key: 'KeyQ' });
    expect(touchButtons({ ...seated, drop: true }).find((x) => x.id === 'aim')).toBeUndefined();
  });
});

describe('the menus', () => {
  it('keeps named choices one level down and reset and end activity last', () => {
    const a = ids(touchActions(onFoot));
    expect(a).toEqual(['photo', 'binoculars', 'weapons', 'reset', 'quit']);
    expect(ids(touchActions({ ...onFoot, lobby: true }))).toEqual(a);
    expect(ids(touchChoices(onFoot))).toEqual(['back', 'holster', 'bat', 'pistol', 'shotgun', 'rifle', 'rpg']);
    expect(touchChoices({ ...onFoot, racing: true })).toEqual([]);
    expect(touchChoices({ ...onFoot, mode: 'car', mounted: true })).toEqual([]);
    expect(touchActions(onFoot).find((x) => x.id === 'binoculars')!.key).toBe('KeyB');
    expect(a).not.toContain('siren');
    expect(a).not.toContain('horn');
    expect(touchActions(onFoot).find((x) => x.id === 'reset')!.key).toBe('Backspace');
  });

  it('as a hero, actions offer his powers by name in place of the weapons', () => {
    const items = touchChoices(hero('hangreen', 'smash'));
    const a = ids(items);
    for (const gun of ['bat', 'pistol', 'shotgun', 'rifle', 'rpg']) expect(a).not.toContain(gun);
    expect(items.find((x) => x.id === 'holster')).toMatchObject({ label: 'Put away', key: 'Digit0' });
    expect(items.filter((x) => x.id.startsWith('power-'))).toEqual([
      { id: 'power-1', label: 'Smash', key: 'Digit1' },
      { id: 'power-2', label: 'Ground pound', key: 'Digit2' },
      { id: 'power-3', label: 'Throw', key: 'Digit3' },
    ]);
    expect(ids(touchActions(hero('hangreen', 'smash')))).toContain('powers');
    expect(ids(touchActions({ ...hero('hangreen', 'smash'), mode: 'car' })).some((id) => id.startsWith('power-'))).toBe(false);
  });

  it('the hand offers emotes only on foot in multiplayer', () => {
    const items = touchEmotes({ ...onFoot, lobby: true });
    for (const [id, label] of [['wave', 'Wave'], ['point', 'Point'], ['cheer', 'Cheer'], ['handsUp', 'Hands up']])
      expect(items.find((x) => x.id === 'emote-' + id)).toMatchObject({ label, key: 'Emote:' + id });
    expect(touchEmotes(onFoot)).toEqual([]);
    expect(touchEmotes({ ...onFoot, lobby: true, swimming: true })).toEqual([]);
    expect(touchEmotes({ ...onFoot, lobby: true, busy: true })).toEqual([]);
    expect(touchEmotes({ ...onFoot, mode: 'car', lobby: true })).toEqual([]);
  });

  it('actions in vehicles follow the vehicle', () => {
    expect(ids(touchActions({ ...onFoot, mode: 'car', police: true }))).toContain('siren');
    expect(ids(touchActions({ ...onFoot, mode: 'plane', ramp: true }))).toContain('ramp');
    const plane = { ...onFoot, mode: 'plane' as const, gear: true, flaps: true };
    expect(ids(touchActions(plane))).toEqual(['reset', 'quit']);
    expect(touchButtons(plane)).toEqual(expect.arrayContaining([
      { id: 'gear', label: 'Gear', key: 'KeyG', press: 'tap' },
      { id: 'flaps', label: 'Flaps', key: 'KeyF', press: 'tap' },
    ]));
    expect(ids(touchButtons({ ...plane, gear: false }))).not.toContain('gear');
    expect(ids(touchButtons({ ...plane, mode: 'passenger' }))).toEqual(['use']);
    expect(ids(touchActions({ ...onFoot, mode: 'plane' }))).not.toContain('gear');
    expect(ids(touchActions({ ...onFoot, mode: 'car', mounted: true }))).toContain('horn');
    expect(ids(touchActions({ ...onFoot, mode: 'car' }))).not.toContain('bat');
    expect(ids(touchActions({ ...onFoot, mode: 'car' }))).not.toContain('binoculars');
  });

  it('the options menu offers Chat only in the lobby', () => {
    expect(ids(menuItems(onFoot))).toEqual(['map', 'journal', 'sound', 'pause']);
    expect(ids(menuItems({ ...onFoot, lobby: true }))).toEqual(['map', 'journal', 'chat', 'sound', 'pause']);
  });

  it('offers Push, and no weapons, while you run the Dipsea (specs/60-dipsea.md)', () => {
    const list = touchButtons({ ...onFoot, racing: true, retry: true });
    expect(list.map((b) => b.label)).toEqual(['Jump', 'Use', 'Push', 'Retry', '⋯']);
    expect(list.find((b) => b.label === 'Push')).toMatchObject({ key: 'ShiftLeft', press: 'hold' });
  });

  it('every action and item presses a key', () => {
    for (const s of [onFoot, hero('billionaire', 'grapple'), { ...onFoot, mode: 'car' as const, police: true, mounted: true }, { ...onFoot, mode: 'plane' as const, ramp: true, gear: true, lobby: true }])
      for (const item of [...touchActions(s), ...menuItems(s)]) expect(item.key).toMatch(/^(Key[A-Z]|Digit\d|Tab|Backspace)$|^(pause|choices)$/);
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
    ['⚠ Gear up! · G', '⚠ Gear up! · Tap Gear'],
    ['A/D turn · W dive · S flare', 'Stick: turn, dive, flare'],
    ['Delete · Race again', 'Retry · Race again'],
    ['Air attack · 9 burning · 0 / 60 burned · Hold click to drop retardant', 'Air attack · 9 burning · 0 / 60 burned · Hold Retardant to drop'],
    ['Space · Climb out', 'Jump · Climb out'],
    ['Miller Avenue Sprint: 1:42.3 · Gold medal! · Delete to race again', 'Miller Avenue Sprint: 1:42.3 · Gold medal! · Retry to race again'],
    ['Canopy Line: 82 points · Silver · 3:10.4 · Delete to ride again', 'Canopy Line: 82 points · Silver · 3:10.4 · Retry to ride again'],
    ['Delete to race again', 'Retry to race again'],
    ['Go! Hold Shift to push', 'Go! Hold Push to go harder'],
    ['⚠ Stall! Lower the nose and add throttle', '⚠ Stall! Lower the nose and add throttle'],
    ['', ''],
  ])('%s', (text, shown) => {
    expect(touchPrompt(text)).toBe(shown);
  });
});

describe('what people say names buttons, not keys', () => {
  it.each([
    [
      'Take the fire engine and put out 3 fires for me? L for the lights and siren; click to spray, and aim with the mouse.',
      'Take the fire engine and put out 3 fires for me? Lights & siren are in ⋯; hold Fire to spray, and drag to aim.',
    ],
    ['Ramp open with B, then Q to push the crate out. Aim for the middle of the zone!', 'Ramp open from ⋯, then Drop pushes the crate out. Aim for the middle of the zone!'],
    [
      'Fly the C-130 to 3 drop zones. Open the ramp with B, and Q pushes a crate out on its parachute. Ready?',
      'Fly the C-130 to 3 drop zones. Open the ramp from ⋯, and Drop pushes a crate out on its parachute. Ready?',
    ],
    [
      "Hi, I'm Frank Fontaine. Want to fly, Alex? Hop in a plane, throttle up and pull back on the mouse!",
      "Hi, I'm Frank Fontaine. Want to fly, Alex? Hop in a plane, hold the stick all the way up for take-off power, and drag up to climb!",
    ],
    [
      'Runway Rings: Space burns full, Shift holds your height, and W, A, S and D lean you. Fly the 6 rings up the runway.',
      'Runway Rings: Thrust burns full, Hover holds your height, and the stick leans you. Fly the 6 rings up the runway.',
    ],
    ['A brush fire near the C-130. I need you!', 'A brush fire near the C-130. I need you!'],
  ])('%s', (text, shown) => {
    expect(touchSpeech(text)).toBe(shown);
    expect(namesKeys(shown)).toBe(false);
  });

  it('has Frank name the lever and stick when airplanes fly Pro or Arcade (specs/59-flight-controls.md#on-touch)', () => {
    const shown = touchSpeech("Hi, I'm Frank Fontaine. Want to fly, Alex? Hop in a plane, throttle up and pull back on the mouse!", true);
    expect(shown).toBe("Hi, I'm Frank Fontaine. Want to fly, Alex? Hop in a plane, push the throttle lever all the way up, and pull the stick back to climb!");
    expect(namesKeys(shown)).toBe(false);
    // The rest as by mouse aim.
    expect(touchSpeech('Ramp open with B, then Q to push the crate out.', true)).toBe('Ramp open from ⋯, then Drop pushes the crate out.');
  });

  it('spots a key or the mouse named in a line', () => {
    for (const text of ['Press E to open it.', 'L for the lights', 'click to spray', 'aim with the mouse', 'Open the ramp with B', 'Space burns full']) expect(namesKeys(text), text).toBe(true);
    for (const text of ["I'm Jo.", 'A brush fire!', 'The T. rex is loose', 'Fly the C-130']) expect(namesKeys(text), text).toBe(false);
  });
});

describe('horses', () => {
  it('rides with Jump and Use, soothes while taming, and offers Sneak near a wild horse', () => {
    const riding = touchButtons({ ...onFoot, horse: 'riding' });
    expect(ids(riding).sort()).toEqual(['actions', 'jump', 'use']);
    expect(label(riding, 'jump')).toBe('Jump');
    expect(label(touchButtons({ ...onFoot, horse: 'taming' }), 'jump')).toBe('Soothe');
    const near = touchButtons({ ...onFoot, sneak: true });
    expect(near.find((b) => b.label === 'Sneak')).toMatchObject({ key: 'KeyC', press: 'hold' });
    expect(touchButtons(onFoot).map((b) => b.label)).not.toContain('Sneak');
    expect(touchButtons({ ...onFoot, swimming: true, sneak: true }).map((b) => b.label)).not.toContain('Sneak');
  });

  it('names its buttons in the prompts', () => {
    expect(touchPrompt('Space · Soothe Comet! · E jump off')).toBe('Soothe · tap again and again to calm Comet');
    expect(touchPrompt('Comet is wild · hold C to creep up')).toBe('Comet is wild · hold Sneak to creep up');
    expect(touchPrompt('Comet is nervous · stand still or hold C')).toBe('Comet is nervous · stand still or hold Sneak');
    expect(touchPrompt('E · Ride Clover')).not.toContain('E ·');
  });
});

describe('shooting while riding', () => {
  const ids = (s: TouchSituation) => touchButtons(s).map((b) => b.id);
  const bike: TouchSituation = { ...onFoot, mode: 'car', oneHanded: true };
  const horse: TouchSituation = { ...onFoot, horse: 'riding', oneHanded: true };

  it('offers Weapon on a bike or horse, and Fire, Aim and Reload with the pistol out', () => {
    expect(ids(bike)).toEqual(['jump', 'use', 'horn', 'weapon', 'actions']);
    expect(ids({ ...bike, weapon: 'pistol' })).toEqual(['jump', 'use', 'fire', 'aim', 'reload', 'weapon', 'actions']);
    expect(ids(horse)).toEqual(['jump', 'use', 'weapon', 'actions']);
    expect(ids({ ...horse, weapon: 'pistol' })).toEqual(['jump', 'use', 'fire', 'aim', 'reload', 'weapon', 'actions']);
    // Taming takes both hands.
    expect(ids({ ...onFoot, horse: 'taming' })).toEqual(['jump', 'use', 'actions']);
  });

  it('puts the horn in the menu with the pistol out, and lists only the pistol', () => {
    const items = (s: TouchSituation) => touchActions(s).map((i) => i.id);
    expect(items(bike)).not.toContain('horn');
    expect(items({ ...bike, weapon: 'pistol' })).toContain('horn');
    for (const s of [bike, horse]) {
      expect(items(s)).toContain('weapons');
      expect(touchChoices(s).map((i) => i.id)).toEqual(['back', 'holster', 'pistol']);
    }
  });
});

describe('speedboat challenges', () => {
  it('offers Retry in a boat while one can be raced again', () => {
    const boat: TouchSituation = { ...onFoot, mode: 'car', boat: 'power' };
    expect(touchButtons(boat).map((b) => b.id)).not.toContain('retry');
    expect(touchButtons({ ...boat, retry: true }).map((b) => b.id)).toContain('retry');
    expect(touchButtons({ ...boat, retry: true, nextLeg: true }).find(b => b.id === 'next-leg')).toMatchObject({ label: 'Next leg', key: 'KeyY', press: 'tap' });
    expect(touchButtons({ ...boat, retry: true }).some(b => b.id === 'next-leg')).toBe(false);
    // Capsized, the button rights it first.
    expect(touchButtons({ ...boat, retry: true, capsized: true }).filter((b) => b.id === 'retry')).toMatchObject([{ label: 'Upright' }]);
    expect(touchPrompt('Delete · Go again')).toBe('Retry · Go again');
    expect(touchPrompt('Finished! Dot’s Slalom: 80 points · Delete to go again')).toBe('Finished! Dot’s Slalom: 80 points · Retry to go again');
  });
});

it("offers to skip the story's dull drive from the menu, on foot or in anything you drive (specs/22-story.md#skipping-a-dull-drive)", () => {
  for (const s of [onFoot, { ...onFoot, mode: 'car' }, { ...onFoot, mode: 'plane' }] as TouchSituation[]) {
    expect(touchActions(s).some((i) => i.id === 'skip')).toBe(false);
    expect(touchActions({ ...s, dullDrive: true }).find((i) => i.id === 'skip')).toEqual({ id: 'skip', label: 'Skip the drive', key: 'KeyY' });
    // Fire Season's next mission (specs/63-fire-season.md#the-story).
    expect(touchActions({ ...s, goOn: 'Next mission' })[0]).toEqual({ id: 'go-on', label: 'Next mission', key: 'KeyY' });
    expect(touchActions(s).some((i) => i.id === 'go-on')).toBe(false);
  }
});

describe("the big map's title", () => {
  // It said "Tab to close" on a touch screen, where there's no Tab key; there, Close is a button on the map.
  it('says how to move and zoom, and names the key with a keyboard', () => {
    expect(mapTitle(false)).toBe('MAP · Drag to move · Scroll to zoom · Tab to close');
    expect(mapTitle(true)).toBe('MAP · Drag to move · Pinch to zoom');
  });
});


describe('tapping the minimap (specs/30-touch-controls.md#menus)', () => {
  const panel = { left: 10, top: 10, right: 130, bottom: 100 };
  const on = { x: 60, y: 50 };
  it('a quick, still tap on the panel opens the map', () => {
    expect(isMapTap(panel, on, { x: 63, y: 54 }, 0.15)).toBe(true);
    expect(isMapTap(panel, on, on, 0)).toBe(true);
  });
  it('a finger landing off the panel does not', () => {
    expect(isMapTap(panel, { x: 140, y: 50 }, { x: 140, y: 50 }, 0.1)).toBe(false);
    expect(isMapTap(panel, { x: 60, y: 105 }, { x: 60, y: 105 }, 0.1)).toBe(false);
  });
  it('a drag looks around instead', () => {
    expect(isMapTap(panel, on, { x: 60 + touchRules.tapSlop, y: 50 }, 0.1)).toBe(false);
    expect(isMapTap(panel, on, { x: 200, y: 300 }, 0.1)).toBe(false);
  });
  it('a long press does not', () => {
    expect(isMapTap(panel, on, on, touchRules.tapTime)).toBe(false);
  });
  it('a hidden panel (no size) never takes a tap', () => {
    expect(isMapTap({ left: 0, top: 0, right: 0, bottom: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 0)).toBe(false);
  });
});

describe('the flying hints name the stick and buttons on a touch screen', () => {
  // The HUD's objective in an aircraft, as src/engine/hud.ts words it with a finger's gesture for the nose.
  const hints = [
    'Drag up to take off · W throttle',
    'Drag down to take off from the water · W throttle · A/D water rudders',
    'Raise the collective to lift off · W',
    'Rotor 40% · let it spin up, then W throttle',
    'Throttle back and settle to a stop · S',
    'Brake to a stop · Space',
    'Landed! · S to stop · E to unclip',
    'Run off the launch · hold W',
    'Crashed into a tree · Press Delete',
    'Fly anywhere · land on a runway',
    'Rotor spooling up…',
  ];
  it.each(hints)('%s', (text) => {
    const shown = touchPrompt(text);
    expect(namesKeys(shown), shown).toBe(false);
    expect(shown).not.toMatch(/\b[WSAD]\b|\bA\/D\b|\bDelete\b/);
  });

  it('says to push the stick for take-off power', () => {
    expect(touchPrompt('Drag up to take off · W throttle')).toBe('Drag up to take off · stick forward for power');
  });

  it('names the stick as the yoke and the lever for power, flying by the yoke (specs/59-flight-controls.md#steps)', () => {
    expect(touchPrompt('Drag down to take off · W throttle', true)).toBe('Pull the stick back to take off · throttle lever up');
    expect(touchPrompt('Drag up to take off · W throttle', true)).toBe('Push the stick forward to take off · throttle lever up');
    expect(touchPrompt('Drag down to take off from the water · W throttle · A/D water rudders', true)).toBe(
      'Pull the stick back to take off from the water · throttle lever up, sideways to steer',
    );
    expect(touchPrompt('Throttle back and settle to a stop · S', true)).toBe('Throttle back and settle to a stop · lever to idle');
    // The helicopter's collective is the lever too.
    expect(touchPrompt('Raise the collective to lift off · W', true)).toBe('Raise the collective to lift off · lever up');
    // The rest as by mouse aim.
    expect(touchPrompt('Brake to a stop · Space', true)).toBe('Brake to a stop · hold Brake');
  });
});

describe("Mesozoic Mountain's people name buttons, not keys, on a touch screen", () => {
  it('in every line of every scene', async () => {
    const { scenes } = await import('../../src/gameplay/park-script');
    for (const [id, scene] of Object.entries(scenes)) for (const line of scene.lines) expect(namesKeys(touchSpeech(line.text)), `${id}: ${line.text}`).toBe(false);
    expect(touchSpeech('At the fence, press E to offer them lunch.')).toBe('At the fence, tap Use to offer them lunch.');
  });
});

describe("the chunkin' cannon", () => {
  it('fires with Fire, not Punch, while you man it', () => {
    const at = touchButtons({ ...onFoot, cannon: true });
    expect(label(at, 'fire')).toBe('Fire');
    expect(ids(at)).not.toContain('reload');
    expect(label(touchButtons({ ...onFoot, cannon: true, weapon: 'pistol' }), 'fire')).toBe('Fire');
    expect(ids(touchButtons({ ...onFoot, cannon: true, weapon: 'pistol' }))).not.toContain('reload');
  });
});

describe('the throttle lever (specs/59-flight-controls.md#steps)', () => {
  it('reads full power at the top, idle at its mark and full brakes at the bottom', () => {
    expect(leverPush(1, 0, 100).power).toBe(1);
    expect(leverPush(leverRules.idle, 0, 100).power).toBe(0);
    expect(leverPush(0, 0, 100).power).toBe(-1);
    // Half way from idle's band to the top is half power.
    const band = leverRules.idle + leverRules.snap;
    expect(leverPush(band + (1 - band) / 2, 0, 100).power).toBeCloseTo(0.5, 6);
    // Past either end, it stops there.
    expect(leverPush(1.4, 0, 100).power).toBe(1);
    expect(leverPush(-0.2, 0, 100).power).toBe(-1);
  });

  it('snaps to idle close by, so the brakes never drag by accident', () => {
    expect(leverPush(leverRules.idle + 0.02, 0, 100).power).toBe(0);
    expect(leverPush(leverRules.idle - 0.02, 0, 100).power).toBe(0);
  });

  it('puts its knob back where the power says', () => {
    for (const power of [-1, -0.5, 0, 0.3, 1]) expect(leverPush(leverAt(power), 0, 100).power).toBeCloseTo(power, 6);
  });

  it('is the rudder pushed sideways, past a dead band, as far as its reach', () => {
    expect(leverPush(0.5, 5, 100).rudder).toBe(0);
    expect(leverPush(0.5, 100, 100).rudder).toBe(1);
    expect(leverPush(0.5, -300, 100).rudder).toBe(-1);
    const half = leverPush(0.5, 50 + leverRules.dead * 50, 100).rudder;
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
  });

  it('gives full rudder both ways, wherever on the screen it stands', () => {
    const pad = 86;
    // In the open, the same reach each way.
    expect(leverReach(400, 1, pad, 800)).toBeCloseTo(pad * leverRules.reach, 6);
    expect(leverReach(400, -1, pad, 800)).toBeCloseTo(pad * leverRules.reach, 6);
    // Near an edge, full rudder comes before the finger runs out of screen; the other way is as ever.
    const x = 393 - 45;
    const right = leverReach(x, 1, pad, 393);
    expect(x + right).toBeLessThanOrEqual(393 - leverRules.edge);
    expect(leverPush(0.5, right, right).rudder).toBe(1);
    expect(leverReach(x, -1, pad, 393)).toBeCloseTo(pad * leverRules.reach, 6);
    expect(leverReach(45, -1, pad, 393)).toBeLessThanOrEqual(45 - leverRules.edge);
    // Right at the edge it's never a hair trigger.
    expect(leverReach(390, 1, pad, 393)).toBe(leverRules.least);
  });

  it('takes a finger that lands just beside it', () => {
    const box = { left: 100, right: 186, top: 50, bottom: 190 };
    expect(leverHit(box, { x: 143, y: 120 })).toBe(true);
    for (const at of [{ x: 86, y: 120 }, { x: 200, y: 120 }, { x: 143, y: 36 }, { x: 143, y: 204 }]) expect(leverHit(box, at)).toBe(true);
    for (const at of [{ x: 70, y: 120 }, { x: 216, y: 120 }, { x: 143, y: 20 }, { x: 143, y: 220 }]) expect(leverHit(box, at)).toBe(false);
    // Hidden, it has no box.
    expect(leverHit({ left: 0, right: 0, top: 0, bottom: 0 }, { x: 5, y: 5 })).toBe(false);
  });
});
