// A deathmatch or capture-the-flag match: knockouts and captures, the flags, the clock and the
// result, and which hits between players count. Pure rules with the time passed in, run by the
// lobby on the server. Only erasable TypeScript and .ts imports, so Node runs it as is. See
// specs/31-multiplayer.md#matches.
import type { ArenaId, Team } from './lobby.ts';

/** Hero powers' reach, m, as in src/gameplay/heroes.ts (specs/37-superheroes.md). */
const heroReach = { claws: 2.2, web: 30, blaster: 80, beam: 60, wingblade: 40, smash: 1.9, pound: 10 };

export const matchRules = {
  /** Seconds a match lasts. */
  length: 600,
  /** Knockouts that win a deathmatch, captures that win capture the flag. */
  dmWin: 15,
  ctfWin: 3,
  /** Seconds the result shows before everyone is back in the lobby. */
  showEnd: 10,
  /** Seconds a knocked-out player is out before coming back. */
  respawn: 3,
  /** Seconds a dropped flag waits before going home. */
  flagReturn: 30,
  /** Meters to take or return a flag, and to capture at your base. */
  take: 3,
  capture: 4,
  /** Most damage one hit may do. */
  maxDamage: 200,
  /** Meters of slack on a weapon's range for where the server last had the players. */
  slack: 20,
  /** Each weapon's reach, m: hand weapons, fists, a vehicle's guns, and running someone over. */
  ranges: { bat: 1.8, pistol: 120, shotgun: 35, rifle: 400, rpg: 300, fists: 1.2, vehicle: 280, runover: 10, ...heroReach } as Record<string, number>,
};

export type MatchMode = 'deathmatch' | 'ctf';
export type FlagState = { at: 'home' } | { at: 'carried'; by: string } | { at: 'dropped'; x: number; y: number; z: number; since: number };

export interface MatchView {
  mode: MatchMode;
  arena: ArenaId;
  /** Server time it ends. */
  endsAt: number;
  /** Knockouts by player id (deathmatch), or captures by team (capture the flag). */
  score: Record<string, number>;
  flags?: Record<Team, FlagState>;
  /** The result, shown until `until` (server time). */
  over?: { text: string; until: number };
}

type Point = { x: number; y: number; z: number };
const teamName: Record<Team, string> = { red: 'Red', blue: 'Blue' };
const other = (t: Team): Team => (t === 'red' ? 'blue' : 'red');
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Match {
  private readonly endsAt: number;
  private readonly score: Record<string, number> = {};
  private readonly flags: Record<Team, FlagState> = { red: { at: 'home' }, blue: { at: 'home' } };
  /** Where each player was last, for dropping a flag where they went down. */
  private readonly last = new Map<string, Point>();
  /** Players knocked out, until when. */
  private readonly out = new Map<string, number>();
  private over: { text: string; until: number } | null = null;

  readonly mode: MatchMode;
  readonly arena: ArenaId;
  /** The bases, for capture the flag. */
  private readonly bases?: Record<Team, Point>;
  private readonly name: (id: string) => string;

  constructor(mode: MatchMode, arena: ArenaId, now: number, bases?: Record<Team, Point>, name: (id: string) => string = (id) => id) {
    this.mode = mode;
    this.arena = arena;
    this.bases = bases;
    this.name = name;
    this.endsAt = now + matchRules.length;
  }

  view(): MatchView {
    const v: MatchView = { mode: this.mode, arena: this.arena, endsAt: this.endsAt, score: { ...this.score } };
    if (this.mode === 'ctf') v.flags = { red: { ...this.flags.red }, blue: { ...this.flags.blue } };
    if (this.over) v.over = { ...this.over };
    return v;
  }

  get running() {
    return !this.over;
  }

  /**
   * Player `victim` was knocked out, by `by` if anyone. Returns what to announce: nothing if
   * they're still out from the last time (a knockout told twice counts once).
   */
  down(victim: string, by: string | null, team: (id: string) => Team | null, now: number): string[] {
    if (this.over || (this.out.get(victim) ?? -Infinity) > now) return [];
    this.out.set(victim, now + matchRules.respawn);
    const out: string[] = [];
    const credited = by && by !== victim && !(this.mode === 'ctf' && team(by) === team(victim)) ? by : null;
    out.push(credited ? `${this.name(credited)} knocked out ${this.name(victim)}.` : `${this.name(victim)} was knocked out.`);
    if (credited && this.mode === 'deathmatch') this.score[credited] = (this.score[credited] ?? 0) + 1;
    out.push(...this.drop(victim, now));
    return out;
  }

  /** Player `id` left (or is away): a flag they carry drops where they were. */
  leave(id: string, now: number): string[] {
    return this.drop(id, now);
  }

  private drop(id: string, now: number): string[] {
    const at = this.last.get(id);
    for (const t of ['red', 'blue'] as Team[]) {
      const f = this.flags[t];
      if (f.at === 'carried' && f.by === id) {
        this.flags[t] = at ? { at: 'dropped', x: at.x, y: at.y, z: at.z, since: now } : { at: 'home' };
        return [`${this.name(id)} dropped the ${teamName[t]} flag.`];
      }
    }
    return [];
  }

  /** Where flag `t` is now, unless carried. */
  private flagAt(t: Team): { x: number; z: number } | null {
    const f = this.flags[t];
    return f.at === 'home' ? (this.bases?.[t] ?? null) : f.at === 'dropped' ? f : null;
  }

  /** Player `id` is at `p`: flags are taken, returned and captured. Returns what to announce. */
  pose(id: string, team: (id: string) => Team | null, p: Point, now: number): string[] {
    this.last.set(id, p);
    if (this.mode !== 'ctf' || !this.bases || this.over) return [];
    const mine = team(id);
    if (!mine || (this.out.get(id) ?? -Infinity) > now) return [];
    const theirs = other(mine);
    const out: string[] = [];
    // Their flag, at home or dropped: take it.
    const there = this.flagAt(theirs);
    if (there && flat(there, p) <= matchRules.take) {
      this.flags[theirs] = { at: 'carried', by: id };
      out.push(`${this.name(id)} took the ${teamName[theirs]} flag!`);
    }
    // Our own flag, dropped: return it.
    const own = this.flags[mine];
    if (own.at === 'dropped' && flat(own, p) <= matchRules.take) {
      this.flags[mine] = { at: 'home' };
      out.push(`${this.name(id)} returned the ${teamName[mine]} flag.`);
    }
    // Home with their flag, ours at home: a capture.
    const carried = this.flags[theirs];
    if (carried.at === 'carried' && carried.by === id && this.flags[mine].at === 'home' && flat(this.bases[mine], p) <= matchRules.capture) {
      this.score[mine] = (this.score[mine] ?? 0) + 1;
      this.flags[theirs] = { at: 'home' };
      const r = this.score.red ?? 0,
        b = this.score.blue ?? 0;
      out.push(`${this.name(id)} captured the ${teamName[theirs]} flag! ${mine === 'red' ? `Red ${r}–${b}` : `Blue ${b}–${r}`}.`);
    }
    return out;
  }

  /**
   * The clock: dropped flags going home, the win or the time running out (`over` once it's
   * decided), and `done` once the result has shown long enough.
   */
  tick(now: number): { over: boolean; done: boolean; announce: string[] } {
    const announce: string[] = [];
    if (this.over) return { over: true, done: now >= this.over.until, announce };
    for (const t of ['red', 'blue'] as Team[]) {
      const f = this.flags[t];
      if (f.at === 'dropped' && now - f.since >= matchRules.flagReturn) {
        this.flags[t] = { at: 'home' };
        announce.push(`The ${teamName[t]} flag is back at its base.`);
      }
    }
    const best = Math.max(0, ...Object.values(this.score));
    const won = best >= (this.mode === 'ctf' ? matchRules.ctfWin : matchRules.dmWin);
    if (won || now >= this.endsAt) {
      this.over = { text: this.result(), until: now + matchRules.showEnd };
      announce.push(this.over.text);
      return { over: true, done: false, announce };
    }
    return { over: false, done: false, announce };
  }

  private result() {
    if (this.mode === 'ctf') {
      const r = this.score.red ?? 0,
        b = this.score.blue ?? 0;
      return r === b ? 'A tie!' : r > b ? `Red wins ${r}–${b}!` : `Blue wins ${b}–${r}!`;
    }
    const entries = Object.entries(this.score).sort((a, b) => b[1] - a[1]);
    if (!entries.length || (entries[1] && entries[1][1] === entries[0][1])) return 'A tie!';
    return `${this.name(entries[0][0])} wins with ${entries[0][1]}!`;
  }

  /**
   * Does a hit of `damage` from player `from` (at `a`) on player `to` (at `b`) with `weapon`
   * count? Only during the match, between players neither knocked out, on an enemy, within reach.
   */
  hitOk(from: string, to: string, damage: number, weapon: string, a: { x: number; z: number }, b: { x: number; z: number }, team: (id: string) => Team | null, now: number) {
    if (this.over || from === to || now >= this.endsAt) return false;
    if ((this.out.get(from) ?? -Infinity) > now || (this.out.get(to) ?? -Infinity) > now) return false;
    if (!(damage > 0 && damage <= matchRules.maxDamage)) return false;
    if (this.mode === 'ctf' && team(from) === team(to)) return false;
    const range = matchRules.ranges[weapon];
    if (range === undefined) return false;
    return flat(a, b) <= range + matchRules.slack;
  }
}
