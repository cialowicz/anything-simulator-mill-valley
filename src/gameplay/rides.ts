// Someone from the story riding along with you: they get into a vehicle with a free seat that
// comes close to where they stand, stay in it while you're out, and move into the next one you
// take near theirs. Their mission won, they see you home: they stay aboard until you get out
// (specs/22-story.md#ranger-kai-rides-along). Ranger Kai up the grade (src/gameplay/kai.ts) and Pilot Frank on Glow Watch
// (src/gameplay/glow-watch.ts) ride this way.
import type { CharacterId, Place, StepId } from './story';

export const rideRules = {
  /** Their mission won with you on foot, they wait in the vehicle for you to come back until you're this far from it, m. */
  leave: 60,
};

/** What someone riding along says once their mission is won, by the mission it leads to. */
export const sendoffs: Partial<Record<CharacterId, Partial<Record<StepId, string>>>> = {
  ranger: {
    home: 'Kai: You did it! Come on, let’s go tell Mayor Rosa.',
    boat: 'Kai: That’s the last of the eggs! Hop in, I’ll ride back with you.',
    dive: 'Kai: What a run! Let’s get her back to the dock.',
    homecoming: 'Kai: We beat her! Come on, take us in.',
  },
  pilot: { pools: 'Frank: That’s all three! Nice flying. I’ll sit right here till you set her down.' },
  mechanic: { mother: 'Dee: You got them all! Climb in, I’ve got the boat.' },
};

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
  /** Their mission's won and they're staying with you a while, and whether you've been in the vehicle with them since. */
  private staying = false;
  private rode = false;

  constructor(private readonly reach: number) {}

  /** Back at their place. */
  reset() {
    this.with = false;
    this.aboard = null;
    this.staying = this.rode = false;
  }

  /** Their mission's won: they stay in the vehicle till you get out, or go off without it. */
  private stay(v: RideView): { stayed?: boolean } {
    const first = !this.staying;
    this.staying = true;
    const d = v.driving;
    const at = this.aboard !== null ? v.vehicle(this.aboard) : null;
    let stays: boolean;
    if (d) stays = this.rode = d.id === this.aboard && d.fit;
    else stays = !this.rode && !!at?.fit && Math.hypot(at.x - v.you.x, at.z - v.you.z) <= rideRules.leave;
    if (!stays) this.reset();
    return first && stays ? { stayed: true } : {};
  }

  /** Gets in, or moves to your next vehicle; whether they've just joined you, or are staying on now it's over. */
  board(v: RideView): { joined?: boolean; stayed?: boolean } {
    if (!v.on) return this.with ? this.stay(v) : {};
    // Their next mission starts from where they wait for it.
    if (this.staying) this.reset();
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
