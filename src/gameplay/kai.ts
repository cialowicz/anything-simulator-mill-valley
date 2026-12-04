// Ranger Kai rides along up the Old Railroad Grade during The Nest, and shoots monsters out of
// the window: from the vehicle you drive, or from the one you left him in while you're near it.
// See specs/22-story.md#ranger-kai-rides-along.
import type { Place } from './story';
import type { StateRule } from '../net/shared-state';
import { held } from './blackout';
import { Ride, type RideView } from './rides';

/** Co-op: who Kai is with (a player's id, '' nobody), free to take, let go of only by them. */
export const kaiState = (): Record<string, StateRule> => ({ 'story:kai': { initial: '', allow: held('story:kai') } });

export const kaiRules = {
  /** He gets into a vehicle with a free seat that comes this close to his place, m. */
  board: 30,
  /** His rifle reaches this far, m, from a vehicle no farther than `wait` from you. */
  range: 45,
  wait: 60,
  /** A shot this often, s, hitting this often, for this much (as the rifle). */
  every: 0.9,
  aim: 0.85,
  damage: 25,
  /** The muzzle out of the window, above the ground, m. */
  window: 1.6,
};

/** What Kai needs to know each step: The Nest is his mission (`on`), and a superhero has no seat for him. */
export interface KaiView extends RideView {
  hero: boolean;
}

export interface KaiShot<T> {
  target: T;
  hit: boolean;
  from: Place;
}

export class KaiRide extends Ride {
  private cooldown = 0;

  constructor() {
    super(kaiRules.board);
  }

  /** Back at his place. */
  override reset() {
    super.reset();
    this.cooldown = 0;
  }

  step<T extends Place>(dt: number, v: KaiView, foes: readonly T[], random: () => number): { joined?: boolean; shot?: KaiShot<T> } {
    const out: { joined?: boolean; shot?: KaiShot<T> } = this.board({ ...v, taken: v.taken || (v.hero && !this.with) });
    if (!v.on) {
      this.cooldown = 0;
      return {};
    }
    if (!this.with) return out;
    const d = v.driving;
    this.cooldown = Math.max(0, this.cooldown - dt);
    // Where he shoots from: the vehicle you're in, or his, parked near you.
    let from: Place | null = null;
    if (this.aboard !== null) {
      if (d?.id === this.aboard) from = { x: d.x, z: d.z };
      else {
        const at = v.vehicle(this.aboard);
        if (at?.fit && Math.hypot(at.x - v.you.x, at.z - v.you.z) <= kaiRules.wait) from = { x: at.x, z: at.z };
      }
    }
    if (!from || this.cooldown > 0) return out;
    let target: T | null = null,
      best = kaiRules.range;
    for (const f of foes) {
      const k = Math.hypot(f.x - from.x, f.z - from.z);
      if (k <= best) {
        best = k;
        target = f;
      }
    }
    if (!target) return out;
    this.cooldown = kaiRules.every;
    out.shot = { target, hit: random() < kaiRules.aim, from };
    return out;
  }
}
