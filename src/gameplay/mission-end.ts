// Ending what's running, asked first (specs/24-activities.md#ending-early): an activity, the
// island story, a plow or ski run or a round of presents. X twice ends it; the pause menu's End
// button and fast travel ask in a dialog.

/** Something running that can be ended: its name, as in "End the pizza shift?". */
export interface Running {
  name: string;
  end: () => void;
}

export const endRules = {
  /** The second X ends it within this many seconds of the first. */
  again: 4,
};

/** The first of `list` that's running. */
export function firstRunning(list: (Running | null | undefined)[]): Running | null {
  return list.find((r): r is Running => !!r) ?? null;
}

/** X: the first press asks, a second soon after about the same thing ends it. */
export class EndKey {
  private asked: { at: number; name: string } | null = null;

  /** X pressed at `now` (s): 'asked' (say so), 'ended', or null with nothing running. */
  press(now: number, running: Running | null): 'asked' | 'ended' | null {
    if (!running) return (this.asked = null);
    const a = this.asked;
    if (a && a.name === running.name && now - a.at <= endRules.again) {
      this.asked = null;
      running.end();
      return 'ended';
    }
    this.asked = { at: now, name: running.name };
    return 'asked';
  }
}

/** What X's first press says: on a touch screen, the End button's tap. */
/** `button`: a gamepad's, which picks it from the More menu again. */
export const askAgain = (name: string, touch: boolean, button?: string) => `${button !== undefined ? 'Press ' + button : touch ? 'Tap End' : 'Press X'} again to end ${name}`;

/** Asked before fast travel while something runs. */
export const travelQuestion = (name: string) => `Fast travel ends ${name}. End it and go?`;

/** Asked by the pause menu's End button. */
export const endQuestion = (name: string) => `End ${name}?`;
