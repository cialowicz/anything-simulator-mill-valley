// The story's long drives (specs/22-story.md#on-the-road): ambushes waiting by the road on
// the way to the school and to Ranger Kai, and the story's people on the radio. The ambushes
// are the story world's (the server's, in co-op); the radio is each device's own.
import type { Place, StepId } from './story';

export type DriveStep = 'defend' | 'source' | 'nest' | 'home';
export type AmbushKind = 'crossing' | 'pack' | 'bigOne';

/** An ambush on a drive: on the road, which way the drive goes there, and where its lurkers wait. */
export interface Ambush extends Place {
  kind: AmbushKind;
  dx: number;
  dz: number;
  lurk: Place;
}

/** A drive between two of the story's places, and the ambushes along its route. */
export interface Drive {
  step: DriveStep;
  from: Place;
  to: Place;
  ambushes: Ambush[];
}

export const driveRules = {
  /** An ambush's monsters turn up within this of it, m, and go with nobody within `gone`. */
  appear: 250,
  gone: 600,
  /** Those in the trees charge when anyone comes within this of the spot on the road, m. */
  spring: 50,
  /** The Pack springs from farther off, m, and runs out onto the road first, strung along it this far apart, m. */
  pack: { spring: 110, gap: 4 },
  /** The Big One turns up from farther off, m, and is called again this close to it, m: room to stop. */
  bigOne: { appear: 350, brake: 130 },
  /** An ambush stays this far outside every safe area, m, and this far from the drive's other ambushes. */
  margin: 60,
  apart: 300,
  /** How far into the trees the lurkers wait, m. */
  lurk: 25,
  /** Seconds between radio calls. */
  gap: 8,
  /** Farther than this in one step is a jump (fast travel), m: no calls for what it skips. */
  jump: 50,
  /** Calls still waiting are dropped this close to where you're going, m. */
  arrived: 150,
};

/** Each drive's ambushes (at a share of the route) and radio calls (at a share of the way). */
export const drivePlans: Record<DriveStep, { ambushes: { at: number; kind: AmbushKind }[]; radio: { at: number; text: string }[] }> = {
  defend: {
    ambushes: [{ at: 0.5, kind: 'crossing' }],
    radio: [
      { at: 0.15, text: '📻 Coach Sam: Coach Sam here! The kids are inside, but I can hear growling up in the hills.' },
      { at: 0.75, text: '📻 Coach Sam: Almost here? Come find me out front, and bring that new weapon!' },
    ],
  },
  source: {
    ambushes: [
      { at: 1 / 3, kind: 'pack' },
      { at: 2 / 3, kind: 'bigOne' },
    ],
    radio: [
      { at: 0.12, text: '📻 Coach Sam: The kids want you to know something. The night of the big storm, they saw a green glow up on Mt. Tam!' },
      { at: 0.5, text: '📻 Ranger Kai: Ranger Kai here. I’ve been tracking them. Meet me at the bottom of the Old Railroad Grade.' },
      { at: 0.85, text: '📻 Dee: How’s that weapon holding up? Bring it back in one piece!' },
    ],
  },
  // Up the grade, Pilot Frank spots from the air (specs/22-story.md#the-mystery).
  nest: {
    ambushes: [],
    radio: [
      { at: 0.1, text: '📻 Pilot Frank: Frank here, flying over the mountain! I’ll keep an eye on you from up here.' },
      { at: 0.5, text: '📻 Pilot Frank: I can see the nest! Something huge and purple, right where the old redwood fell.' },
      { at: 0.8, text: '📻 Pilot Frank: Those glowing bumps on its shell look like armor. Pop them first!' },
    ],
  },
  home: {
    ambushes: [],
    radio: [
      { at: 0.15, text: '📻 Ranger Kai: They’re running back into the hills! You did it!' },
      { at: 0.5, text: '📻 Dr. Patel: The slime readings are dropping all over town. I think it’s really over!' },
      { at: 0.8, text: '📻 Mayor Rosa: Come to Lytton Square! Everyone wants to thank you.' },
    ],
  },
};

/** What someone on the radio says as you come up on each kind of ambush, and once it's won. */
export const ambushLines: Record<AmbushKind, { name: string; call: string; near?: string; won: string }> = {
  crossing: {
    name: 'The Crossing',
    call: '📻 Coach Sam: Zombies on the road ahead! Try out that new weapon!',
    won: '📻 Coach Sam: Ha! That’s how it’s done. Now get over here!',
  },
  pack: {
    name: 'The Pack',
    call: '📻 Ranger Kai: Runners hide in the trees along that road. Keep your eyes open!',
    won: '📻 Ranger Kai: Not bad! You’ll do fine up the grade.',
  },
  bigOne: {
    name: 'The Big One',
    call: '📻 Dr. Patel: Slow down! There’s a brute standing in the road ahead! Stop and shoot it!',
    near: '📻 Dr. Patel: Brute in the road! BRAKE!',
    won: '📻 Dr. Patel: You got it! And I got a reading. Fascinating!',
  },
};

/**
 * The point `share` of the way along `route`, facing on, or the nearest along it (10 m apart)
 * that passes `ok`; null if none does.
 */
export function alongRoute(route: Place[], share: number, ok: (p: Place) => boolean): (Place & { dx: number; dz: number }) | null {
  if (route.length < 2) return null;
  const legs: { a: Place; b: Place; from: number; length: number }[] = [];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length > 0) legs.push({ a, b, from: total, length });
    total += length;
  }
  if (!legs.length) return null;
  const at = (s: number) => {
    const leg = legs.find((l) => s <= l.from + l.length) ?? legs[legs.length - 1];
    const t = Math.min(1, Math.max(0, (s - leg.from) / leg.length));
    return { x: leg.a.x + (leg.b.x - leg.a.x) * t, z: leg.a.z + (leg.b.z - leg.a.z) * t, dx: (leg.b.x - leg.a.x) / leg.length, dz: (leg.b.z - leg.a.z) / leg.length };
  };
  const target = total * share;
  for (let off = 0; off <= total; off += 10)
    for (const s of off ? [target - off, target + off] : [target]) {
      if (s < 0 || s > total) continue;
      const p = at(s);
      if (ok(p)) return p;
    }
  return null;
}

/** The radio calls on a drive, one device's own: once each a mission (specs/22-story.md#on-the-road). */
export class Radio {
  private step: StepId | null = null;
  private last: number | null = null;
  private heard = new Set<number>();
  private waiting: number[] = [];
  private quiet = Infinity;

  /** `dt` on, for you at `me` on `step`'s `drive`: a call to show, if one's due and nothing else is showing. */
  update(dt: number, step: StepId, me: Place, drive: Drive | undefined, busy: boolean): string | null {
    this.quiet += dt;
    if (step !== this.step) {
      this.step = step;
      this.last = null;
      this.heard.clear();
      this.waiting = [];
    }
    if (!drive) return null;
    const lines = drivePlans[drive.step].radio;
    const leg = Math.hypot(drive.to.x - drive.from.x, drive.to.z - drive.from.z);
    const d = Math.hypot(me.x - drive.to.x, me.z - drive.to.z);
    if (this.last !== null && Math.abs(this.last - d) <= driveRules.jump)
      lines.forEach((l, i) => {
        const mark = (1 - l.at) * leg;
        if (!this.heard.has(i) && this.last! > mark && d <= mark) {
          this.heard.add(i);
          this.waiting.push(i);
        }
      });
    else if (this.last !== null)
      // Jumped: whatever it skipped is never heard.
      lines.forEach((l, i) => {
        const mark = (1 - l.at) * leg;
        if (this.last! > mark && d <= mark) this.heard.add(i);
      });
    this.last = d;
    if (d < driveRules.arrived) this.waiting = [];
    if (busy || this.quiet < driveRules.gap || !this.waiting.length) return null;
    this.quiet = 0;
    return lines[this.waiting.shift()!].text;
  }
}
