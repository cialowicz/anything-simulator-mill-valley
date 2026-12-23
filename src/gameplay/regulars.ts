// The taxi's and pizzas' regulars (specs/42-jobs.md#regulars): customers with a name, a look, a
// story in three parts and an odd request, and what the stars they help you earn get you
// (specs/42-jobs.md#what-stars-earn).
import type { PersonLook } from '../world/models/types';

export type RegularJob = 'taxi' | 'pizza';
/** What a regular asks for: see the spec's table. */
export type Ask = 'gentle' | 'follow' | 'via' | 'hurry' | 'horn' | 'quiet';

export interface RegularRide {
  /** Said getting in, or on the phone with a pizza order. `{place}` is where they're going, `{stop}` the stop on the way. */
  hello: string;
  /** On the way, in the car; for a stop on the way, back from it. */
  way?: string;
  /** As they go. */
  bye: string;
}

export interface Regular {
  id: string;
  name: string;
  job: RegularJob;
  ask: Ask;
  /** Their dot in the list of who's aboard. */
  color: string;
  look: PersonLook;
  /** What mustn't spill or tip. */
  cargo?: string;
  /** Their story, a ride at a time, and what they say every time after it. */
  story: readonly RegularRide[];
  usual: RegularRide;
}

export const regularRules = {
  /** The runs of a shift that are a regular's, counted from 0. */
  turns: [1, 2, 4] as readonly number[],
  /** Stars on top for doing what they asked. */
  tip: 2,
  /** Measured: a full stop peaks at 8–10 m/s², and a careful drive across town spills 3–10%, an ordinary one 30–60%. Harder than `most` m/s² spills `rate` of the whole a second for each m/s² over, smoothed over `smooth` s. `keep` of it left earns the tip. */
  gentle: { most: 8, rate: 0.02, smooth: 0.25, keep: 0.6, time: 1.5 },
  hurry: { time: 0.75 },
  /** The share of the clock left that earns the tip for a stop on the way or a hurry. */
  spare: 0.25,
  horn: { times: 2 },
  quiet: { near: 60, speed: 7 },
  /** Seconds into a ride they say something, and how long someone stands where you left them. */
  chat: 9,
  wave: 8,
};

const regular = (r: Regular) => r;

export const regulars: Record<RegularJob, readonly Regular[]> = {
  taxi: [
    regular({
      id: 'abernathy', name: 'Mrs. Abernathy', job: 'taxi', ask: 'gentle', color: '#f2a7c3', cargo: 'cake',
      look: { skin: 0xe8bd98, hair: 0xe6e3de, shirt: 0xf0a8c0, pants: 0x6a5a7a, shoes: 0x4a3a3a, height: 1.6, build: 0.6, hairStyle: 'curly', glasses: 'round', bottom: 'skirt', senior: true },
      story: [
        { hello: "To {place}, dear. It's my sister's birthday cake: three layers! Please don't spill it.", way: 'She thinks I forgot. I have never forgotten a cake in my life.', bye: 'She cried! Happy tears. Mostly.' },
        { hello: "The bake-off's at {place}. Five layers, and a frosting lighthouse. Gently, now!", way: "The lighthouse lights up. Don't ask me how. I don't know either.", bye: "The judges are speechless. That's either very good or very bad." },
        { hello: 'I WON! And now the whole town wants cake, at {place}. Seven layers, dear. Seven.', way: 'I named the top layer after you. It leans a little.', bye: 'Not a crumb out of place on the ones that count. You always get the first slice!' },
      ],
      usual: { hello: "To {place}, dear, and mind the bumps. It's cupcakes today.", way: "Forty-eight of them. I've counted twice.", bye: "There's one in the door pocket for you, dear." },
    }),
    regular({
      id: 'dex', name: 'Dex', job: 'taxi', ask: 'follow', color: '#c9a66b',
      look: { skin: 0xb9805a, hair: 0x241a14, shirt: 0xf0ece2, pants: 0x4a4034, shoes: 0x2a2018, height: 1.78, build: 0.35, hairStyle: 'cap', cap: 0x7a6444, top: 'jacket', jacket: 0xb09468, glasses: 'sunglasses' },
      story: [
        { hello: "Follow that car! I've waited my whole life to say that. Somebody's moving this town's garden gnomes at night.", way: 'Hang back a little. A detective is never too close.', bye: 'They left a gnome on a doorstep! In a little hat! This goes deeper than I thought.' },
        { hello: 'Follow that car! The gnomes are gathering. There were forty outside the library this morning.', way: "I keep a notebook. It says 'gnomes' on every page.", bye: "A trunk full of tiny wheelbarrows. We're close, driver. We're very close." },
        { hello: "This is it. Follow that car, and we'll know who the Gnome Mover is!", way: 'Whoever it is, they have wonderful taste in hats.', bye: "It's my GRANDMA! She leaves one for anybody who's feeling low. This one's mine. It has a magnifying glass." },
      ],
      usual: { hello: "Follow that car! No, there's no case. I just like it.", way: 'Grandma says hello, by the way.', bye: 'Case closed! There was no case.' },
    }),
    regular({
      id: 'quill', name: 'Professor Quill', job: 'taxi', ask: 'via', color: '#9fc27a',
      look: { skin: 0xf0c8a4, hair: 0xc8c4bc, shirt: 0xe8e2d0, pants: 0x5a4a3a, shoes: 0x3a2a1a, height: 1.74, build: 0.4, hairStyle: 'long', glasses: 'square', top: 'jacket', jacket: 0x4f6b46, bag: 'backpack', senior: true },
      story: [
        { hello: "To {place}, please. Oh! My lecture notes. We'll have to stop at {stop} first.", way: 'Got them! They were in my other hat.', bye: "It's a lecture on how to remember things. I nearly forgot it." },
        { hello: "Tea at {place}, and I've come out in my slippers. My shoes are at {stop}. Could we?", way: 'One brown, one black. Perfect.', bye: 'Was it today, the tea? Well, now it is.' },
        { hello: "They're giving me a prize at {place}! Only I've forgotten what for. The letter's at {stop}.", way: "It says, 'For never missing a lecture in forty years.' Well, I never!", bye: "I'd have missed it without you. Now, where did I put my speech?" },
      ],
      usual: { hello: "To {place}. But I've left something at {stop}. I'll know it when I see it.", way: 'It was my umbrella. Or somebody\'s.', bye: 'Splendid. What was your name again?' },
    }),
    regular({
      id: 'zip', name: 'Zip', job: 'taxi', ask: 'hurry', color: '#7ad0ff',
      look: { skin: 0x8a5a3c, hair: 0x2fb0c8, shirt: 0x1f1f26, pants: 0x3a4a78, shoes: 0xe8402c, height: 1.7, build: 0.3, hairStyle: 'mohawk', top: 'tank', bag: 'backpack' },
      story: [
        { hello: "{place}, quick! Band practice started ten minutes ago and I'm the drummer!", way: 'They play it too slow without me. They play it too fast with me.', bye: 'I can hear them. They need me. Oh, they really need me.' },
        { hello: "It's the audition! {place}! It's in, um, now!", way: "I'll warm up on your dashboard. Tap tap tap tap TAP.", bye: "Wish me luck! Actually, wish them luck. I'm loud." },
        { hello: "The big show's at {place}, and the drummer isn't there. I'm the drummer!", way: "If you hear a drum solo on the radio, that's them stalling.", bye: "They're chanting my name! No, wait. They're chanting 'taxi'. That's YOU!" },
      ],
      usual: { hello: "{place}! I'm late! I was nearly on time once. I didn't like it.", way: "Our new song's about you. It's called 'Yellow Light'. You stop for those, right?", bye: 'Early! What do people DO when they get there early?' },
    }),
  ],
  pizza: [
    regular({
      id: 'treehouse', name: 'The Treehouse Club', job: 'pizza', ask: 'horn', color: '#8fd06a',
      look: { skin: 0xd9a77e, hair: 0x7a3f1c, shirt: 0x3f9a58, pants: 0x4a5a8a, shoes: 0xe0a02c, height: 1.32, build: 0.4, hairStyle: 'cap', cap: 0xd8432e, bottom: 'shorts', bag: 'backpack' },
      story: [
        { hello: "This is the Treehouse Club. It's secret! The password is two honks. Tell nobody.", bye: 'You may pass! Well, the pizza may.' },
        { hello: "There's a RIVAL club now, in a bigger tree. They don't have pizza, though. Two honks!", bye: "They can smell it from here. Look at them looking." },
        { hello: "We made peace! It's one big club, and we need one big pizza. Password's still two honks.", bye: "You're an honorary member. Here's your badge. It's a leaf." },
      ],
      usual: { hello: 'Treehouse Club here. The usual! Two honks, honorary member.', bye: 'You may pass! Mind the ladder, it wobbles.' },
    }),
    regular({
      id: 'pell', name: 'Mr. Pell', job: 'pizza', ask: 'quiet', color: '#b8a8e8',
      look: { skin: 0xf0c8a4, hair: 0x4a3424, shirt: 0x9ab4d8, pants: 0x8a90a8, shoes: 0xc8b8a0, height: 1.8, build: 0.45, hairStyle: 'short', beard: 'stubble', top: 'long' },
      story: [
        { hello: "Shh! The baby's finally asleep. Roll up slowly, and please, please don't honk.", bye: "I've been up since two. Is this pizza or is it a dream? Either's fine." },
        { hello: "Shh! First tooth. We've had a night of it. Slowly up the street, please.", bye: 'One tooth, and it bit the remote. Thank you for being so quiet.' },
        { hello: "Shh! Asleep again. But save the crust: somebody's ready for their very first bite.", bye: "Did you hear that? First word! It was 'pizza'. I'm so proud." },
      ],
      usual: { hello: "Shh! It's nap time. You know what to do.", bye: 'Not a peep! You should do this for a living. Oh. You do.' },
    }),
    regular({
      id: 'rita', name: 'Coach Rita', job: 'pizza', ask: 'gentle', color: '#ffb15c', cargo: 'pizzas',
      look: { skin: 0x9a6844, hair: 0x1f1612, shirt: 0xf07a28, pants: 0x24304a, shoes: 0xf0f0f0, height: 1.72, build: 0.55, hairStyle: 'ponytail', top: 'hoodie' },
      story: [
        { hello: "Ten pizzas for the Otters, in one tower! We lost every game this season. Don't tip it, it's all we've got.", bye: 'Look at their faces! They think we won.' },
        { hello: "WE WON ONE! Ten pizzas! Steady with the tower, I'm shaking enough for both of us.", bye: 'The other team forgot to come. It still counts!' },
        { hello: "It's the CUP, and we're in it! Ten pizzas, one tower. Easy on the bends!", bye: 'Champions! They want to put you on the team photo. Hold a slice and smile.' },
      ],
      usual: { hello: 'Ten for the Otters, one tower. You know the drill: easy on the bends!', bye: "That's my best delivery driver! Hydrate!" },
    }),
  ],
};

/** Parts of a job's stories in all. */
export const storyRides = (job: RegularJob) => regulars[job].reduce((sum, r) => sum + r.story.length, 0);

/** Whose turn it is after `had` rides with a job's regulars, what they say, and whether it's part of their story. */
export function regularAt(job: RegularJob, had: number): { who: Regular; ride: RegularRide; story: boolean } {
  const list = regulars[job];
  const who = list[had % list.length];
  const part = who.story[Math.floor(had / list.length)];
  return { who, ride: part ?? who.usual, story: !!part };
}

/** A fare who's just passing: a look, and something said on the way. */
export const passersBy: readonly PersonLook[] = [
  { skin: 0xe0b089, hair: 0x6b3f22, shirt: 0x7a4fa0, pants: 0x2f3e55, shoes: 0x3a2a1a, height: 1.7, build: 0.45, hairStyle: 'short', bag: 'backpack' },
  { skin: 0x7a4a30, hair: 0x1a1210, shirt: 0xe8c040, pants: 0x3a3f48, shoes: 0xf0f0f0, height: 1.66, build: 0.4, hairStyle: 'curly', glasses: 'round' },
  { skin: 0xf0c8a4, hair: 0xc8843c, shirt: 0x2f8f8a, pants: 0x6a5a48, shoes: 0x4a3020, height: 1.76, build: 0.6, hairStyle: 'cap', cap: 0x2c5fb8, beard: 'full' },
  { skin: 0xc89068, hair: 0x2a1a14, shirt: 0xf4f0e8, pants: 0xa03c4c, shoes: 0x2a2a2e, height: 1.64, build: 0.35, hairStyle: 'ponytail', top: 'jacket', jacket: 0x44608a },
  { skin: 0xe8bd98, hair: 0xd8d4cc, shirt: 0x8aa070, pants: 0x5a5a62, shoes: 0x3a2a1a, height: 1.68, build: 0.5, hairStyle: 'sunhat', cap: 0xe8d8a8, senior: true },
];

export const smallTalk: readonly string[] = [
  "I walked here. I'm not doing that again.",
  'Is that smell me or the sandwich?',
  'I saw a dinosaur once. On that island. Nobody believes me.',
  'My sister drives faster than this. My sister is a bus driver.',
  "Lovely trees. They've really kept at it.",
  "Don't mind me, I'm practicing my whistling.",
  'I only came out for milk. That was Tuesday.',
  'You drive like somebody with somewhere to be. I like that.',
];

/** Fills in where they're going and stopping. */
export const spoken = (text: string, place: string, stop = '') => text.replaceAll('{place}', place).replaceAll('{stop}', stop);
export const quoted = (name: string, text: string) => `${name}: “${text}”`;

/** What a guest needs to know about you. */
export interface GuestHost {
  mode: string;
  active: { x: number; z: number; yaw: number; speed: number };
  /** How often you've sounded your horn or bell. */
  honks?: number;
}

/** A regular on this run: how well you're doing what they asked. */
export class Guest {
  readonly who: Regular;
  readonly ride: RegularRide;
  /** What they want; null for an ordinary ride after all. */
  ask: Ask | null;
  /** Part of their story, so it moves on after. */
  story: boolean;
  /** What's left of the cake, 1–0. */
  kept = 1;
  /** The baby's awake. */
  woke = false;
  /** Honks since you stopped at the curb; null till then. */
  heard: number | null = null;
  /** The car to follow has parked. */
  parked = false;
  /** The share of the way you kept your distance behind it. */
  share = 0;
  private horn: number | null = null;
  private push = 0;
  private last: { mode: string; vx: number; vz: number } | null = null;

  constructor(readonly job: RegularJob, had: number) {
    const { who, ride, story } = regularAt(job, had);
    this.who = who;
    this.ride = ride;
    this.story = story;
    this.ask = who.ask;
  }

  /** An ordinary ride after all: their story keeps for next time. */
  settle() {
    this.ask = null;
    this.story = false;
  }

  /** The limit for this run, from the usual one, s. */
  limit(usual: number) {
    const f = this.ask === 'gentle' ? regularRules.gentle.time : this.ask === 'hurry' ? regularRules.hurry.time : 1;
    return Math.ceil((usual * f) / 5) * 5;
  }

  /** Steps the ride, its goal at `to`; what's just gone wrong, if anything has. */
  step(dt: number, host: GuestHost, to: { x: number; z: number }): 'spilled' | 'woke' | null {
    const honks = host.honks ?? 0;
    const honked = this.horn !== null && honks > this.horn;
    if (this.heard !== null && honked) this.heard += honks - this.horn!;
    this.horn = honks;
    if (this.ask === 'gentle') return this.shake(dt, host);
    if (this.ask === 'quiet' && !this.woke) {
      const { near, speed } = regularRules.quiet;
      const a = host.active;
      if (Math.hypot(a.x - to.x, a.z - to.z) <= near && (honked || (host.mode !== 'foot' && Math.abs(a.speed) > speed))) {
        this.woke = true;
        return 'woke';
      }
    }
    return null;
  }

  private shake(dt: number, { mode, active }: GuestHost) {
    const G = regularRules.gentle;
    const v = { mode, vx: -Math.sin(active.yaw) * active.speed, vz: -Math.cos(active.yaw) * active.speed };
    const last = this.last;
    this.last = v;
    // Walking it, or just in or out of a vehicle: nothing to spill.
    if (mode === 'foot' || last?.mode !== mode || dt <= 0) {
      this.push = 0;
      return null;
    }
    const a = Math.hypot(v.vx - last.vx, v.vz - last.vz) / dt;
    this.push += (a - this.push) * Math.min(1, dt / G.smooth);
    const before = this.kept;
    this.kept = Math.max(0, before - Math.max(0, this.push - G.most) * G.rate * dt);
    return before >= G.keep && this.kept < G.keep ? 'spilled' : null;
  }

  /** Whether they've what they need to take it at the curb: the password, if there is one. */
  passes(onFoot: boolean) {
    if (this.ask !== 'horn' || onFoot) return true;
    this.heard ??= 0;
    return this.heard >= regularRules.horn.times;
  }

  /** The tip, with `spare` of the clock left. */
  tip(spare: number) {
    const well =
      this.ask === 'gentle' ? this.kept >= regularRules.gentle.keep
      : this.ask === 'follow' ? this.share >= tailRules.good
      : this.ask === 'quiet' ? !this.woke
      : this.ask === 'horn' ? true
      : this.ask !== null && spare >= regularRules.spare;
    return well ? regularRules.tip : 0;
  }

  /** What the HUD says of how it's going, or ''. */
  get status() {
    if (this.ask === 'gentle') return `${this.who.cargo} ${Math.ceil(this.kept * 100 - 1e-6)}%`;
    if (this.ask === 'quiet') return this.woke ? 'the baby’s awake!' : 'slow and quiet';
    if (this.ask === 'horn') return this.heard === null ? 'the password’s two honks' : 'sound the horn twice';
    return this.ask === 'hurry' ? 'hurry!' : '';
  }
}

/** The car to follow (specs/42-jobs.md#regulars). */
export const tailRules = {
  /** How far off it pulls out, and the length of its road, m. */
  near: 60,
  far: 160,
  end: [500, 1500] as const,
  road: [900, 1600] as const,
  /** It drives at up to `top` m/s, `ease` with you `clear` m back, and waits beyond `wait` m. */
  top: 17,
  ease: 7,
  close: 70,
  clear: 120,
  wait: 170,
  /** Keeping your distance, m, and the shares of the way that earn 3 stars and 2. */
  keep: [8, 130] as const,
  good: 0.8,
  fair: 0.5,
  /** Lost: this far off, m, for this long, s. */
  lose: 350,
  loseFor: 10,
  /** Close enough to its parking place, and the longest it drives, s. */
  reach: 14,
  time: 300,
  /** Stop within this of it once it's parked, m. */
  stop: 40,
};

export type RewardId = 'taxi' | 'checker' | 'pizza' | 'scooter';
export interface JobReward {
  id: RewardId;
  job: RegularJob;
  stars: number;
  name: string;
  news: string;
}

/** What stars earn (specs/42-jobs.md#what-stars-earn), a job's in order. */
export const jobRewards: readonly JobReward[] = [
  { id: 'taxi', job: 'taxi', stars: 15, name: 'taxi sign', news: "You've earned a taxi sign! Fit it to your roof at any garage." },
  { id: 'checker', job: 'taxi', stars: 40, name: 'checker cab', news: "You've earned the checker cab! Any garage will turn your car into one." },
  { id: 'pizza', job: 'pizza', stars: 15, name: 'pizza sign', news: "You've earned a pizza sign! Fit it to your roof at any garage." },
  { id: 'scooter', job: 'pizza', stars: 40, name: 'pizza scooter', news: "You've earned the pizza scooter! It's parked by Chef Gio." },
];

type Stars = { taxi: { stars: number }; pizzas: { stars: number } };
export const jobStars = (p: Stars, job: RegularJob) => (job === 'taxi' ? p.taxi.stars : p.pizzas.stars);
export const isEarned = (p: Stars, id: RewardId) => jobRewards.some((r) => r.id === id && jobStars(p, r.job) >= r.stars);
/** "taxi sign at 15 stars", then "checker cab earned". */
export function rewardStatus(p: Stars, job: RegularJob) {
  const list = jobRewards.filter((r) => r.job === job);
  const next = list.find((r) => jobStars(p, job) < r.stars);
  return next ? `${next.name} at ${next.stars} stars` : `${list[list.length - 1].name} earned`;
}
