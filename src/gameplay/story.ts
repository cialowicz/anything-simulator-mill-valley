// "The Night Things": the story that ties Mill Valley together. Six people give missions in
// order (scouting, slime samples, gearing up, defending the school, and destroying the nest
// on Mt. Tamalpais), while first-aid kits, golden acorns and discoveries wait around town.
// Then its second act, "The Tide Things" (specs/49-the-tide-things.md), out on the coast.
// Progress is saved in the browser after every change.
import type { Monsters } from './monsters';
import { StoryWorld } from './story-world';
import { mergeProgress } from '../net/party';
import type { PartyWorld } from '../net/lobby';

/** Co-op: where this device's story changes go, and the samples it picks up. */
export interface PartyLink {
  send(progress: Progress): void;
  takeGoo(id: number): void;
}
import type { Simulation } from './simulation';
import { linesFor, storyTeller, type Line } from './dialogue';
import { armed } from './garage';
import { saveKeys } from './saves';
import { climbCheckpoint, climbRules, slickGrip, type ClimbFight } from './climb';
import { KaiRide, kaiRules } from './kai';
import { FrankRide, GlowCalls, spotGlow, type Glow } from './glow-watch';
import { actOneOver, stepIds, type StepId } from './story-steps';
import { Radio, type Drive } from './drives';
import { sendoffs } from './rides';
import { tripFrom, type Trip } from './trips';
import { NestFx, nestRules, type NestView } from './nest-fight';
import { poolRules, type PoolsMap } from './tide-pools';
import { afterTidePools, clutchLines, clutchState, type ClutchState } from './last-clutch';
import type { BayMap } from './run-the-bay';
import { DeeRide, diveLines, diveRules, type DiveMap } from './the-dive';
import type { MotherMap, MotherView } from './tide-mother';
import { V3 } from '../physics/math';

export const characterIds = ['mayor', 'scientist', 'mechanic', 'coach', 'ranger', 'pilot'] as const;
export type CharacterId = (typeof characterIds)[number];
export { stepIds, actOneOver, inActTwo, actTwoSteps, actTwoMissions, actOneMissions, onMayoralBusiness, type StepId } from './story-steps';
export type ItemId = 'goo' | 'firstAid' | 'acorn';

/** Short names for objectives, full names for conversations. */
export const characterNames: Record<CharacterId, { short: string; full: string; place: string }> = {
  mayor: { short: 'Mayor Rosa', full: 'Mayor Rosa Alvarez', place: 'Lytton Square' },
  scientist: { short: 'Dr. Patel', full: 'Dr. Priya Patel', place: 'the library' },
  mechanic: { short: 'Dee', full: 'Dee Okafor, mechanic', place: 'the garage' },
  coach: { short: 'Coach Sam', full: 'Coach Sam Lee', place: 'Tam Valley Elementary' },
  ranger: { short: 'Ranger Kai', full: 'Ranger Kai Moana', place: 'the Old Railroad Grade' },
  pilot: { short: 'Pilot Frank', full: 'Pilot Frank Fontaine', place: 'the airfield' },
};

export const missionTitles: Record<StepId, string> = {
  meet: 'Strange Things',
  scout: 'Sightings',
  report: 'Report',
  samples: 'Samples',
  gear: 'Gear Up',
  defend: 'Hold the Line',
  source: 'The Source',
  nest: 'The Nest',
  home: 'Home',
  done: 'Mill Valley is safe (mostly)',
  sea: 'Sea Smell',
  glow: 'Glow Watch',
  pools: 'Tide Pools',
  boat: "Dee's Boat",
  bay: 'Run the Bay',
  dive: 'The Dive',
  mother: 'The Tide Mother',
  homecoming: 'Homecoming',
  over: 'The bay is safe',
};

export const storyRules = {
  storageKey: saveKeys.story.key,
  /** Reach to talk, see a sighting, discover a place, and pick things up (on foot, by car). */
  talk: 3,
  sighting: 15,
  /** A sighting counts only this close above the ground or water below you, m: not flown over. */
  sightingHeight: 10,
  discover: 30,
  pickup: { foot: 1.5, car: 3 },
  samples: 3,
  aid: { heal: 50, keep: 3, auto: 30 },
  aidRespawn: 120,
  gooLife: 60,
  /** The slime group by the creek appears when you're this close. */
  creek: 600,
  wave: { size: 12, start: 120, yard: 40, fail: 3 },
  /** Within this of the nest, m, the objective is the nest itself, not the climb. */
  nearNest: 150,
  nest: { appear: 400, near: 100, every: 10, helpers: 6 },
  rewardEvery: 10,
  /** A knockout in a fight wakes you beside your car if it stands within this of the fight, m. */
  checkpoint: 2000,
  gold: 0xd4af37,
  /** After the ending, everyone stays gathered until you're this far from the square, m. */
  gathered: 350,
  /** The Golden Pickle's plaque reads within this, m, and again once you've been `again` away. */
  plaque: { read: 4, again: 10 },
};

/** What you see at each sighting (specs/22-story.md#the-missions). */
export const sightingClues: Record<string, string> = {
  'Claw marks': 'Deep scratches across the road, heading for the hills.',
  'A slime trail': 'Still wet, and it smells like pickles!',
  'A smashed fence': 'Something really big went straight through it.',
};

export interface Place {
  x: number;
  z: number;
}

/** Where everything in the story is. */
export interface StoryMap {
  characters: Record<CharacterId, Place & { yaw: number }>;
  /** Each on a road, and which way it runs there (unit), for what's drawn. */
  sightings: (Place & { name: string; dx?: number; dz?: number })[];
  slimeCreek: Place;
  school: Place & { radius: number };
  waveStarts: Place[];
  nest: Place;
  /** The fights on the way up the Old Railroad Grade, in order (src/gameplay/climb.ts). */
  climb: ClimbFight[];
  /** Where everyone stands at the ending, round Mayor Rosa at Lytton Square (specs/22-story.md#the-ending). */
  gathering: Record<CharacterId, Place & { yaw: number }>;
  /** Where the Golden Pickle stands. */
  keepsake: Place;
  /** The second act's green glows on the coast's beaches (specs/49-the-tide-things.md#glow-watch). */
  glows: Glow[];
  /** Tide Pools' beach at Muir Beach (specs/49-the-tide-things.md#tide-pools). */
  pools: PoolsMap;
  /** The Last Clutch up Redwood Creek (specs/55-muir-woods.md#the-last-clutch), if the map has Muir Woods. */
  clutch?: Place | null;
  /** Run the Bay's rafts, Kai's spot on the dock, and the Sea Pickle (specs/49-the-tide-things.md#run-the-bay). */
  bay: BayMap;
  /** The Dive's pods off Fort Baker, Dee's spot on the dock, and where a knockout wakes you (specs/49-the-tide-things.md#the-dive). */
  dive: DiveMap;
  /** The Tide Mother's three stages on the bay, the swims between, and the shore (specs/49-the-tide-things.md#the-tide-mother). */
  mother: MotherMap;
  /** The long drives, with their ambushes (src/gameplay/drives.ts). */
  drives: Drive[];
  discoveries: (Place & { id: string; name: string })[];
  acorns: Place[];
  aid: Place[];
}

export interface Progress {
  step: StepId;
  /** Sightings checked, by index. */
  sightings: number[];
  items: { goo: number; firstAid: number };
  /** Golden acorns found, by index. */
  acorns: number[];
  /** Discoveries made, by id, oldest first. */
  found: string[];
  /** In co-op, which run of the party's story this is (src/net/party.ts). */
  run?: number;
  /**
   * Whoever starts the mission has told you what's coming: on Hold the Line, Coach Sam (so the
   * wave comes once you're there); on Glow Watch, Pilot Frank (so the night and the watch begin).
   */
  rallied?: boolean;
  /** The Nest: the fights on the climb won so far, by index (specs/22-story.md#the-climb). */
  climb?: number[];
  /** Glow Watch: the green glows spotted so far, by index (specs/49-the-tide-things.md#glow-watch). */
  glows?: number[];
  /** Tide Pools: the egg clusters smashed so far, by index (specs/49-the-tide-things.md#tide-pools). */
  eggs?: number[];
  /** Run the Bay: the rafts sunk so far, by index (specs/49-the-tide-things.md#run-the-bay). */
  rafts?: number[];
  /** The Dive: the pods popped so far, by index (specs/49-the-tide-things.md#the-dive). */
  pods?: number[];
  /** The Tide Mother: the stages won so far, 1–2 (specs/49-the-tide-things.md#the-tide-mother). */
  tide?: number;
  /** The Last Clutch up Redwood Creek smashed, at any step after Tide Pools (specs/55-muir-woods.md#the-last-clutch). */
  clutch?: true;
}

export interface Pickup {
  id: number;
  item: ItemId;
  x: number;
  z: number;
  /** Goo melts away at this time. */
  expires?: number;
  /** The acorn or first-aid spot it belongs to. */
  slot?: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Slime samples' pickup ids start here, apart from acorns and first-aid kits. */
const gooIds = 1_000_000;

export const freshProgress = (): Progress => ({ step: 'meet', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [], found: [] });

const isCount = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** The saved story, or a fresh one if there's nothing readable. */
/**
 * The saved story, keeping whatever in it is good and dropping only what isn't: a step that's
 * been renamed starts the missions over, but the acorns and discoveries stay (one bad field
 * used to throw the whole save away, and the next save made it so).
 */
export function loadProgress(storage: StorageLike | undefined): Progress {
  try {
    const raw = storage?.getItem(storyRules.storageKey);
    if (!raw) return freshProgress();
    const p = JSON.parse(raw);
    if (typeof p !== 'object' || p === null) return freshProgress();
    const list = <T>(v: unknown, ok: (x: unknown) => boolean) => [...new Set<T>(Array.isArray(v) ? (v.filter(ok) as T[]) : [])];
    const count = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0);
    return {
      step: stepIds.includes(p.step) ? p.step : 'meet',
      sightings: list<number>(p.sightings, (v) => isCount(v, 2)),
      items: { goo: count(p.items?.goo, 999), firstAid: count(p.items?.firstAid, storyRules.aid.keep) },
      acorns: list<number>(p.acorns, (v) => isCount(v, 999)),
      found: list<string>(p.found, (v) => typeof v === 'string'),
      ...(rallySteps.includes(p.step) && p.rallied === true ? { rallied: true } : {}),
      ...(p.step === 'nest' && Array.isArray(p.climb) ? { climb: list<number>(p.climb, (v) => isCount(v, climbRules.at.length - 1)) } : {}),
      ...(p.step === 'glow' && Array.isArray(p.glows) ? { glows: list<number>(p.glows, (v) => isCount(v, 2)) } : {}),
      ...(p.step === 'pools' && Array.isArray(p.eggs) ? { eggs: list<number>(p.eggs, (v) => isCount(v, 2)) } : {}),
      ...(p.step === 'bay' && Array.isArray(p.rafts) ? { rafts: list<number>(p.rafts, (v) => isCount(v, 2)) } : {}),
      ...(p.step === 'dive' && Array.isArray(p.pods) ? { pods: list<number>(p.pods, (v) => isCount(v, 2)) } : {}),
      ...(p.step === 'mother' && isCount(p.tide, 2) && p.tide ? { tide: p.tide } : {}),
      ...(stepIds.includes(p.step) && afterTidePools(p.step) && p.clutch === true ? { clutch: true as const } : {}),
    };
  } catch {
    return freshProgress();
  }
}

/** The missions whose giver's talk starts them (`rallied`). */
const rallySteps: readonly StepId[] = ['defend', 'glow', 'pools', 'boat', 'dive', 'mother'];

export function saveProgress(storage: StorageLike | undefined, progress: Progress) {
  try {
    const { climb, glows, eggs, rafts, pods, tide, ...rest } = progress;
    storage?.setItem(
      storyRules.storageKey,
      JSON.stringify({ ...rest, found: [...new Set(progress.found)], ...(progress.step === 'nest' && climb ? { climb } : {}), ...(progress.step === 'glow' && glows ? { glows } : {}), ...(progress.step === 'pools' && eggs ? { eggs } : {}), ...(progress.step === 'bay' && rafts ? { rafts } : {}), ...(progress.step === 'dive' && pods ? { pods } : {}), ...(progress.step === 'mother' && tide ? { tide } : {}) }),
    );
  } catch {
    // Storage blocked or full: the story carries on unsaved.
  }
}

export class Story {
  progress: Progress;
  /** Acorns and first-aid kits on the ground (slime samples are the world's). */
  private own: Pickup[] = [];
  /** Your character's name, for the lines that use it. */
  heroName = 'friend';
  /** Playing as a superhero (no seat for Kai). */
  hero = false;
  /** Whether coming near a place discovers it: off with `?discover=off` (specs/22-story.md#items-and-discoveries). */
  discovering = true;
  /** Called after anything the journal shows changes. */
  onChange?: () => void;
  private nextPickup = 0;
  private aidTimers: number[];
  private storage?: StorageLike;
  private monsters?: Monsters;
  /** The story's monsters, run here (single player): slimes, the wave and the nest. */
  readonly world: StoryWorld | null;
  /** Co-op: the party's story is shared through this; null in single player. */
  private link: PartyLink | null = null;
  /** Co-op with the shared town: the story's monsters as the server runs them. */
  private remote: PartyWorld | null = null;
  /** Ranger Kai, riding along up the grade (specs/22-story.md#ranger-kai-rides-along). */
  readonly kai = new KaiRide();
  /** His shots since the screen last drew them. */
  kaiShots: { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; hit: boolean }[] = [];
  /** Co-op: whether another player has Kai with them, and telling the party whether you have him. */
  kaiLink: { taken(): boolean; hold(mine: boolean): void } | null = null;
  /** Pilot Frank, riding along on Glow Watch (specs/49-the-tide-things.md#glow-watch). */
  readonly frank = new FrankRide();
  /** Co-op: whether another player has Frank with them, and telling the party whether you have him. */
  frankLink: { taken(): boolean; hold(mine: boolean): void } | null = null;
  /** Dee, holding the boat on The Dive (specs/49-the-tide-things.md#the-dive). */
  readonly dee = new DeeRide();
  /** Co-op: whether another player has Dee with them, and telling the party whether you have her. */
  deeLink: { taken(): boolean; hold(mine: boolean): void } | null = null;
  /** Where a skipped drive sets you down: beside whoever's next, or the nearest place to the mission (the menu's Continue). */
  landing: (() => (Place & { yaw: number }) | null) | null = null;
  /** The last car you drove, to come along when you skip a drive, and whether you're skipping one now. */
  private lastCar: string | null = null;
  private skipping = false;
  /** What whoever's riding with you has yet to say about winning. */
  private sendoff: CharacterId | null = null;
  /** The Dive's spot called out, this time out. */
  private diveTold = false;
  /** The calls pointing to the next glow. */
  private readonly glowCalls = new GlowCalls();
  /** The goo's grip, worked out again when the climb changes. */
  private goo: { key: string; grip: (x: number, z: number) => number } | null = null;
  /** The nest fight as this device sees it: lobs in the air, puddles, slams (specs/22-story.md#the-nest-fight). */
  readonly nestFx = new NestFx();
  /** The calls on the long drives (specs/22-story.md#on-the-road). */
  private readonly radio = new Radio();
  /** The story's clock, for the puddles. */
  private clock = 0;
  get clockTime() {
    return this.clock;
  }

  /** Playing the party's story in co-op. */
  get inParty() {
    return this.link !== null;
  }

  constructor(
    readonly map: StoryMap,
    options: { storage?: StorageLike; monsters?: Monsters } = {},
  ) {
    this.storage = options.storage;
    this.monsters = options.monsters;
    this.world = options.monsters ? new StoryWorld(map, options.monsters) : null;
    this.progress = loadProgress(this.storage);
    this.aidTimers = map.aid.map(() => 0);
    this.placePickups();
    this.world?.calm(actOneOver(this.progress.step));
  }

  /** Everything to pick up: acorns, first-aid kits and slime samples. */
  get pickups(): Pickup[] {
    // Slime samples only while the mission wants them.
    const source = this.progress.step !== 'samples' ? [] : this.remote ? this.remote.goo : (this.world?.goo ?? []);
    const goo = source.map((g): Pickup => ({ id: gooIds + g.id, item: 'goo', x: g.x, z: g.z }));
    return [...this.own, ...goo];
  }

  /**
   * Co-op starts: the story plays from the party's progress, its changes go through `link`, and
   * the single-player save is left alone. First-aid kits stay your own.
   */
  joinParty(progress: Progress, link: PartyLink) {
    const aid = this.progress.items.firstAid;
    this.link = link;
    this.world?.reset();
    this.progress = { ...structuredClone(progress), items: { goo: progress.items.goo, firstAid: aid } };
    this.placePickups();
    this.world?.calm(actOneOver(this.progress.step));
    this.onChange?.();
  }

  /**
   * The party's progress and its monsters, from the server: merged with this device's own
   * (which may be a step ahead, not yet heard). True if the party moved on to a new mission.
   */
  partyUpdate(progress: Progress, world: PartyWorld | null) {
    if (!this.link) return false;
    const before = this.progress;
    const merged = mergeProgress(before, progress);
    const moved = merged.step !== before.step;
    const changed = JSON.stringify(merged) !== JSON.stringify({ ...before, items: { ...before.items, firstAid: 0 } });
    this.progress = { ...merged, items: { goo: merged.items.goo, firstAid: before.items.firstAid } };
    // The server runs the story's monsters: none here.
    if (world && !this.remote) this.world?.reset();
    this.remote = world;
    if (changed) {
      this.own = this.own.filter((p) => p.item !== 'acorn' || !this.progress.acorns.includes(p.slot!));
      this.world?.calm(actOneOver(this.progress.step));
      this.onChange?.();
    }
    return moved;
  }

  /** Co-op ends: back to your own story, as saved. */
  leaveParty() {
    if (!this.link) return;
    this.kai.reset();
    this.frank.reset();
    this.dee.reset();
    this.link = null;
    this.remote = null;
    this.world?.reset();
    this.progress = loadProgress(this.storage);
    this.placePickups();
    this.world?.calm(actOneOver(this.progress.step));
    this.onChange?.();
  }

  private placePickups() {
    this.own = [];
    this.map.acorns.forEach((a, i) => {
      if (!this.progress.acorns.includes(i)) this.own.push({ id: this.nextPickup++, item: 'acorn', x: a.x, z: a.z, slot: i });
    });
    this.map.aid.forEach((a, i) => this.own.push({ id: this.nextPickup++, item: 'firstAid', x: a.x, z: a.z, slot: i }));
  }

  private changed() {
    if (this.link) this.link.send(structuredClone(this.progress));
    else saveProgress(this.storage, this.progress);
    this.onChange?.();
  }

  private advance(step: StepId, sim: Simulation, news?: string) {
    // The ending's over: everyone stays for the party (specs/22-story.md#the-ending).
    // And the second act's (specs/49-the-tide-things.md#homecoming).
    if ((this.progress.step === 'home' && step === 'done') || (this.progress.step === 'homecoming' && step === 'over')) {
      this.lingering = true;
      this.lastStep = step;
    }
    this.progress.step = step;
    delete this.progress.rallied;
    delete this.progress.climb;
    delete this.progress.glows;
    delete this.progress.eggs;
    delete this.progress.rafts;
    delete this.progress.pods;
    delete this.progress.tide;
    if (news) sim.message(news, 4);
    this.world?.calm(actOneOver(step));
    this.changed();
  }

  /** After the ending, everyone stays gathered at the square until you go away. */
  private lingering = false;
  private lastStep: StepId | null = null;
  /** The Golden Pickle's plaque has been read on this visit. */
  private plaqueRead = false;

  /** Where someone stands now: at their place, or gathered round Rosa for the ending. */
  placeOf(id: CharacterId): Place & { yaw: number } {
    const step = this.progress.step;
    // Kai waits on the dock by the Sea Pickle on Run the Bay (specs/49-the-tide-things.md#run-the-bay).
    if (id === 'ranger' && step === 'bay') return this.map.bay.kai;
    // Dee waits on the dock at Schoonmaker Point on The Dive (specs/49-the-tide-things.md#the-dive).
    if (id === 'mechanic' && step === 'dive') return this.map.dive.dee;
    // And on the finale (specs/49-the-tide-things.md#the-tide-mother).
    if (id === 'ranger' && step === 'mother') return this.map.bay.kai;
    const gathered = step === 'home' || step === 'homecoming' || ((step === 'done' || step === 'over') && this.lingering);
    return gathered ? this.map.gathering[id] : this.map.characters[id];
  }

  /** Whether the Golden Pickle stands in the square: from the first act's end on. */
  get keepsake() {
    return actOneOver(this.progress.step);
  }

  /** The story holds the night: Glow Watch, once Frank has briefed you (specs/49-the-tide-things.md#the-missions). */
  get nightHeld() {
    const p = this.progress;
    return ((p.step === 'glow' || p.step === 'mother') && p.rallied === true) || p.step === 'bay';
  }

  /** How the Tide Mother stands, from the story world here or the server's (specs/49-the-tide-things.md#the-tide-mother). */
  motherView(): MotherView | null {
    if (this.progress.step !== 'mother') return null;
    return this.remote ? (this.remote.mother ?? null) : (this.world?.mother() ?? null);
  }

  /** The Sea Pickle is at Schoonmaker Point Marina: from Dee's briefing on, for good (specs/49-the-tide-things.md#dees-boat). */
  get pickleReady() {
    const p = this.progress;
    return stepIds.indexOf(p.step) > stepIds.indexOf('boat') || (p.step === 'boat' && p.rallied === true);
  }

  /** The mission is flown (Glow Watch, once briefed): its objective shows in the air, in place of the flying hints. */
  get flown() {
    return this.progress.step === 'glow' && this.progress.rallied === true;
  }

  /** Someone is away from their place, riding along with you or (in co-op) someone else. */
  away(id: CharacterId) {
    if (id === 'ranger') return this.kaiAway;
    if (id === 'pilot') return this.frank.with || (this.frankLink?.taken() ?? false);
    if (id === 'mechanic') return this.dee.with || (this.deeLink?.taken() ?? false);
    return false;
  }

  /** Kai isn't at his place: he's with you, or (in co-op) with someone else. */
  get kaiAway() {
    return this.kai.with || (this.kaiLink?.taken() ?? false);
  }

  /** Kai rides along: on The Nest, and on Tide Pools once Coach Sam has briefed you (specs/49-the-tide-things.md#tide-pools). */
  get kaiOn() {
    const p = this.progress;
    return p.step === 'nest' || ((p.step === 'pools' || p.step === 'mother') && p.rallied === true) || p.step === 'bay';
  }

  /** How well a tire grips at (x, z), as a share: a quarter on the climb's goo (specs/22-story.md#the-climb). */
  gripAt(x: number, z: number) {
    const p = this.progress;
    const key = p.step === 'nest' ? `nest:${(p.climb ?? []).join(',')}` : '';
    if (this.goo?.key !== key) this.goo = { key, grip: slickGrip(this.map, p) };
    return Math.min(this.goo.grip(x, z), this.nestFx.grip(x, z, this.clock));
  }

  /** The nest fight, from the story world here or the server's. */
  boss(): NestView | null {
    if (this.progress.step !== 'nest') return null;
    return this.remote ? (this.remote.boss ?? null) : (this.world?.boss() ?? null);
  }

  /** Starts the story over: the missions and items, keeping the golden acorns and discoveries. */
  reset() {
    this.kai.reset();
    this.kaiLink?.hold(false);
    this.frank.reset();
    this.frankLink?.hold(false);
    this.dee.reset();
    this.deeLink?.hold(false);
    this.world?.reset();
    this.progress = { ...freshProgress(), acorns: this.progress.acorns, found: this.progress.found };
    this.placePickups();
    this.changed();
  }

  // -------------------------------------------------------------------------------------
  // People

  /** Someone within reach on foot, to talk to with E, and how far away. */
  talkable(sim: Simulation): { id: CharacterId; distance: number; name: string } | undefined {
    if (sim.mode !== 'foot' || sim.helpless) return;
    const w = sim.walker;
    let best: { id: CharacterId; distance: number; name: string } | undefined;
    for (const id of characterIds) {
      if (this.away(id)) continue;
      const c = this.placeOf(id);
      const d = Math.hypot(c.x - w.x, c.z - w.z);
      if (d <= (best?.distance ?? storyRules.talk)) best = { id, distance: d, name: characterNames[id].short };
    }
    return best;
  }

  /** Whether someone has something new to say about the story. */
  hasNews(id: CharacterId) {
    const step = this.progress.step;
    if (storyTeller[step] !== id) return false;
    if (step === 'samples') return this.progress.items.goo >= storyRules.samples;
    if (step === 'glow' || step === 'pools' || step === 'boat' || step === 'dive' || step === 'mother') return !this.progress.rallied;
    return true;
  }

  conversation(id: CharacterId, name = this.heroName): Line[] {
    return linesFor(id, this.progress.step, {
      name,
      hero: this.hero,
      samples: this.progress.items.goo,
      acorns: this.progress.acorns.length,
      found: this.progress.found.length,
    });
  }

  /** A conversation ended: the story may move on. */
  finishTalk(id: CharacterId, sim: Simulation) {
    const step = this.progress.step;
    if (storyTeller[step] !== id) return;
    if (step === 'meet') this.advance('scout', sim, 'New mission: check the three monster sightings');
    else if (step === 'report') this.advance('samples', sim, 'New mission: collect 3 slime samples');
    else if (step === 'samples' && this.progress.items.goo >= storyRules.samples) {
      this.progress.items.goo -= storyRules.samples;
      this.advance('gear', sim, 'New mission: get a weapon fitted at a garage');
    } else if (step === 'gear' && sim.hero) this.advance('defend', sim, 'Your powers will do. Coach Sam is calling from Tam Valley Elementary!');
    else if (step === 'defend' && !this.progress.rallied) {
      // Coach Sam's warning calls the wave (specs/22-story.md#the-missions).
      this.progress.rallied = true;
      this.changed();
    } else if (step === 'source') this.advance('nest', sim, 'New mission: destroy the nest on Mt. Tamalpais');
    else if (step === 'sea') this.advance('glow', sim, 'New mission: fly the coast at night with Pilot Frank');
    else if ((step === 'glow' || step === 'pools' || step === 'boat' || step === 'dive' || step === 'mother') && !this.progress.rallied) {
      // Frank's briefing starts the night and the watch, Coach Sam's the fight on the beach (specs/49-the-tide-things.md).
      this.progress.rallied = true;
      this.changed();
    }
    else if (step === 'home') this.advance('done', sim, `Mill Valley is safe! Thank you, ${this.heroName}!`);
    else if (step === 'homecoming') this.advance('over', sim, `The bay is safe! Thank you, ${this.heroName}!`);
  }

  /**
   * The car to bring along when you fast-travel during the school wave or the nest fight: the
   * last one you drove, if it's armed and fit to drive, so you don't arrive on foot with it left
   * behind (specs/22-story.md#the-missions).
   */
  ride(sim: Simulation) {
    if (this.skipping) {
      const car = this.lastCar ? sim.entry(this.lastCar) : undefined;
      return car && car.condition > 0 && !car.burnt && car.burning === undefined ? car : undefined;
    }
    const step = this.progress.step;
    if (step !== 'defend' && step !== 'nest' && step !== 'pools') return undefined;
    const e = sim.lastDriven();
    if (!e || e.spec.kind !== 'car' || e.condition <= 0 || !armed(e.spec, e.loadout)) return undefined;
    return e;
  }

  /**
   * Where a knockout wakes you during the school wave or the nest fight, instead of downtown:
   * beside the vehicle you last drove, if it's fit to drive and within `storyRules.checkpoint` m
   * of the fight, or in front of Coach Sam or Ranger Kai.
   */
  checkpoint(sim: Simulation): { x: number; z: number; yaw: number; text: string } | null {
    const step = this.progress.step;
    if (step === 'bay') return { ...this.map.bay.kai, text: 'You come to on the dock at Schoonmaker Point. Back out on the bay!' };
    if (step === 'dive') return { ...this.map.dive.wake, text: diveLines.wake };
    if (step === 'mother')
      return (this.progress.tide ?? 0) >= 2 ? { ...this.map.mother.shore, text: 'You come to on the shore. Back into the fight!' } : { ...this.map.bay.kai, text: 'You come to on the dock at Schoonmaker Point. Back after her!' };
    const pools = step === 'pools' && this.progress.rallied === true && this.map.pools.eggs.length > 0;
    if (step !== 'defend' && step !== 'nest' && !pools) return null;
    const fight = step === 'defend' ? this.map.school : step === 'nest' ? this.map.nest : this.map.pools.eggs[0];
    const ride = sim.lastDriven();
    const at = ride?.physics.body.position;
    if (ride && at && Math.hypot(at.x - fight.x, at.z - fight.z) <= (pools ? poolRules.checkpoint : storyRules.checkpoint)) {
      const door = sim.entryPoint(ride.id, -1);
      // Facing it: forward is (−sin yaw, −cos yaw).
      return { x: door.x, z: door.z, yaw: Math.atan2(door.x - at.x, door.z - at.z), text: `You come to beside the ${ride.spec.name}. Back into the fight!` };
    }
    // On the beach: in the Muir Beach safe area nearest the eggs.
    if (pools) return { ...this.map.pools.wake, text: 'You come to at Muir Beach. Back into the fight!' };
    // Up the grade, past the highest fight won.
    const past = step === 'nest' ? climbCheckpoint(this.map, this.progress) : null;
    if (past) return { x: past.x, z: past.z, yaw: past.yaw, text: `You come to past ${past.name.replace(/^The /, 'the ')}. On up the grade!` };
    const who = this.map.characters[step === 'defend' ? 'coach' : 'ranger'];
    const yaw = who.yaw ?? 0;
    // A few steps in front of them, facing them.
    return { x: who.x - Math.sin(yaw) * 3, z: who.z - Math.cos(yaw) * 3, yaw: yaw + Math.PI, text: `You come to with ${characterNames[step === 'defend' ? 'coach' : 'ranger'].short}. Back into the fight!` };
  }

  /** The dull drive you could skip now, if any (specs/22-story.md#skipping-a-dull-drive). */
  trip(sim: Simulation): Trip | null {
    if (sim.knockedOut > 0 || sim.mode === 'passenger' || this.motherView() || sim.travelBlocked() !== null) return null;
    return tripFrom(sim.active, this.progress, this.map, (id) => this.placeOf(id), storyRules.samples);
  }

  /** Skips it: cuts to black, and you're there with your car. False with none to skip, or nowhere to land. */
  skip(sim: Simulation) {
    const trip = this.trip(sim);
    const at = trip && this.landing?.();
    if (!trip || !at) return false;
    const left = sim.current;
    this.skipping = true;
    const went = sim.travel(at);
    this.skipping = false;
    if (!went) return false;
    // An airplane or boat goes home, and the Sea Pickle is at her berth for whoever comes for her.
    if (left && left.spec.kind !== 'car') sim.bringHome(left.id);
    const step = this.progress.step;
    if (step === 'boat' || step === 'mother') sim.bringHome(this.map.bay.pickle);
    sim.cut(trip.title);
    return true;
  }

  /** Paint the garages offer for discoveries: gold at ten. */
  unlockedPaints() {
    return this.progress.found.length >= storyRules.rewardEvery ? [storyRules.gold] : [];
  }

  // -------------------------------------------------------------------------------------
  // Objectives

  objective(sim: Simulation): { text: string; target: (Place & { label: string }) | null } {
    const p = this.progress;
    const who = (id: CharacterId) => ({ ...this.placeOf(id), label: characterNames[id].short });
    switch (p.step) {
      case 'meet':
        return { text: 'Talk to Mayor Rosa at Lytton Square', target: who('mayor') };
      case 'scout': {
        const a = sim.active;
        const left = this.map.sightings.map((s, i) => ({ s, i })).filter(({ i }) => !p.sightings.includes(i));
        left.sort((u, v) => Math.hypot(u.s.x - a.x, u.s.z - a.z) - Math.hypot(v.s.x - a.x, v.s.z - a.z));
        return { text: `Check the monster sightings · ${p.sightings.length} / 3`, target: left[0] ? { ...left[0].s, label: 'Sighting' } : null };
      }
      case 'report':
        return { text: 'Tell Dr. Patel at the library what you saw', target: who('scientist') };
      case 'samples':
        if (p.items.goo >= storyRules.samples) return { text: 'Bring the samples to Dr. Patel', target: who('scientist') };
        return { text: `Collect slime samples · ${p.items.goo} / ${storyRules.samples}`, target: { ...this.map.slimeCreek, label: 'Slimes' } };
      case 'gear':
        return { text: sim.hero ? 'Talk to Dee at the garage' : 'Get a weapon fitted at a garage', target: who('mechanic') };
      case 'defend':
        if (!(this.remote ? this.remote.wave : this.world?.waveOn))
          return p.rallied ? { text: 'Get back to Tam Valley Elementary', target: who('coach') } : { text: 'Talk to Coach Sam at Tam Valley Elementary', target: who('coach') };
        return { text: `Stop the monsters attacking the school · ${this.remote ? this.remote.left : this.world!.waveLeft()} left`, target: { ...this.map.school, label: 'School' } };
      case 'source':
        return { text: 'Talk to Ranger Kai at the Old Railroad Grade', target: who('ranger') };
      case 'nest': {
        const n = this.remote ? this.remote.nest : (this.world?.nestHealth() ?? null);
        const boss = this.boss();
        const health = n !== null && boss?.stage !== 1 ? ` · ${n}%` : '';
        const a = sim.active;
        const climbing = !p.climb?.includes(this.map.climb.length - 1) && Math.hypot(a.x - this.map.nest.x, a.z - this.map.nest.z) > storyRules.nearNest;
        const target = { ...this.map.nest, label: 'Nest' };
        if (climbing) return { text: `Fight your way up the grade to the nest${health}`, target };
        if (boss?.stage === 1) return { text: `Pop the glowing pods on the nest · ${boss.pods} left`, target };
        return { text: `Destroy the nest${health}`, target };
      }
      case 'home':
        return { text: 'Tell Mayor Rosa the good news', target: who('mayor') };
      case 'done':
      case 'over':
        return {
          text: `Explore · ${p.found.length} / ${this.map.discoveries.length} places · ${p.acorns.length} / ${this.map.acorns.length} acorns`,
          target: null,
        };
      case 'sea':
        return { text: 'Visit Dr. Patel at the library', target: who('scientist') };
      case 'glow': {
        if (!p.rallied) return { text: 'Talk to Pilot Frank at the airfield', target: who('pilot') };
        const a = sim.active;
        const spotted = p.glows ?? [];
        const next = this.map.glows
          .map((g, i) => ({ g, i }))
          .filter(({ i }) => !spotted.includes(i))
          .sort((u, v) => Math.hypot(u.g.x - a.x, u.g.z - a.z) - Math.hypot(v.g.x - a.x, v.g.z - a.z))[0];
        return { text: `Fly the coast and spot the green glows · ${spotted.length} / ${this.map.glows.length}`, target: next ? { x: next.g.x, z: next.g.z, label: 'Glow' } : null };
      }
      case 'pools': {
        if (!p.rallied) return { text: 'Talk to Coach Sam at Tam Valley Elementary', target: who('coach') };
        const a = sim.active;
        const smashed = p.eggs ?? [];
        const eggs = this.map.pools.eggs;
        const next = eggs
          .map((e, i) => ({ e, i }))
          .filter(({ i }) => !smashed.includes(i))
          .sort((u, v) => Math.hypot(u.e.x - a.x, u.e.z - a.z) - Math.hypot(v.e.x - a.x, v.e.z - a.z))[0];
        return { text: `Smash the eggs at Muir Beach · ${smashed.length} / ${eggs.length}`, target: next ? { x: next.e.x, z: next.e.z, label: 'Eggs' } : null };
      }
      case 'boat': {
        if (!p.rallied) return { text: 'Talk to Dee at the garage', target: who('mechanic') };
        const at = sim.entry(this.map.bay.pickle)?.physics.body.position;
        return { text: 'Take the Sea Pickle out at Schoonmaker Point Marina', target: at ? { x: at.x, z: at.z, label: 'Sea Pickle' } : null };
      }
      case 'bay': {
        const a = sim.active;
        const sunk = p.rafts ?? [];
        const rafts = this.map.bay.rafts;
        const next = rafts
          .map((r, i) => ({ r, i }))
          .filter(({ i }) => !sunk.includes(i))
          .sort((u, v) => Math.hypot(u.r.x - a.x, u.r.z - a.z) - Math.hypot(v.r.x - a.x, v.r.z - a.z))[0];
        return { text: `Sink the pod rafts on Richardson Bay · ${sunk.length} / ${rafts.length}`, target: next ? { x: next.r.x, z: next.r.z, label: 'Raft' } : null };
      }
      case 'dive': {
        if (!p.rallied) return { text: 'Talk to Dee on the dock at Schoonmaker Point', target: who('mechanic') };
        const a = sim.active;
        const popped = p.pods ?? [];
        const pods = this.map.dive.pods;
        const next = pods
          .map((q, i) => ({ q, i }))
          .filter(({ i }) => !popped.includes(i))
          .sort((u, v) => Math.hypot(u.q.x - a.x, u.q.z - a.z) - Math.hypot(v.q.x - a.x, v.q.z - a.z))[0];
        return { text: `Dive for the pods off Fort Baker · ${popped.length} / ${pods.length}`, target: next ? { x: next.q.x, z: next.q.z, label: 'Pod' } : null };
      }
      case 'mother': {
        if (!p.rallied) return { text: 'Talk to Dr. Patel at the library', target: who('scientist') };
        const v = this.motherView();
        const won = Math.min(2, p.tide ?? 0);
        if (!v) {
          const at = this.map.mother.spots[won];
          const text = won === 0 ? 'Stop the Tide Mother off Sausalito' : won === 1 ? 'Stop the Tide Mother in the middle of the bay' : 'Stop the Tide Mother at the Mill Valley shore';
          return { text, target: at ? { x: at.x, z: at.z, label: 'Tide Mother' } : null };
        }
        const target = { x: v.x, z: v.z, label: 'Tide Mother' };
        if (v.swimming) return { text: v.stage === 3 ? "After her! She's heading for the Mill Valley shore" : "After her! She's heading up the bay", target };
        if (v.stage === 3) return { text: `Finish the Tide Mother · ${v.health}%`, target };
        return { text: `Shoot the Tide Mother's glowing barnacles · ${v.barnacles} left`, target };
      }
      case 'homecoming':
        return { text: 'Tell Mayor Rosa the good news', target: who('mayor') };
    }
  }

  // -------------------------------------------------------------------------------------
  // Each frame

  step(dt: number, sim: Simulation) {
    const a = sim.active;
    // The Sea Pickle is kept back until Dee's built it (specs/49-the-tide-things.md#dees-boat).
    sim.lock(this.map.bay.pickle, !this.pickleReady);
    this.collect(sim);
    this.firstAid(dt, sim);
    if (!sim.plane && this.discovering) this.discover(sim, a);
    // The story's monsters, for you alone here (unless the server runs them for the party).
    if (this.remote && this.monsters) {
      this.monsters.defeats.length = 0;
      this.monsters.arrivals.length = 0;
    }
    for (const e of (!this.remote && this.world?.step(dt, sim.time, [a], this.progress)) || []) {
      if (e.advance) this.advance(e.advance, sim, e.news);
      else sim.message(e.news, 4);
      if (e.won !== undefined && this.progress.step === 'nest' && !this.progress.climb?.includes(e.won)) {
        this.progress.climb = [...(this.progress.climb ?? []), e.won];
        this.changed();
      }
      if (e.smashed !== undefined && this.progress.step === 'pools' && !this.progress.eggs?.includes(e.smashed)) {
        this.progress.eggs = [...(this.progress.eggs ?? []), e.smashed];
        this.changed();
      }
      if (e.sunk !== undefined && this.progress.step === 'bay' && !this.progress.rafts?.includes(e.sunk)) {
        this.progress.rafts = [...(this.progress.rafts ?? []), e.sunk];
        this.changed();
      }
      if (e.popped !== undefined && this.progress.step === 'dive' && !this.progress.pods?.includes(e.popped)) {
        this.progress.pods = [...(this.progress.pods ?? []), e.popped];
        this.changed();
      }
      if (e.clutch && afterTidePools(this.progress.step) && !this.progress.clutch) {
        this.progress.clutch = true;
        this.changed();
      }
      if (e.stage !== undefined && this.progress.step === 'mother' && e.stage > (this.progress.tide ?? 0)) {
        this.progress.tide = Math.min(2, e.stage);
        this.changed();
      }
      this.onChange?.();
    }
    this.stepKai(dt, sim);
    this.stepGlows(dt, sim);
    this.stepDive(sim);
    this.stepNest(sim);
    const drove = sim.mode === 'passenger' ? undefined : sim.current;
    if (drove?.spec.kind === 'car') this.lastCar = drove.id;
    this.saySendoff(sim);
    const call = this.radio.update(dt, this.progress.step, sim.active, this.map.drives.find((d) => d.step === this.progress.step), sim.notice !== '');
    // Beside you, he needs no radio.
    if (call) sim.message(this.kai.with ? call.replace('📻 Ranger Kai:', 'Kai:') : call, 5);
    this.stepEnding(sim);
    const p = this.progress;
    if (p.step === 'scout') {
      // Down at it, on foot or in something on the ground: flying over doesn't count.
      const low = () => a.y - Math.max(sim.world.ground(a.x, a.z, a.y + 1).y, sim.world.waterLevel) < storyRules.sightingHeight;
      this.map.sightings.forEach((s, i) => {
        if (p.sightings.includes(i) || Math.hypot(s.x - a.x, s.z - a.z) > storyRules.sighting || !low()) return;
        p.sightings.push(i);
        const clue = sightingClues[s.name];
        sim.message(`Found: ${s.name}.${clue ? ` ${clue}` : ''} · ${p.sightings.length} / 3`, 4);
        this.changed();
      });
      if (p.sightings.length >= 3) this.advance('report', sim, 'All three checked. Tell Dr. Patel at the library!');
    } else if (p.step === 'boat' && p.rallied && sim.mode === this.map.bay.pickle) {
      // At the Sea Pickle's helm (specs/49-the-tide-things.md#dees-boat).
      this.advance('bay', sim, "Dee: She's all yours! Run the bay tonight and sink those pod rafts. Kai's on the dock!");
    } else if (p.step === 'gear') {
      // In something you can fight from: an armed car is no use parked somewhere else.
      const c = sim.mode === 'passenger' ? null : sim.current;
      if (c && armed(c.spec, c.loadout)) this.advance('defend', sim, 'Coach Sam is calling from Tam Valley Elementary!');
    }
  }

  /** Whoever's riding with you has a word about winning, once the news of it has gone (specs/22-story.md#ranger-kai-rides-along). */
  private saySendoff(sim: Simulation) {
    const id = this.sendoff;
    if (!id) return;
    const ride = id === 'ranger' ? this.kai : id === 'pilot' ? this.frank : this.dee;
    const line = sendoffs[id]?.[this.progress.step];
    if (ride.with && line && sim.notice !== '') return;
    this.sendoff = null;
    if (ride.with && line) sim.message(line, 5);
  }

  /** After the ending: everyone stays for the party, and the Golden Pickle's plaque (specs/22-story.md#the-ending). */
  private stepEnding(sim: Simulation) {
    const step = this.progress.step;
    if ((this.lastStep === 'home' && step === 'done') || (this.lastStep === 'homecoming' && step === 'over')) this.lingering = true;
    if (step !== 'done' && step !== 'over') this.lingering = false;
    this.lastStep = step;
    const a = sim.active;
    const rosa = this.map.characters.mayor;
    if (this.lingering && Math.hypot(a.x - rosa.x, a.z - rosa.z) > storyRules.gathered) this.lingering = false;
    // The gathering broken up (or a finished story loaded), the second act begins (specs/49-the-tide-things.md#the-act-begins).
    if (step === 'done' && !this.lingering) {
      this.advance('sea', sim, 'Dr. Patel has found something in the last of the goo. Visit her at the library!');
      return;
    }
    if (!this.keepsake) return;
    const d = Math.hypot(a.x - this.map.keepsake.x, a.z - this.map.keepsake.z);
    if (d > storyRules.plaque.again) this.plaqueRead = false;
    if (!this.plaqueRead && sim.mode === 'foot' && d <= storyRules.plaque.read) {
      this.plaqueRead = true;
      // Redone after the second act (specs/49-the-tide-things.md#homecoming).
      const both = this.progress.step === 'over' ? ' and the Tide Things' : '';
      sim.message(`The Golden Pickle · Mill Valley's highest honor · For ${this.heroName}, who saved the town from the Night Things${both}`, 6);
    }
  }

  /** The nest's goo and slams, landing on you (specs/22-story.md#the-nest-fight). */
  private stepNest(sim: Simulation) {
    this.clock = sim.time;
    const a = sim.active;
    const foot = sim.mode === 'foot';
    const { hit, slam, landed } = this.nestFx.step(sim.time, this.boss(), { x: a.x, z: a.z, foot, helpless: foot && sim.helpless }, this.map.nest);
    // Heard as a slime's squelch where each comes down, and the nest's roar as it slams.
    for (const l of landed) this.monsters?.events.push({ kind: 'slime', x: l.x, z: l.z, id: -1 });
    if (slam) this.monsters?.events.push({ kind: 'brute', x: this.map.nest.x, z: this.map.nest.z, id: -1 });
    const c = sim.mode === 'passenger' ? undefined : sim.current;
    if (hit) {
      if (c) sim.damageVehicle(c, nestRules.lob.vehicle);
      else if (foot) {
        sim.hurt(nestRules.lob.foot);
        const dx = a.x - hit.x,
          dz = a.z - hit.z;
        const l = Math.hypot(dx, dz) || 1;
        if (sim.hero !== 'hangreen') sim.tumble(new V3((dx / l) * 3, 3, (dz / l) * 3), 'flop');
      }
      sim.message('Splat! Goo!', 1.5);
    }
    if (slam) {
      if (c) {
        const b = c.physics.body;
        b.wake();
        b.velocity = b.velocity.add(new V3(slam.x * nestRules.slam.shove, 2, slam.z * nestRules.slam.shove));
      } else if (foot) {
        sim.hurt(nestRules.slam.foot);
        if (sim.hero !== 'hangreen') sim.tumble(new V3(slam.x * 8, 4, slam.z * 8), 'flop');
      }
    }
  }

  /** The Dive (specs/49-the-tide-things.md#the-dive): Dee rides along in a boat, and calls the spot once you're there. */
  private stepDive(sim: Simulation) {
    const p = this.progress;
    const on = p.step === 'dive' && p.rallied === true;
    const c = sim.mode === 'passenger' ? undefined : sim.current;
    const fit = (e: { condition: number; burnt?: boolean; burning?: unknown }) => e.condition > 0 && !e.burnt && e.burning === undefined;
    const at = (e: NonNullable<typeof c>) => e.physics.body.position;
    const had = this.dee.with;
    const { joined, stayed } = this.dee.step({
      on,
      taken: this.deeLink?.taken() ?? false,
      post: this.map.dive.dee,
      you: sim.active,
      // Boats only: she holds the boat.
      driving: c && c.spec.kind === 'boat' ? { id: c.id, x: at(c).x, z: at(c).z, seats: c.spec.seats - 1, fit: fit(c) } : null,
      vehicle: (id) => {
        const e = sim.entry(id);
        return e ? { x: at(e).x, z: at(e).z, fit: fit(e) } : null;
      },
    });
    // In co-op, two took her at once: the server kept her with the other.
    if (this.dee.with && this.deeLink?.taken()) this.dee.reset();
    if (had !== this.dee.with) this.deeLink?.hold(this.dee.with);
    if (joined) sim.message(diveLines.joined, 4);
    if (stayed) this.sendoff = 'mechanic';
    if (!on) {
      this.diveTold = false;
      return;
    }
    const a = sim.active;
    const popped = p.pods ?? [];
    if (!this.diveTold && this.map.dive.pods.some((q, i) => !popped.includes(i) && Math.hypot(q.x - a.x, q.z - a.z) <= diveRules.spot)) {
      this.diveTold = true;
      sim.message(`${this.dee.with ? 'Dee:' : '📻 Dee:'} ${diveLines.spot}`, 6);
    }
  }

  /**
   * Glow Watch (specs/49-the-tide-things.md#glow-watch): Frank rides along in an aircraft, the
   * glows are spotted from the air, and the calls point the way to the next.
   */
  private stepGlows(dt: number, sim: Simulation) {
    const p = this.progress;
    const on = p.step === 'glow' && p.rallied === true;
    const c = sim.mode === 'passenger' ? undefined : sim.current;
    const fit = (e: { condition: number; burnt?: boolean; burning?: unknown }) => e.condition > 0 && !e.burnt && e.burning === undefined;
    const at = (e: NonNullable<typeof c>) => e.physics.body.position;
    const had = this.frank.with;
    const { joined, stayed } = this.frank.step({
      on,
      taken: this.frankLink?.taken() ?? false,
      post: this.map.characters.pilot,
      you: sim.active,
      // Aircraft only: he spots from the air.
      driving: c && c.spec.kind === 'plane' ? { id: c.id, x: at(c).x, z: at(c).z, seats: sim.aircraft?.seats ?? 0, fit: fit(c) } : null,
      vehicle: (id) => {
        const e = sim.entry(id);
        return e ? { x: at(e).x, z: at(e).z, fit: fit(e) } : null;
      },
    });
    // In co-op, two took him at once: the server kept him with the other.
    if (this.frank.with && this.frankLink?.taken()) this.frank.reset();
    if (had !== this.frank.with) this.frankLink?.hold(this.frank.with);
    if (joined) sim.message("Frank: Mind if I ride along? I'll keep an eye out for those glows!", 4);
    if (stayed) this.sendoff = 'pilot';
    if (!on) {
      this.glowCalls.stop();
      return;
    }
    const a = sim.active;
    const below = Math.max(sim.world.ground(a.x, a.z, a.y + 1).y, sim.world.waterLevel);
    const height = a.y - below;
    const spotted = p.glows ?? [];
    const i = spotGlow(this.map.glows, spotted, a, height);
    if (i !== null) {
      p.glows = [...spotted, i];
      sim.message(`Spotted: a green glow at ${this.map.glows[i].name} · ${p.glows.length} / ${this.map.glows.length}`, 4);
      this.changed();
      if (p.glows.length >= this.map.glows.length) {
        this.advance('pools', sim, "All three glows spotted! Coach Sam's kids found something at Muir Beach.");
        return;
      }
    }
    const call = this.glowCalls.update(dt, {
      on,
      air: height >= 30,
      busy: sim.notice !== '',
      me: a,
      glows: this.map.glows,
      spotted: p.glows ?? [],
      aboard: this.frank.with && this.frank.aboard === sim.current?.id,
    });
    if (call) sim.message(call, 5);
  }

  /** What Kai can shoot: not the Tide Mother while her barnacles stand (specs/49-the-tide-things.md#the-tide-mother). */
  private kaiTargets() {
    const live = this.monsters?.monsters.filter((m) => m.state !== 'defeated' && !m.carried) ?? [];
    const v = this.motherView();
    return v && (v.barnacles > 0 || v.swimming) ? live.filter((m) => m.kind !== 'mother') : live;
  }

  /** Ranger Kai: gets in, rides along, and shoots out of the window (or over the side) during The Nest, Tide Pools and Run the Bay. */
  private stepKai(dt: number, sim: Simulation) {
    this.hero = Boolean(sim.hero);
    const fit = (e: { condition: number; burnt?: boolean; burning?: unknown }) => e.condition > 0 && !e.burnt && e.burning === undefined;
    const c = sim.mode === 'passenger' ? undefined : sim.current;
    const had = this.kai.with;
    const at = (e: NonNullable<typeof c>) => e.physics.body.position;
    const { joined, stayed, shot } = this.kai.step(
      dt,
      {
        on: this.kaiOn,
        hero: this.hero,
        taken: this.kaiLink?.taken() ?? false,
        post: this.placeOf('ranger'),
        you: sim.active,
        // A car's free seats, or a boat's (Run the Bay's Sea Pickle).
        driving: c ? { id: c.id, x: at(c).x, z: at(c).z, seats: c.spec.kind === 'boat' ? c.spec.seats - 1 : sim.seats, fit: fit(c) } : null,
        vehicle: (id) => {
          const e = sim.entry(id);
          return e ? { x: at(e).x, z: at(e).z, fit: fit(e) } : null;
        },
      },
      this.kaiTargets(),
      Math.random,
    );
    // In co-op, two took him at once: the server kept him with the other.
    if (this.kai.with && this.kaiLink?.taken()) this.kai.reset();
    if (had !== this.kai.with) this.kaiLink?.hold(this.kai.with);
    if (stayed) this.sendoff = 'ranger';
    const step = this.progress.step;
    if (joined)
      sim.message(
        step === 'pools'
          ? "Kai: Eggs on the beach? I'm coming. I'll ride shotgun!"
          : step === 'bay'
            ? "Kai: Ready to run the bay! You drive, I'll watch the water."
            : step === 'mother'
              ? "Kai: This is it! Let's end this."
              : "Kai: I'm coming with you. I'll ride shotgun!",
        4,
      );
    if (!shot) return;
    const m = shot.target;
    // Out of the window, or over a boat's side.
    const y = Math.max(sim.world.ground(shot.from.x, shot.from.z, 1e4).y, sim.world.waterLevel) + kaiRules.window;
    const to = shot.hit ? { x: m.x, y: m.y + 1, z: m.z } : { x: m.x + 1.5, y: m.y + 0.2, z: m.z + 1.5 };
    this.kaiShots.push({ from: { x: shot.from.x, y, z: shot.from.z }, to, hit: shot.hit });
    if (this.kaiShots.length > 8) this.kaiShots.shift();
    const l = Math.hypot(m.x - shot.from.x, m.z - shot.from.z) || 1;
    if (shot.hit) sim.companionShot(m.id, m, kaiRules.damage, { x: (m.x - shot.from.x) / l, z: (m.z - shot.from.z) / l });
  }

  private collect(sim: Simulation) {
    if (sim.plane || sim.helpless) return;
    const a = sim.active;
    const reach = sim.mode === 'foot' ? storyRules.pickup.foot : storyRules.pickup.car;
    for (const pick of this.pickups) {
      if (pick.expires !== undefined && sim.time > pick.expires) continue;
      if (Math.hypot(pick.x - a.x, pick.z - a.z) > reach) continue;
      const items = this.progress.items;
      if (pick.item === 'firstAid') {
        if (sim.health < sim.maxHealth) sim.health = Math.min(sim.maxHealth, sim.health + storyRules.aid.heal);
        else if (items.firstAid < storyRules.aid.keep) items.firstAid++;
        else continue;
        sim.message('First-aid kit', 2);
        this.aidTimers[pick.slot!] = storyRules.aidRespawn;
      } else if (pick.item === 'acorn') {
        this.progress.acorns.push(pick.slot!);
        sim.message(`Golden acorn · ${this.progress.acorns.length} / ${this.map.acorns.length}`, 3);
      } else {
        if (!this.takeGoo(pick.id - gooIds)) continue;
        items.goo++;
        sim.message(`Slime sample · ${items.goo}`, 2);
      }
      if (pick.item !== 'goo') this.own.splice(this.own.indexOf(pick), 1);
      this.changed();
    }
  }

  private firstAid(dt: number, sim: Simulation) {
    this.aidTimers.forEach((t, i) => {
      if (t <= 0) return;
      this.aidTimers[i] = t - dt;
      if (this.aidTimers[i] <= 0) this.own.push({ id: this.nextPickup++, item: 'firstAid', ...this.map.aid[i], slot: i });
    });
    const items = this.progress.items;
    if (items.firstAid > 0 && sim.health > 0 && sim.health < storyRules.aid.auto && sim.knockedOut <= 0) {
      items.firstAid--;
      sim.health = Math.min(sim.maxHealth, sim.health + storyRules.aid.heal);
      sim.message('Used a first-aid kit', 2);
      this.changed();
    }
  }

  private discover(sim: Simulation, a: Place) {
    const found = this.progress.found;
    for (const d of this.map.discoveries) {
      if (found.includes(d.id) || Math.hypot(d.x - a.x, d.z - a.z) > storyRules.discover) continue;
      found.push(d.id);
      let text = `Discovered: ${d.name} · ${found.length} / ${this.map.discoveries.length}`;
      if (found.length % storyRules.rewardEvery === 0)
        text = found.length === storyRules.rewardEvery ? `${found.length} places discovered! Gold paint unlocked at the garages` : `${found.length} places discovered! Amazing explorer!`;
      sim.message(text, 3.5);
      this.changed();
    }
  }

  /** Picks up slime sample `id`: from the world here, or (in co-op with the shared town) the server's. */
  private takeGoo(id: number) {
    if (this.remote) {
      const i = this.remote.goo.findIndex((g) => g.id === id);
      if (i < 0) return false;
      this.remote.goo.splice(i, 1);
      this.link?.takeGoo(id);
      return true;
    }
    return this.world?.takeGoo(id) ?? false;
  }

  /** How the Last Clutch up Redwood Creek stands (specs/55-muir-woods.md#the-last-clutch). */
  get lastClutch(): ClutchState {
    return clutchState(this.progress, this.map.clutch);
  }

  /** What the journal shows. */
  journal(sim: Simulation) {
    const p = this.progress;
    const index = stepIds.indexOf(p.step);
    const names = new Map(this.map.discoveries.map((d) => [d.id, d.name]));
    return {
      mission: missionTitles[p.step],
      objective: this.objective(sim).text,
      // The first act's end isn't a mission of its own.
      finished: [
        ...stepIds
          .slice(0, index)
          .filter((s) => s !== 'done')
          .map((s) => missionTitles[s]),
        // The second act's side encounter, once it's done (specs/55-muir-woods.md#the-last-clutch).
        ...(this.lastClutch === 'smashed' ? [clutchLines.journal] : []),
      ],
      items: [
        ...(p.items.goo ? [`Slime samples × ${p.items.goo}`] : []),
        ...(p.items.firstAid ? [`First-aid kits × ${p.items.firstAid}`] : []),
      ],
      acorns: `${p.acorns.length} / ${this.map.acorns.length}`,
      places: `${p.found.length} / ${this.map.discoveries.length}`,
      recent: p.found
        .slice(-5)
        .reverse()
        .map((id) => names.get(id) ?? id),
    };
  }
}
