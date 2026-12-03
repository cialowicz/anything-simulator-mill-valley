// How to play (specs/41-menus.md#how-to-play), asked on every start and with a greeting on the
// first visit, and a tip on the touch controls the first time someone plays by touch.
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

/** Whether to offer how to start: not chosen yet, and the story not begun (`step` is its first mission). */
export function firstVisit(storage: StorageLike | undefined, step: string) {
  return step === 'meet' && read(storage, saveKeys.welcomed.key) === null;
}

/** The line over the start menu's choices, and the story's card: The story until it's begun, then Continue the story. */
export function howToPlay(storage: StorageLike | undefined, step: string) {
  const fresh = step === 'meet';
  return {
    prompt: firstVisit(storage, step) ? 'New here? How would you like to start?' : 'How would you like to play?',
    story: fresh ? { label: 'The story', note: 'Monsters are coming. Mayor Rosa needs you.' } : { label: 'Continue the story', note: 'Pick up where you left off.' },
  };
}

/** How to start has been chosen (or Play pressed): no longer greeted as new. */
export function welcome(storage: StorageLike | undefined) {
  write(storage, saveKeys.welcomed.key);
}

export function needsTouchTip(storage: StorageLike | undefined) {
  return read(storage, saveKeys.touchTip.key) === null;
}

export function touchTipShown(storage: StorageLike | undefined) {
  write(storage, saveKeys.touchTip.key);
}
