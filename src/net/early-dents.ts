// Dents in a friend's vehicle, which arrive as they're taken while the vehicle is drawn a moment
// behind (specs/31-multiplayer.md#how-others-are-drawn). Pressed in on arrival, one taken just after
// getting in came before the vehicle was drawn and was dropped, and others were smoothed out
// again at once, the drawn pose (which says how many dents it has) not counting them yet, as if
// it had been repaired. So each is held until the drawn pose counts it.
import type { Dent } from '../gameplay/damage';

/** Held up to `keep` s, at most the last `most` (as many as getting into a dented vehicle sends). */
export const earlyDentRules = { keep: 2, most: 12 };

export class EarlyDents {
  private held: { dent: Dent; at: number }[] = [];

  /** A dent that came at `now` (s). */
  add(dent: Dent, now: number) {
    this.held.push({ dent, at: now });
    if (this.held.length > earlyDentRules.most) this.held.shift();
  }

  /** Up to `room` dents due at `now`, oldest first, once: as many as the drawn pose counts beyond those shown. */
  take(now: number, room: number) {
    this.held = this.held.filter((h) => now - h.at <= earlyDentRules.keep);
    return this.held.splice(0, Math.max(0, room)).map((h) => h.dent);
  }
}
