// Touch or mouse: a touch screen with no mouse or trackpad gets touch controls. An iPad with
// a Magic Keyboard reports a fine pointer and keeps the mouse controls, mouse capture included.

export type InputMode = 'touch' | 'mouse';

/** `?input=touch` or `?input=mouse` in the address overrides what the device reports. */
export function inputMode(search: string, matches: (query: string) => boolean): InputMode {
  const asked = new URLSearchParams(search).get('input');
  if (asked === 'touch' || asked === 'mouse') return asked;
  return matches('(pointer: coarse)') && !matches('(any-pointer: fine)') ? 'touch' : 'mouse';
}
