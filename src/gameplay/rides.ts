// Someone from the story riding along with you: they get into a vehicle with a free seat that
// comes close to where they stand, stay in it while you're out, and move into the next one you
// take near theirs. Ranger Kai up the grade (src/gameplay/kai.ts) and Pilot Frank on Glow Watch
// (src/gameplay/glow-watch.ts) ride this way.
import type { Place } from './story';

/** What a rider needs to know each step. */
export interface RideView {
  /** Their mission is on, and they'll come. */
  on: boolean;
  /** Another player (in co-op) has them. */
  taken: boolean;
  /** Where they stand, waiting. */
  post: Place;
  /** You, on foot or in your vehicle. */
  you: Place;
  /** The vehicle you're driving that they'd get into, and its free seats, or null. */
  driving: { id: string; x: number; z: number; seats: number; fit: boolean } | null;
  /** Any vehicle by id: where it is and whether it's fit to drive (not wrecked), or null if gone. */
  vehicle: (id: string) => { x: number; z: number; fit: boolean } | null;
}

export class Ride {
  /** With you on the mission. */
  with = false;
  /** The vehicle they sit in, or null (between vehicles, theirs wrecked). */
  aboard: string | null = null;

  constructor(private readonly reach: number) {}

  /** Back at their place. */
  reset() {
    this.with = false;
    this.aboard = null;
  }

  /** Gets in, or moves to your next vehicle; whether they've just joined you. */
  board(v: RideView): { joined?: boolean } {
    if (!v.on) {
      this.reset();
      return {};
    }
    const d = v.driving;
    if (!this.with) {
      if (v.taken || !d || d.seats < 1 || !d.fit || Math.hypot(d.x - v.post.x, d.z - v.post.z) > this.reach) return {};
      this.with = true;
      this.aboard = d.id;
      return { joined: true };
    }
    // Their own vehicle gone or wrecked: they get out, and into the next you drive.
    const mine = this.aboard !== null ? v.vehicle(this.aboard) : null;
    if (this.aboard !== null && d?.id !== this.aboard && (!mine || !mine.fit)) this.aboard = null;
    if (d && d.id !== this.aboard && d.seats >= 1 && d.fit) {
      const at = this.aboard !== null ? v.vehicle(this.aboard) : null;
      // They come over from one parked near, or climb into the first after theirs was wrecked.
      if (!at || Math.hypot(at.x - d.x, at.z - d.z) <= this.reach) this.aboard = d.id;
    }
    return {};
  }
}
