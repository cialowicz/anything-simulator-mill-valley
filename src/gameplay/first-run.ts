// The first visit (specs/41-menus.md#the-first-visit): the menu opens on Stories with a greeting,
// and a tip on the touch controls the first time someone plays by touch.
import { saveKeys } from './saves';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const read = (storage: StorageLike | undefined, key: string) => {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const write = (storage: StorageLike | undefined, key: string) => {
  try {
    storage?.setItem(key, '1');
  } catch {
    // Storage blocked: asked again next visit.
  }
};

/** Whether this is a first visit: Play or a story not pressed yet, and the story not begun (`step` is its first mission). */
export function firstVisit(storage: StorageLike | undefined, step: string) {
  return step === 'meet' && read(storage, saveKeys.welcomed.key) === null;
}

/** Play or a story's button pressed: no longer greeted as new. */
export function welcome(storage: StorageLike | undefined) {
  write(storage, saveKeys.welcomed.key);
}

export function needsTouchTip(storage: StorageLike | undefined) {
  return read(storage, saveKeys.touchTip.key) === null;
}

export function touchTipShown(storage: StorageLike | undefined) {
  write(storage, saveKeys.touchTip.key);
}
