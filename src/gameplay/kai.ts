// Ranger Kai rides along up the Old Railroad Grade during The Nest, and shoots monsters out of
// the window: from the vehicle you drive, or from the one you left him in while you're near it.
// See specs/22-story.md#ranger-kai-rides-along.
import type { Place } from './story';
import type { StateRule } from '../net/shared-state';
import { held } from './blackout';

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

/** What Kai needs to know each step. */
export interface KaiView {
  /** The Nest is the mission. */
  on: boolean;
  hero: boolean;
  /** Another player (in co-op) has him. */
  taken: boolean;
  /** Where he stands at the foot of the grade. */
  post: Place;
  /** You, on foot or in your vehicle. */
  you: Place;
  /** The vehicle you're driving, and its free seats, or null. */
  driving: { id: string; x: number; z: number; seats: number; fit: boolean } | null;
  /** Any vehicle by id: where it is and whether it's fit to drive (not wrecked), or null if gone. */
  vehicle: (id: string) => { x: number; z: number; fit: boolean } | null;
}

export interface KaiShot<T> {
  target: T;
  hit: boolean;
  from: Place;
}

export class KaiRide {
  /** He's with you on the mission. */
  with = false;
  /** The vehicle he sits in, or null (between vehicles, his wrecked). */
  aboard: string | null = null;
  private cooldown = 0;

  /** Back at his place. */
  reset() {
    this.with = false;
    this.aboard = null;
    this.cooldown = 0;
  }

  step<T extends Place>(dt: number, v: KaiView, foes: readonly T[], random: () => number): { joined?: boolean; shot?: KaiShot<T> } {
    if (!v.on) {
      this.reset();
      return {};
    }
    const out: { joined?: boolean; shot?: KaiShot<T> } = {};
    const d = v.driving;
    if (!this.with) {
      if (v.hero || v.taken || !d || d.seats < 1 || !d.fit || Math.hypot(d.x - v.post.x, d.z - v.post.z) > kaiRules.board) return out;
      this.with = true;
      this.aboard = d.id;
      out.joined = true;
    }
    // His own vehicle gone or wrecked: he gets out, and into the next you drive.
    const mine = this.aboard !== null ? v.vehicle(this.aboard) : null;
    if (this.aboard !== null && d?.id !== this.aboard && (!mine || !mine.fit)) this.aboard = null;
    if (d && d.id !== this.aboard && d.seats >= 1 && d.fit) {
      const at = this.aboard !== null ? v.vehicle(this.aboard) : null;
      // He comes over from one parked near, or climbs into the first after his was wrecked.
      if (!at || Math.hypot(at.x - d.x, at.z - d.z) <= kaiRules.board) this.aboard = d.id;
    }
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
