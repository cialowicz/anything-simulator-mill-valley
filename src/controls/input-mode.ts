// Touch or mouse. How Play is pressed decides: a finger or pencil plays with touch controls, a
// mouse or trackpad captures the mouse. Without a pointer (Enter on the button), the device's
// main pointer decides. Its other pointers don't count: iPads that support the Apple Pencil
// report a fine one, and trusting it made Play try to capture a mouse the iPad didn't have.

export type InputMode = 'touch' | 'mouse';

function asked(search: string): InputMode | undefined {
  const value = new URLSearchParams(search).get('input');
  return value === 'touch' || value === 'mouse' ? value : undefined;
}

/** The device's guess; `?input=touch` or `?input=mouse` in the address overrides it. */
export function inputMode(search: string, matches: (query: string) => boolean): InputMode {
  return asked(search) ?? (matches('(pointer: coarse)') ? 'touch' : 'mouse');
}

/**
 * Whether to start on a touch screen's settings: touch points count (an iPad that supports the
 * Apple Pencil can report a fine pointer), and so does `?input=touch` in the address.
 */
export function touchScreen(search: string, touchPoints: number, matches: (query: string) => boolean): boolean {
  return asked(search) === 'touch' || touchPoints > 0 || matches('(pointer: coarse)');
}

/** The controls for a press of Play, from the press's `pointerType` ('' or undefined for none). */
export function playMode(search: string, pointerType: string | undefined, matches: (query: string) => boolean): InputMode {
  const forced = asked(search);
  if (forced) return forced;
  if (pointerType === 'touch' || pointerType === 'pen') return 'touch';
  if (pointerType === 'mouse') return 'mouse';
  return inputMode(search, matches);
}
