// Superheroes (specs/37-superheroes.md): who they are, how tough, quick and strong each one
// is, and the powers they use in place of the guns. Pure rules; the simulation applies them.
import { suitHeights, type SuitId } from '../world/models';
import { fistStats, type WeaponStats } from './weapons';
import { webRules } from './web';

export type HeroId = SuitId;
export const heroIds: HeroId[] = ['webshot', 'wolfclaw', 'eyeblast', 'steelsuit', 'billionaire', 'hangreen'];

/** The car each hero calls with F, if he has one (specs/37-superheroes.md). */
export const heroCars: Partial<Record<HeroId, 'nightcar' | 'webcar'>> = { webshot: 'webcar', billionaire: 'nightcar' };

/** A power picked with the number keys (more come with each phase). */
export type PowerId = 'claws' | 'web' | 'blaster' | 'missiles' | 'beam' | 'wingblade' | 'grapple' | 'smash' | 'pound' | 'throw';

/** A blow in reach: a punch or a slash. */
export interface MeleeStats extends WeaponStats {
  /** Shove, m/s. */
  shove: number;
  /** Damage to another player in a match. */
  matchDamage: number;
}

const degree = Math.PI / 180;

export const powerStats: Record<PowerId, MeleeStats> = {
  // `range` is the farthest a slash reaches (a jab); see `clawMoves`.
  claws: { name: 'Claws', damage: 60, rate: 0.3, range: 2.2, spread: 140 * degree, pellets: 0, shove: 5, matchDamage: 30 },
  // Webs tie things up rather than hurt them (src/gameplay/web.ts); a webbed player takes 1.
  web: { name: 'Web', damage: 0, rate: webRules.rate, range: webRules.range, spread: 0, pellets: 1, shove: 0, matchDamage: 1 },
  // Steelsuit's palm bolts, and his shoulder missiles (which burst like RPG rockets).
  blaster: { name: 'Blasters', damage: 30, rate: 0.3, range: 80, spread: 0, pellets: 1, shove: 8, matchDamage: 18 },
  missiles: { name: 'Missiles', damage: 0, rate: 1, range: 300, spread: 0, pellets: 1, shove: 0, matchDamage: 0 },
  // Eyeblast's steady beam: `rate` is how often it hits what it's on while held.
  beam: { name: 'Eye beam', damage: 12, rate: 0.15, range: 60, spread: 0, pellets: 1, shove: 6, matchDamage: 7 },
  // Brooding Benevolent Billionaire's thrown wingblades, and his grappling gun (src/gameplay/cape.ts).
  wingblade: { name: 'Wingblades', damage: 25, rate: 0.5, range: 40, spread: 0, pellets: 1, shove: 4, matchDamage: 15 },
  grapple: { name: 'Grappling gun', damage: 0, rate: 0.5, range: 45, spread: 0, pellets: 1, shove: 0, matchDamage: 0 },
  // Mr. Hangreen's punch, ground pound (src/gameplay/hangreen.ts) and car throw.
  smash: { name: 'Smash', damage: 80, rate: 0.4, range: 1.9, spread: 80 * degree, pellets: 0, shove: 10, matchDamage: 15 },
  pound: { name: 'Ground pound', damage: 60, rate: 1.2, range: 8, spread: 0, pellets: 0, shove: 12, matchDamage: 25 },
  throw: { name: 'Throw', damage: 0, rate: 0.5, range: 3.5, spread: 0, pellets: 0, shove: 0, matchDamage: 0 },
};

/**
 * Wolfclaw's slashes alternate a lunging swipe and a jab, switching hands: swipe right, jab
 * left, swipe left, jab right. A swipe cuts a wide arc and carries him forward a step
 * (`lunge` m over `time` s); a jab reaches farther in a narrow line.
 */
export const clawMoves = {
  swipe: { range: 1.8, spread: 140 * degree, lunge: 0.9, time: 0.18 },
  jab: { range: 2.2, spread: 50 * degree },
};
export type ClawMove = keyof typeof clawMoves;
const clawHands = ['right', 'left', 'left', 'right'] as const;

export interface BodyStats {
  /** Share of each hit's damage taken. */
  takes: number;
  /** Healing: seconds after a hit before it starts, and points a second. */
  heal: { delay: number; rate: number };
  /** Walking and running speeds, m/s. */
  walk: number;
  run: number;
  /** Jump: upward speed, m/s. */
  jump: number;
  /** Fastest landing that doesn't hurt, m/s. */
  landing: number;
}

export interface HeroStats extends BodyStats {
  name: string;
  /** One line on his powers, for the picker. */
  blurb: string;
  height: number;
  punch: MeleeStats;
  /** Powers in number-key order. */
  powers: PowerId[];
}

/** A regular person, for comparison. */
export const humanStats: BodyStats = { takes: 1, heal: { delay: 5, rate: 1.5 }, walk: 4.2, run: 7.5, jump: 4.6, landing: 9 };

const punch = (damage: number, shove: number, range = 1.4): MeleeStats => ({ name: 'Punch', damage, rate: 0.4, range, spread: 80 * degree, pellets: 0, shove, matchDamage: heroMatch.punch });

/** A Human's punch, as the armory throws it. */
const humanPunch: MeleeStats = { ...fistStats, shove: 1.5, matchDamage: fistStats.damage };

/** In a match, heroes are evened out. */
export const heroMatch = {
  /** Least share of each hit taken. */
  takes: 0.75,
  /** Fastest healing, points a second, and the shortest wait after a hit. */
  healRate: 6,
  healDelay: 2,
  /** A hero's punch on another player. */
  punch: 15,
};

export const heroStats: Record<HeroId, HeroStats> = {
  webshot: {
    name: 'Webshot',
    blurb: 'Webs that tie things up, and web-swinging',
    height: suitHeights.webshot,
    takes: 0.6,
    heal: { delay: 3, rate: 4 },
    walk: 4.8,
    run: 11,
    jump: 9,
    landing: 35,
    punch: punch(25, 3),
    powers: ['web'],
  },
  wolfclaw: {
    name: 'Wolfclaw',
    blurb: 'Steel claws, fast healing, super strength',
    height: suitHeights.wolfclaw,
    takes: 0.7,
    heal: { delay: 1, rate: 25 },
    walk: 4.6,
    run: 9.5,
    jump: 6.5,
    landing: 16,
    punch: punch(30, 4),
    powers: ['claws'],
  },
  eyeblast: {
    name: 'Eyeblast',
    blurb: 'An eye beam that knocks things back',
    height: suitHeights.eyeblast,
    takes: 0.8,
    heal: { delay: 4, rate: 3 },
    walk: 4.4,
    run: 8.5,
    jump: 5.5,
    landing: 12,
    punch: punch(18, 2),
    powers: ['beam'],
  },
  steelsuit: {
    name: 'Steelsuit',
    blurb: 'Armor that flies, and blaster shots',
    height: suitHeights.steelsuit,
    takes: 0.35,
    heal: { delay: 4, rate: 3 },
    walk: 4.2,
    run: 8.5,
    jump: 5,
    landing: 30,
    punch: punch(35, 5),
    powers: ['blaster', 'missiles'],
  },
  billionaire: {
    name: 'Brooding Benevolent Billionaire',
    blurb: 'Wingblades, a gliding cape and his own car',
    height: suitHeights.billionaire,
    takes: 0.75,
    heal: { delay: 5, rate: 2 },
    walk: 4.4,
    run: 9,
    // Up 4 m: √(2 · 9.81 · 4).
    jump: 8.86,
    landing: 14,
    punch: punch(28, 3),
    powers: ['wingblade', 'grapple'],
  },
  hangreen: {
    name: 'Mr. Hangreen',
    blurb: 'Huge, and smashes nearly anything',
    height: suitHeights.hangreen,
    takes: 0.25,
    heal: { delay: 3, rate: 6 },
    walk: 5,
    run: 13.5,
    // A tap jumps 4 m; held, Space leaps (src/gameplay/hangreen.ts).
    jump: 9,
    landing: 40,
    punch: punch(80, 10, 1.9),
    powers: ['smash', 'pound', 'throw'],
  },
};

export const isHero = (v: unknown): v is HeroId => heroIds.includes(v as HeroId);

/** The body rules for a hero (or a human, `null`), evened out in a match. */
export function bodyOf(hero: HeroId | null, inMatch = false): BodyStats {
  if (!hero) return humanStats;
  const s = heroStats[hero];
  if (!inMatch) return s;
  return {
    ...s,
    takes: Math.max(s.takes, heroMatch.takes),
    heal: { delay: Math.max(s.heal.delay, heroMatch.healDelay), rate: Math.min(s.heal.rate, heroMatch.healRate) },
  };
}

export interface PowerFire {
  /** The power used, or a punch with nothing picked. */
  power: PowerId | 'punch';
  /** Which hand a punch or slash comes from. */
  hand?: 'left' | 'right';
  /** For the claws: a swipe or a jab. */
  move?: ClawMove;
}

/** A hero's picked power and its timing, like the armory for guns. */
export class Powers {
  current: PowerId | null = null;
  private cooldown = 0;
  /** When each power put away can strike again, by `clock`: a quick swap doesn't skip the wait. */
  private readyAt = new Map<PowerId | 'punch', number>();
  private clock = 0;
  private blows = 0;

  /** `hero` is null for a Human, who has none. A hero starts with his first power ready. */
  constructor(readonly hero: HeroId | null) {
    this.current = this.list[0] ?? null;
  }

  get list(): PowerId[] {
    return this.hero ? heroStats[this.hero].powers : [];
  }

  get stats(): MeleeStats {
    return this.current ? powerStats[this.current] : this.hero ? heroStats[this.hero].punch : humanPunch;
  }

  select(id: PowerId | null) {
    if (id !== null && !this.list.includes(id)) return;
    if (id === this.current) return;
    this.readyAt.set(this.current ?? 'punch', this.clock + Math.max(0, this.cooldown));
    this.current = id;
    this.cooldown = Math.max(0, (this.readyAt.get(id ?? 'punch') ?? 0) - this.clock);
  }

  /** Picks the power on number key `slot` (1 is the first), or puts it away (`null`). */
  choose(slot: number | null) {
    if (slot === null) return this.select(null);
    const id = this.list[slot - 1];
    if (id) this.select(id);
  }

  /** Steps through nothing and each power in turn. */
  cycle(step: number) {
    const list: (PowerId | null)[] = [null, ...this.list];
    const i = list.indexOf(this.current);
    this.select(list[(((i + step) % list.length) + list.length) % list.length]);
  }

  /** Advances the timer; returns a blow when the trigger lands one. */
  update(dt: number, trigger: boolean): PowerFire | null {
    this.clock += dt;
    // Carry the leftover part of a frame into the next blow, so the rate holds on average.
    this.cooldown = Math.max(trigger ? -dt : 0, this.cooldown - dt);
    if (!trigger || this.cooldown > 1e-9) return null;
    this.cooldown += this.stats.rate;
    const b = this.blows++;
    if (this.current === 'claws') return { power: 'claws', hand: clawHands[b % 4], move: b % 2 ? 'jab' : 'swipe' };
    // Missiles go from alternate shoulders, starting on the left.
    if (this.current === 'missiles') return { power: 'missiles', hand: b % 2 ? 'right' : 'left' };
    return { power: this.current ?? 'punch', hand: b % 2 ? 'left' : 'right' };
  }
}
