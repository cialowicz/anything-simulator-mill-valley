// Where you start: the fast-travel place picked in the start menu, remembered by the browser.
// See specs/13-navigation.md#where-you-start.
import type { SettingsStorage } from '../settings';
import { saveKeys } from './saves';

const key = saveKeys.start.key;

/** The index of the saved start place among `names`, or 0 (downtown) if there's none or it's gone. */
export function loadStartPlace(storage: SettingsStorage | undefined, names: readonly string[]) {
  try {
    const i = names.indexOf(storage?.getItem(key) ?? '');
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
