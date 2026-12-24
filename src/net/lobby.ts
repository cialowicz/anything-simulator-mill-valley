// The lobby: seats, names, the host, game type, arena, teams, ready, start and chat. Pure
// rules with the time passed in, run by the server (server/lobby-server.ts) and tested alone.
// Only erasable TypeScript and .ts imports, so Node runs it as is.
import { TownClock, halloweenDusk, needsHalloweenDusk, weatherLabels, type LocalSky, type SkyState, type TimeSetting } from './town-clock.ts';
import type { NetPose } from './presence.ts';
import { Match, type MatchView } from './match.ts';
import { freshParty, mergeProgress, mergeSanta, partySteps, type PartyProgress, type PartySanta } from './party.ts';

/** What the story's monsters are doing for the party (run by the server's town). */
export interface PartyWorld {
  wave: boolean;
  left: number;
  nest: number | null;
  goo: { id: number; x: number; z: number }[];
  /** The Tide Mother, while she's up (src/gameplay/tide-mother.ts). */
  mother?: { stage: 1 | 2 | 3; x: number; z: number; barnacles: number; health: number; swimming: boolean } | null;
  /** The nest fight, while the nest is out (src/gameplay/nest-fight.ts). */
  boss?: {
    stage: 1 | 2 | 3;
    pods: number;
    lobs: { id: number; x: number; z: number }[];
    puddles: { id: number; x: number; z: number }[];
    slams: number;
  } | null;
}

/** Where Red's and Blue's flags fly in each arena (from src/gameplay/arena.ts). */
export type ArenaBases = Partial<Record<ArenaId, Record<Team, { x: number; y: number; z: number }>>>;

/** A town vehicle's damage as the server keeps it: condition (0–100), burning, burnt out. */
export interface VehicleDamage {
  cd: number;
  fi?: 1;
  bt?: 1;
}

/** One of the town's vehicles: who drives it, or where it was last left and what state it's in. */
export interface SharedVehicle {
  id: string;
  by: string | null;
  /** Where it was left: x, y, z of its model, and its rotation as a quaternion. */
  at?: [number, number, number, number, number, number, number];
  trailer?: [number, number, number];
  /** Its damage, when it has some (docs/object-model-design.md). */
  dm?: VehicleDamage;
  /** A player's own vehicle (their car, or one taken from traffic): whose, its model and its paint, for others to draw where it's left. */
  own?: string;
  m?: string;
  pt?: number | null;
  /** How it's dressed (`RidePose.lk`). */
  lk?: string;
}

/** A vehicle left standing where a player got out (Lobby.standing). */
export interface StandingVehicle {
  id: string;
  model: string;
  at: NonNullable<SharedVehicle['at']>;
  trailer?: SharedVehicle['trailer'];
}

export const lobbyRules = {
  /** Seconds a town vehicle is left alone before it goes home (mended) for everyone. */
  vehicleRecord: 600,
  /** At most this many town vehicles kept somewhere or damaged. */
  vehicleRecords: 200,
  /** At most this many of each player's own vehicles kept where they left them (their car and the cars they took). */
  ownVehicles: 7,
  maxPlayers: 12,
  nameLength: 16,
  /** Seconds a dropped seat waits for its player to come back. */
  grace: 60,
  chatLength: 200,
  chatKept: 50,
  /** Messages a player may send in any `chatWindow` seconds. */
  chatBurst: 5,
  chatWindow: 5,
  /** In co-op, how close (m) a helper must be to a friend's body, where the server has them both. */
  helpReach: 4,
};

/** Whose a vehicle is, and how it looks, when it's a player's own. */
const ownership = (v: SharedVehicle) => (v.own !== undefined ? { own: v.own, m: v.m, pt: v.pt, ...(v.lk ? { lk: v.lk } : {}) } : {});

export type GameMode = 'coop' | 'deathmatch' | 'ctf';
export type ArenaId = 'downtown' | 'airfield' | 'school';
export type Team = 'red' | 'blue';

export const modeNames: Record<GameMode, string> = { coop: 'Co-op', deathmatch: 'Deathmatch', ctf: 'Capture the flag' };
export const arenaNames: Record<ArenaId, string> = {
  downtown: 'Downtown Mill Valley',
  airfield: 'Richardson Bay Airfield',
  school: 'Tam Valley Elementary',
};
export const teams: Team[] = ['red', 'blue'];

export interface PlayerView {
  id: string;
  name: string;
  team: Team | null;
  ready: boolean;
  away: boolean;
  /** The character's look, as sent; null until it is. */
  look: Record<string, string | number | boolean> | null;
}

export interface LobbyView {
  players: PlayerView[];
  host: string | null;
  mode: GameMode;
  arena: ArenaId;
  playing: boolean;
  /** The town's vehicles someone drives or has left somewhere. */
  vehicles: SharedVehicle[];
  /** The deathmatch or capture the flag being played. */
  match?: MatchView;
  /** In co-op: the party's story, and what its monsters are doing. */
  party?: { progress: PartyProgress; world: PartyWorld | null };
}

export interface ChatLine {
  /** The sender's name, or null for the lobby's own announcements. */
  from: string | null;
  text: string;
  /** Seconds, on the server's clock. */
  time: number;
}

export type Result = { ok: true } | { ok: false; reason: string };
export type JoinResult = { ok: true; id: string; returning: boolean } | { ok: false; reason: string };

interface Seat extends PlayerView {
  token: string;
  /** When the connection dropped, or null while connected. */
  leftAt: number | null;
  /** Times of recent chat messages. */
  said: number[];
}

const ok: Result = { ok: true };
const timeWords: Record<Exclude<TimeSetting, 'cycle'>, string> = { morning: 'morning', noon: 'noon', sunset: 'sunset', night: 'night' };
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
const hostOnly = fail('Only the host can do that.');

/** A display name: one line, no control characters, at most 16 characters. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Player';
  const name = raw
    .replace(/[\u0000-\u001f\u007f]/g, (c) => (c === '\t' || c === '\n' ? ' ' : ''))
    .replace(/\s+/g, ' ')
    .trim();
  return [...name].slice(0, lobbyRules.nameLength).join('').trim() || 'Player';
}

/** "Sam", "Sam and Leo", "Sam, Leo and Max". */
function list(names: string[]) {
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}

export class Lobby {
  /** In the order they joined. */
  private readonly seats: Seat[] = [];
  /** The town's vehicles someone drives or has left, by id, and where each was last driven. */
  private readonly vehicles = new Map<string, SharedVehicle>();
  private readonly trailers = new Map<string, [number, number, number]>();
  private readonly lastAt = new Map<string, [number, number, number, number, number, number, number]>();
  /** Each driven vehicle's damage in its driver's last pose. */
  private readonly lastDamage = new Map<string, VehicleDamage>();
  /** Each vehicle's model, from its driver's poses, for the server's town to steer round where it's left. */
  private readonly models = new Map<string, string>();
  /** When each vehicle nobody drives was last left or damaged. */
  private readonly touched = new Map<string, number>();
  private host: string | null = null;
  private mode: GameMode = 'coop';
  private arena: ArenaId = 'downtown';
  private playing = false;
  private nextId = 1;
  readonly chat: ChatLine[] = [];
  /** Lines ever added to the chat, for sending only the new ones. */
  total = 0;
  private clock = 0;
  private town: TownClock | null = null;
  /** Who may seed the town clock with their own hour: the first player into an empty lobby. */
  private seeder: string | null = null;
  private match: Match | null = null;

  private readonly arenas: ArenaBases;
  private party: PartyProgress;
  private partyWorld: PartyWorld | null = null;

  constructor(arenas: ArenaBases = {}, party: PartyProgress = freshParty()) {
    this.arenas = arenas;
    this.party = party;
  }

  // Co-op (src/net/party.ts)

  private get coop() {
    return this.playing && this.mode === 'coop';
  }

  /** The party's progress, to keep on disk. */
  partySave(): PartyProgress {
    return structuredClone(this.party);
  }

  /** Player `id`'s story progress, merged into the party's. True if it changed anything. */
  story(id: string, progress: PartyProgress) {
    const seat = this.seat(id);
    if (!seat || !this.coop) return false;
    const before = this.party;
    // Only the host's restart, here, moves the run on: a later one from a device is refused.
    if ((progress.run ?? 0) > (before.run ?? 0)) return false;
    const merged = mergeProgress(before, progress);
    if (JSON.stringify(merged) === JSON.stringify(before)) return false;
    const acorns = merged.acorns.length - before.acorns.length;
    if (acorns > 0) this.announce(acorns === 1 ? `${seat.name} found a golden acorn.` : `${seat.name} found ${acorns} golden acorns.`);
    this.party = merged;
    return true;
  }

  /** Player `id`'s Santa rescue (specs/48-seasons.md#santa), merged into the party's. True if it changed anything. */
  santa(id: string, rescue: PartySanta) {
    const seat = this.seat(id);
    if (!seat || !this.coop) return false;
    const before = this.party.santa;
    const merged = mergeSanta(before, rescue)!;
    if (JSON.stringify(merged) === JSON.stringify(before)) return false;
    const home = merged.found.length - (before?.found.length ?? 0);
    if (home > 0) this.announce(`${seat.name} brought ${home === 1 ? 'a reindeer' : `${home} reindeer`} home to Santa (${merged.found.length} of 8).`);
    this.party = { ...this.party, santa: merged };
    return true;
  }

  /** A slime sample picked up for the party. */
  addGoo() {
    this.party = { ...this.party, items: { ...this.party.items, goo: this.party.items.goo + 1 } };
  }

  /** The story's monsters: their news, the mission they move the party to, and what they're doing. True if anything changed. */
  storyWorld(events: { news: string; advance?: PartyProgress['step']; won?: number; smashed?: number; sunk?: number; popped?: number; stage?: number; clutch?: boolean }[], world: PartyWorld) {
    let changed = false;
    for (const e of events) {
      this.announce(e.news);
      changed = true;
      if (e.advance && partySteps.indexOf(e.advance) > partySteps.indexOf(this.party.step)) {
        this.party = { ...this.party, step: e.advance };
        delete this.party.climb;
        delete this.party.glows;
        delete this.party.eggs;
        delete this.party.rafts;
        delete this.party.pods;
        delete this.party.tide;
      }
      // A fight won on the climb up the grade (specs/22-story.md#the-climb).
      if (e.won !== undefined && this.party.step === 'nest' && !this.party.climb?.includes(e.won)) this.party = { ...this.party, climb: [...(this.party.climb ?? []), e.won].sort((x, y) => x - y) };
      // An egg cluster smashed on Tide Pools (specs/49-the-tide-things.md#tide-pools).
      if (e.smashed !== undefined && this.party.step === 'pools' && !this.party.eggs?.includes(e.smashed)) this.party = { ...this.party, eggs: [...(this.party.eggs ?? []), e.smashed].sort((x, y) => x - y) };
      // A raft sunk on Run the Bay (specs/49-the-tide-things.md#run-the-bay).
      if (e.sunk !== undefined && this.party.step === 'bay' && !this.party.rafts?.includes(e.sunk)) this.party = { ...this.party, rafts: [...(this.party.rafts ?? []), e.sunk].sort((x, y) => x - y) };
      // A pod popped on The Dive (specs/49-the-tide-things.md#the-dive).
      if (e.popped !== undefined && this.party.step === 'dive' && !this.party.pods?.includes(e.popped)) this.party = { ...this.party, pods: [...(this.party.pods ?? []), e.popped].sort((x, y) => x - y) };
      // A stage of the Tide Mother won (specs/49-the-tide-things.md#the-tide-mother).
      if (e.stage !== undefined && this.party.step === 'mother' && e.stage > (this.party.tide ?? 0)) this.party = { ...this.party, tide: Math.min(2, e.stage) };
      // The Last Clutch up Redwood Creek smashed, kept from then on (specs/55-muir-woods.md#the-last-clutch).
      if (e.clutch && partySteps.indexOf(this.party.step) > partySteps.indexOf('pools')) this.party = { ...this.party, clutch: true };
    }
    if (JSON.stringify(world) !== JSON.stringify(this.partyWorld)) {
      this.partyWorld = world;
      changed = true;
    }
    return changed;
  }

  /**
   * In co-op, whether player `from`, on their feet at `a`, can help up player `to`, lying at `b`
   * (src/gameplay/help-up.ts).
   */
  helpOk(from: string, to: string, a: NetPose, b: NetPose) {
    if (!this.coop || from === to || !this.seat(from) || !this.seat(to)) return false;
    if (a.k !== 'foot' || a.tq !== null || b.k !== 'foot' || b.tq === null || b.gu !== undefined) return false;
    return Math.hypot(a.x - b.x, a.z - b.z) <= lobbyRules.helpReach && Math.abs(a.y - b.y) <= lobbyRules.helpReach;
  }

  /** The party's progress, while co-op is on. */
  partyProgress(): PartyProgress | null {
    return this.coop ? this.party : null;
  }

  /** The host starts the party's story over. */
  restartStory(id: string): Result {
    const refused = this.hostCheck(id, false);
    if (refused) return refused;
    if (!this.coop) return fail('Start co-op first.');
    // A new run: devices still sending the old one can't merge it back.
    // Santa's rescue isn't the story: it carries on.
    const santa = this.party.santa;
    this.party = { ...freshParty(), run: (this.party.run ?? 0) + 1, ...(santa ? { santa } : {}) };
    this.partyWorld = null;
    this.announce(`${this.seat(id)!.name} started the story over.`);
    return ok;
  }

  /** The town clock at server time `now`. */
  sky(now: number): SkyState {
    return (this.town ??= new TownClock(now)).state(now);
  }

  /** Moves a cycling town clock on to `hour`, at the island story's dawn. True if it did. */
  morning(hour: number, now: number) {
    const s = this.sky(now);
    if (s.time !== 'cycle') return false;
    this.town!.set({ time: s.time, weather: s.weather, hour }, now);
    return true;
  }

  /** The Dipsea's on (specs/60-dipsea.md#together): the day goes at its pace, `pace` of the usual, for everyone; or (1) as ever. True if that's a change. */
  dayPace(pace: number, now: number) {
    this.sky(now);
    return this.town!.setPace(pace, now);
  }

  /**
   * Player `id` went trick-or-treating (in `where`) or to the haunted house (specs/52-autumn.md#playing-together):
   * in an autumn town out of a match, a clock outside Halloween's evening goes to dusk for everyone and
   * runs on from there (a pinned time lets the day go by). Trick-or-treating is announced either way,
   * so friends can join. True if the clock moved.
   */
  dusk(id: string, why: 'trick' | 'haunted', where: string | undefined, now: number): boolean {
    this.clock = now;
    const seat = this.seat(id);
    if (!seat || seat.leftAt !== null) return false;
    if (this.playing && this.mode !== 'coop') return false;
    const s = this.sky(now);
    if (s.season !== 'autumn') return false;
    const moved = needsHalloweenDusk(s.hour);
    if (moved) this.town!.set({ time: 'cycle', weather: s.weather, hour: halloweenDusk.hour }, now);
    const went = why === 'trick' ? `${seat.name} went trick-or-treating${where ? ` in ${where}` : ''}.` : `${seat.name} went to the haunted house.`;
    if (moved || why === 'trick') this.announce(moved ? `${went} Dusk falls on the town.` : went);
    return moved;
  }

  /** The host's Time of day, Weather and Season for everyone; the first player in also brings their hour. */
  setSky(id: string, sky: LocalSky, now: number): Result {
    const refused = this.hostCheck(id, false);
    if (refused) return refused;
    const before = this.sky(now);
    const seeding = this.seeder === id && sky.hour !== undefined;
    this.seeder = null;
    this.town!.set(seeding ? sky : { time: sky.time, weather: sky.weather, season: sky.season }, now);
    if (seeding) return ok;
    const name = this.seat(id)!.name;
    if (sky.time !== before.time) this.announce(sky.time === 'cycle' ? `${name} let the day go by.` : `${name} set the time to ${timeWords[sky.time]}.`);
    if (sky.weather !== before.weather)
      this.announce(sky.weather === 'changing' ? `${name} let the weather change.` : `${name} set the weather to ${weatherLabels(sky.season ?? before.season)[sky.weather].toLowerCase()}.`);
    if (sky.season !== undefined && sky.season !== before.season) this.announce(`${name} made it ${sky.season}.`);
    return ok;
  }

  view(): LobbyView {
    return {
      players: this.seats.map(({ id, name, team, ready, leftAt, look }) => ({ id, name, team, ready, away: leftAt !== null, look })),
      host: this.host,
      mode: this.mode,
      arena: this.arena,
      playing: this.playing,
      vehicles: [...this.vehicles.values()].map((v) => ({ ...v })),
      ...(this.match ? { match: this.match.view() } : {}),
      ...(this.coop ? { party: { progress: structuredClone(this.party), world: this.partyWorld && structuredClone(this.partyWorld) } } : {}),
    };
  }

  /**
   * A pose from player `id`: driving one of the town's vehicles (`vid`) claims it if nobody
   * else has; stepping out of it (or into another) leaves it where it was. True if anything
   * changed.
   */
  claim(id: string, pose: NetPose, now = this.clock): boolean {
    // A player's own vehicle is kept under their id: theirs alone.
    const own = pose.k === 'ride' && pose.ow === 1;
    const vid = pose.k === 'ride' && pose.vid ? (own ? `${id}-${pose.vid}` : pose.vid) : undefined;
    let changed = this.release(id, vid, now);
    if (vid && pose.k === 'ride') {
      const v = this.vehicles.get(vid);
      if (v?.own !== undefined && v.own !== id) return changed;
      if (!v || v.by === null) {
        this.vehicles.set(vid, { id: vid, by: id, ...(own ? { own: id, m: pose.model, pt: pose.paint, ...(pose.lk ? { lk: pose.lk } : {}) } : {}) });
        this.touched.delete(vid);
        if (own) this.keepOwn(id);
        changed = true;
      }
      const mine = this.vehicles.get(vid)!;
      if (mine.by === id) {
        // Repainted or dressed at a garage while they drive it.
        if (own && (mine.m !== pose.model || mine.pt !== pose.paint || mine.lk !== pose.lk)) {
          mine.m = pose.model;
          mine.pt = pose.paint;
          if (pose.lk) mine.lk = pose.lk;
          else delete mine.lk;
          changed = true;
        }
        if (pose.trailer) this.trailers.set(vid, pose.trailer);
        else this.trailers.delete(vid);
        this.lastAt.set(vid, [pose.x, pose.y, pose.z, ...pose.q]);
        this.models.set(vid, pose.model);
        if (pose.cd !== undefined || pose.fi || pose.bt) this.lastDamage.set(vid, damage(pose.cd ?? 100, !!pose.fi, !!pose.bt));
        else this.lastDamage.delete(vid);
      }
    }
    return changed;
  }

  /** Lets go of what player `id` drives, but `keep`, leaving it where it was, as it was. */
  private release(id: string, keep?: string, now = this.clock) {
    let changed = false;
    for (const v of this.vehicles.values())
      if (v.by === id && v.id !== keep) {
        const at = this.lastAt.get(v.id),
          dm = this.lastDamage.get(v.id);
        this.vehicles.set(v.id, { id: v.id, by: null, ...ownership(v), ...(this.trailers.has(v.id) ? { trailer: this.trailers.get(v.id) } : {}), ...(at ? { at } : {}), ...(dm ? { dm } : {}) });
        this.touched.set(v.id, now);
        changed = true;
      }
    return changed;
  }

  /** Lets go of player `id`'s oldest own vehicles left somewhere, past `ownVehicles` of them. */
  private keepOwn(id: string) {
    const mine = [...this.vehicles.values()].filter((v) => v.own === id);
    const left = mine.filter((v) => v.by === null).sort((a, b) => (this.touched.get(a.id) ?? 0) - (this.touched.get(b.id) ?? 0));
    for (const v of left.slice(0, Math.max(0, mine.length - lobbyRules.ownVehicles))) this.forget(v.id);
  }

  private forget(vid: string) {
    this.vehicles.delete(vid);
    this.touched.delete(vid);
    this.lastAt.delete(vid);
    this.trailers.delete(vid);
    this.lastDamage.delete(vid);
    this.models.delete(vid);
  }

  /** Every vehicle a player drove and left standing somewhere, with its model, for the server's town to steer round. */
  standing(): StandingVehicle[] {
    const out: StandingVehicle[] = [];
    for (const v of this.vehicles.values()) {
      const model = v.m ?? this.models.get(v.id);
      if (v.by === null && v.at && model) out.push({ id: v.id, model, at: v.at, ...(v.trailer ? { trailer: v.trailer } : {}) });
    }
    return out;
  }

  /**
   * A player's device saw town vehicle `vid`, standing idle, damaged to `dm`. Only worse
   * counts (a copy mended out of one device's sight mends nobody else's), and none while
   * someone drives it. True if anything changed.
   */
  record(vid: string, dm: VehicleDamage, now = this.clock): boolean {
    const v = this.vehicles.get(vid);
    if (v && v.by !== null) return false;
    if (!v && this.vehicles.size >= lobbyRules.vehicleRecords) return false;
    const old = v?.dm;
    const next = damage(Math.min(old?.cd ?? 100, dm.cd), !!(old?.fi || dm.fi), !!(old?.bt || dm.bt));
    if (old && old.cd === next.cd && !!old.fi === !!next.fi && !!old.bt === !!next.bt) return false;
    this.vehicles.set(vid, { id: vid, by: null, ...(v ? ownership(v) : {}), ...(v?.at ? { at: v.at, ...(v.trailer ? { trailer: v.trailer } : {}) } : {}), dm: next });
    this.touched.set(vid, now);
    return true;
  }

  /** Player `owner`'s own vehicle `vid` (as their device names it), if they've left it standing. */
  leftBy(owner: string, vid: string): SharedVehicle | undefined {
    const v = this.vehicles.get(`${owner}-${vid}`);
    return v?.own === owner && v.by === null ? v : undefined;
  }

  /**
   * Player `id`'s device says their own vehicle `vid`, left standing, was damaged to `dm` (by
   * another player's hit, say) and stands at `at` now. Only worse damage counts. True if anything changed.
   */
  recordOwn(id: string, vid: string, dm: VehicleDamage, at?: SharedVehicle['at']): boolean {
    const v = this.leftBy(id, vid);
    if (!v) return false;
    const old = v.dm;
    const next = damage(Math.min(old?.cd ?? 100, dm.cd), !!(old?.fi || dm.fi), !!(old?.bt || dm.bt));
    const worse = !old || old.cd !== next.cd || !!old.fi !== !!next.fi || !!old.bt !== !!next.bt;
    const moved = !!at && (!v.at || Math.hypot(at[0] - v.at[0], at[1] - v.at[1], at[2] - v.at[2]) > 0.05);
    if (!worse && !moved) return false;
    this.vehicles.set(v.id, { ...v, ...(moved ? { at } : {}), dm: next });
    if (moved) this.lastAt.set(v.id, at!);
    this.lastDamage.set(v.id, next);
    return true;
  }

  /** Town vehicles left alone for `vehicleRecord` seconds go home, mended, for everyone. True if any did. */
  expireVehicles(now: number): boolean {
    let changed = false;
    for (const [vid, at] of this.touched)
      if (now - at > lobbyRules.vehicleRecord && this.vehicles.get(vid)?.by === null && this.vehicles.get(vid)?.own === undefined) {
        this.forget(vid);
        changed = true;
      }
    return changed;
  }

  /** Takes a seat, or takes back the seat this token held. */
  join(token: string, name: string, now: number): JoinResult {
    this.clock = now;
    const mine = this.seats.find((s) => s.token === token);
    if (mine) {
      mine.leftAt = null;
      return { ok: true, id: mine.id, returning: true };
    }
    if (this.seats.length >= lobbyRules.maxPlayers) return fail(`The game is full (${lobbyRules.maxPlayers} players).`);
    const seat: Seat = { id: 'p' + this.nextId++, token, name: '', team: null, ready: false, away: false, look: null, leftAt: null, said: [] };
    seat.name = this.unique(cleanName(name), seat);
    if (this.mode === 'ctf') seat.team = this.smallerTeam();
    // The first one into an empty lobby brings their clock.
    if (!this.seats.length) this.seeder = seat.id;
    this.seats.push(seat);
    this.host ??= seat.id;
    this.announce(`${seat.name} joined.`);
    return { ok: true, id: seat.id, returning: false };
  }

  /** The connection dropped: keep the seat for a while. */
  disconnect(id: string, now: number) {
    const seat = this.seat(id);
    if (seat && seat.leftAt === null) seat.leftAt = now;
    this.release(id);
    this.clock = now;
    for (const line of this.match?.leave(id, now) ?? []) this.announce(line);
  }

  // Matches (src/net/match.ts)

  private teamOf = (id: string) => this.seat(id)?.team ?? null;

  /** Player `id` is at `pose`: flags are taken, returned and captured. True if anything changed. */
  matchPose(id: string, pose: NetPose, now: number) {
    if (!this.match || !this.seat(id)) return false;
    this.clock = now;
    const lines = this.match.pose(id, this.teamOf, { x: pose.x, y: pose.y, z: pose.z }, now);
    for (const line of lines) this.announce(line);
    return lines.length > 0;
  }

  /** Player `id` was knocked out, by `by` if anyone. */
  down(id: string, by: string | null, now: number) {
    if (!this.match || !this.seat(id)) return false;
    this.clock = now;
    for (const line of this.match.down(id, by && this.seat(by) ? by : null, this.teamOf, now)) this.announce(line);
    return true;
  }

  /** Does a hit from `from` (at `a`) on `to` (at `b`) count? */
  hitOk(from: string, to: string, damage: number, weapon: string, a: { x: number; z: number }, b: { x: number; z: number }, now: number) {
    return !!this.match && !!this.seat(from) && !!this.seat(to) && this.match.hitOk(from, to, damage, weapon, a, b, this.teamOf, now);
  }

  /** The match clock: flags going home, the result, and back to the lobby after it. True if anything changed. */
  tickMatch(now: number) {
    if (!this.match) return false;
    this.clock = now;
    const t = this.match.tick(now);
    for (const line of t.announce) this.announce(line);
    if (t.done) {
      this.match = null;
      this.playing = false;
      this.unready();
      return true;
    }
    return t.announce.length > 0;
  }

  /** Frees seats away for too long; true if any were. */
  expire(now: number): boolean {
    this.clock = now;
    const gone = this.seats.filter((s) => s.leftAt !== null && now - s.leftAt >= lobbyRules.grace);
    for (const seat of gone) this.remove(seat);
    return gone.length > 0;
  }

  /** Gives up the seat at once. */
  leave(id: string, now: number) {
    this.clock = now;
    const seat = this.seat(id);
    if (seat) this.remove(seat);
  }

  rename(id: string, name: string): Result {
    const seat = this.seat(id);
    if (!seat) return fail('Not in the lobby.');
    seat.name = this.unique(cleanName(name), seat);
    return ok;
  }

  setMode(id: string, mode: GameMode): Result {
    const refused = this.hostCheck(id, true);
    if (refused) return refused;
    if (!(mode in modeNames)) return fail('Unknown game type.');
    if (mode === this.mode) return ok;
    this.mode = mode;
    for (const seat of this.seats) seat.team = null;
    if (mode === 'ctf') for (const seat of this.seats) seat.team = this.smallerTeam();
    this.unready();
    return ok;
  }

  setArena(id: string, arena: ArenaId): Result {
    const refused = this.hostCheck(id, true);
    if (refused) return refused;
    if (!(arena in arenaNames)) return fail('Unknown arena.');
    if (arena !== this.arena) {
      this.arena = arena;
      this.unready();
    }
    return ok;
  }

  setTeam(id: string, team: Team): Result {
    const seat = this.seat(id);
    if (!seat) return fail('Not in the lobby.');
    if (this.mode !== 'ctf') return fail('Teams are for capture the flag.');
    if (!teams.includes(team)) return fail('Unknown team.');
    // Mid-game, a flag carrier switching sides would hold their own team's flag.
    if (this.playing) return fail('Teams are set until the game ends.');
    seat.team = team;
    return ok;
  }

  /** Deals everyone out to Red and Blue at random, as evenly as possible. */
  shuffle(id: string, rand: () => number = Math.random): Result {
    const refused = this.hostCheck(id, true);
    if (refused) return refused;
    if (this.mode !== 'ctf') return fail('Teams are for capture the flag.');
    const order = this.seats.map((seat) => ({ seat, key: rand() })).sort((a, b) => a.key - b.key);
    order.forEach(({ seat }, i) => (seat.team = teams[i % 2]));
    return ok;
  }

  setReady(id: string, ready: boolean): Result {
    const seat = this.seat(id);
    if (!seat) return fail('Not in the lobby.');
    seat.ready = ready === true;
    return ok;
  }

  start(id: string, now = this.clock): Result {
    this.clock = now;
    const refused = this.hostCheck(id, true);
    if (refused) return refused;
    const here = this.seats.filter((s) => s.leftAt === null);
    const waiting = here.filter((s) => !s.ready).map((s) => s.name);
    if (waiting.length) return fail(`Waiting for ${list(waiting)} to be ready.`);
    if (this.mode === 'ctf' && !teams.every((t) => here.some((s) => s.team === t))) return fail('Each team needs at least one player.');
    this.playing = true;
    if (this.mode !== 'coop')
      this.match = new Match(this.mode, this.arena, this.clock, this.arenas[this.arena], (pid) => this.seat(pid)?.name ?? 'Someone');
    const starter = this.seat(id)!.name;
    this.announce(`${starter} started ${modeNames[this.mode]}${this.mode === 'coop' ? '' : ' at ' + arenaNames[this.arena]}.`);
    return ok;
  }

  end(id: string): Result {
    const refused = this.hostCheck(id, false);
    if (refused) return refused;
    if (!this.playing) return fail('No game is running.');
    this.playing = false;
    this.match = null;
    this.unready();
    this.announce(`${this.seat(id)!.name} ended the game.`);
    return ok;
  }

  setLook(id: string, look: Record<string, string | number | boolean>): Result {
    const seat = this.seat(id);
    if (!seat) return fail('Not in the lobby.');
    seat.look = look;
    return ok;
  }

  /** Tells everyone that `id` went to `to`; counts against the chat limit. */
  went(id: string, to: string, now: number): Result {
    const seat = this.seat(id),
      target = this.seat(to);
    if (!seat || !target || seat === target) return fail('No one to go to.');
    if (this.playing && this.mode !== 'coop') return fail('Not during a match.');
    if (!this.spend(seat, now)) return fail('Slow down.');
    this.clock = now;
    this.announce(`${seat.name} went to ${target.name}.`);
    return ok;
  }

  say(id: string, text: string, now: number): Result {
    const seat = this.seat(id);
    if (!seat) return fail('Not in the lobby.');
    if (typeof text !== 'string') return fail('Nothing to say.');
    const line = [...text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()].slice(0, lobbyRules.chatLength).join('');
    if (!line) return fail('Nothing to say.');
    if (!this.spend(seat, now)) return fail('Slow down.');
    this.clock = now;
    this.add({ from: seat.name, text: line, time: now });
    return ok;
  }

  // ---------------------------------------------------------------------------------------

  /** Takes one of the seat's 5 messages per 5 seconds; false if none is left. */
  private spend(seat: Seat, now: number) {
    seat.said = seat.said.filter((t) => now - t < lobbyRules.chatWindow);
    if (seat.said.length >= lobbyRules.chatBurst) return false;
    seat.said.push(now);
    return true;
  }

  private seat(id: string) {
    return this.seats.find((s) => s.id === id);
  }

  /** A refusal unless `id` is the host (and, for `lobbyOnly`, no game is running). */
  private hostCheck(id: string, lobbyOnly: boolean) {
    if (!this.seat(id) || this.host !== id) return hostOnly;
    if (lobbyOnly && this.playing) return fail('End the game first.');
    return null;
  }

  private remove(seat: Seat) {
    for (const line of this.match?.leave(seat.id, this.clock) ?? []) this.announce(line);
    this.seats.splice(this.seats.indexOf(seat), 1);
    this.release(seat.id);
    // Their own vehicles go with them.
    for (const v of [...this.vehicles.values()]) if (v.own === seat.id) this.forget(v.id);
    this.announce(`${seat.name} left.`);
    if (this.host === seat.id) {
      // The longest-seated who's here (anyone, if all are away).
      const next = this.seats.find((s) => s.leftAt === null) ?? this.seats[0];
      this.host = next?.id ?? null;
      if (next) this.announce(`${next.name} is now the host.`);
    }
    if (!this.seats.length) {
      this.playing = false;
      this.match = null;
      this.chat.length = 0;
    }
  }

  private unique(name: string, self: Seat) {
    const taken = new Set(this.seats.filter((s) => s !== self).map((s) => s.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const suffix = ' ' + n;
      const candidate = [...name].slice(0, lobbyRules.nameLength - suffix.length).join('').trim() + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private smallerTeam(): Team {
    const count = (t: Team) => this.seats.filter((s) => s.team === t).length;
    return count('blue') < count('red') ? 'blue' : 'red';
  }

  private unready() {
    for (const seat of this.seats) seat.ready = false;
  }

  /** Tells everyone what player `id` did: "Sam started the island story." */
  tell(id: string, did: string) {
    const seat = this.seat(id);
    if (seat) this.announce(`${seat.name} ${did}`);
    return !!seat;
  }

  private announce(text: string) {
    this.add({ from: null, text, time: this.clock });
  }

  private add(line: ChatLine) {
    this.chat.push(line);
    this.total++;
    if (this.chat.length > lobbyRules.chatKept) this.chat.splice(0, this.chat.length - lobbyRules.chatKept);
  }
}

/** Damage as kept: the flags only when set. */
function damage(cd: number, fi: boolean, bt: boolean): VehicleDamage {
  return { cd: Math.max(0, Math.min(100, Math.round(cd))), ...(fi ? { fi: 1 as const } : {}), ...(bt ? { bt: 1 as const } : {}) };
}
