// The gamepad (specs/87-gamepad.md): which button does what, how far a stick or trigger counts,
// and the words. The buttons come from the touch controls' (touch-layout.ts), each kind always in
// the same place, so both offer the same things. Pure, so it's tested without a page or a gamepad.
import {
  canEmote,
  steerEase,
  touchActions,
  touchButtons,
  touchPrompt,
  touchSpeech,
  type MenuItem,
  type Press,
  type StickPush,
  type TouchButton,
  type TouchSituation,
} from './touch-layout';
import { keyOf } from './bindings';

/** The standard layout's buttons, in its order (https://w3c.github.io/gamepad/#remapping), named as on an Xbox controller. */
export const padOrder = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
export type PadButton = (typeof padOrder)[number];

export const padRules = {
  /** A stick within this share of its middle says nothing, and past `edge` it's full. */
  dead: 0.15,
  edge: 0.95,
  /** A trigger pulled less than this says nothing. */
  trigger: 0.08,
  /** A trigger used as a button goes down past `press` and comes up under `release`. */
  press: 0.5,
  release: 0.35,
  /** The right stick held over turns the view this fast, rad/s: sideways, and up and down. */
  look: { yaw: 3, pitch: 1.8 },
  /** On mouse aim, the left stick moves the aim this fast, rad/s. */
  aim: 1.1,
  /** Held in a menu, a direction repeats after `first` seconds, then every `next`. */
  repeat: { first: 0.4, next: 0.12 },
  /** The left stick past this share of the way counts as a direction in a menu. */
  menu: 0.6,
  /** The right stick scrolls a menu this fast, px/s. */
  scroll: 1100,
};

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** From the dead zone to the rim, 0…1. */
const reach = (v: number) => clamp((v - padRules.dead) / (padRules.edge - padRules.dead), 0, 1);

/** A stick past its round dead zone, right and down positive, no longer than 1. */
export function padStick(x: number, y: number) {
  const length = Math.hypot(x, y);
  const size = reach(length);
  if (!size) return { x: 0, y: 0 };
  return { x: (x / length) * size, y: (y / length) * size };
}

/** One way of a stick by itself, -1…1. */
export const padAxis = (v: number) => Math.sign(v) * reach(Math.abs(v)) || 0;

export const padTrigger = (v: number) => clamp((v - padRules.trigger) / (1 - padRules.trigger), 0, 1);

/** The right stick's turn, finer near its middle, -1…1. */
export const padLook = (v: number) => v * Math.abs(v);

/** Driving: the left stick's sideways push steers, and the triggers are gas and brakes, as the touch stick's push. */
export function padDrive(lx: number, _ly: number, rt: number, lt: number): StickPush {
  const side = padAxis(lx);
  return { x: steerEase(side), y: padTrigger(rt) - padTrigger(lt), side };
}

export interface PadAction {
  button: PadButton;
  label: string;
  /** The key it presses; none for the weapon (`cycle`) and the More menu. */
  key?: string;
  /** `cycle`: the next weapon or power on RB, the one before on LB. */
  press: Press | 'cycle' | 'more' | 'pause';
}

/** Where each kind of touch button is, on foot, driving and flying; null where the triggers do it. */
const places: Record<TouchButton['id'], { foot: PadButton; car: PadButton; plane: PadButton | null } | null> = {
  jump: { foot: 'a', car: 'a', plane: 'b' },
  use: { foot: 'y', car: 'y', plane: 'y' },
  fire: { foot: 'rt', car: 'rb', plane: 'a' },
  aim: { foot: 'lt', car: 'lb', plane: 'x' },
  reload: { foot: 'x', car: 'x', plane: 'x' },
  weapon: { foot: 'rb', car: 'right', plane: null },
  dive: { foot: 'b', car: 'b', plane: 'b' },
  horn: { foot: 'b', car: 'b', plane: 'b' },
  car: { foot: 'up', car: 'up', plane: 'up' },
  gear: { foot: 'up', car: 'up', plane: 'up' },
  flaps: { foot: 'right', car: 'right', plane: 'right' },
  retry: { foot: 'down', car: 'down', plane: 'down' },
  'next-leg': { foot: 'right', car: 'right', plane: 'right' },
  actions: { foot: 'left', car: 'left', plane: 'left' },
  // The throttle pressed again at full power lights it: RT, as W.
  burner: null,
};

/** What each button does now. */
export function padButtons(s: TouchSituation): PadAction[] {
  const list: PadAction[] = [];
  const add = (action: PadAction) => {
    if (!list.some((a) => a.button === action.button)) list.push(action);
  };
  const where = s.mode === 'plane' ? 'plane' : s.mode === 'car' ? 'car' : 'foot';
  for (const b of touchButtons(s)) {
    const button = places[b.id]?.[where];
    if (!button) continue;
    if (b.id === 'actions') add({ button, label: 'More', press: 'more' });
    else if (b.id === 'weapon') {
      add({ button, label: b.label, press: 'cycle' });
      if (where === 'foot') add({ button: 'lb', label: `${b.label} before`, press: 'cycle' });
    } else add({ button, label: b.label, key: b.key, press: b.press === 'toggle' ? 'hold' : (b.press ?? 'tap') });
  }
  if (where === 'car' && s.police) add({ button: 'up', label: 'Lights & siren', key: 'KeyL', press: 'tap' });
  if (where === 'foot' && s.mode === 'foot' && !s.dino && !s.horse && !s.swimming && !s.freeFall) add({ button: 'up', label: 'Binoculars', key: keyOf('binoculars'), press: 'tap' });
  if (!s.dino) add({ button: 'left', label: 'More', press: 'more' });
  add({ button: 'r3', label: 'View', key: 'KeyV', press: 'tap' });
  add({ button: 'back', label: 'Map', key: 'Tab', press: 'tap' });
  add({ button: 'start', label: 'Pause', press: 'pause' });
  return list;
}

/** The More menu: the touch actions, then what the ☰ menu has that no button does. */
export function padMenu(s: TouchSituation): MenuItem[] {
  const actions = touchActions(s);
  // What can't be taken back goes last, away from a quick press of A.
  const last = (i: MenuItem) => i.id === 'reset' || i.id === 'quit';
  return [
    ...actions.filter((i) => !last(i)),
    ...(canEmote(s) ? [{ id: 'emotes', label: 'Emotes', key: 'emotes' }] : []),
    { id: 'journal', label: 'Journal', key: 'KeyJ' },
    { id: 'sound', label: 'Sound on/off', key: 'KeyM' },
    ...actions.filter(last),
  ];
}

type Maker = 'xbox' | 'playstation' | 'nintendo';

/** Whose gamepad it is, from the name the browser gives it: their USB number, or its own name. */
export function padMaker(id: string): Maker {
  if (/054c|dualsense|dualshock|playstation/i.test(id)) return 'playstation';
  if (/057e|nintendo|joy-con|switch/i.test(id)) return 'nintendo';
  return 'xbox';
}

const arrows = { up: 'D-pad ↑', down: 'D-pad ↓', left: 'D-pad ←', right: 'D-pad →' };
const names: Record<Maker, Record<PadButton, string>> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', back: 'Back', start: 'Start', l3: 'L3', r3: 'R3', ...arrows },
  playstation: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', back: 'Create', start: 'Options', l3: 'L3', r3: 'R3', ...arrows },
  // By place, as the standard layout has them: B is at the bottom.
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', back: '−', start: '+', l3: 'L3', r3: 'R3', ...arrows },
};

/** What's printed on the button of the gamepad called `id`. */
export const padName = (button: PadButton, id: string) => names[padMaker(id)][button];

const fill = (text: string, id: string) => text.replace(/\{(\w+)\}/g, (_, b: PadButton) => padName(b, id));

/** The strip along the bottom: the sticks and triggers, then each button. */
export function padStrip(s: TouchSituation, id: string) {
  const sticks =
    s.mode === 'plane'
      ? '{rt} / {lt} throttle · {lb} / {rb} rudder · Left stick flies'
      : s.mode === 'car'
        ? s.boat === 'sail' ? '{rt} haul in the sail · {lt} let it out · Left stick steers' : '{rt} gas · {lt} brake · Left stick steers'
        : s.mode === 'passenger' ? 'Right stick looks' : 'Left stick moves · Right stick looks';
  const buttons = padButtons(s).filter((b) => b.press !== 'cycle' || b.button !== 'lb');
  return fill([sticks, ...buttons.map((b) => `{${b.button}} ${b.label}`)].join(' · '), id);
}

/** Touch's words, once touch-layout.ts has put them in place of the keys', said for a gamepad. */
const promptWords: [RegExp, string][] = [
  [/^Use · /, '{y} · '],
  [/^Next leg/, '{right} · Next leg'],
  [/^Retry · /, '{down} · '],
  [/\bRetry to /, '{down} to '],
  [/\bHold Push\b/, 'Hold {b}'],
  [/^Reset · /, 'Reset ({left}) · '],
  [/ Reset to tow$/, ' Reset ({left}) to tow'],
  [/ Reset in ⋯$/, ' Reset in More ({left})'],
  [/ Delete to reset$/, ' Reset ({left})'],
  [/ Ramp in ⋯ /, ' Ramp in More ({left}) '],
  [/ in ⋯$/, ' in More ({left})'],
  [/\bHold Retardant\b/, 'Hold {a}'],
  [/\bTap Gear$/, '{up}'],
  [/^Stick: turn, dive, flare$/, 'Left stick: turn, dive, flare'],
  [/ · Jump to wake up downtown$/, ' · {a} to wake up downtown'],
  [/^Jump · /, '{a} · '],
  [/^Soothe · tap again and again/, '{a} · again and again'],
  [/Tap Soothe again and again/, 'Press {a} again and again'],
  [/\bhold Sneak\b/, 'hold {b}'],
  [/^Drop · /, '{x} · '],
  [/\bhold Brake$/, 'hold {b}'],
  [/ · throttle lever up, sideways to steer$/, ' · {rt} for power, left stick to steer'],
  [/ · stick forward for power, sideways to steer$/, ' · {rt} for power, left stick to steer'],
  [/\b(throttle lever up|stick forward for power)$/, '{rt} for power'],
  [/ · (lever to idle|stick back)$/, ' · {lt}'],
  [/ · (lever up|stick forward)$/, ' · {rt}'],
  [/^Landed! · stick back to stop · Use to unclip$/, 'Landed! · {lt} to stop · {y} to unclip'],
  [/\bhold the stick forward$/, 'hold {rt}'],
  [/^Tap Chomp to eat$/, '{rt} · Chomp'],
  [/\(Use\)/, '({y})'],
  [/\btap Use\b/gi, 'press {y}'],
  [/\b[Dd]ouble-tap Use\b/, 'press {y} twice'],
  [/ · E$/, ' · {y}'],
  [/^R · /, '{down} · '],
  [/^G · /, '{left} · '],
  [/^⋯ Skip the drive$/, 'More ({left}) · Skip the drive'],
  [/^(Drag down|Pull the mouse back) to take off/, 'Pull the stick back to take off'],
  [/^(Drag up|Push the mouse forward) to take off/, 'Push the stick forward to take off'],
];

/** The HUD's prompt or objective, written for the keys, with the gamepad's buttons named; `yoke`, flying by it. */
export function padPrompt(text: string, yoke: boolean, id: string) {
  text = touchPrompt(text, yoke);
  for (const [pattern, words] of promptWords) text = text.replace(pattern, words);
  return fill(text, id);
}

const speechWords: [RegExp, string][] = [
  [/Lights & siren are in ⋯; hold Fire to spray, and drag to aim\./, '{up} for the lights and siren; hold {rb} to spray, and aim with the right stick.'],
  [/Ramp open from ⋯, then Drop pushes/, 'Ramp open from More ({left}), then {x} pushes'],
  [/Open the ramp from ⋯, and Drop pushes/, 'Open the ramp from More ({left}), and {x} pushes'],
  [/\bhold Retardant\b/, 'hold {a}'],
  [/\b(hold the stick all the way up for take-off power, and drag up to climb!|push the throttle lever all the way up, and pull the stick back to climb!)/, 'hold {rt} for take-off power, and pull the stick back to climb!'],
  [/\bhold Dive\b/, 'hold {b}'],
  [/\bThrust burns full, Hover holds your height, and the stick leans you\./, '{a} burns full, {b} holds your height, and the left stick leans you.'],
  [/\btap Use\b/g, 'press {y}'],
];

/** A line someone says, with the gamepad's buttons named; `yoke`, airplanes fly Pro or Arcade. */
export function padSpeech(text: string, yoke: boolean, id: string) {
  text = touchSpeech(text, yoke);
  for (const [pattern, words] of speechWords) text = text.replace(pattern, words);
  return fill(text, id);
}

export type Way = 'up' | 'down' | 'left' | 'right';
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The nearest of `boxes` to number `from` going `way`, or null: how far on it is, and three times
 * how far off to the side, so a press keeps to its row or column where there is one.
 */
export function nearestWay(boxes: readonly Box[], from: number, way: Way): number | null {
  const a = boxes[from];
  let best: number | null = null,
    least = Infinity;
  const across = way === 'left' || way === 'right';
  boxes.forEach((b, i) => {
    if (i === from) return;
    // Past it: the middle further that way, and no more than a little overlap.
    const on = way === 'right' ? b.left - a.right : way === 'left' ? a.left - b.right : way === 'down' ? b.top - a.bottom : a.top - b.bottom;
    const size = across ? Math.min(a.right - a.left, b.right - b.left) : Math.min(a.bottom - a.top, b.bottom - b.top);
    if (on < -size / 2) return;
    const [a0, a1, b0, b1] = across ? [a.top, a.bottom, b.top, b.bottom] : [a.left, a.right, b.left, b.right];
    const off = Math.max(0, b0 - a1, a0 - b1);
    // Along the row, only what shares it.
    if (across && off > 0) return;
    const cost = Math.max(0, on) + off * 3 + Math.abs((a0 + a1 - b0 - b1) / 2) * 0.01;
    if (cost < least) {
      least = cost;
      best = i;
    }
  });
  return best;
}
