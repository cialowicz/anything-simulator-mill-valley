// Which keys do what in a vehicle (specs/59-flight-controls.md#bindings). Code asks whether an
// action is held, never for a key; touch buttons press an action's first key, and the HUD names
// it, so moving an action to another key is a change to this table alone.

/** Every vehicle action and its keys and mouse buttons (`KeyboardEvent.code`, or `Mouse` and the button). */
export const bindings = {
  /** Cars, bikes, boats and horses: gas, then brake and reverse, and the steering. */
  driveAhead: ['KeyW', 'ArrowUp'],
  driveBack: ['KeyS', 'ArrowDown'],
  steerRight: ['KeyD', 'ArrowRight'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  throttleUp: ['KeyW'],
  throttleDown: ['KeyS'],
  pedalRight: ['KeyD'],
  pedalLeft: ['KeyA'],
  /** Full nose up (↓ pulls, as a yoke does) and down, swapped with Pull back to climb off. */
  pull: ['ArrowDown'],
  push: ['ArrowUp'],
  brake: ['Space'],
  hover: ['Space'],
  center: ['KeyC', 'Mouse1'],
  look: ['Mouse2'],
  trimUp: ['BracketRight'],
  trimDown: ['BracketLeft'],
  /** The main weapon or action: a gun, the AC-130's howitzer, the tanker's retardant. */
  primary: ['Mouse0'],
  /** The second weapon or action: the F-16's Sidewinders (held to lock on, let go to fire), the Apache's rockets. */
  secondary: ['KeyQ'],
  /** A crate (or a pumpkin) out of the C-130's open ramp: its secondary action while one can go. */
  drop: ['KeyQ'],
  /** Flaps down a notch, or from full all the way up (specs/05-flight.md#flaps). Tried before the hero's car. */
  flaps: ['KeyF'],
  /** On foot, a hero calls his car. */
  heroCar: ['KeyF'],
  gear: ['KeyG'],
  ramp: ['KeyB'],
  binoculars: ['KeyB'],
  gunner: ['KeyK'],
  /** The car radio: on or off, and the station before or after (specs/89-car-radio.md). */
  radioPower: ['Slash'],
  radioBefore: ['Comma'],
  radioAfter: ['Period'],
} as const satisfies Record<string, readonly string[]>;

export type Action = keyof typeof bindings;

const actions = Object.keys(bindings) as Action[];

/** Anything that can say whether a key is down: the input's key set. */
export interface KeysDown {
  has(code: string): boolean;
}

/** Whether any of the action's keys is down. */
export const held = (keys: KeysDown, action: Action) => bindings[action].some((code) => keys.has(code));

/** Two actions as one axis, -1…1: `plus` held is 1, `minus` -1, both or neither 0. */
export const axisOf = (keys: KeysDown, plus: Action, minus: Action) => Number(held(keys, plus)) - Number(held(keys, minus));

/** The key a touch button presses for the action: its first. */
export const keyOf = (action: Action): string => bindings[action][0];

const named: Record<string, string> = {
  Mouse0: 'Click',
  Mouse1: 'Middle click',
  Mouse2: 'Right button',
  Space: 'Space',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  BracketLeft: '[',
  Slash: '/',
  Comma: ',',
  Period: '.',
  BracketRight: ']',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Backspace: 'Delete',
  Escape: 'Esc',
};

/** A key as the HUD names it: F, Space, Click, ↓. */
export function codeLabel(code: string) {
  return named[code] ?? code.replace(/^(Key|Digit)/, '');
}

/** The action's key as the HUD names it. */
export const keyLabel = (action: Action) => codeLabel(keyOf(action));

/** The action's key as a word inside a sentence: the mouse's in lower case ("hold click"), a key as it's labelled ("Q"). */
export const keyWord = (action: Action) => (keyOf(action).startsWith('Mouse') ? keyLabel(action).toLowerCase() : keyLabel(action));

/**
 * Key handlers for actions done by a press (the gear, the ramp): each key tries its actions in
 * the table's order until one takes the press, returning true. So F drops a crate when a drop
 * can go and otherwise calls a hero's car. Keys with no press action get no handler.
 */
export function pressHandlers(handlers: Partial<Record<Action, () => boolean>>): Record<string, () => void> {
  const byKey: Record<string, (() => boolean)[]> = {};
  for (const action of actions) {
    const run = handlers[action];
    if (!run) continue;
    for (const code of bindings[action]) (byKey[code] ??= []).push(run);
  }
  const out: Record<string, () => void> = {};
  for (const [code, runs] of Object.entries(byKey)) out[code] = () => void runs.some((run) => run());
  return out;
}
