import { playDinos, type PlayDino } from '../gameplay/play-dino';
// What the touch controls show and which keys they press, laid out like Minecraft on the iPad:
// a movement stick bottom left, drag anywhere else to look, buttons bottom right, and two small
// menus. Pure, so it's tested without a page; touch.ts draws it. See specs/30-touch-controls.md.
import type { HeroId, PowerId } from '../gameplay/heroes';
import type { WeaponId } from '../gameplay/weapons';
import type { Tool } from '../gameplay/activities';
import { stations } from '../gameplay/car-radio';
import { emoteRules, emotes } from '../gameplay/emotes';
import { keyLabel, keyOf, keyWord } from './bindings';

export const touchRules = {
  /** Fallback reach in px, also used by ?steer=old. The normal stick uses the drawn radius. */
  radius: 56,
  /** A finger that moves this far, px, is a drag, not a tap (tapping the minimap, specs/30-touch-controls.md#menus). */
  tapSlop: 12,
  /** Held this long, s, it's a press, not a tap. */
  tapTime: 0.4,
  /** Less than this share of the reach, in any direction, says nothing (specs/30-touch-controls.md#how-far-you-push). */
  dead: 0.12,
  /** Less than this share of the reach does nothing. */
  deadZone: 0.25,
  /** Pushed this far forward, you run. */
  run: 0.9,
  /** A direction's share of the push before it counts: sin 22.5°, for 8 even directions. */
  diagonal: 0.38,
  /** The old stick (?steer=old): each way, a push within this share of the reach says nothing. */
  band: 0.15,
};

/**
 * The throttle lever (Pro and Arcade on touch, specs/59-flight-controls.md#steps): a slider at
 * the right, full power at the top, idle at its mark, and the wheel brakes below that.
 */
export const leverRules = {
  /** Idle's mark, as a share of the way up. */
  idle: 0.25,
  /** Within this share of the mark, it's idle. */
  snap: 0.03,
  /** Sideways, a push within this share of the reach says nothing. */
  dead: 0.15,
  /** Full rudder's push, as a share of the control's width, where the screen has room for it. */
  reach: 0.6,
  /** Full rudder comes this far short of the screen's edge, px. */
  edge: 10,
  /** The least push for full rudder, px, however near the edge. */
  least: 24,
  /** A finger landing this near the control, px, has it. */
  slop: 20,
};

/**
 * The lever as a finger at `up` (0 at the bottom of its track, 1 at the top) has it, and pushed
 * `dx` px sideways from where it landed, out of `reach`: power -1 (full brakes) … 0 (idle) … 1, and
 * the rudder -1…1.
 */
export function leverPush(up: number, dx: number, reach: number) {
  const { idle, snap, dead } = leverRules;
  const u = Math.min(1, Math.max(0, up));
  const power = Math.abs(u - idle) <= snap ? 0 : u > idle ? (u - idle - snap) / (1 - idle - snap) : -(idle - snap - u) / (idle - snap);
  const side = Math.min(1, Math.abs(dx) / reach);
  const rudder = side <= dead ? 0 : (Math.sign(dx) * (side - dead)) / (1 - dead);
  return { power: Math.min(1, Math.max(-1, power)), rudder: rudder || 0 };
}

/**
 * How far, px, a finger that landed at `x` pushes for full rudder toward `dx`'s side: a share of the
 * control's `width`, or what the screen (`view` px wide) has room for before its edge.
 */
export function leverReach(x: number, dx: number, width: number, view: number) {
  const { reach, edge, least } = leverRules;
  return Math.max(least, Math.min(width * reach, (dx > 0 ? view - x : x) - edge));
}

/** Whether a finger landing at `at` has the lever: on its box on the screen, or just beside it. */
export function leverHit(box: { left: number; top: number; right: number; bottom: number }, at: { x: number; y: number }) {
  if (box.right <= box.left || box.bottom <= box.top) return false;
  const { slop } = leverRules;
  return at.x >= box.left - slop && at.x <= box.right + slop && at.y >= box.top - slop && at.y <= box.bottom + slop;
}

/** Where the lever's knob sits, as a share of the way up, for a power. */
export function leverAt(power: number) {
  const { idle, snap } = leverRules;
  const p = Math.min(1, Math.max(-1, power));
  return p > 0 ? idle + snap + p * (1 - idle - snap) : p < 0 ? idle - snap + p * (idle - snap) : idle;
}

/** The stick as it is, or as it was before steering by speed, for comparing in playtests (?steer=old). */
export type StickScheme = 'new' | 'old';

/** The stick's scheme from the address: ?steer=old brings back the old one. */
export function stickSchemeOf(search: string): StickScheme {
  return new URLSearchParams(search).get('steer') === 'old' ? 'old' : 'new';
}

/** The sideways push eased for a gentle center: a little over a quarter of the steering halfway out, still full at the ring. */
export function steerEase(x: number) {
  return Math.sign(x) * (0.4 * Math.abs(x) + 0.6 * Math.abs(x) ** 3) || 0;
}

/**
 * In a car, truck or bike the easing straightens out with speed (m/s): as `steerEase` up to
 * 10 m/s, 0.7 x + 0.3 x³ by 30, so half way is 0.39 on the highway rather than 0.275
 * (specs/30-touch-controls.md#how-far-you-push).
 */
export function steerEaseAt(x: number, speed: number) {
  const linear = 0.4 + 0.3 * Math.min(1, Math.max(0, (Math.abs(speed) - 10) / 20));
  return Math.sign(x) * (linear * Math.abs(x) + (1 - linear) * Math.abs(x) ** 3) || 0;
}

/** The stick's push: x eased sideways, y forward, and `side` the sideways push before easing, for a car to ease by its speed. */
export interface StickPush {
  x: number;
  y: number;
  side?: number;
}

/**
 * How far the stick is pushed (specs/30-touch-controls.md#how-far-you-push): x from -1 (full
 * left) to 1 (full right), y from -1 (full back) to 1 (full forward). Screen y grows downward.
 * Past a round dead band the push grows evenly to the ring, stretched out to the square so the
 * ring's diagonal is full both ways, and eased sideways. The old stick read each way separately.
 */
export function stickPush(dx: number, dy: number, radius = touchRules.radius, scheme: StickScheme = 'new'): StickPush {
  if (scheme === 'old') {
    const one = (d: number) => Math.sign(d) * Math.max(0, (Math.min(1, Math.abs(d) / radius) - touchRules.band) / (1 - touchRules.band));
    const x = one(dx);
    return { x, y: 0 - one(dy), side: x };
  }
  const length = Math.hypot(dx, dy);
  const size = Math.min(1, Math.max(0, (length / radius - touchRules.dead) / (1 - touchRules.dead)));
  if (size <= 0) return { x: 0, y: 0, side: 0 };
  const ux = dx / length,
    uy = -dy / length;
  const square = size / Math.max(Math.abs(ux), Math.abs(uy));
  const clamp1 = (v: number) => Math.min(1, Math.max(-1, v));
  const side = clamp1(ux * square) || 0;
  return { x: steerEase(side), y: clamp1(uy * square) || 0, side };
}

/** On a narrow screen the ring can extend beyond the usual movement corner. */
export function inStickZone(x: number, y: number, view: { width: number; height: number }, ring: { left: number; top: number; width: number }) {
  const r = ring.width / 2;
  return (x < view.width * 0.45 && y > view.height * 0.4) || Math.hypot(x - ring.left - r, y - ring.top - r) <= r;
}

/** Where the stick centers for a thumb landing at (x, y): there, but with its ring wholly on the screen. */
export function stickStart(x: number, y: number, ring: number, view: { width: number; height: number }) {
  const fit = (v: number, size: number) => Math.min(Math.max(v, ring), size - ring);
  return { x: fit(x, view.width), y: fit(y, view.height) };
}

/** If the resting ring expanded, only shorten travel toward an edge closer than the new radius. */
export function stickTravel(point: { x: number; y: number }, start: { x: number; y: number }, radius: number, view: { width: number; height: number }) {
  const axis = (p: number, origin: number, size: number) => {
    const room = p < origin ? origin : size - origin;
    return room > 0 && room < radius ? ((p - origin) / room) * radius : p - origin;
  };
  return { x: axis(point.x, start.x, view.width), y: axis(point.y, start.y, view.height) };
}

/** The keys a stick pushed by (dx, dy) presses; screen y grows downward. `run`: all the way forward
 * runs (Shift), but not wearing the jet pack, where Shift hovers (it has its own button). */
export function stickKeys(dx: number, dy: number, radius = touchRules.radius, run = true): string[] {
  const length = Math.hypot(dx, dy);
  if (length < radius * touchRules.deadZone) return [];
  const x = dx / length,
    y = dy / length;
  const keys: string[] = [];
  if (y < -touchRules.diagonal) keys.push('KeyW');
  if (y > touchRules.diagonal) keys.push('KeyS');
  if (x < -touchRules.diagonal) keys.push('KeyA');
  if (x > touchRules.diagonal) keys.push('KeyD');
  if (run && -dy >= radius * touchRules.run) keys.push('ShiftLeft');
  return keys;
}

/** Where the knob sits: the push, held within the rim. */
export function knobOffset(dx: number, dy: number, radius = touchRules.radius) {
  const length = Math.hypot(dx, dy);
  if (length <= radius) return { x: dx, y: dy };
  return { x: (dx / length) * radius, y: (dy / length) * radius };
}

/** A superhero's powers and what Space does for him (specs/37-superheroes.md). */
export interface TouchHero {
  id: HeroId;
  /** The power picked, or null with it put away (a click punches). */
  power: PowerId | null;
  /** His powers' names, in number-key order. */
  powers: string[];
  /** Off the ground (jumping, falling or flying). */
  airborne: boolean;
  /** Steelsuit in flight. */
  flying: boolean;
  /** Brooding Benevolent Billionaire gliding on his cape. */
  gliding: boolean;
  /** Mr. Hangreen holding a car, person or animal to throw. */
  carrying: boolean;
}

/** What a click does with each power, for the Fire button. */
const powerVerbs: Record<PowerId, string> = {
  web: 'Web',
  claws: 'Slash',
  beam: 'Blast',
  blaster: 'Fire',
  missiles: 'Missile',
  wingblade: 'Throw',
  grapple: 'Grapple',
  smash: 'Smash',
  pound: 'Pound',
  throw: 'Grab',
};

/** What Space does on foot, out of the water and not skydiving. */
function jumpLabel(hero: TouchHero | undefined) {
  if (hero?.id === 'steelsuit') return hero.flying ? 'Up' : hero.airborne ? 'Fly' : 'Jump';
  if (hero?.id === 'billionaire') return hero.gliding ? 'Fold' : hero.airborne ? 'Glide' : 'Jump';
  if (hero?.id === 'hangreen') return 'Leap';
  return 'Jump';
}

/** What the player is doing, as far as the buttons care. */
export interface TouchSituation {
  /** On foot, driving, flying, or riding along in another player's vehicle. */
  mode: 'foot' | 'car' | 'plane' | 'passenger';
  swimming: boolean;
  /** Falling with the parachute still closed. */
  freeFall: boolean;
  /** The weapon in hand, on foot. */
  weapon: WeaponId | null;
  /** In your hand in its place, for a fire job (specs/63-fire-season.md#backburn). */
  tool?: Tool | null;
  /** In a car with a mounted weapon. */
  mounted: boolean;
  police: boolean;
  /** In a plane with a cargo ramp. */
  ramp: boolean;
  /** In an airplane with retractable gear. */
  gear?: boolean;
  /** In an airplane with flaps (specs/05-flight.md#flaps). */
  flaps?: boolean;
  /** Flying an airplane by the yoke (Pro or Arcade): the stick is the yoke, and the throttle lever shows. */
  lever?: boolean;
  /** Flying a helicopter: Space comes to a hover. */
  helicopter?: boolean;
  /** In a sleigh: flying, Space throws presents (specs/48-seasons.md#the-delivery-challenge); on the ground it brakes. */
  sleigh?: 'flying' | 'ground';
  burner?: boolean;
  /** Flying an armed aircraft: a gun, and its secondary action fires rockets (the Apache, the Iskra) or missiles (the F-16). */
  armed?: 'rockets' | 'missiles';
  bicycle: boolean;
  /** Riding a mountain bike (Space hops grounded, triggers tricks airborne; specs/52-autumn.md). */
  mountainBike?: boolean;
  /** Vehicle is currently off the ground (for mountain-bike Trick button). */
  airborne?: boolean;
  /** At a boat's helm: a powerboat, or a sailboat whose Space runs its outboard; and whether it's capsized, or a car is on its side or roof (R rights either). */
  boat?: 'power' | 'sail';
  capsized?: boolean;
  /** A time trial R would race again (specs/24-activities.md). */
  retry?: boolean;
  nextLeg?: boolean;
  /** The story's next stop is far off, with nothing on the way (specs/22-story.md#skipping-a-dull-drive). */
  dullDrive?: boolean;
  /** Fire Season's next mission, or the one just lost, is there to start: what the item says. */
  goOn?: string;
  /** Flying the Cal Fire tanker: its primary action drops retardant (specs/27-cargo-plane.md#retardant). */
  retardant?: boolean;
  /** A crate can go out the C-130's open ramp now (specs/42-jobs.md#cargo-drops). */
  drop?: boolean;
  /** Flying the AC-130, and at its gun (specs/39-military-vehicles.md#the-ac-130). */
  gunship?: boolean;
  gunner?: boolean;
  /** In a friend's gunner's seat, manning their boat's gun (specs/49-the-tide-things.md#dees-boat). */
  gunnerSeat?: boolean;
  /** Seated in the multiplayer lobby. */
  lobby: boolean;
  /** Unable to gesture while airborne, incapacitated or using binoculars. */
  busy?: boolean;
  /** Brooding Benevolent Billionaire or Webshot, whose F calls his car (specs/37-superheroes.md). */
  heroCar?: 'nightcar' | 'webcar';
  /** Playing as a superhero. */
  dino?: PlayDino;
  hero?: TouchHero;
  /** Wearing the jet pack, and up on it (specs/43-flight-challenges.md#the-jet-pack). */
  jetpack?: { flying: boolean };
  /** Winter gear you wear on foot (specs/48-seasons.md#skiing), which G takes off. */
  wearing?: 'skis' | 'skates' | 'snowshoes';
  /** Wearing night vision goggles (specs/16-character.md#night-vision). */
  goggles?: boolean;
  /** On horseback, or holding on while taming (specs/44-horses.md). */
  horse?: 'riding' | 'taming';
  /** On a bike or a horse, where the pistol can be drawn (specs/18-weapons.md#while-riding). */
  oneHanded?: boolean;
  /** A wild horse is near: offer Sneak to creep up on it. */
  sneak?: boolean;
  /** Running the Dipsea: Push in place of the weapons (specs/60-dipsea.md#on-a-touch-screen). */
  racing?: boolean;
  /** In something with a radio: the station that's on, or null for off (specs/89-car-radio.md). */
  radio?: { station: string | null };
  /** Manning the chunkin' cannon: Fire builds its pressure (specs/52-autumn.md). */
  cannon?: boolean;
}

/** `hold` presses the key while a finger is on the button, `tap` presses it once, `toggle`
 * presses it on one tap and lets go on the next. `cycle` is the Weapon button and `actions`
 * opens the actions menu. */
export type Press = 'hold' | 'tap' | 'toggle';

export interface TouchButton {
  id: 'gear' | 'flaps' | 'burner' | 'jump' | 'use' | 'fire' | 'aim' | 'reload' | 'weapon' | 'dive' | 'horn' | 'next-leg' | 'retry' | 'car' | 'actions';
  label: string;
  key?: string;
  press?: Press;
}

/** Racing, flying or riding again: Delete, the same key as Reset (specs/24-activities.md#time-trials). */
const retry: TouchButton = { id: 'retry', label: 'Retry', key: 'Backspace', press: 'tap' };

/**
 * An aircraft's primary action in Fire's place and its secondary in Aim's, named for what they do
 * (specs/59-flight-controls.md#steps): a gun or the AC-130's howitzer, or the tanker's retardant;
 * rockets, missiles, or a crate out of the open ramp. The AC-130's howitzer fires from the gunner's
 * seat too, but drops only go flying it.
 */
function aircraftActions(s: TouchSituation): TouchButton[] {
  const list: TouchButton[] = [];
  if (s.flaps) list.push({ id: 'flaps', label: 'Flaps', key: keyOf('flaps'), press: 'tap' });
  if (s.gear) list.push({ id: 'gear', label: 'Gear', key: keyOf('gear'), press: 'tap' });
  const primary = s.armed || s.gunship ? 'Fire' : s.retardant ? 'Retardant' : null;
  if (primary) list.push({ id: 'fire', label: primary, key: keyOf('primary'), press: 'hold' });
  if (s.armed) list.push({ id: 'aim', label: s.armed === 'rockets' ? 'Rockets' : 'Missile', key: keyOf('secondary'), press: 'hold' });
  else if (s.drop && !s.gunner) list.push({ id: 'aim', label: 'Drop', key: keyOf('drop'), press: 'tap' });
  return list;
}

export function touchButtons(s: TouchSituation): TouchButton[] {
  if (s.dino)
    return [
      { id: 'jump', label: playDinos[s.dino].special, key: 'Space', press: 'tap' },
      { id: 'use', label: 'Roar', key: 'KeyR', press: 'tap' },
      { id: 'fire', label: 'Chomp', key: 'Mouse0', press: 'tap' },
      { id: 'aim', label: 'Stomp', key: 'Mouse2', press: 'tap' },
    ];
  // Passengers have the eye button too. Only goggles and the radio need an actions menu.
  if (s.mode === 'passenger')
    return [
      { id: 'use', label: 'Use', key: 'KeyE', press: 'tap' },
      ...(s.gunnerSeat ? [{ id: 'fire', label: 'Fire', key: 'Mouse0', press: 'hold' } as TouchButton] : []),
      ...(s.goggles || s.radio ? [{ id: 'actions' as const, label: '⋯' }] : []),
    ];
  // On horseback (specs/44-horses.md#riding): Jump (Soothe while taming) and Use to get off; the stick rides.
  // Riding with a hand free: Weapon draws the pistol, and with it out there's Fire, Aim and Reload.
  const gun: TouchButton[] = s.oneHanded
    ? [
        ...(s.weapon
          ? ([
              { id: 'fire', label: 'Fire', key: 'Mouse0', press: 'hold' },
              { id: 'aim', label: 'Aim', key: 'Mouse2', press: 'toggle' },
              { id: 'reload', label: 'Reload', key: 'KeyR', press: 'tap' },
            ] as TouchButton[])
          : []),
        { id: 'weapon', label: 'Weapon' },
      ]
    : [];
  if (s.horse)
    return [
      { id: 'jump', label: s.horse === 'taming' ? 'Soothe' : 'Jump', key: 'Space', press: 'hold' },
      { id: 'use', label: 'Use', key: 'KeyE', press: 'tap' },
      ...gun,
      { id: 'actions', label: '⋯' },
    ];
  const jump =
    s.mode !== 'foot'
      ? s.helicopter
        ? 'Hover'
        : s.sleigh === 'flying'
          ? 'Presents'
          : s.boat === 'sail'
            ? 'Motor'
            : s.mountainBike
              ? s.airborne
                ? 'Trick'
                : 'Hop'
              : s.mode === 'car' && !s.bicycle && !s.oneHanded ? 'Handbrake' : 'Brake'
      : s.freeFall
        ? 'Chute'
        : s.swimming
          ? 'Up'
          : s.jetpack
            ? 'Thrust'
            : jumpLabel(s.hero);
  const list: TouchButton[] = [
    // A powerboat has no brake: it slows on the throttle.
    // A mountain bike's Hop / Trick is a tap: held, every hop would become a trick.
    ...(s.boat === 'power' ? [] : [{ id: 'jump', label: jump, key: 'Space', press: s.mode !== 'foot' && s.mountainBike ? 'tap' : 'hold' } as TouchButton]),
    { id: 'use', label: 'Use', key: 'KeyE', press: 'tap' },
  ];
  if (s.burner) list.push({ id: 'burner', label: 'AB', key: 'Afterburner', press: 'tap' });
  if (s.mode === 'foot' && s.jetpack) {
    // The jet pack: Jump burns full, Hover holds your height, and the stick leans you.
    if (s.swimming) list.push({ id: 'dive', label: 'Dive', key: 'KeyC', press: 'hold' });
    else list.push({ id: 'dive', label: 'Hover', key: 'ShiftLeft', press: 'hold' });
  } else if (s.mode === 'foot' && s.hero) {
    const { power, carrying, flying } = s.hero;
    if (!s.swimming && !s.freeFall) {
      const verb = !power ? 'Punch' : power === 'throw' && carrying ? 'Throw' : powerVerbs[power];
      list.push({ id: 'fire', label: verb, key: 'Mouse0', press: 'hold' });
    }
    if (s.swimming) list.push({ id: 'dive', label: 'Dive', key: 'KeyC', press: 'hold' });
    else if (flying) list.push({ id: 'dive', label: 'Down', key: 'KeyC', press: 'hold' });
    // A hero never holds a gun, so his car's button takes Aim's place.
    if (s.heroCar && !s.swimming && !s.freeFall)
      list.push({ id: 'car', label: s.heroCar === 'nightcar' ? 'Nightcar' : 'Webcar', key: keyOf('heroCar'), press: 'tap' });
    list.push({ id: 'weapon', label: 'Power' });
  } else if (s.mode === 'foot' && s.racing) {
    list.push({ id: 'dive', label: 'Push', key: 'ShiftLeft', press: 'hold' });
  } else if (s.mode === 'foot' && s.cannon) {
    // At the chunkin' cannon, Fire builds its pressure and letting go fires; your own weapon stays put.
    list.push({ id: 'fire', label: 'Fire', key: 'Mouse0', press: 'hold' });
  } else if (s.mode === 'foot') {
    if (s.tool) list.push({ id: 'fire', label: s.tool === 'torch' ? 'Torch' : 'Smoke', key: 'Mouse0', press: 'hold' });
    else if (s.weapon) list.push({ id: 'fire', label: s.weapon === 'bat' ? 'Swing' : 'Fire', key: 'Mouse0', press: 'hold' });
    else if (!s.swimming && !s.freeFall) list.push({ id: 'fire', label: 'Punch', key: 'Mouse0', press: 'hold' });
    if (s.weapon && s.weapon !== 'bat') {
      list.push({ id: 'aim', label: 'Aim', key: 'Mouse2', press: 'toggle' });
      list.push({ id: 'reload', label: 'Reload', key: 'KeyR', press: 'tap' });
    }
    if (s.swimming) list.push({ id: 'dive', label: 'Dive', key: 'KeyC', press: 'hold' });
    list.push({ id: 'weapon', label: 'Weapon' });
  } else if (s.mode === 'car' && s.boat) {
    if (s.mounted) list.push({ id: 'fire', label: 'Fire', key: 'Mouse0', press: 'hold' });
    if (s.capsized) list.push({ id: 'retry', label: 'Upright', key: 'KeyR', press: 'tap' });
    // A speedboat challenge to race again (specs/47-speedboat-challenges.md).
    else if (s.retry) list.push(retry);
    if (s.nextLeg && !s.capsized) list.push({ id: 'next-leg', label: 'Next leg', key: 'KeyY', press: 'tap' });
  } else if (s.mode === 'car') {
    if (s.mounted) list.push({ id: 'fire', label: 'Fire', key: 'Mouse0', press: 'hold' });
    else if (!s.oneHanded || !s.weapon) list.push({ id: 'horn', label: s.bicycle ? 'Bell' : 'Horn', key: 'KeyH', press: 'tap' });
    list.push(...gun);
    // On its side or roof, R turns it back onto its wheels (specs/04-driving-physics.md).
    if (s.capsized) list.push({ id: 'retry', label: 'Upright', key: 'KeyR', press: 'tap' });
    else if (s.retry) list.push(retry);
  } else if (s.mode === 'plane') list.push(...aircraftActions(s));
  // A flight challenge to fly again (specs/43-flight-challenges.md#starting), also on foot: unclipped
  // from the glider, wearing the jet pack, or on the Canopy Line. Retry presses Delete, as Reset does.
  if ((s.mode === 'plane' || s.mode === 'foot') && s.retry) list.push(retry);
  if (s.mode === 'foot' && s.sneak && !s.swimming && !list.some((b) => b.id === 'dive')) list.push({ id: 'dive', label: 'Sneak', key: 'KeyC', press: 'hold' });
  list.push({ id: 'actions', label: '⋯' });
  return list;
}

export interface MenuItem {
  id: string;
  label: string;
  /** The key it presses, or 'pause'. */
  key: string;
}

/** The ⋯ actions menu. */
export function touchActions(s: TouchSituation): MenuItem[] {
  if (s.dino) return [];
  const goggles: MenuItem[] = s.goggles ? [{ id: 'nightvision', label: 'Night vision', key: 'KeyN' }] : [];
  const radio: MenuItem[] = s.radio ? [{ id: 'radio', label: 'Radio', key: 'choices' }] : [];
  if (s.mode === 'passenger') return [...goggles, ...radio];
  const list: MenuItem[] = [...goggles];
  if (s.goOn) list.push({ id: 'go-on', label: s.goOn, key: 'KeyY' });
  if (s.dullDrive) list.push({ id: 'skip', label: 'Skip the drive', key: 'KeyY' });
  if (s.mode === 'car' && (s.mounted || (s.oneHanded && s.weapon))) list.push({ id: 'horn', label: s.bicycle ? 'Bell' : 'Horn', key: 'KeyH' });
  if (s.mode === 'car' && s.police) list.push({ id: 'siren', label: 'Lights & siren', key: 'KeyL' });
  if (s.mode === 'foot' && s.jetpack && !s.jetpack.flying) list.push({ id: 'pack', label: 'Take off the jet pack', key: keyOf('gear') });
  if (s.mode === 'foot' && s.wearing) list.push({ id: 'gearOff', label: `Take off the ${s.wearing}`, key: keyOf('gear') });
  if (s.mode === 'plane' && s.ramp) list.push({ id: 'ramp', label: 'Ramp', key: keyOf('ramp') });
  if (s.mode === 'plane' && s.gunship) list.push({ id: 'gunner', label: s.gunner ? 'Fly' : 'Gunner', key: keyOf('gunner') });
  if (s.mode === 'foot') list.push({ id: 'photo', label: 'Photo', key: 'KeyP' }, { id: 'binoculars', label: 'Binoculars', key: keyOf('binoculars') });
  list.push(...radio);
  const group = choiceGroup(s);
  if (group) list.push({ id: group, label: group === 'powers' ? 'Powers' : 'Weapons', key: 'choices' });
  list.push({ id: 'reset', label: 'Reset', key: 'Backspace' }, { id: 'quit', label: 'End activity', key: 'KeyX' });
  return list;
}

export function canEmote(s: TouchSituation) {
  return s.lobby && s.mode === 'foot' && !s.dino && !s.busy && !s.swimming;
}

export function touchEmotes(s: TouchSituation): MenuItem[] {
  if (!canEmote(s)) return [];
  return emotes.map((e) => ({ id: 'emote-' + e, label: emoteRules.names[e], key: 'Emote:' + e }));
}

function choiceGroup(s: TouchSituation) {
  if (s.dino || s.mode === 'passenger' || s.racing || s.cannon) return null;
  if (s.mode === 'foot' && s.hero) return 'powers';
  return s.oneHanded || (s.mode === 'foot' && !s.horse) ? 'weapons' : null;
}

export function touchChoices(s: TouchSituation): MenuItem[] {
  if (!choiceGroup(s)) return [];
  const list: MenuItem[] = [{ id: 'back', label: 'Back', key: 'back' }, { id: 'holster', label: 'Put away', key: 'Digit0' }];
  // A hero's number keys pick his powers (specs/37-superheroes.md).
  if (s.mode === 'foot' && s.hero)
    list.push(...s.hero.powers.map((label, i) => ({ id: 'power-' + (i + 1), label, key: 'Digit' + (i + 1) })));
  // A rider has one hand: only the pistol.
  else if (s.oneHanded) list.push({ id: 'pistol', label: 'Pistol', key: 'Digit2' });
  else if (s.mode === 'foot' && !s.horse)
    list.push(
      { id: 'bat', label: 'Bat', key: 'Digit1' },
      { id: 'pistol', label: 'Pistol', key: 'Digit2' },
      { id: 'shotgun', label: 'Shotgun', key: 'Digit3' },
      { id: 'rifle', label: 'Rifle', key: 'Digit4' },
      { id: 'rpg', label: 'RPG', key: 'Digit5' },
    );
  return list;
}

/** The radio's list: Off, then the stations, the one that's on marked (specs/89-car-radio.md#at-the-wheel). */
export function radioChoices(s: TouchSituation): MenuItem[] {
  if (!s.radio) return [];
  const on = s.radio.station;
  const row = (id: string, name: string, now: boolean): MenuItem => ({ id: 'radio-' + id, label: now ? `♪ ${name}` : name, key: 'Radio:' + id });
  return [{ id: 'back', label: 'Back', key: 'back' }, row('off', 'Off', on === null), ...stations.map((x) => row(x.id, x.name, x.id === on))];
}

/** The ☰ options menu. */
export function menuItems(s: TouchSituation): MenuItem[] {
  const list: MenuItem[] = [
    { id: 'map', label: 'Map', key: 'Tab' },
    { id: 'journal', label: 'Journal', key: 'KeyJ' },
  ];
  if (s.lobby) list.push({ id: 'chat', label: 'Chat', key: 'KeyT' });
  list.push({ id: 'sound', label: 'Sound on/off', key: 'KeyM' }, { id: 'pause', label: 'Pause', key: 'pause' });
  return list;
}

/** Text as a regular expression that matches it literally. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const promptWords: [RegExp, string][] = [
  [/^Sinking! Double-tap E/, 'Sinking! Double-tap Use'],
  [/^E · /, 'Use · '],
  [/^Y · Next leg/, 'Next leg'],
  // Racing again has its own Retry button, which presses Delete; before Delete's Reset.
  [/^Delete · (Race|Go|Fly) again$/, 'Retry · $1 again'],
  [/(^| )Delete to (race|go|fly|ride) again$/, '$1Retry to $2 again'],
  [/^Go! Hold Shift to push$/, 'Go! Hold Push to go harder'],
  [/^Delete · /, 'Reset · '],
  [/ Delete to tow$/, ' Reset to tow'],
  [/ B raises it$/, ' Ramp in ⋯ raises it'],
  // The air attack's objective (specs/42-jobs.md#air-attack).
  [new RegExp(` Hold ${literal(keyWord('primary'))} to drop retardant$`), ' Hold Retardant to drop'],
  [new RegExp(`^⚠ Gear up! · ${literal(keyLabel('gear'))}$`), '⚠ Gear up! · Tap Gear'],
  [/^A\/D turn · W dive · S flare$/, 'Stick: turn, dive, flare'],
  [/ · Space to wake up downtown$/, ' · Jump to wake up downtown'],
  [/^Space · Climb out$/, 'Jump · Climb out'],
  [/^Space · Soothe (.+)! · E jump off$/, 'Soothe · tap again and again to calm $1'],
  [/Press Space again and again/, 'Tap Soothe again and again'],
  [/hold C to creep up$/, 'hold Sneak to creep up'],
  [/stand still or hold C$/, 'stand still or hold Sneak'],
  [new RegExp(`^${literal(keyLabel('drop'))} · Drop the crate$`), 'Drop · Drop the crate'],
  [new RegExp(`^${literal(keyLabel('drop'))} · Go to the back$`), 'Drop · Go to the back'],
  [new RegExp(`^${literal(keyLabel('drop'))} · (Clear to drop.*|Wave her off)$`), 'Drop · $1'],
  [/^Press N for night vision$/, 'Night vision is in ⋯'],
  // Mesozoic Mountain's instructions (specs/45-mesozoic-mountain.md#the-story-blackout).
  [/Get out \(E\)/, 'Get out (Use)'],
  [/\bpress E\b/, 'tap Use'],
  // The flying hints (specs/05-flight.md#taxiing-by-touch): the stick is the throttle, collective or run.
  [/ · W throttle · A\/D water rudders$/, ' · stick forward for power, sideways to steer'],
  [/ · W throttle$/, ' · stick forward for power'],
  [/, then W throttle$/, ', then stick forward for power'],
  [/^Raise the collective to lift off · W$/, 'Raise the collective to lift off · stick forward'],
  [/settle to a stop · S$/, 'settle to a stop · stick back'],
  [/^Brake to a stop · Space$/, 'Brake to a stop · hold Brake'],
  [/^Landed! · S to stop · E to unclip$/, 'Landed! · stick back to stop · Use to unclip'],
  [/^Run off the launch · hold W$/, 'Run off the launch · hold the stick forward'],
  [/ · Press Delete$/, ' · Reset in ⋯'],
];

/**
 * Whether a finger that landed at `down` and lifted at `up`, `held` seconds later, tapped the
 * minimap's panel (its box on the screen), opening the big map (specs/30-touch-controls.md#menus).
 */
export function isMapTap(panel: { left: number; top: number; right: number; bottom: number }, down: { x: number; y: number }, up: { x: number; y: number }, held: number) {
  if (panel.right <= panel.left || panel.bottom <= panel.top) return false;
  const inside = down.x >= panel.left && down.x <= panel.right && down.y >= panel.top && down.y <= panel.bottom;
  return inside && held < touchRules.tapTime && Math.hypot(up.x - down.x, up.y - down.y) < touchRules.tapSlop;
}

/** The big map's title: how to use it, and with a keyboard how to close it (on a touch screen, its Close button). */
export function mapTitle(touch: boolean) {
  return touch ? 'MAP · Drag to move · Pinch to zoom' : 'MAP · Drag to move · Scroll to zoom · Tab to close';
}

/** Flying by the yoke (Pro and Arcade), the stick is the yoke and the lever the power (specs/59-flight-controls.md#steps). */
const leverWords: [RegExp, string][] = [
  [/^Drag down to take off/, 'Pull the stick back to take off'],
  [/^Drag up to take off/, 'Push the stick forward to take off'],
  [/ · W throttle · A\/D water rudders$/, ' · throttle lever up, sideways to steer'],
  [/ · W throttle$/, ' · throttle lever up'],
  [/, then W throttle$/, ', then throttle lever up'],
  [/settle to a stop · S$/, 'settle to a stop · lever to idle'],
  [/^Raise the collective to lift off · W$/, 'Raise the collective to lift off · lever up'],
];

/** The HUD's prompt with buttons named in place of keys; `lever`, flying an airplane by the yoke. */
export function touchPrompt(text: string, lever = false) {
  if (lever) for (const [pattern, words] of leverWords) text = text.replace(pattern, words);
  for (const [pattern, words] of promptWords) text = text.replace(pattern, words);
  return text;
}

/** What the job givers and the story's people say about keys, said for a touch screen. */
const speechWords: [RegExp, string][] = [
  [/\bL for the lights and siren; click to spray, and aim with the mouse\./, 'Lights & siren are in ⋯; hold Fire to spray, and drag to aim.'],
  [new RegExp(`\\bRamp open with ${literal(keyLabel('ramp'))}, then ${literal(keyLabel('drop'))} to push the crate out\\.`), 'Ramp open from ⋯, then Drop pushes the crate out.'],
  [new RegExp(`\\bOpen the ramp with ${literal(keyLabel('ramp'))}, and ${literal(keyLabel('drop'))} pushes\\b`), 'Open the ramp from ⋯, and Drop pushes'],
  // Air Boss Vega (specs/42-jobs.md#air-attack).
  [new RegExp(`\\bhold ${literal(keyWord('primary'))} (to drop|over the fire)\\b`), 'hold Retardant $1'],
  [/\bthrottle up and pull back on the mouse!/, 'hold the stick all the way up for take-off power, and drag up to climb!'],
  // Dee's briefing on The Dive (specs/49-the-tide-things.md#the-dive).
  [/\bhold C to dive\b/, 'hold Dive'],
  [/\bSpace burns full, Shift holds your height, and W, A, S and D lean you\./, 'Thrust burns full, Hover holds your height, and the stick leans you.'],
  // Mesozoic Mountain's people (specs/45-mesozoic-mountain.md#the-people).
  [/\bpress E\b/g, 'tap Use'],
];

/** Flying airplanes by the yoke (Pro or Arcade), Frank names the lever and the stick (specs/59-flight-controls.md#on-touch). */
const yokeSpeech: [RegExp, string][] = [[/\bthrottle up and pull back on the mouse!/, 'push the throttle lever all the way up, and pull the stick back to climb!']];

/**
 * A line someone says, with buttons named in place of keys and the mouse
 * (specs/30-touch-controls.md#what-people-say); `yoke`, airplanes fly Pro or Arcade.
 */
export function touchSpeech(text: string, yoke = false) {
  if (yoke) for (const [pattern, words] of yokeSpeech) text = text.replace(pattern, words);
  for (const [pattern, words] of speechWords) text = text.replace(pattern, words);
  return text;
}

/** Whether a line names a key or the mouse: a lone capital (not I or A) as a word, Space, Shift, Ctrl or Tab, a click or the mouse. */
export function namesKeys(text: string) {
  return /\b(click|mouse)\b|\bpress [A-Z]\b/i.test(text) || /\b(Space|Shift|Ctrl|Tab)\b|(^|[\s(])(?![IA]\b)[A-Z](?=[\s,;)!?]|$)/.test(text);
}
