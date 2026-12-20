// Where you start: the fast-travel place picked in the start menu, remembered by the browser.
// See specs/13-navigation.md#where-you-start.
import type { SettingsStorage } from '../settings';
import { saveKeys } from './saves';

const key = saveKeys.start.key;

/** Places since renamed, by their old names: a saved choice or `?at=` with the old name finds the new. */
const renamed: Record<string, string> = {
  '18 wheeler': 'richardson bay airfield',
  'lagunitas ridge': 'lagunitas ridge racetrack',
  racetrack: 'lagunitas ridge racetrack',
  'meadow club': 'vindicators viewtower',
  'hero headquarters': 'vindicators viewtower',
  'seaplane base': 'manzanita seaplane base',
};

/** A place's name as `?at=` may give it: any case, hyphens or spaces between words. */
const plain = (name: string) => {
  const p = name.toLowerCase().replace(/[\s-]+/g, ' ').trim();
  return renamed[p] ?? p;
};

/**
 * The index of the start place among `names`: `?at=` in the address for this visit, else the
 * saved one, else 0 (downtown) if there's none or it's gone.
 */
export function loadStartPlace(storage: SettingsStorage | undefined, names: readonly string[], search = '') {
  const asked = new URLSearchParams(search).get('at');
  if (asked) {
    const i = names.findIndex((n) => plain(n) === plain(asked));
    if (i >= 0) return i;
  }
  try {
    const saved = plain(storage?.getItem(key) ?? '');
    const i = saved ? names.findIndex((n) => plain(n) === saved) : -1;
    return i >= 0 ? i : 0;
  } catch {
    return 0;
  }
}

/** Remembers the start place by name; blocked storage just forgets. */
export function saveStartPlace(storage: SettingsStorage | undefined, name: string) {
  try {
    storage?.setItem(key, name);
  } catch {
    // Storage may be blocked; the choice lasts this visit only.
  }
}
