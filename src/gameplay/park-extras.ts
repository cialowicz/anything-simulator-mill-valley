// Mesozoic Mountain beyond the story (specs/45-mesozoic-mountain.md#extras): a field guide of
// the dinosaurs you've seen and photographed, amber to collect and ranger jobs. Each
// player's own, saved in the browser.
import type { Point } from '../world/map';
import { storySpots, type MesozoicPark } from '../world/mesozoic';
import { dinoSpecies, type DinoSpecies } from '../world/models/dinosaurs';
import type { Dino } from './dinosaurs';
import { saveKeys } from './saves';

export const guide: Record<DinoSpecies, { name: string; fact: string }> = {
  brachio: { name: 'Brachiosaurus', fact: 'Longer front legs and a high neck let it browse treetops 12 m up.' },
  parasaur: { name: 'Parasaurolophus', fact: 'Its hollow crest worked like a trumpet for calling the herd.' },
  trike: { name: 'Triceratops', fact: 'Three horns and a bony frill; its skull alone was over 2 m long.' },
  stego: { name: 'Stegosaurus', fact: 'Plates on its back, and a tail of four spikes against attackers.' },
  rex: { name: 'Tyrannosaurus rex', fact: 'One of the strongest bites of any land animal ever.' },
  raptor: { name: 'Raptor', fact: 'Quick hunters with a hooked claw on each foot. Real ones were feathered.' },
  ptero: { name: 'Pteranodon', fact: 'A flying reptile, not a dinosaur, with wings wider than a car is long.' },
  compy: { name: 'Compsognathus', fact: 'About the size of a chicken: one of the smallest dinosaurs.' },
  mosa: { name: 'Mosasaurus', fact: 'A giant sea reptile, a cousin of lizards and snakes.' },
};

export const extraRules = {
  key: saveKeys.park.key,
  /** Seen within this; photographed within this and this far off your view (cos of 25°), m. */
  see: 40,
  photo: 60,
  facing: Math.cos((25 * Math.PI) / 180),
  /** Brachiosaurs to feed for the job. */
  feed: 3,
  /** Amber within this is picked up; the visitor is offered within this, m. */
  pickUp: 1.8,
  talk: 3,
  /** The visitor follows at this speed (m/s), this far behind, waits if left this far, and is home this near the landing. */
  walk: 6,
  behind: 2,
  lost: 60,
  home: 12,
  /** A vehicle stopped (under `still` m/s) within `board` m picks the visitor up; on the tour, within `notice` m they're the objective. */
  board: 10,
  still: 1.5,
  notice: 80,
};

export interface ExtraSpots {
  amber: Point[];
  visitor: Point;
  landing: Point;
}

/** Where the amber lies and the visitor waits, beside the park's huts and sights. */
export function extraSpots(park: MesozoicPark): ExtraSpots {
  const beside = (i: number, dx: number, dz: number) => ({ x: park.huts[i].x + dx, z: park.huts[i].z + dz });
  return {
    amber: [beside(0, 4, -3), beside(1, -4, 3), beside(2, 3.5, 3), beside(3, -3.5, -3), beside(4, 3, -4), beside(5, -4, 2), beside(6, 4, 3), { x: storySpots.radio.x + 4, z: storySpots.radio.z + 2 }],
    visitor: beside(3, 3.5, 3.5),
    landing: { x: 9983, z: 4316 },
  };
}

interface Saved {
  seen: DinoSpecies[];
  photos: DinoSpecies[];
  amber: number[];
  fed: number;
  safe: boolean;
}

export interface ExtraStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const isSpecies = (v: unknown): v is DinoSpecies => (dinoSpecies as readonly unknown[]).includes(v);

export class ParkExtras {
  private saved: Saved = { seen: [], photos: [], amber: [], fed: 0, safe: false };
  /** The stranded visitor: waiting, following you, or safe at the landing; and where they are. */
  visitorState: 'stranded' | 'following' | 'safe' = 'stranded';
  readonly visitor: Point;

  constructor(
    readonly spots: ExtraSpots,
    private readonly storage?: ExtraStorage | null,
  ) {
    this.load();
    this.visitorState = this.saved.safe ? 'safe' : 'stranded';
    this.visitor = { ...(this.saved.safe ? spots.landing : spots.visitor) };
  }

  private load() {
    try {
      const raw = JSON.parse(this.storage?.getItem(extraRules.key) ?? 'null') as Partial<Record<keyof Saved, unknown>> | null;
      if (!raw || typeof raw !== 'object') return;
      const list = <T>(v: unknown, ok: (x: unknown) => x is T) => (Array.isArray(v) ? [...new Set(v.filter(ok))] : []);
      const amber = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < this.spots.amber.length;
      this.saved = {
        seen: list(raw.seen, isSpecies),
        photos: list(raw.photos, isSpecies),
        amber: list(raw.amber, amber),
        fed: typeof raw.fed === 'number' && raw.fed > 0 ? Math.min(Math.floor(raw.fed), 1000) : 0,
        safe: raw.safe === true,
      };
    } catch {
      // Unreadable: start fresh.
    }
  }

  private save() {
    try {
      this.storage?.setItem(extraRules.key, JSON.stringify(this.saved));
    } catch {
      // Storage blocked: this visit only.
    }
  }

  /** Species newly seen from `at`. */
  see(dinos: Dino[], at: Point): DinoSpecies[] {
    const fresh: DinoSpecies[] = [];
    for (const d of dinos)
      if (!this.saved.seen.includes(d.species) && Math.hypot(d.x - at.x, d.z - at.z) < extraRules.see) {
        this.saved.seen.push(d.species);
        fresh.push(d.species);
      }
    if (fresh.length) this.save();
    return fresh;
  }

  /** A photo from `at` looking along `facing` (unit, flat): the species in it, or null. */
  photo(dinos: Dino[], at: Point, facing: Point): DinoSpecies | null {
    let best: Dino | null = null,
      distance = extraRules.photo;
    const l = Math.hypot(facing.x, facing.z) || 1;
    for (const d of dinos) {
      const dx = d.x - at.x,
        dz = d.z - at.z;
      const k = Math.hypot(dx, dz);
      if (k < distance && (dx * facing.x + dz * facing.z) / (l * (k || 1)) > extraRules.facing) {
        best = d;
        distance = k;
      }
    }
    if (!best) return null;
    if (!this.saved.seen.includes(best.species)) this.saved.seen.push(best.species);
    if (!this.saved.photos.includes(best.species)) this.saved.photos.push(best.species);
    this.save();
    return best.species;
  }

  /** Amber within reach of `at` not yet collected: its number, now collected. */
  pickUp(at: Point): number | null {
    const i = this.spots.amber.findIndex((a, i) => !this.saved.amber.includes(i) && Math.hypot(a.x - at.x, a.z - at.z) < extraRules.pickUp);
    if (i < 0) return null;
    this.saved.amber.push(i);
    this.save();
    return i;
  }

  /** The amber still to find. */
  remaining() {
    return this.spots.amber.map((_, i) => i).filter((i) => !this.saved.amber.includes(i));
  }

  fedOne() {
    this.saved.fed++;
    this.save();
  }

  /** What E would do with the visitor from `at`. */
  offer(at: Point): 'visitor' | null {
    return this.visitorState === 'stranded' && Math.hypot(at.x - this.visitor.x, at.z - this.visitor.z) < extraRules.talk ? 'visitor' : null;
  }

  follow() {
    if (this.visitorState === 'stranded') this.visitorState = 'following';
  }

  /** A vehicle on the ground at `at` going `speed` m/s: stopped beside the visitor, they climb in (true). */
  board(at: Point, speed: number) {
    if (this.visitorState !== 'stranded' || Math.abs(speed) >= extraRules.still) return false;
    if (Math.hypot(at.x - this.visitor.x, at.z - this.visitor.z) >= extraRules.board) return false;
    this.follow();
    return true;
  }

  /** The story's objective while the visitor waits: on the tour, near them or once the stop by them is among those `seen`. */
  wanted(stage: string, at: Point, seen: Point[]) {
    if (stage !== 'tour' || this.visitorState !== 'stranded') return null;
    const near = (p: Point) => Math.hypot(p.x - this.visitor.x, p.z - this.visitor.z) < extraRules.notice;
    return near(at) || seen.some(near) ? 'Pick up Jamie and Officer Brooks' : null;
  }

  /** For the story: stranded by Triceratops Flats again, the job's record kept. */
  restage() {
    if (this.visitorState === 'following') return;
    this.visitorState = 'stranded';
    Object.assign(this.visitor, this.spots.visitor);
  }

  /** In the shared town, another player has them: no longer following you. */
  handOff() {
    if (this.visitorState === 'following') this.visitorState = 'stranded';
  }

  /** Brought to the landing by another player in the shared town: the job counts for you too. */
  broughtHome() {
    this.saved.safe = true;
    this.save();
    this.visitorState = 'safe';
    Object.assign(this.visitor, this.spots.landing);
  }

  /** After the story: home again if they've ever been brought home. */
  unstage() {
    if (!this.saved.safe) return;
    this.visitorState = 'safe';
    Object.assign(this.visitor, this.spots.landing);
  }

  /** Following and with you at `at`, not left waiting far behind: aboard, when you're in a vehicle. */
  withYou(at: Point) {
    return this.visitorState === 'following' && Math.hypot(at.x - this.visitor.x, at.z - this.visitor.z) <= extraRules.lost;
  }

  /**
   * The visitor keeps up with you at `at`, riding with you in a vehicle; left far behind on
   * foot, they wait. True the moment they're home. `staying`, they stay with you there.
   */
  step(dt: number, at: Point, riding = false, staying = false) {
    if (this.visitorState !== 'following') return false;
    const v = this.visitor;
    const dx = at.x - v.x,
      dz = at.z - v.z;
    const d = Math.hypot(dx, dz);
    // Aboard only if they got in: a vehicle taken far from where they wait doesn't carry them.
    if (riding) {
      if (d <= extraRules.lost) Object.assign(v, { x: at.x, z: at.z });
    } else if (d > extraRules.behind && d <= extraRules.lost) {
      const step = Math.min(d - extraRules.behind, extraRules.walk * dt);
      v.x += (dx / d) * step;
      v.z += (dz / d) * step;
    }
    if (Math.hypot(v.x - this.spots.landing.x, v.z - this.spots.landing.z) > extraRules.home) return false;
    const first = !this.saved.safe;
    this.saved.safe = true;
    this.save();
    if (staying) return first;
    this.visitorState = 'safe';
    return true;
  }

  /** For the journal: the field guide and the ranger jobs. */
  lines() {
    const s = this.saved;
    const done = (yes: boolean, text: string) => (yes ? '✓ ' : '· ') + text;
    return {
      guide: dinoSpecies.map((k) => (s.seen.includes(k) ? `${guide[k].name}${s.photos.includes(k) ? ' 📷' : ''} — ${guide[k].fact}` : '??? — not yet seen')),
      jobs: [
        done(s.fed >= extraRules.feed, `Feed brachiosaurs: ${Math.min(s.fed, extraRules.feed)} / ${extraRules.feed}`),
        done(s.safe, 'Bring Jamie the hiker and Officer Brooks to the landing'),
        done(s.amber.length >= this.spots.amber.length, `Collect amber: ${s.amber.length} / ${this.spots.amber.length}`),
        done(s.photos.length >= dinoSpecies.length, `Photo safari (P): ${s.photos.length} / ${dinoSpecies.length} kinds`),
      ],
    };
  }
}
