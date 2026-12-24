// Things to do besides the story: time trials on real roads for medals, finding Maya's dog
// Biscuit, delivering pizzas for Chef Gio, and photographing the views. One runs at a time,
// and records, rescues, deliveries and photos are saved in the browser.
import { missionNames, missionOrder, type MissionId } from './missions';
import { Guest, isEarned, jobRewards, jobStars, quoted, regularAt, regularRules, rewardStatus, smallTalk, spoken, storyRides, tailRules, type Regular, type RegularJob, type RewardId } from './regulars';
import type { Season } from './seasons';
import type { Fires } from './fires';
import { Wildfire, wildfireRules, type WildfireOptions, type WildGround } from './wildfire';

/** The vehicles a job needs, by id, brought back to their spots as it starts (specs/42-jobs.md). */
const jobVehicles: Partial<Record<Running['kind'], readonly string[]>> = {
  // Any vehicle will do, but it's waiting once it's earned.
  pizza: ['pizza-scooter'],
  drop: ['cargo'],
  airAttack: ['cargo'],
  fire: ['fire-engine'],
  wildfire: ['wildland-engine'],
  tour: ['beaver', 'cub'],
};

/** The air attack's fire: a 3 × 3 start, awake from 2 km, quicker to spread, more ground for its stars (specs/42-jobs.md#air-attack). */
export const airAttackFire: WildfireOptions = { start: 9, wake: 2000, chance: 0.15, stars: [30, 50] };
import { distanceText } from './units';
import { keyLabel, keyWord } from '../controls/bindings';
import type { Line } from './dialogue';
import type { ActivityMap, Gate, PhotoSpot, Trial } from './activity-map';
import type { TrialGhosts } from './trial-ghosts';
import { dashResult, lid, splitGap } from './dot';
import { ChallengeRun, challengeRules, loadChallenges, medalFor, type ChallengeCraft, type Course, type Ended } from './challenges';
import { MovingAir } from './air';
import { saveKeys } from './saves';
import { Burnover, firstSide, type Boxed, type BurnoverSite } from './burnover';
import type { FireObjective, FireRun } from './fire-run';
import { RedFlag } from './red-flag';
import { Smokejumpers } from './smokejumpers';
import { Backburn } from './backburn';
import { HaveTheRadio } from './have-the-radio';
import { FirstSmoke } from './first-smoke';
import { fireStoryMissions, fireStoryRules, loadFireStory, type FireStoryProgress } from './fire-story';
import { Homecoming } from './homecoming';
import type { Hold } from './hold';
import { DangerClose, dangerCloseRules, type DangerSite, type Dropper } from './danger-close';
import { canopyScore, type ArrivalGrade, type CanopyScore, type ZipEvent } from './zipline';

export type Medal = 'gold' | 'silver' | 'bronze';
export const giverIds = ['maya', 'gio', 'lou', 'dana', 'mara', 'jo', 'ortiz', 'ruiz', 'hollis', 'vega', 'wren', 'kestrel', 'swift', 'dot', 'ash'] as const;
export type GiverId = (typeof giverIds)[number];

export const giverNames: Record<GiverId, string> = { maya: 'Maya', gio: 'Chef Gio', lou: 'Lou', dana: 'Dana', mara: 'Captain Vanessa', jo: 'Jo', ortiz: 'Sergeant Ogden', ruiz: 'Chief Ruiz', hollis: 'Captain Hollis', vega: 'Air Boss Vega', wren: 'Wren', kestrel: 'Kestrel', swift: 'Swift', dot: 'Grandma Dot', ash: 'Ranger Ash' };

/** Which job each giver hands out, beyond Maya's and Gio's. */
const jobOf = { lou: 'taxi', dana: 'ambulance', mara: 'tours', jo: 'drops' } as const;
/** What each challenge giver's are done in: the flight instructors' aircraft (specs/43-flight-challenges.md), and Grandma Dot's speedboat (specs/47-speedboat-challenges.md). */
export const instructorCraft: Record<Instructor, ChallengeCraft> = { wren: 'glider', kestrel: 'gyro', swift: 'jetpack', dot: 'speedboat' };
type Instructor = 'wren' | 'kestrel' | 'swift' | 'dot';
const isInstructor = (id: string): id is Instructor => id in instructorCraft;

/** Jobs that carry someone: a taxi fare, or a hurt hiker in the ambulance (specs/42-jobs.md). */
export type FareJob = 'taxi' | 'ambulance';

export const activityRules = {
  storageKey: saveKeys.activities.key,
  talk: 3,
  /** `again`: how long after a run ends Delete still races it again, s; `level`: a split this close is level, s. */
  /** `dim`: how long the screen's dark before the countdown, s; `behind`: how far the car's nose waits behind the line, m. */
  trial: { countdown: 3, dim: 0.9, behind: 1, timeout: 60, again: 30, level: 0.05 },
  /** The Canopy Line's timed run (specs/55-muir-woods.md#free-ride-and-the-timed-run): Delete rides again for `again` s after; wandering `away` m off ends it. */
  canopy: { again: 30, away: 1500 },
  /**
   * Ranger Ash's salmon count, in winter (specs/55-muir-woods.md#salmon-count-winter-only): `redds`
   * redds at least `apart` m apart; the search circle (`circle` m) round a point up to `offset` m from
   * the next; a splash at each every `splash` s, heard within `heard` m; a photo counts one within
   * `reach` m facing within `aim` of it, out of the water (more than `wade` m from the creek's middle);
   * wading within `scare` m of one scares its fish off. Time: the walk ÷ `speed` + `extra` s.
   */
  salmon: { redds: 5, apart: 80, circle: 40, offset: 20, splash: 6, heard: 80, reach: 20, aim: (25 * Math.PI) / 180, wade: 2.5, scare: 10, speed: 2.5, extra: 60 },
  /**
   * Ash's lost hiker (specs/55-muir-woods.md#lost-hiker): the search circle (`circle` m) round a point
   * up to `offset` m from them; a call every `call` s; E within `find` m; they hobble after you at up
   * to `follow` m/s, `behind` m back; home within `home` m of Ash. Time: there and back ÷ `speed` +
   * `extra` s. Taken before sunset, the clock goes to `dusk` h before it.
   */
  lostHiker: { circle: 80, offset: 40, call: 8, find: 3, follow: 2, behind: 2, home: 8, speed: 2, extra: 60, dusk: 0.25 },
  dog: { circle: 90, offset: 45, bark: 8, find: 3, follow: 8, behind: 2, home: 6 },
  pizza: { shift: 5, near: 400, far: 1800, speed: 9, extra: 25, reach: 10, stopSpeed: 2 },
  photo: { reach: 25, aim: (30 * Math.PI) / 180 },
  /** Fares: shift length, how far the pick-up is, m, the ride's length, m (taxi), the route speed and extra seconds of the limits, and how close and slow to stop, m and m/s. */
  taxi: { shift: 5, near: 300, far: 1200, trip: [500, 2500] as const, speed: 10, extra: 30, patience: 60, pick: 10, drop: 12, stopSpeed: 2 },
  ambulance: { shift: 3, near: 300, far: 2000, speed: 11, extra: 20, pick: 15, drop: 15, stopSpeed: 2 },
  /** Seaplane tours: sights per tour, how close (on the map) and how low over the ground to see one, m, and the landing back by the dock. */
  tour: { shift: 3, sights: 3, near: 1000, far: 6000, see: 250, low: 450, home: 250, stopSpeed: 3, speed: 45, extra: 120 },
  /** Fires: a shift of fires, each of `patches` patches, `near`–`far` m from the station; the clock is the route ÷ `speed` plus `extra` s; out once none burn within `reach` m. */
  fire: { shift: 3, patches: 3, near: 500, far: 2500, speed: 12, extra: 90, reach: 15 },
  /** Cargo drops: the zone's rings for 3, 2 and 1 stars, m; the chute opens after `chute` s and falls at `fall` m/s; under `low` m it can't open. */
  drop: { shift: 3, near: 2000, far: 8000, rings: [40, 80, 150] as const, chute: 2, fall: 7, low: 120, drag: 3, speed: 80, extra: 120 },
};

/** Something a fire job puts in your hand. */
export type Tool = 'torch' | 'smoke';

function hasTrailer(car: unknown) {
  return !!car && typeof car === 'object' && 'trailer' in car && !!car.trailer;
}

export interface ActivityHost {
  mode: string;
  time: number;
  helpless: boolean;
  /** The vehicle you drive is wrecked or flooded: Delete tows it home rather than racing a time trial again. */
  needsTow?: boolean;
  /** Set while driving a car, truck or bike. */
  car: unknown;
  plane: unknown;
  active: { x: number; z: number; yaw: number; speed: number };
  message(text: string, seconds?: number): void;
  /** Passenger seats free in the car you drive (not a bike, boat or airplane); 1 with any car when not told. */
  seats?: number;
  /** The airplane you fly, if any: its model, whether it's a floatplane, seats free, in the air or afloat, height above the sea and the ground, velocity and how open its ramp is. */
  aircraft?: { model: string; seaplane: boolean; seats: number; airborne: boolean; afloat: boolean; y: number; agl: number; vx: number; vz: number; ramp: number };
  /** Where retardant let go from the tanker now would land, or null. */
  retardantAim?(): { x: number; z: number } | null;
  /** The wind, m/s, for a crate under its parachute. */
  wind?: { x: number; z: number };
  /** The ground's height at (x, z). */
  groundAt?(x: number, z: number): number;
  /** How wanted you are: while it's more than 0, the sergeant has no mission for you and no time trial starts. */
  wantedStars?: number;
  /** Sets the vehicle you're driving down at rest at (x, z) facing `yaw`; false if it can't be. */
  placeVehicle(x: number, z: number, yaw: number): boolean;
  /** Shared vehicles another player is driving. */
  isElsewhere?(id: string): boolean;
  /** A flight challenge's start, or a speedboat launch. */
  startFlight?(id: string, start: Course['start']): boolean;
  /** You at the wheel of the car or truck `id`, at rest there, repaired; false if it can't be (specs/63-fire-season.md#first-smoke). */
  startDrive?(id: string, at: { x: number; z: number; yaw: number }): boolean;
  /** Fast travel: on foot to `place`, out of whatever you're in; false if you can't go. */
  travel?(place: { x: number; z: number; yaw: number }): boolean;
  /** The crew helmet, earned and put on (specs/63-fire-season.md#the-story). */
  giveCrewHelmet?(): void;
  /** The binoculars' zoom while they're up, else 0; and the line you're looking along, from your eyes. */
  binoculars?: number;
  aimRay?: { origin: { x: number; y: number; z: number }; dir: { x: number; y: number; z: number } } | null;
  /** The moving air your aircraft flies through, while a flight challenge runs. */
  air?: MovingAir | null;
  /** The aircraft you fly or boat you drive: its id, center, whether it's on the ground or crashed, its sink and ground speed, m/s, and a boat's velocity. */
  craft?: { id: string; x: number; y: number; z: number; onGround: boolean; crashed: boolean; sink: number; speed: number; velocity?: { x: number; y: number; z: number } } | null;
  /** What happened on the Canopy Line since the last step: the activities take (empty) it each step. */
  zipEvents?: ZipEvent[];
  /** Puts you on your feet in the hold of the airplane you're flying, which flies on by herself from `from` (specs/63-fire-season.md#smokejumpers). */
  toHold?(from: { x: number; y: number; z: number; yaw: number; speed: number }, at: { x: number; z: number }, throttle: number): boolean;
  /** You in that hold, till you're off the end of its ramp; and where a place in it is now. */
  hold?: Hold | null;
  holdPoint?(x: number, z: number): { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; ramp: number; end: number } | null;
  /** Whether you're falling or under your parachute. */
  falling?: boolean;
  /** Out cold for this much longer, s. */
  knockedOut?: number;
  /** Lowers the ramp of the airplane you fly. */
  openRamp?(): void;
  /** What's in your hand in place of a weapon, and whether you're using it: the click pours the torch, or throws marker smoke (specs/63-fire-season.md#backburn). */
  tool?: Tool | null;
  toolOn?: boolean;
  /** Where marker smoke thrown now would land, or null. */
  throwAim?(): { x: number; y: number; z: number } | null;
  /** Flies the parked tanker along by herself, dropping or not; null sends her home (specs/63-fire-season.md#you-have-the-radio). */
  flyTanker?(pose: { x: number; y: number; z: number; yaw: number; vx: number; vz: number } | null, pouring: boolean): void;
  /** The tanker flies empty: she drops nothing. */
  tanksDry?: boolean;
  /** Cuts to black with `title` on it, then fades up on wherever you've been put (specs/63-fire-season.md#no-dull-drives). */
  cut?(title: string, quick?: boolean): void;
  /** How long the car you drive is, m. */
  carLength?: number;
  /** Brings a parked vehicle back to its spot, repaired, as a job that needs it starts (specs/42-jobs.md). */
  bringHome?(id: string): void;
  /** How often you've sounded your horn or bell. */
  honks?: number;
  /** Puts you on foot at a spot: Ash sends you up to the Canopy Line's launch deck. */
  placeWalker?(at: { x: number; z: number; y?: number; yaw?: number }): void;
}

export interface ActivityProgress {
  /** Per trial: the best time and medal, and the checkpoint times of the best run (the last is the finish). */
  trials: Record<string, { best: number; medal: Medal | null; splits?: number[] }>;
  rescues: number;
  pizzas: { delivered: number; stars: number; bestShift: number };
  /** Fares and calls taken in all, their stars, and the most in one shift. */
  taxi: ShiftTotals;
  ambulance: ShiftTotals;
  tours: ShiftTotals;
  drops: ShiftTotals;
  fires: ShiftTotals;
  /** Captain Hollis's wildfires contained, their stars in all, and the best stars for one (specs/42-jobs.md#wildfires). */
  wildfires?: { contained: number; stars: number; best: number };
  /** Air Boss Vega's air attacks contained, the same way (specs/42-jobs.md#air-attack). */
  airAttacks?: { contained: number; stars: number; best: number };
  /** Fire Season's jobs: runs finished, their stars in all and the best (specs/63-fire-season.md). */
  fireSeason?: Partial<Record<FireJob, { runs: number; stars: number; best: number }>>;
  /** Rides and orders had with each job's regulars (specs/42-jobs.md#regulars). */
  regulars?: Record<RegularJob, number>;
  /** How far the story's got (specs/63-fire-season.md#the-story). */
  fireStory?: FireStoryProgress;
  /** The sergeant's missions won, of each kind, and whose turn is next (missions given so far). */
  missions: Record<MissionId, number> & { turn: number };
  photos: string[];
  /** Fastest clean dash to beat the sisters, in seconds. */
  dashRecord?: { name: string; time: number };
  /** The best score (0–100) and its medal per challenge. */
  challenges: Record<string, { best: number; medal: Medal | null }>;
  /** The Canopy Line's timed run: the best score (0–100), its medal and its time, s. */
  canopy?: { best: number; medal: Medal | null; time: number };
  /** Ash's salmon counts finished, the fish counted in all, and the best stars for a count. */
  salmon?: { counts: number; fish: number; stars: number };
  /** Ash's lost hikers brought back, and the best stars. */
  hikers?: { found: number; stars: number };
}

/** The jobs that Fire Season's missions make (specs/63-fire-season.md#phases), as they're built. */
export const fireRunJobs = ['redFlag', 'smokejumpers', 'backburn', 'radio', 'firstSmoke', 'homecoming'] as const;
/** Those run as a `FireRun`: all but the first two, from before it. */
export type FireRunJob = (typeof fireRunJobs)[number];
export const fireJobs = ['dangerClose', 'burnover', ...fireRunJobs] as const;
export type FireJob = (typeof fireJobs)[number];
export const fireJobNames: Record<FireJob, string> = { dangerClose: 'Danger Close', burnover: 'Burnover', redFlag: 'Red Flag Day', smokejumpers: 'Smokejumpers', backburn: 'Backburn', radio: 'You Have the Radio', firstSmoke: 'First Smoke', homecoming: 'Homecoming' };
/** Starts one: puts you in it, and returns it, or null if it can't. From the checkpoint `from` got to, if it did. */
type FireRunMake = (host: ActivityHost, from?: FireRun) => FireRun | null;
const isFireRun = (r: Running | null): r is Extract<Running, { kind: FireRunJob }> => !!r && (fireRunJobs as readonly string[]).includes(r.kind);

/** The sergeant's missions, run against the game itself (specs/42-jobs.md#the-sergeants-missions). */
/**
 * Where an objective points: the HUD's arrow, the minimap star and the beacon. The beacon's
 * column of light rises from the ground to `top` (m above the sea) where it's given, so it
 * stops under what it marks in the air.
 */
export interface ObjectiveTarget {
  preview?: { x: number; z: number };
  x: number;
  z: number;
  label: string;
  radius?: number;
  top?: number;
}

export interface MissionRunner {
  start(id: MissionId, host: ActivityHost): boolean;
  /** Its outcome once it's over, else null. */
  step(dt: number, host: ActivityHost): { won: boolean; message: string } | null;
  objective(): { text: string; target: { x: number; z: number; label: string; radius?: number } } | null;
  stop(host: ActivityHost): void;
}

/** The car a fare wants followed (specs/42-jobs.md#regulars). */
export interface TailRunner {
  /** Pulls out near you; false with no road for it here. */
  start(host: ActivityHost): boolean;
  step(dt: number, host: ActivityHost): { gap: number; parked: boolean; lost: boolean; share: number };
  at(): { x: number; z: number };
  /** Leaves it parked; `tidy` takes it away once you can't see it. */
  stop(host: ActivityHost): void;
  tidy(host: ActivityHost): void;
}

export interface ShiftTotals {
  runs: number;
  stars: number;
  bestShift: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Running =
  | {
      kind: 'trial';
      trial: number;
      phase: 'countdown' | 'run';
      clock: number;
      next: number;
      sinceGate: number;
      /** When each gate so far was passed, and the latest split against the best run (negative is ahead). */
      times: number[];
      split: number | null;
    }
  | { kind: 'dog'; found: boolean; circle: { x: number; z: number }; bark: number }
  | { kind: 'pizza'; target: { x: number; z: number }; left: number; limit: number; done: number; stars: number; orders: number; guest: Guest | null }
  | {
      kind: 'fare';
      job: FareJob;
      /** Going to pick them up, or carrying them. */
      phase: 'pickup' | 'ride';
      pick: { x: number; z: number };
      drop: { x: number; z: number; name: string };
      /** Where they're going after a stop on the way. */
      then: { x: number; z: number; name: string } | null;
      /** A regular (specs/42-jobs.md#regulars), or a passer-by with one of the looks. */
      guest: Guest | null;
      passer: number;
      /** How far behind the car to follow you are, m. */
      gap: number;
      left: number;
      limit: number;
      done: number;
      stars: number;
      orders: number;
    }
  | {
      kind: 'tour';
      /** Waiting for you to board a floatplane, past the sights, or heading home to land. */
      phase: 'board' | 'sights' | 'home';
      sights: { x: number; z: number; name: string }[];
      next: number;
      left: number;
      limit: number;
      done: number;
      stars: number;
    }
  | { kind: 'drop'; zone: { x: number; z: number; name: string }; left: number; limit: number; done: number; stars: number; orders: number }
  | { kind: 'mission'; id: MissionId }
  /** A flight challenge, the course's index in the map, and where the aircraft was last step. */
  | { kind: 'challenge'; course: number; run: ChallengeRun; last: { x: number; y: number; z: number } | null }
  | { kind: 'fire'; at: { x: number; z: number; name: string }; left: number; limit: number; done: number; stars: number; orders: number }
  /** Captain Hollis's wildfire, burning in `wildfire`. */
  | { kind: 'wildfire' }
  /** Air Boss Vega's air attack: a wildfire fought from the tanker, burning in `wildfire`. */
  | { kind: 'airAttack' }
  /** Vega's Danger Close, run by `danger` (specs/63-fire-season.md#danger-close): where, and how long you've been out of the tanker, s. */
  | { kind: 'dangerClose'; site: DangerSite; out: number }
  /** Vega's Burnover, run by `burnover` (specs/63-fire-season.md#burnover), as Danger Close. */
  | { kind: 'burnover'; site: BurnoverSite; out: number }
  /** Any later one of the story's missions, run by `fireRun`: how long you've been out of the tanker, s, if it's flown in her. */
  | { kind: FireRunJob; out: number }
  /** The Canopy Line's timed run: waiting at the first post, or riding (the clock running), and each line's arrival so far. */
  | { kind: 'canopy'; phase: 'ready' | 'riding'; clock: number; grades: ArrivalGrade[] }
  | { kind: 'salmon'; redds: Redd[]; left: number; limit: number }
  | { kind: 'hiker'; found: boolean; circle: { x: number; z: number }; call: number; left: number; limit: number };

/** A redd in the salmon count: where, how far upstream, its fish (a female and one or two males), and whether counted or scared off. */
export interface Redd {
  x: number;
  y: number;
  z: number;
  along: number;
  /** Facing upstream, as the fish hold. */
  yaw: number;
  fish: number;
  state: 'hidden' | 'counted' | 'scared';
  /** Seconds to its next splash. */
  splash: number;
  /** The search circle's middle while it's the next to count. */
  circle: { x: number; z: number };
}

const freshProgress = (): ActivityProgress => ({
  trials: {},
  rescues: 0,
  pizzas: { delivered: 0, stars: 0, bestShift: 0 },
  taxi: { runs: 0, stars: 0, bestShift: 0 },
  ambulance: { runs: 0, stars: 0, bestShift: 0 },
  tours: { runs: 0, stars: 0, bestShift: 0 },
  drops: { runs: 0, stars: 0, bestShift: 0 },
  fires: { runs: 0, stars: 0, bestShift: 0 },
  missions: { getaway: 0, escort: 0, roadblock: 0, turn: 0 },
  photos: [],
  challenges: {},
});
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e6;

/** Saved progress; anything unreadable or out of range is dropped, the rest kept. */
export function loadActivityProgress(storage: StorageLike | undefined, map?: ActivityMap): ActivityProgress {
  const out = freshProgress();
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(storage?.getItem(activityRules.storageKey) ?? 'null');
  } catch {
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  const trials = raw.trials as Record<string, { best?: unknown; medal?: unknown; splits?: unknown }> | undefined;
  if (trials && typeof trials === 'object')
    for (const [id, t] of Object.entries(trials)) {
      const trial = map?.trials.find((tr) => tr.id === id);
      if (map && !trial) continue;
      if (!t || typeof t.best !== 'number' || !(t.best > 0) || !Number.isFinite(t.best)) continue;
      const medal = ['gold', 'silver', 'bronze'].includes(t.medal as string) ? (t.medal as Medal) : null;
      out.trials[id] = { best: t.best, medal };
      // Splits must be one per gate, increasing, and end at the best time.
      const s = t.splits;
      const fits =
        Array.isArray(s) &&
        s.length > 0 &&
        (!trial || s.length === trial.gates.length) &&
        s.every((v, i) => typeof v === 'number' && Number.isFinite(v) && v > 0 && (i === 0 || v > s[i - 1])) &&
        Math.abs(s[s.length - 1] - t.best) < 1e-3;
      if (fits) out.trials[id].splits = s as number[];
    }
  if (isCount(raw.rescues)) out.rescues = raw.rescues as number;
  const p = raw.pizzas as Record<string, unknown> | undefined;
  if (p && isCount(p.delivered) && isCount(p.stars) && isCount(p.bestShift))
    out.pizzas = { delivered: p.delivered as number, stars: p.stars as number, bestShift: p.bestShift as number };
  for (const job of ['taxi', 'ambulance', 'tours', 'drops', 'fires'] as const) {
    const t = raw[job] as Record<string, unknown> | undefined;
    if (t && isCount(t.runs) && isCount(t.stars) && isCount(t.bestShift)) out[job] = { runs: t.runs as number, stars: t.stars as number, bestShift: t.bestShift as number };
  }
  const m = raw.missions as Record<string, unknown> | undefined;
  if (m && [...missionOrder, 'turn'].every((k) => isCount(m[k])))
    out.missions = { getaway: m.getaway as number, escort: m.escort as number, roadblock: m.roadblock as number, turn: m.turn as number };
  out.challenges = loadChallenges(raw.challenges, map ? map.courses.map((c) => c.id) : undefined);
  const record = raw.dashRecord as Partial<ActivityProgress['dashRecord']> | undefined;
  if (record && typeof record.name === 'string' && record.name.trim() && record.name.length <= 64 &&
      typeof record.time === 'number' && record.time > 0 && record.time < lid.finish && Number.isInteger(record.time * 10))
    out.dashRecord = { name: record.name, time: record.time };
  const cl = raw.canopy as Record<string, unknown> | undefined;
  if (cl && Number.isInteger(cl.best) && (cl.best as number) >= 0 && (cl.best as number) <= 100 && typeof cl.time === 'number' && cl.time > 0 && Number.isFinite(cl.time)) {
    const medal = medalFor(cl.best as number);
    if ((cl.medal ?? null) === medal) out.canopy = { best: cl.best as number, medal, time: cl.time };
  }
  const sc = raw.salmon as Record<string, unknown> | undefined;
  if (sc && isCount(sc.counts) && isCount(sc.fish) && isCount(sc.stars) && (sc.stars as number) <= 3) out.salmon = { counts: sc.counts as number, fish: sc.fish as number, stars: sc.stars as number };
  const wf = raw.wildfires as Record<string, unknown> | undefined;
  if (wf && isCount(wf.contained) && isCount(wf.stars) && isCount(wf.best) && (wf.best as number) <= 3) out.wildfires = { contained: wf.contained as number, stars: wf.stars as number, best: wf.best as number };
  const aa = raw.airAttacks as Record<string, unknown> | undefined;
  if (aa && isCount(aa.contained) && isCount(aa.stars) && isCount(aa.best) && (aa.best as number) <= 3) out.airAttacks = { contained: aa.contained as number, stars: aa.stars as number, best: aa.best as number };
  const fs = raw.fireSeason as Record<string, Record<string, unknown> | undefined> | undefined;
  if (fs && typeof fs === 'object')
    for (const id of fireJobs) {
      const t = fs[id];
      if (t && isCount(t.runs) && isCount(t.stars) && isCount(t.best) && (t.best as number) <= 3) (out.fireSeason ??= {})[id] = { runs: t.runs as number, stars: t.stars as number, best: t.best as number };
    }
  const rg = raw.regulars as Record<string, unknown> | undefined;
  if (rg && isCount(rg.taxi) && isCount(rg.pizza)) out.regulars = { taxi: rg.taxi as number, pizza: rg.pizza as number };
  const told = loadFireStory(raw.fireStory);
  if (told) out.fireStory = told;
  const hk = raw.hikers as Record<string, unknown> | undefined;
  if (hk && isCount(hk.found) && isCount(hk.stars) && (hk.stars as number) <= 3) out.hikers = { found: hk.found as number, stars: hk.stars as number };
  if (Array.isArray(raw.photos))
    out.photos = [...new Set(raw.photos.filter((id): id is string => typeof id === 'string' && (!map || map.photos.some((s) => s.id === id))))];
  return out;
}

const compass = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
/** Which way a point lies (+x east, +z south). */
const direction = (dx: number, dz: number) => compass[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];

/** A split against your best: "1.2 s ahead of your best", "0.4 s behind your best", or level; `whose` says " in the Bus". */
export function splitText(delta: number, short = false, whose = '') {
  if (Math.abs(delta) < activityRules.trial.level) return short ? 'level' : `level with your best${whose}`;
  const way = delta < 0 ? 'ahead' : 'behind';
  return `${Math.abs(delta).toFixed(1)} s ${way}${short ? '' : `${way === 'ahead' ? ' of' : ''} your best${whose}`}`;
}

export function clockTime(seconds: number) {
  // Rounded to the tenth shown first, or 9.97 s reads 0:010.0 and 59.97 s 0:60.0.
  const tenths = Math.round(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths - m * 600) / 10;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

const percent = (share: number) => `${Math.floor(share * 100 + 1e-6)}%`;

/** What Grandma makes of the sugar you brought (specs/47-speedboat-challenges.md#scoring). */
export function grandmaSays(sugar: number) {
  if (sugar >= 0.9) return 'Not a grain out of place! Cookies at four.';
  if (sugar >= 0.5) return "Some's missing, dear, but it'll do for a small batch.";
  if (sugar > 0) return "That's hardly enough to dust one cookie.";
  return "You've brought me an empty sack, sweetheart.";
}

/** A repeatable 0–1 value. */
function hashed(n: number) {
  let h = Math.imul(n + 17, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** A count of lines as Ash says it: in words up to twelve. */
const lineCount = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? String(n);

export class Activities {
  progress: ActivityProgress;
  running: Running | null = null;
  /** The season (specs/48-seasons.md): the game sets it. Some things to do are only in one. */
  season: Season = 'summer';
  /** Where the water is frozen over in winter (the bay's ice): the game sets it. */
  frozen?: (x: number, z: number) => boolean;

  /** Whether a speedboat course runs into the ice: then it isn't on offer (specs/48-seasons.md#the-audit-existing-things-in-winter). */
  private iced(c: Course) {
    const f = this.season === 'winter' ? this.frozen : undefined;
    return !!f && c.craft === 'speedboat' && (f(c.start.x, c.start.z) || (c.target && f(c.target.x, c.target.z)) || c.rings.some((r) => f(r.x, r.z)));
  }

  /** Out on a job or one of the sergeant's missions: the police let you speed (specs/32-wanted.md#pull-over). */
  get onDuty() {
    const k = this.running?.kind;
    return k === 'pizza' || k === 'fare' || k === 'tour' || k === 'drop' || k === 'fire' || k === 'wildfire' || k === 'airAttack' || k === 'dangerClose' || k === 'burnover' || isFireRun(this.running) || k === 'mission';
  }
  /** Biscuit, while lost or following you; null when he's home. */
  dog: { x: number; z: number; yaw: number; speed: number; riding: boolean } | null = null;
  /** Where Biscuit barked since the game last took them, for the sound. */
  readonly barks: { x: number; z: number }[] = [];
  /** Where redds splashed, and where the lost hiker called out, since the game last took them. */
  readonly splashes: { x: number; y: number; z: number }[] = [];
  readonly hikerCalls: { x: number; z: number }[] = [];
  /** Ash's lost hiker, while lost or with you; null otherwise. */
  hiker: { x: number; z: number; yaw: number; speed: number; riding: boolean; found: boolean } | null = null;
  /** How the Last Clutch up Redwood Creek stands (specs/55-muir-woods.md#the-last-clutch): the game sets it from the story. */
  clutch: () => 'later' | 'out' | 'smashed' = () => 'later';
  /** Ash has thanked you for smashing it, this session. */
  private clutchThanked = false;
  /** Counts started this session, so each picks different redds. */
  private salmonTries = 0;
  /** Set when the lost hiker's search starts: the game brings on dusk (see `takeDusk`). */
  private duskWanted = false;
  onChange?: () => void;
  private storage?: StorageLike;
  private playerName: () => string;
  private route: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null;
  /** Clears a trial's road as it's about to start (src/gameplay/race-course.ts). */
  clearRoad?: (trial: Trial) => void;
  /** Your best runs, to chase (specs/24-activities.md#ghosts). */
  ghosts?: TrialGhosts;
  /** The trial Delete races again, and for how much longer once it's over. */
  private again: { trial: number; left: number } | null = null;

  constructor(
    readonly map: ActivityMap,
    options: { storage?: StorageLike; playerName?: () => string; route?: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null } = {},
  ) {
    this.storage = options.storage;
    this.playerName = options.playerName ?? (() => 'Skipper');
    this.route = options.route ?? ((a, b) => Math.hypot(a.x - b.x, a.z - b.z) * 1.4);
    this.progress = loadActivityProgress(this.storage, map);
  }

  private save() {
    try {
      this.storage?.setItem(activityRules.storageKey, JSON.stringify(this.progress));
    } catch {
      // Storage blocked or full: carry on unsaved.
    }
    this.onChange?.();
  }

  /**
   * The trial gates standing in town (drawn and solid): the start gates while you're free to
   * race and not flying, else only the gate ahead in your trial. `finish` marks the last one;
   * `open` marks a start gate you could race from.
   */
  shownGates(host: Pick<ActivityHost, 'plane'>): { key: string; x: number; z: number; dx: number; dz: number; open: boolean; finish: boolean }[] {
    const r = this.running;
    if (r?.kind === 'trial') {
      const t = this.map.trials[r.trial];
      const g = r.phase === 'run' ? t.gates[r.next] : t.start;
      return [{ key: `${t.id}:${r.phase === 'run' ? r.next : 'start'}`, x: g.x, z: g.z, dx: g.dx, dz: g.dz, open: false, finish: r.next === t.gates.length - 1 }];
    }
    if (r || host.plane) return [];
    return this.map.trials.map((t) => ({ key: `${t.id}:start`, x: t.start.x, z: t.start.z, dx: t.start.dx, dz: t.start.dz, open: true, finish: false }));
  }

  // -------------------------------------------------------------------------------------
  // People

  talkable(host: ActivityHost): { id: GiverId; distance: number; name: string } | undefined {
    if (host.mode !== 'foot' || host.helpless) return;
    let best: { id: GiverId; distance: number; name: string } | undefined;
    for (const id of giverIds) {
      const p = this.map[id];
      const d = Math.hypot(p.x - host.active.x, p.z - host.active.z);
      if (d <= (best?.distance ?? activityRules.talk)) best = { id, distance: d, name: giverNames[id] };
    }
    return best;
  }

  /** Whether someone has something for you (a blue "?"). */
  hasNews(id: GiverId) {
    const r = this.running;
    if (id === 'maya') return r?.kind !== 'dog';
    if (id === 'gio') return r?.kind !== 'pizza';
    if (id === 'mara') return r?.kind !== 'tour';
    if (id === 'jo') return r?.kind !== 'drop';
    if (id === 'ortiz') return r?.kind !== 'mission';
    if (id === 'ruiz') return r?.kind !== 'fire' && this.season !== 'winter';
    if (id === 'hollis') return r?.kind !== 'wildfire' && this.burnDay() && this.map.wildfires.length > 0;
    if (id === 'vega') return r?.kind !== 'airAttack' && this.burnDay() && this.map.airAttacks.length > 0;
    // Ranger Ash sends you up the Canopy Line (specs/55-muir-woods.md#free-ride-and-the-timed-run).
    if (id === 'ash') return !!this.map.canopy && r?.kind !== 'canopy' && r?.kind !== 'salmon' && r?.kind !== 'hiker';
    if (isInstructor(id)) return this.coursesOf(id).length > 0 && r?.kind !== 'challenge';
    return !(r?.kind === 'fare' && r.job === (id === 'lou' ? 'taxi' : 'ambulance'));
  }

  conversation(id: GiverId, name: string): Line[] {
    const lines = this.usualTalk(id, name);
    const m = this.storyNext(id);
    this.storyTalk = m ? id : null;
    if (!m) return lines;
    // The story's next mission first, then their usual jobs, a line later than they were.
    return [
      {
        text: m.pitch,
        choices: [
          { label: "I'm ready!", next: lines.length + 1 },
          { label: 'Something else', next: 1 },
        ],
      },
      ...lines.map((l) => (l.choices ? { ...l, choices: l.choices.map((c) => ({ ...c, next: c.next + 1 })) } : l)),
    ];
  }

  private usualTalk(id: GiverId, name: string): Line[] {
    const r = this.running;
    if (id === 'dot' && this.season === 'winter' && !this.coursesOf('dot').length) return [{ text: `Oh, ${name}, the cove's iced in! No racing until the thaw. Come by for cookies anyway.` }];
    if (isInstructor(id)) return this.instructorLines(id, name);
    if (id === 'ash') return this.ashLines(name);
    if (id === 'maya') {
      if (r?.kind === 'dog')
        return [{ text: r.found ? 'Biscuit! Come here, boy!' : `Biscuit is out there somewhere, ${name}. Listen for him barking!` }];
      const again = this.progress.rescues > 0;
      return [
        { text: again ? `Oh no, ${name}, Biscuit ran off AGAIN!` : `Hi! I'm Maya. Have you seen my dog Biscuit? He's fluffy and goofy and he ran away!` },
        {
          text: again ? `That's ${this.progress.rescues} time${this.progress.rescues > 1 ? 's' : ''} now. He just loves exploring.` : 'He chases squirrels and then forgets how to get home.',
          choices: [
            { label: "I'll find him!", next: 2 },
            { label: 'Not right now', next: 3 },
          ],
        },
        { text: "Thank you! I'll mark where people saw him. When you get close, listen for barking!" },
      ];
    }
    if (id === 'lou') {
      if (r?.kind === 'fare' && r.job === 'taxi') return [{ text: 'The meter is running, kid! Go, go!' }];
      const t = this.progress.taxi;
      return [
        { text: t.runs ? `${name}! My favorite driver. ${t.runs} fares so far!` : `Hey there, I'm Lou. I run the cabs in this town, and every one of my drivers is out sick.` },
        {
          text: `I've got ${activityRules.taxi.shift} fares waiting, and ${this.nextRegular('taxi').name}'s asking for you. Any car will do, as long as there's a seat for them. Can you drive?`,
          choices: [
            { label: "Let's roll!", next: 2 },
            { label: 'Not now', next: 3 },
          ],
        },
        { text: "Great! First fare is waiting at the curb. Pick them up, then take them where they say. Don't dawdle, they tip by the minute!" },
      ];
    }
    if (id === 'dana') {
      if (r?.kind === 'fare' && r.job === 'ambulance') return [{ text: 'Hurry, someone needs help out there!' }];
      const t = this.progress.ambulance;
      return [
        { text: t.runs ? `${name}, good to see you. ${t.runs} hikers rescued so far!` : `Hi, I'm Dana, a paramedic. Our ambulance is in the shop, and hikers keep twisting their ankles on the trails.` },
        {
          text: `I've got ${activityRules.ambulance.shift} calls. Find each hiker, get them in your car, and bring them back here to me. Will you help?`,
          choices: [
            { label: "I'm on it!", next: 2 },
            { label: 'Maybe later', next: 3 },
          ],
        },
        { text: "Thank you! The first one is on the map. Stop right beside them and they'll climb in." },
      ];
    }
    if (id === 'mara') {
      if (r?.kind === 'tour') return [{ text: 'The tourists are waiting! Fly low past the sights so they can see.' }];
      const t = this.progress.tours;
      return [
        { text: t.runs ? `Ahoy, ${name}! ${t.runs} tours flown. The tourists ask for you by name!` : `Ahoy! I'm Captain Vanessa. I fly sightseeing tours, but I've sprained my wrist.` },
        {
          text: `Take ${activityRules.tour.shift} tours for me? Fly a floatplane low past each sight, then land back here by the dock.`,
          choices: [
            { label: "I'll fly!", next: 2 },
            { label: 'Not today', next: 3 },
          ],
        },
        { text: 'Wonderful! Hop into the Beaver or the Cub. The tourists will climb in with you.' },
      ];
    }
    if (id === 'ruiz') {
      if (r?.kind === 'fire') return [{ text: "Don't stand there, it's spreading! Take the engine and get water on it!" }];
      // No brush fires in winter (specs/48-seasons.md#the-audit-existing-things-in-winter).
      if (this.season === 'winter') return [{ text: `Quiet season, ${name}. The hills are far too wet to burn. Come back in summer!` }];
      const t = this.progress.fires;
      return [
        { text: t.runs ? `${name}! ${t.runs} fire${t.runs > 1 ? 's' : ''} out so far. The town owes you.` : `I'm Chief Ruiz. It's dry out there, and brush fires keep popping up all over the hills.` },
        {
          text: `Take the fire engine and put out ${activityRules.fire.shift} fires for me? L for the lights and siren; click to spray, and aim with the mouse.`,
          choices: [
            { label: "Let's roll!", next: 2 },
            { label: 'Not now', next: 3 },
          ],
        },
        { text: "The first one's on the map. Aim high to reach it, and get every patch!" },
      ];
    }
    if (id === 'hollis') {
      if (r?.kind === 'wildfire') return [{ text: "It's running up the slope! Get the wildland engine out there and knock it down before it gets away from us." }];
      // Only in fire weather (specs/42-jobs.md#wildfires).
      if (!this.burnDay())
        return [
          {
            text:
              this.season === 'winter'
                ? `Not in winter, ${name}. The mountain's soaked through and green. Come back on a clear, dry day.`
                : `All quiet up here, ${name}. Nothing much burns in weather like this. Come back on a clear, dry day.`,
          },
        ];
      const t = this.progress.wildfires;
      return [
        {
          text: t?.contained
            ? `${name}! ${t.contained} wildfire${t.contained > 1 ? 's' : ''} held so far. The mountain's lucky to have you.`
            : `I'm Captain Hollis, wildland crew. Clear, dry days like this, one spark in the grass and the whole ridge can go.`,
        },
        {
          text: 'Smoke on the mountain! Take the wildland engine, knock the fire down before it spreads, and save as much ground as you can. It runs uphill and with the wind.',
          choices: [
            { label: "I'm on it!", next: 4 },
            { label: this.fireLabel('firstSmoke'), next: 2 },
            { label: this.fireLabel('backburn'), next: 3 },
            { label: 'Not now', next: 5 },
          ],
        },
        {
          text: "Nobody's been up at Gardner Lookout since the radar went in. But it's dry, it's blowing, and I'd sleep better with a pair of eyes up there. Find me the smoke before it's a fire. Then come and help me put it out.",
          choices: [
            { label: "I'll go!", next: 5 },
            { label: 'Something else', next: 1 },
          ],
        },
        {
          text: "The tanker's grounded: too much smoke to fly in. So we do it the old way, and burn off the grass ourselves before the fire gets to it. Walk the road with a drip torch, keep the fire on its own side, and stamp out whatever jumps over. Ready?",
          choices: [
            { label: "I'm ready!", next: 5 },
            { label: 'Something else', next: 1 },
          ],
        },
        { text: "Follow the smoke. Work the edges, and don't let it get above you." },
      ];
    }
    if (id === 'vega') {
      if (r?.kind === 'airAttack') return [{ text: `Tanker 122's fueled and loaded, ${name}. Get her up, line up on the head of the fire, and hold ${keyWord('primary')} to drop.` }];
      // Only in fire weather, as Hollis's (specs/42-jobs.md#air-attack).
      if (!this.burnDay())
        return [
          {
            text:
              this.season === 'winter'
                ? `Tanker 122 sits out the winter, ${name}. Nothing's burning. Come back on a clear, dry day.`
                : `Nothing burning in weather like this, ${name}. Come back on a clear, dry day.`,
          },
        ];
      const t = this.progress.airAttacks;
      const best = (job: FireJob) => this.fireLabel(job);
      const fly = [
        { label: "Let's fly!", next: 7 },
        { label: 'Something else', next: 0 },
      ];
      return [
        {
          text: t?.contained
            ? `${name}! ${t.contained} fire${t.contained > 1 ? 's' : ''} stopped from the air. Ready to fly another?`
            : `I'm Vega, air attack. That white and red C-130 is Tanker 122, Cal Fire's, and on a dry day like this she flies.`,
          choices: [
            { label: 'Air attack', next: 1 },
            { label: best('dangerClose'), next: 2 },
            { label: best('burnover'), next: 3 },
            { label: best('redFlag'), next: 4 },
            { label: best('smokejumpers'), next: 5 },
            { label: best('radio'), next: 6 },
            { label: 'Not now', next: 7 },
          ],
        },
        {
          text: `A fire just started on the side of Mt. Tam. Take the tanker, hold ${keyWord('primary')} over the fire to drop retardant, and lay it on the flames and the grass ahead of them. You never run dry. Low and slow over the drop, and climb out before the ridge!`,
          choices: fly,
        },
        {
          text: `Teo Tran's hotshots are cutting line ahead of a fire, and they want retardant right along it. They'll talk you in: wait till they're clear, then hold ${keyWord('primary')} to drop, between the smokes, from either end. Whatever you do, don't drop on them!`,
          choices: fly,
        },
        {
          text: `The wind's turned on Teo's crew, and there's fire on every side of them. Lay retardant all the way round, any angle you like, then cut them a way out. You've got four minutes. Keep her slow, around 125 knots, and she'll turn tight. And don't drop on them!`,
          choices: fly,
        },
        {
          text: `Lightning all night, and the wind's up. We've got more fires than airplanes. Six of them, and each one gets away if you leave it too long: grass runs fastest, timber slowest. Lay retardant right across the flames, any way you like, and save the ones by homes first. You pick which!`,
          choices: fly,
        },
        {
          text: "There's no road to this one. Teo's crew goes in by parachute, and they want you along. Fly them over the jump point, upwind of the clearing, and give them the green light. Then you're going out after them!",
          choices: fly,
        },
        {
          text: "Teo's lost their voice, so tonight you're on the ground, and I'll do the flying. Throw your smoke just ahead of the flames to say where. Get your people out from under it. Then give me the word, and not before!",
          choices: [{ label: "I'm on it!", next: 7 }, fly[1]],
        },
      ];
    }
    if (id === 'ortiz') {
      if (r?.kind === 'mission') return [{ text: `Get moving, ${name}! That ${missionNames[r.id].toLowerCase()} won't handle itself.` }];
      const next = missionOrder[this.progress.missions.turn % missionOrder.length];
      const brief: Record<MissionId, string> = {
        getaway: 'Robbers just hit the jewelry store and they are speeding off in a black sports car. Stop that car: wreck it or box it in!',
        escort: "The armored van is taking the town's money to the bank, and there are zombies about. Keep it moving, and clear anything in its way.",
        roadblock: 'A speeder is tearing down the road toward town. Park something across the road at the marked spot before they get there.',
      };
      const won = missionOrder.reduce((n, k) => n + this.progress.missions[k], 0);
      return [
        { text: won ? `${name}! The town's best deputy. ${won} mission${won > 1 ? 's' : ''} done.` : `I'm Sergeant Ogden. We're short-handed today, and I could use a deputy.` },
        {
          text: brief[next],
          choices: [
            { label: "I'm on it!", next: 2 },
            { label: 'Not now', next: 3 },
          ],
        },
        { text: 'Good luck, deputy. Go!' },
      ];
    }
    if (id === 'jo') {
      if (r?.kind === 'drop') return [{ text: `Ramp open with ${keyLabel('ramp')}, then ${keyLabel('drop')} to push the crate out. Aim for the middle of the zone!` }];
      const t = this.progress.drops;
      return [
        { text: t.runs ? `${name}! ${t.runs} crate${t.runs > 1 ? 's' : ''} dropped so far, ${t.stars} star${t.stars === 1 ? '' : 's'} on target. Nice flying.` : `Hey, I'm Jo, the loadmaster. The rangers need supplies at camps all over the hills.` },
        {
          text: `Fly the C-130 to ${activityRules.drop.shift} drop zones. Open the ramp with ${keyLabel('ramp')}, and ${keyLabel('drop')} pushes a crate out on its parachute. Ready?`,
          choices: [
            { label: 'Load it up!', next: 2 },
            { label: 'Maybe later', next: 3 },
          ],
        },
        { text: "The crates are aboard. Drop high enough for the chute to open, and remember it drifts with the wind!" },
      ];
    }
    if (r?.kind === 'pizza') return [{ text: 'Go, go, go! The pizza is getting cold!' }];
    const p = this.progress.pizzas;
    return [
      {
        text: p.delivered ? `${name}! My best driver is back. ${p.delivered} pizzas delivered so far!` : `Ciao! I'm Gio. The orders are piling up and my delivery driver has the flu.`,
      },
      {
        text: `Can you deliver ${activityRules.pizza.shift} orders? One's for ${this.nextRegular('pizza').name}. Hot ones get the big stars!`,
        choices: [
          { label: "Let's go!", next: 2 },
          { label: 'Maybe later', next: 3 },
        ],
      },
      { text: 'Fantastico! Here is the first one. Stop right in front of the house. Drive fast, but not too fast!' },
    ];
  }

  /**
   * Ranger Ash's lines (specs/55-muir-woods.md#free-ride-and-the-timed-run): the free ride (line
   * 1), the timed run (line 2) and a word about the woods (lines 3–5). Without the Canopy Line,
   * just the welcome.
   */
  private ashLines(name: string): Line[] {
    const woods: Line[] = [
      { text: `Welcome to Muir Woods, ${name}! I'm Ranger Ash.` },
      { text: 'Some of these redwoods were already old when Columbus sailed. The tallest one here is taller than a 20-story building!' },
      { text: "Take the boardwalk up to Founders Grove, and peek inside the hollow tree. Fire burned it out long ago, and it's still growing!" },
    ];
    if (!this.map.canopy) return woods;
    const rec = this.progress.canopy;
    const best = rec ? ` · ${rec.medal ? rec.medal[0].toUpperCase() + rec.medal.slice(1) : 'no medal'}, ${clockTime(rec.time)}` : '';
    const winter = this.season === 'winter';
    const r = this.running;
    const back = r?.kind === 'canopy' || r?.kind === 'salmon' || r?.kind === 'hiker';
    const end = 9;
    // The Last Clutch (specs/55-muir-woods.md#the-last-clutch): a word about the glow while it's out, and thanks once it's smashed.
    const clutch = this.clutch();
    const thanks = clutch === 'smashed' && !this.clutchThanked ? "The creek's clear. The coho will thank you too! " : '';
    const glow = clutch === 'out' ? " There's been a green light up the creek at night, past the second bridge. The salmon won't swim past it." : '';
    const go = [
      { label: "Let's go!", next: end },
      { label: 'Something else', next: 0 },
    ];
    return [
      {
        text:
          thanks +
          (back ? `Back already, ${name}? What next?` : `Hi, ${name}! I'm Ranger Ash. Want to see the redwoods from up where the owls live? The Canopy Line runs eight zip lines down through the giants. And I could use a hand with ranger work, too.`) +
          glow,
        choices: [
          { label: 'Ride the Canopy Line', next: 1 },
          { label: `Timed run${best}`, next: 2 },
          ...(winter ? [{ label: 'Count salmon', next: 3 }] : []),
          { label: 'Find a lost hiker', next: 4 },
          { label: 'Tell me about the woods', next: 5 },
          { label: 'Maybe later', next: end },
        ],
      },
      {
        text: "I'll send you up to the launch deck. Clip on at the post, then tuck in to go faster, or brake to slow down. Brake through the red flag at the end, or you'll hit the stop hard! Mountain bikes wait at the bottom for the ride back up.",
        choices: go,
      },
      {
        text: `${lineCount(this.map.canopy?.posts.length ?? 0)} lines, launch to landing, against the clock. Smooth arrivals score, and so does a quick time. Let go or climb down a ladder and the run is over.`,
        choices: go,
      },
      {
        text: "The coho are back! They swim up Redwood Creek to lay their eggs in gravel nests called redds. Find five and count each one with a photo from the bank. Listen for splashes, and don't wade in, or you'll scare them off!",
        choices: go,
      },
      {
        text: "A hiker set out up the canyon this afternoon and hasn't come back, and it's getting dark. Listen for them calling, and bring them back here. They might need help walking!",
        choices: go,
      },
      ...woods.slice(1),
      {
        text: winter
          ? 'The coho salmon are in the creek right now, laying their eggs. Ask me and you can help count them!'
          : 'In winter, coho salmon swim all the way up Redwood Creek from the ocean to lay their eggs. Come back then and help me count them!',
      },
      { text: 'The Canopy Line starts up the Canopy View Trail. Ask me anytime and I can send you right up.' },
    ];
  }

  /** An instructor's challenges, in the order they list them: the indexes into the map's courses. */
  private coursesOf(id: Instructor) {
    const craft = instructorCraft[id];
    return this.map.courses.flatMap((c, i) => (c.craft === craft && !this.iced(c) ? [i] : []));
  }

  /**
   * An instructor's lines (Wren's glider challenges, Kestrel's gyrocopter ones): their
   * challenges, each with your best, and a briefing for the one you pick, ending with "Let's
   * fly!" on the briefing's line (line 1 + the challenge's place in their list).
   */
  private instructorLines(id: Instructor, name: string): Line[] {
    const courses = this.coursesOf(id).map((i) => this.map.courses[i]);
    const flying = this.running?.kind === 'challenge';
    const best = (c: Course) => {
      const rec = this.progress.challenges[c.id];
      return rec ? ` · ${rec.medal ? rec.medal[0].toUpperCase() + rec.medal.slice(1) : 'no medal'}, ${rec.best}` : '';
    };
    const done = courses.filter((c) => this.progress.challenges[c.id]?.medal).length;
    const boat = id === 'dot';
    return [
      {
        text: flying
          ? "You're in the middle of a challenge! Want to try another?"
          : done
            ? {
                wren: `${name}! ${done} of my ${courses.length} glider challenges flown for a medal. Up for another?`,
                kestrel: `${name}! ${done} of my ${courses.length} gyro challenges flown for a medal. Up for another?`,
                swift: `${name}! ${done} of my ${courses.length} jet pack challenges flown for a medal. Up for another?`,
                dot: `There's my favorite delivery driver! ${done} medal${done > 1 ? 's' : ''} for my ${courses.length} runs already. Another, ${name}?`,
              }[id]
            : {
                wren: "Hi, I'm Wren, the flight instructor. The glider's on the launch, and the air's perfect. Pick a challenge!",
                kestrel: "Kestrel, gyro instructor. That's her on the apron: no stall, lands on a dime. Pick a challenge!",
                swift: "I'm Swift! Strap on the jet pack and I'll put it through its paces. Pick a challenge!",
                dot: 'My sister Ruth is back on Angel Island for the first time since we set the bay record in 1968. I promised her cookies. How fast can you get me some powdered sugar?',
              }[id],
        choices: [...courses.map((c, i) => ({ label: `${c.level}. ${c.name}${best(c)}`, next: i + 1 })), { label: 'Maybe later', next: courses.length + 1 }],
      },
      ...courses.map((c) => ({
        text: boat
          ? this.tripBriefing(c)
          : `${c.name}: ${c.briefing} Rings and balloons score points, and so do a quick time and a soft landing on the bullseye.`,
        choices: [
          { label: boat ? "Let's go!" : "Let's fly!", next: courses.length + 1 },
          { label: 'Something else', next: 0 },
        ],
      })),
    ];
  }

  /** A conversation ended; `agreed` if it went to its last line, `from` the line it ended from (-1 if closed early). */
  finishTalk(id: GiverId, host: ActivityHost, agreed: boolean, from = -1) {
    if (this.storyTalk === id) {
      this.storyTalk = null;
      if (from === 0) return void this.startStory(host);
      if (from > 0) from--;
    }
    const before = this.running;
    this.takeJob(id, host, agreed, from);
    // A job that needs its one vehicle finds it waiting at its spot, wherever it was left (specs/42-jobs.md).
    const run = this.running;
    if (run && run !== before) for (const v of jobVehicles[run.kind] ?? []) host.bringHome?.(v);
  }

  private takeJob(id: GiverId, host: ActivityHost, agreed: boolean, from: number) {
    if (isInstructor(id)) {
      const mine = this.coursesOf(id);
      if (from >= 1 && from <= mine.length) this.startChallenge(mine[from - 1], host);
      return;
    }
    if (id === 'ash') {
      if (this.clutch() === 'smashed') this.clutchThanked = true;
      if (from === 1) this.toLaunch(host, 'Canopy Line · clip on at the post with E');
      else if (from === 2) this.startCanopy(host);
      else if (from === 3 && this.season === 'winter') this.startSalmon(host);
      else if (from === 4) this.startHiker(host);
      return;
    }
    // Vega's others (specs/63-fire-season.md#danger-close): each from its own briefing.
    if (id === 'vega' && from >= 1) {
      if (!this.burnDay()) return;
      if (from === 2) this.startDangerClose(host);
      else if (from === 3) this.startBurnover(host);
      else if (from === 4) this.startFireRun('redFlag', host);
      else if (from === 5) this.startFireRun('smokejumpers', host);
      else if (from === 6) this.startFireRun('radio', host);
      else if (this.hasNews('vega')) this.startWildfire(host, true);
      return;
    }
    if (id === 'hollis' && (from === 2 || from === 3)) {
      if (this.burnDay()) this.startFireRun(from === 2 ? 'firstSmoke' : 'backburn', host);
      return;
    }
    if (!agreed) return;
    if (id === 'maya' && this.running?.kind !== 'dog') this.startDog(host);
    else if (id === 'gio' && this.running?.kind !== 'pizza') this.startPizza(host);
    else if ((id === 'lou' || id === 'dana') && this.hasNews(id)) this.startFares(jobOf[id], host);
    else if (id === 'mara' && this.hasNews(id)) this.begin({ kind: 'tour', phase: 'board', sights: [], next: 0, left: 0, limit: 0, done: 0, stars: 0 }, host);
    else if (id === 'jo' && this.hasNews(id)) this.startDrop(host, 0, { done: 0, stars: 0 });
    else if (id === 'ortiz' && this.hasNews(id)) this.startMission(host);
    else if (id === 'ruiz' && this.hasNews(id)) this.startFire(host, 0, { done: 0, stars: 0 });
    else if (id === 'hollis' && this.hasNews(id)) this.startWildfire(host);
    else if (id === 'vega' && this.hasNews(id)) this.startWildfire(host, true);
  }

  // -------------------------------------------------------------------------------------
  // Starting and stopping

  /** A fire job on its giver's menu, with the best you've done at it. */
  private fireLabel(job: FireJob) {
    const t = this.progress.fireSeason?.[job];
    return `${fireJobNames[job]}${t ? ` · ${'★'.repeat(t.best)}` : ''}`;
  }

  /** What's running, named for asking before it ends ("End the pizza shift?"); null if nothing. */
  runningName(): string | null {
    const r = this.running;
    if (!r) return null;
    switch (r.kind) {
      case 'trial':
        return this.map.trials[r.trial].name;
      case 'challenge':
        return this.map.courses[r.course].name;
      case 'dog':
        return 'the search for Biscuit';
      case 'pizza':
        return 'the pizza shift';
      case 'fare':
        return r.job === 'taxi' ? 'the taxi shift' : 'the ambulance shift';
      case 'tour':
        return 'the floatplane tours';
      case 'drop':
        return 'the supply drops';
      case 'fire':
        return 'the firefighting shift';
      case 'wildfire':
        return 'the wildfire';
      case 'airAttack':
        return 'the air attack';
      case 'dangerClose':
        return 'Danger Close';
      case 'burnover':
        return 'Burnover';
      case 'redFlag':
      case 'smokejumpers':
      case 'backburn':
      case 'radio':
      case 'firstSmoke':
      case 'homecoming':
        return fireJobNames[r.kind];
      case 'mission':
        return `the ${missionNames[r.id].toLowerCase()}`;
      case 'canopy':
        return 'the Canopy Line run';
      case 'salmon':
        return 'the salmon count';
      case 'hiker':
        return 'the search for the lost hiker';
    }
  }

  /** Quits whatever is running. */
  quit(host: ActivityHost, why = 'Activity ended') {
    if (!this.running) return;
    const r = this.running;
    this.running = null;
    if (r.kind === 'pizza') this.endShift(r);
    if (r.kind === 'fare') {
      this.endFares(r);
      this.tail?.stop(host);
    }
    this.lines = this.lines.filter((l) => l.keep);
    if (r.kind === 'tour') this.endTotals('tours', r.done);
    if (r.kind === 'drop') this.endTotals('drops', r.done);
    if (r.kind === 'mission') this.missions?.stop(host);
    if (r.kind === 'fire') {
      this.douseAll(r.at);
      this.endTotals('fires', r.done);
    }
    if (r.kind === 'wildfire' || r.kind === 'airAttack') this.endWildfire();
    if (r.kind === 'dangerClose') this.endDanger(r.site);
    if (r.kind === 'burnover') this.endBurnover(r.site);
    if (isFireRun(r)) this.endFireRun(host);
    if (r.kind === 'trial') this.again = { trial: r.trial, left: activityRules.trial.again };
    if (r.kind === 'challenge') this.endChallenge(r, host);
    if (r.kind === 'canopy') this.canopyAgain = activityRules.canopy.again;
    if (r.kind === 'hiker') this.hiker = null;
    host.message(why, 3);
    this.onChange?.();
  }

  private begin(run: Running, host: ActivityHost) {
    if (this.running) this.quit(host, 'Activity ended');
    this.leaveCrew(host);
    this.storyOn = null;
    if (run.kind !== this.storyRun) this.storyRun = null;
    this.storyNews = [];
    this.nextFor = 0;
    this.again = null;
    if (run.kind === 'challenge' || this.flightAgain?.next) this.flightAgain = null;
    if (run.kind === 'challenge' || this.result?.course.voyage) this.result = null;
    this.running = run;
    this.onChange?.();
  }

  // -------------------------------------------------------------------------------------
  // Each frame

  step(dt: number, host: ActivityHost) {
    this.sayNext(dt, host);
    if (this.seenOff && (this.seenOff.left -= dt) <= 0) this.seenOff = null;
    this.tail?.tidy(host);
    if (this.again && (this.again.left -= dt) <= 0) this.again = null;
    // The Canopy Line's news, taken every step so none of it waits for a run.
    const zips = host.zipEvents?.splice(0) ?? [];
    if (this.canopyAgain > 0) this.canopyAgain = Math.max(0, this.canopyAgain - dt);
    if (this.canopyResult && (this.canopyResult.shown -= dt) <= 0) this.canopyResult = null;
    if (this.flightAgain && (this.flightAgain.left -= dt) <= 0) this.flightAgain = null;
    if (this.flightAgain?.next && host.mode !== this.flightAgain.next.vehicle) this.flightAgain.next = undefined;
    if (this.dangerAgain && (this.dangerAgain.left -= dt) <= 0) this.dangerAgain = null;
    if (this.burnoverAgain && (this.burnoverAgain.left -= dt) <= 0) this.burnoverAgain = null;
    if (this.fireRunAgain && (this.fireRunAgain.left -= dt) <= 0) this.fireRunAgain = null;
    if (this.result && (this.result.shown -= dt) <= 0) this.result = null;
    if (this.storyRun && !this.running && !this.storyAgain()) this.storyRun = null;
    this.tellStory(dt, host);
    if (this.lingering && !(this.burnDay() || this.lingering instanceof Homecoming)) this.leaveCrew(host);
    if (this.lingering && !this.lingering.linger!(dt, host)) this.leaveCrew(host);
    const r = this.running;
    if (!r) {
      // Free to start something.
    } else if (r.kind === 'trial') this.trial(dt, host, r);
    else if (r.kind === 'pizza') this.pizza(dt, host, r);
    else if (r.kind === 'fare') this.fare(dt, host, r);
    else if (r.kind === 'tour') this.tour(dt, host, r);
    else if (r.kind === 'drop') this.dropping(dt, host, r);
    else if (r.kind === 'mission') this.mission(dt, host, r);
    else if (r.kind === 'fire') this.burn(dt, host, r);
    else if (r.kind === 'wildfire') this.wildfireStep(dt, host, false);
    else if (r.kind === 'airAttack') this.wildfireStep(dt, host, true);
    else if (r.kind === 'dangerClose') this.dangerStep(dt, host, r);
    else if (r.kind === 'burnover') this.burnoverStep(dt, host, r);
    else if (isFireRun(r)) this.fireRunStep(dt, host, r);
    else if (r.kind === 'challenge') this.challenge(dt, host, r);
    else if (r.kind === 'canopy') this.canopyRun(dt, host, r, zips);
    else if (r.kind === 'salmon') this.salmonCount(dt, host, r);
    else if (r.kind === 'hiker') this.lostHiker(dt, host, r);
    if (this.crate) this.fallCrate(dt, host);
    if (this.dog) this.biscuit(dt, host);
  }

  // The Canopy Line ----------------------------------------------------------------------

  /** How long Delete still rides the Canopy Line again after a run ends, s. */
  private canopyAgain = 0;
  /** The last timed run's results, for the HUD's card, and how long it shows, s. */
  canopyResult: { score: CanopyScore; time: number; par: number; grades: ArrivalGrade[]; compare: string; shown: number } | null = null;

  private canopyRetryable(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless'>) {
    if (!this.map.canopy || host.helpless || host.car || host.plane) return false;
    return this.running?.kind === 'canopy' || (!this.running && this.canopyAgain > 0);
  }

  /** Puts you on the launch deck facing the first post; false if it can't. */
  private toLaunch(host: ActivityHost, say: string) {
    const c = this.map.canopy;
    if (!c || !host.placeWalker || host.mode !== 'foot') return false;
    host.placeWalker({ x: c.launch.x, z: c.launch.z, y: c.launch.y, yaw: c.launch.yaw });
    host.message(say, 3);
    return true;
  }

  /** The timed run: on the launch deck, the clock starting as you clip onto the first line. */
  private startCanopy(host: ActivityHost) {
    if (!this.map.canopy) return false;
    // A restart, not an ending: the run before just stops.
    if (this.running?.kind === 'canopy') this.running = null;
    if (!this.toLaunch(host, 'Canopy Line timed run! Clip on to start the clock')) return false;
    host.zipEvents?.splice(0);
    this.begin({ kind: 'canopy', phase: 'ready', clock: 0, grades: [] }, host);
    this.canopyAgain = 0;
    this.canopyResult = null;
    return true;
  }

  private canopyRun(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'canopy' }>, events: ZipEvent[]) {
    const c = this.map.canopy!;
    if (host.mode !== 'foot') return this.quit(host, 'Canopy Line run abandoned');
    const a = host.active;
    if (Math.hypot(a.x - c.landing.x, a.z - c.landing.z) > activityRules.canopy.away && Math.hypot(a.x - c.launch.x, a.z - c.launch.z) > activityRules.canopy.away) return this.quit(host, 'Canopy Line run abandoned');
    if (r.phase === 'riding') r.clock += dt;
    for (const e of events) {
      if (e.kind === 'clip' && r.phase === 'ready' && e.line === 0) {
        r.phase = 'riding';
        host.message('Go!', 1);
      } else if (e.kind === 'drop' || (e.kind === 'ladder' && r.phase === 'riding')) return this.quit(host, e.kind === 'drop' ? 'Let go! Canopy Line run over' : 'Climbed down · Canopy Line run over');
      else if (e.kind === 'arrive' && r.phase === 'riding' && e.line === r.grades.length) {
        r.grades.push(e.grade);
        if (r.grades.length === c.posts.length) return this.finishCanopy(host, r);
      }
    }
  }

  private finishCanopy(host: ActivityHost, r: Extract<Running, { kind: 'canopy' }>) {
    const par = this.map.canopy!.par();
    const score = canopyScore(r.grades, r.clock, par, this.map.canopy!.posts.length);
    this.running = null;
    this.canopyAgain = activityRules.canopy.again;
    const rec = this.progress.canopy;
    // The higher score is the better run; level on points, the quicker one.
    const better = !rec || score.total > rec.best || (score.total === rec.best && r.clock < rec.time);
    const compare = !rec ? '' : better ? ` · New best${score.total > rec.best ? `, ${score.total - rec.best} points better` : ', quicker'}!` : score.total === rec.best ? ' · level with your best' : ` · ${rec.best - score.total} points off your best`;
    if (better) this.progress.canopy = { best: score.total, medal: score.medal, time: Math.round(r.clock * 10) / 10 };
    this.canopyResult = { score, time: r.clock, par, grades: [...r.grades], compare, shown: 12 };
    host.message(`Canopy Line: ${score.total} points${score.medal ? ` · ${score.medal[0].toUpperCase() + score.medal.slice(1)}` : ''} · ${clockTime(r.clock)}${compare} · Delete to ride again`, 6);
    this.save();
    this.onChange?.();
  }

  // Time trials -------------------------------------------------------------------------

  /** The trial you're racing, from its countdown on; null while you aren't. */
  get racing(): Trial | null {
    return this.running?.kind === 'trial' ? this.map.trials[this.running.trial] : null;
  }

  /** Seconds left of the countdown, as it's shown; 0 with none, or with the screen still dark. */
  get countdown() {
    const r = this.running, { countdown } = activityRules.trial;
    return r?.kind === 'trial' && r.phase === 'countdown' && r.clock >= 0 ? Math.max(1, Math.ceil(countdown - r.clock)) : 0;
  }

  /** Where the ghost you're chasing is now; null while there's none. */
  get ghostPose() {
    const r = this.running;
    return r?.kind === 'trial' && r.phase === 'run' ? (this.ghosts?.ghost?.at(r.clock) ?? null) : null;
  }

  /** On the start line, waiting for Go. */
  get onGrid() {
    return this.running?.kind === 'trial' && this.running.phase === 'countdown';
  }

  /** The trial whose start gate you're driving under, which E starts; null with something else running, or in what can't race. */
  private gateOver(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless' | 'needsTow' | 'active'>): number | null {
    if (this.running || !host.car || hasTrailer(host.car) || host.plane || host.helpless || host.needsTow) return null;
    const i = this.map.trials.findIndex((t) => Math.hypot(t.start.x - host.active.x, t.start.z - host.active.z) <= t.start.radius);
    return i < 0 ? null : i;
  }

  raceOffer(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless' | 'needsTow' | 'active'>): string | null {
    const i = this.gateOver(host);
    return i === null ? null : this.map.trials[i].name;
  }

  /** E in a start gate: the screen dips to black, and you're behind the line with the road clear and 3-2-1 to come. */
  race(host: ActivityHost) {
    const i = this.gateOver(host);
    return i !== null && this.lineUp(i, host, true);
  }

  /** Puts you behind trial `i`'s start line and starts its countdown; false if you can't be. */
  private lineUp(i: number, host: ActivityHost, dim: boolean) {
    // The police leave racers be, so a race is no way out of a chase (specs/32-wanted.md#racing).
    if ((host.wantedStars ?? 0) > 0) return host.message('Not with the police after you'), false;
    const T = activityRules.trial, t = this.map.trials[i], s = t.start;
    this.clearRoad?.(t);
    const back = (host.carLength ?? 0) / 2 + T.behind;
    if (!host.placeVehicle(s.x - s.dx * back, s.z - s.dz * back, Math.atan2(-s.dx, -s.dz))) return false;
    // A restart, not an ending: no "abandoned" message.
    if (this.running?.kind === 'trial') this.running = null;
    if (dim) host.cut?.(t.name, true);
    this.ghosts?.line(t.id);
    this.begin({ kind: 'trial', trial: i, phase: 'countdown', clock: dim ? -T.dim : 0, next: 0, sinceGate: 0, times: [], split: null }, host);
    host.message(`${t.name}! Get ready…`, dim ? T.dim + 1 : 1);
    return true;
  }

  // Flight challenges ----------------------------------------------------------------------

  /** A delivered load opens the next briefing for the same 30 seconds as Retry. */
  get nextLeg() {
    const c = this.flightAgain?.next;
    return c && !this.running && !this.iced(c) ? c : null;
  }

  continueTrip(host: ActivityHost, course: Course) {
    return this.nextLeg === course && host.mode === course.vehicle && this.startChallenge(this.map.courses.indexOf(course), host);
  }

  tripBriefing(c: Course) {
    const record = this.progress.dashRecord;
    const target = c.id === 'goldenGate' ? ` Beat ${clockTime(lid.finish)}.${record ? ` On the lid · ${record.name} ${clockTime(record.time)}` : ''}` : '';
    return `${c.name} · ${c.voyage?.from} → ${c.voyage?.to} · Par ${clockTime(c.par)}. ${c.briefing}${target}`;
  }

  /** Starts course `i`: you in its aircraft at its start, the air moving as it says. */
  private startChallenge(i: number, host: ActivityHost) {
    const c = this.map.courses[i];
    if (!c || this.iced(c)) return false;
    if (c.craft === 'speedboat' && c.vehicle && host.isElsewhere?.(c.vehicle)) {
      host.message('Boat in use');
      return false;
    }
    if (!host.startFlight?.(c.vehicle ?? c.craft, c.start)) return false;
    // A restart, not an ending: the run before just stops.
    if (this.running?.kind === 'challenge') this.running = null;
    this.begin({ kind: 'challenge', course: i, run: new ChallengeRun(c), last: null }, host);
    host.air = new MovingAir(c.air, (x, z) => host.groundAt?.(x, z) ?? 0);
    const task = c.parts.sugar
      ? 'Get the sugar to Grandma. Easy on the turns!'
      : c.craft === 'speedboat'
        ? c.id === 'slalom' ? 'Eight gates, then stop by Ruth’s dock.' : `Beat ${clockTime(lid.finish)} through all seven gates!`
        : c.rings.length
          ? `Fly the ${c.rings.length} rings`
          : c.climb !== undefined
            ? `Climb to ${Math.round(c.climb * 3.28084).toLocaleString('en-US')} ft`
            : 'Go';
    host.message(`${c.name}! ${task}`, 3);
    this.warned = 1;
    return true;
  }

  private challenge(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'challenge' }>) {
    const f = host.craft;
    const c = this.map.courses[r.course];
    // The jet pack is worn on foot; the aircraft and the boat are boarded.
    const vehicle = c.vehicle ?? c.craft;
    if (!f || f.id !== vehicle || (c.craft !== 'jetpack' && host.mode !== vehicle)) return this.quit(host, `${c.name} abandoned`);
    const at = { x: f.x, y: f.y, z: f.z };
    const next = r.run.next;
    const rings = r.run.ringsFlown,
      popped = r.run.popped.size;
    r.run.step(dt, { from: r.last ?? at, to: at, onGround: f.onGround, speed: f.speed, crashed: f.crashed, sink: f.sink, velocity: f.velocity });
    r.last = at;
    if (r.run.ringsFlown > rings && !r.run.ended) {
      const gate = r.run.next;
      const skipped = c.craft === 'speedboat' ? gate - next - 1 : 0;
      const miss = skipped ? `Skipped ${skipped} gate${skipped > 1 ? 's' : ''} · ` : '';
      if (c.id === 'goldenGate' && (gate === 3 || gate === 5)) {
        const target = gate === 3 ? lid.first : lid.second;
        host.message(`${miss}Split ${gate === 3 ? 1 : 2} · ${splitGap(r.run.clock, target)}`, 3);
      } else if (c.id === 'sugarRun' && gate === 3 && !r.run.sugarWarning) host.message('Dot · Give that point some elbow room.', 3);
      else if (c.id === 'slalom' && gate === 8) host.message(`${miss}Ruth · Blue tin? Pull up right here!`, 3);
      else if (c.craft === 'speedboat') host.message(`${miss}Gate ${gate} / ${c.rings.length}`, 1.5);
      else host.message(`Ring ${r.run.ringsFlown} / ${c.rings.length}`, 1.5);
    }
    // A warning at every tenth of the sugar lost.
    if (c.parts.sugar && !r.run.ended && r.run.sugar <= this.warned - 0.1) {
      this.warned = Math.ceil(r.run.sugar * 10 - 1e-9) / 10;
      host.message(`Careful, the sugar! ${percent(r.run.sugar)} left`, 2);
    }
    if (r.run.popped.size > popped) host.message(`Pop! ${r.run.popped.size} / ${c.balloons.length} balloons`, 1.5);
    const ended = r.run.ended;
    if (!ended) return;
    this.running = null;
    this.endChallenge(r, host);
    const rec = this.progress.challenges[c.id];
    const better = !rec || ended.total > rec.best;
    const compare = !rec ? '' : better ? ` · New best, ${ended.total - rec.best} points better!` : ended.total === rec.best ? ' · level with your best' : ` · ${rec.best - ended.total} points off your best`;
    if (better) this.progress.challenges[c.id] = { best: ended.total, medal: ended.medal };
    let line = '';
    if (ended.reason === 'delivered') {
      if (c.id === 'sugarRun') {
        line = `Dot · ${grandmaSays(ended.sugar ?? 0)}`;
        if (ended.sugar) line += ' Take the blue tin to Ruth at Ayala Cove. Mind the lid. That’s our logbook.';
      } else line = 'Ruth · She told you I called the turns? I drove the last mile. Go on, turn the lid over. Think you can beat us?';
      if (this.flightAgain && (c.id === 'slalom' || ended.sugar))
        this.flightAgain.next = this.map.courses.find(other => other.craft === 'speedboat' && other.level === c.level + 1);
    } else if (c.id === 'goldenGate' && ended.reason === 'finished') {
      const dash = dashResult(ended.time, r.run.ringsFlown);
      line = dash.line;
      if (dash.record && dash.record < (this.progress.dashRecord?.time ?? lid.finish))
        this.progress.dashRecord = { name: this.playerName(), time: dash.record };
      else if (dash.record) line = `${splitGap(ended.time, lid.finish)} · Ruth · You beat us again!`;
    }
    this.result = { course: c, ended, compare, shown: 12, line, gates: r.run.ringsFlown };
    const boat = c.craft === 'speedboat';
    const why = { landed: 'Landed', crashed: boat ? 'Capsized!' : 'Crashed!', climbed: 'Climbed!', time: 'Out of time', finished: 'Finished!', delivered: 'Delivered!' }[ended.reason];
    if (boat) host.message(`${why} ${c.name} · ${clockTime(ended.time)}`, 3);
    else host.message(`${why} ${c.name}: ${ended.total} points${ended.medal ? ` · ${ended.medal[0].toUpperCase() + ended.medal.slice(1)}` : ''}${compare} · Delete to fly again`, 6);
    this.save();
  }

  /** The sugar left at the last warning. */
  private warned = 1;

  /** A challenge stops: the air is still again, and Delete flies it again for a while. */
  private endChallenge(r: Extract<Running, { kind: 'challenge' }>, host: ActivityHost) {
    host.air = null;
    this.flightAgain = { course: r.course, left: challengeRules.again };
  }

  /** The challenge Delete would fly again, and for how much longer once it's over. */
  private flightAgain: { course: number; left: number; next?: Course } | null = null;
  /** The last challenge's results, for the HUD's card, and how long it shows, s. */
  result: { course: Course; ended: Ended; compare: string; shown: number; line: string; gates: number } | null = null;

  /** The trial Delete would race again: the one running, or the last one for a while after it ends. Not in a wreck, which Delete tows home. */
  private retryable(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless' | 'needsTow' | 'mode'>): number | null {
    if (!host.car || hasTrailer(host.car) || host.plane || host.helpless || host.needsTow) return null;
    const r = this.running;
    if (r) return r.kind === 'trial' ? r.trial : null;
    return this.again?.trial ?? null;
  }

  /** The challenge Delete would fly again: the one running, or the last one for a while after it ends. */
  private retryableFlight(host: Pick<ActivityHost, 'helpless'>): number | null {
    if (host.helpless) return null;
    const r = this.running;
    if (r) return r.kind === 'challenge' ? r.course : null;
    return this.flightAgain?.course ?? null;
  }

  /** Whether Delete would race a time trial, fly a challenge or ride the Canopy Line again now (specs/24-activities.md#time-trials). */
  canRetry(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless' | 'needsTow' | 'mode'>) {
    return this.retryable(host) !== null || this.retryableFlight(host) !== null || this.retryableDanger(host) !== null || this.retryableBurnover(host) !== null || this.retryableFireRun(host) !== null || this.canopyRetryable(host);
  }

  /** Delete: back to the start gate, stopped and facing the route, and into the countdown; or a challenge from its start; or the Canopy Line from its launch deck. */
  retry(host: ActivityHost) {
    if (this.canopyRetryable(host)) return this.startCanopy(host);
    const flight = this.retryableFlight(host);
    if (flight !== null) return this.startChallenge(flight, host);
    const danger = this.retryableDanger(host);
    if (danger) return this.startDangerClose(host, danger);
    const burnover = this.retryableBurnover(host);
    if (burnover) return this.startBurnover(host, burnover);
    const run = this.retryableFireRun(host);
    if (run) return this.startFireRun(run.job, host, run);
    const i = this.retryable(host);
    if (i === null) return false;
    // Once a run's over the road has opened again: clearing it wants the dark.
    return this.lineUp(i, host, !this.running);
  }

  private trial(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'trial' }>) {
    const t = this.map.trials[r.trial];
    if (!host.car || hasTrailer(host.car) || host.plane) return this.quit(host, 'Time trial abandoned');
    r.clock += dt;
    if (r.phase === 'countdown') {
      if (r.clock >= activityRules.trial.countdown) {
        r.phase = 'run';
        r.clock = 0;
        this.ghosts?.go();
        host.message('Go!', 1.2);
      }
      return;
    }
    this.ghosts?.step(r.clock);
    r.sinceGate += dt;
    if (r.sinceGate > activityRules.trial.timeout) return this.quit(host, 'Time trial abandoned: too long without a checkpoint');
    const g = t.gates[r.next];
    if (Math.hypot(g.x - host.active.x, g.z - host.active.z) > g.radius) return;
    const record = this.progress.trials[t.id];
    const ghost = this.ghosts?.ghost, best = (ghost ?? record)?.splits?.[r.next];
    // The ghost's vehicle, when your record is another run.
    const whose = ghost && record && ghost.time > record.best + 0.005 ? ` in the ${ghost.name}` : '';
    r.times.push(r.clock);
    r.split = best === undefined ? null : r.clock - best;
    r.next++;
    r.sinceGate = 0;
    if (r.next < t.gates.length) {
      host.message(`Checkpoint ${r.next} / ${t.gates.length} · ${clockTime(r.clock)}${r.split === null ? '' : ` · ${splitText(r.split, false, whose)}`}`, 2.5);
      return;
    }
    // Finished.
    const time = r.clock;
    const medal: Medal | null = time <= t.gold ? 'gold' : time <= t.silver ? 'silver' : time <= t.bronze ? 'bronze' : null;
    const better = !record || time < record.best;
    const rank = (m: Medal | null) => (m ? ['bronze', 'silver', 'gold'].indexOf(m) : -1);
    const kept = rank(medal) > rank(record?.medal ?? null) ? medal : (record?.medal ?? null);
    this.progress.trials[t.id] = better ? { best: time, medal: kept, splits: r.times } : { ...record, medal: kept };
    const mine = this.ghosts?.finish(time, r.times) && !better ? ` Your best in the ${this.ghosts.driving}!` : '';
    this.running = null;
    this.again = { trial: r.trial, left: activityRules.trial.again };
    const won = medal ? `${medal[0].toUpperCase()}${medal.slice(1)} medal!` : 'No medal this time.';
    const versus = !record ? '' : better ? ` New record, ${(record.best - time).toFixed(1)} s faster!` : ` ${(time - record.best).toFixed(1)} s off your best.`;
    host.message(`${t.name}: ${clockTime(time)} · ${won}${versus}${mine} · Delete to race again`, 5);
    this.save();
  }

  // Ranger Ash's salmon count -------------------------------------------------------------

  private startSalmon(host: ActivityHost) {
    const S = activityRules.salmon;
    // The salmon won't swim past the Last Clutch while it glows: only the redds below it.
    const below = this.clutch() === 'out' && this.map.clutchAlong !== undefined ? this.map.clutchAlong : Infinity;
    const spots = (this.map.redds ?? []).filter((r) => r.along < below);
    if (spots.length < S.redds) return;
    const seed = (this.progress.salmon?.counts ?? 0) * 101 + this.salmonTries++ * 37 + 11;
    // Shuffled the same way for the same count, then the first five far enough apart, in order upstream.
    const order = spots.map((s, i) => ({ s, k: hashed(seed + i * 7.31) })).sort((a, b) => a.k - b.k);
    const picked: typeof spots = [];
    const pick = (from: typeof spots) => {
      picked.length = 0;
      for (const s of from) {
        if (picked.length === S.redds) break;
        if (picked.every((q) => Math.hypot(q.x - s.x, q.z - s.z) >= S.apart)) picked.push(s);
      }
    };
    pick(order.map((o) => o.s));
    // In a short stretch a shuffled pick may not fit five: then evenly up from the bottom.
    if (picked.length < S.redds) pick(spots);
    if (picked.length < S.redds) return;
    picked.sort((a, b) => a.along - b.along);
    const redds: Redd[] = picked.map((p, i) => {
      const angle = hashed(seed + 300 + i) * Math.PI * 2;
      const off = S.offset * (0.4 + 0.6 * hashed(seed + 400 + i));
      return { x: p.x, y: p.y, z: p.z, along: p.along, yaw: p.yaw, fish: 2 + (hashed(seed + 500 + i) < 0.5 ? 1 : 0), state: 'hidden', splash: S.splash * (0.3 + 0.7 * hashed(seed + 600 + i)), circle: { x: p.x + Math.cos(angle) * off, z: p.z + Math.sin(angle) * off } };
    });
    let walk = 0,
      from: { x: number; z: number } = this.map.ash;
    for (const d of redds) {
      walk += this.walking(from, d);
      from = d;
    }
    const limit = Math.ceil((walk / S.speed + S.extra) / 5) * 5;
    this.begin({ kind: 'salmon', redds, left: limit, limit }, host);
    host.message(`Salmon count! Find ${S.redds} redds up Redwood Creek in ${clockTime(limit).replace(/\.0$/, '')}`, 3.5);
  }

  /** Whether you're on foot in the creek, wading. */
  private wading(host: ActivityHost) {
    const a = host.active;
    return host.mode === 'foot' && (this.map.creekDistance?.(a.x, a.z) ?? Infinity) <= activityRules.salmon.wade;
  }

  private salmonCount(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'salmon' }>) {
    const S = activityRules.salmon;
    const a = host.active;
    r.left -= dt;
    for (const d of r.redds) {
      if (d.state !== 'hidden') continue;
      // A splash now and then shows where they are.
      d.splash -= dt;
      if (d.splash <= 0) {
        d.splash = S.splash;
        if (Math.hypot(d.x - a.x, d.z - a.z) <= S.heard) this.splashes.push({ x: d.x, y: d.y, z: d.z });
      }
      // Wading in close scares them off.
      if (this.wading(host) && Math.hypot(d.x - a.x, d.z - a.z) <= S.scare) {
        d.state = 'scared';
        host.message('You scared them off! Count from the bank next time.', 3.5);
        this.onChange?.();
      }
    }
    if (this.splashes.length > 32) this.splashes.splice(0, this.splashes.length - 32);
    if (r.redds.every((d) => d.state !== 'hidden')) return this.endSalmon(host, r);
    if (r.left <= 0) {
      this.running = null;
      const counted = r.redds.filter((d) => d.state === 'counted').length;
      host.message(`Out of time! Count unfinished: ${counted} of ${r.redds.length} counted.`, 4);
      this.save();
    }
  }

  private endSalmon(host: ActivityHost, r: Extract<Running, { kind: 'salmon' }>) {
    this.running = null;
    const counted = r.redds.filter((d) => d.state === 'counted').length;
    const totals = (this.progress.salmon ??= { counts: 0, fish: 0, stars: 0 });
    if (counted < r.redds.length) {
      host.message(`Count unfinished: ${counted} of ${r.redds.length} counted. Ash says thanks anyway!`, 4);
      this.save();
      return;
    }
    const stars = this.starsFor(r.left, r.limit);
    totals.counts++;
    totals.stars = Math.max(totals.stars, stars);
    const fish = r.redds.reduce((sum, d) => sum + d.fish, 0);
    host.message(`Count done: ${fish} coho on ${r.redds.length} redds! ${'★'.repeat(stars)}`, 4);
    this.save();
  }

  /**
   * P during the salmon count: counts the redd you're facing from the bank, if one's within reach
   * ('counted'), or says why not ('tried'); null when no count is running, for the usual photo.
   */
  countRedd(host: ActivityHost, camera: { x: number; y: number; z: number; dx: number; dz: number }): 'counted' | 'tried' | null {
    const r = this.running;
    if (r?.kind !== 'salmon') return null;
    const S = activityRules.salmon;
    const a = host.active;
    const near = r.redds.filter((d) => d.state === 'hidden').map((d) => ({ d, far: Math.hypot(d.x - a.x, d.z - a.z) })).filter((n) => n.far <= S.reach).sort((p, q) => p.far - q.far);
    if (!near.length) {
      host.message('No redd in view here. Listen for the splashes!', 2.5);
      return 'tried';
    }
    if (this.wading(host)) {
      host.message('Out of the water first: count from the bank!', 2.5);
      return 'tried';
    }
    const ahead = Math.hypot(camera.dx, camera.dz) || 1;
    const facing = near.find(({ d }) => {
      const tx = d.x - camera.x,
        tz = d.z - camera.z;
      return (tx * camera.dx + tz * camera.dz) / ((Math.hypot(tx, tz) || 1) * ahead) >= Math.cos(S.aim);
    });
    if (!facing) {
      const d = near[0].d;
      host.message(`Turn toward the redd (to the ${direction(d.x - a.x, d.z - a.z)}) for the photo`, 2.5);
      return 'tried';
    }
    const d = facing.d;
    // A clear view: the ground nowhere between up in the way.
    if (host.groundAt) {
      const ground = (x: number, z: number) => host.groundAt!(x, z);
      const steps = Math.ceil(facing.far / 1.5);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        const y = camera.y + (d.y + 0.2 - camera.y) * t;
        if (ground(camera.x + (d.x - camera.x) * t, camera.z + (d.z - camera.z) * t) > y + 0.3) {
          host.message("The bank's in the way: find a clearer view", 2.5);
          return 'tried';
        }
      }
    }
    d.state = 'counted';
    const totals = (this.progress.salmon ??= { counts: 0, fish: 0, stars: 0 });
    totals.fish += d.fish;
    const n = r.redds.filter((q) => q.state === 'counted').length;
    host.message(`Redd ${n} of ${r.redds.length}: a female and ${d.fish === 3 ? 'two males' : 'one male'}.`, 3);
    this.save();
    if (r.redds.every((q) => q.state !== 'hidden')) this.endSalmon(host, r);
    return 'counted';
  }

  // Ranger Ash's lost hiker ---------------------------------------------------------------

  private startHiker(host: ActivityHost) {
    const H = activityRules.lostHiker;
    const spots = this.map.lostSpots ?? [];
    if (!spots.length) return;
    const found = this.progress.hikers?.found ?? 0;
    const spot = spots[(found * 37 + 11) % spots.length];
    const angle = hashed(found + 700) * Math.PI * 2;
    const off = H.offset * (0.4 + 0.6 * hashed(found + 800));
    this.hiker = { x: spot.x, z: spot.z, yaw: angle, speed: 0, riding: false, found: false };
    const limit = Math.ceil(((this.walking(this.map.ash, spot) * 2) / H.speed + H.extra) / 5) * 5;
    this.begin({ kind: 'hiker', found: false, circle: { x: spot.x + Math.cos(angle) * off, z: spot.z + Math.sin(angle) * off }, call: H.call, left: limit, limit }, host);
    this.duskWanted = true;
    host.message('Find the lost hiker! Listen for them calling.', 3);
  }

  /** Whether the lost hiker's search just started, so the game should bring on dusk; true once. */
  takeDusk() {
    const want = this.duskWanted;
    this.duskWanted = false;
    return want;
  }

  /** What E would do for the lost hiker: help them up, on foot within reach; null otherwise. */
  hikerAction(host: ActivityHost): string | null {
    const h = this.hiker;
    if (this.running?.kind !== 'hiker' || !h || h.found || host.mode !== 'foot') return null;
    return Math.hypot(h.x - host.active.x, h.z - host.active.z) <= activityRules.lostHiker.find ? 'Help the hiker' : null;
  }

  /** E at the lost hiker: they lean on you and come along. */
  helpHiker(host: ActivityHost) {
    const r = this.running;
    if (r?.kind !== 'hiker' || !this.hiker) return;
    this.hiker.found = r.found = true;
    host.message('“Oh, thank goodness! Can you help me back?”', 3);
    this.onChange?.();
  }

  private lostHiker(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'hiker' }>) {
    const H = activityRules.lostHiker;
    const h = this.hiker;
    if (!h) return;
    const a = host.active;
    r.left -= dt;
    if (r.left <= 0) {
      this.running = null;
      this.hiker = null;
      host.message('Ash on the radio: “A rescue team found them. Thanks for looking!”', 4);
      return;
    }
    const d = Math.hypot(h.x - a.x, h.z - a.z);
    if (!r.found) {
      h.speed = 0;
      r.call -= dt;
      if (r.call <= 0) {
        r.call = H.call;
        const where = d < 15 ? 'right here!' : `${d < 120 ? 'close by' : 'far off'} to the ${direction(h.x - a.x, h.z - a.z)}`;
        host.message(`“Hello? Over here!” A voice ${where}`, 2.5);
        this.hikerCalls.push({ x: h.x, z: h.z });
        if (this.hikerCalls.length > 8) this.hikerCalls.shift();
      }
      return;
    }
    // With you: aboard a car with a seat, or hobbling after you on foot.
    const seat = !!host.car && !host.plane && (host.seats ?? 1) >= 1;
    if (h.riding && host.mode === 'foot') {
      // Out of the car beside you.
      h.riding = false;
      h.x = a.x + Math.cos(a.yaw) * H.behind;
      h.z = a.z - Math.sin(a.yaw) * H.behind;
    }
    if (host.mode !== 'foot' && !h.riding) {
      if (seat && d <= 8) {
        h.riding = true;
        host.message('The hiker climbs in. Back to Ash!', 2.5);
      } else if (!seat && d <= 8 && host.time - this.askedSeat > 5) {
        this.askedSeat = host.time;
        host.message("There's no room for me in there!", 3);
      }
    }
    if (h.riding) {
      h.x = a.x;
      h.z = a.z;
      h.speed = 0;
    } else if (host.mode === 'foot' && d > H.behind) {
      const step = Math.min(d - H.behind, H.follow * dt);
      h.x += ((a.x - h.x) / d) * step;
      h.z += ((a.z - h.z) / d) * step;
      h.yaw = Math.atan2(-(a.x - h.x), -(a.z - h.z));
      h.speed = step / dt;
    } else h.speed = 0;
    const ash = this.map.ash;
    if (Math.hypot(ash.x - h.x, ash.z - h.z) <= H.home) {
      const stars = this.starsFor(r.left, r.limit);
      const totals = (this.progress.hikers ??= { found: 0, stars: 0 });
      totals.found++;
      totals.stars = Math.max(totals.stars, stars);
      this.running = null;
      this.hiker = null;
      host.message(`The hiker is safe! Ash says thank you. ${'★'.repeat(stars)}`, 4);
      this.save();
    }
  }

  // Biscuit ---------------------------------------------------------------------------

  private startDog(host: ActivityHost) {
    const spots = this.map.dogSpots;
    if (!spots.length) return;
    const spot = spots[(this.progress.rescues * 7 + 3) % spots.length];
    const angle = hashed(this.progress.rescues) * Math.PI * 2;
    const off = activityRules.dog.offset * (0.4 + 0.6 * hashed(this.progress.rescues + 100));
    this.dog = { x: spot.x, z: spot.z, yaw: angle, speed: 0, riding: false };
    this.begin({ kind: 'dog', found: false, circle: { x: spot.x + Math.cos(angle) * off, z: spot.z + Math.sin(angle) * off }, bark: activityRules.dog.bark }, host);
    host.message('New: find Biscuit!', 3);
  }

  private biscuit(dt: number, host: ActivityHost) {
    const dog = this.dog!;
    const r = this.running;
    const R = activityRules.dog;
    const a = host.active;
    if (r?.kind !== 'dog') {
      // Quit the search: he stays where he is until you come back for him.
      return;
    }
    const d = Math.hypot(dog.x - a.x, dog.z - a.z);
    if (!r.found) {
      dog.speed = 0;
      r.bark -= dt;
      if (r.bark <= 0) {
        r.bark = R.bark;
        const where = d < 15 ? 'right here!' : `${d < 120 ? 'close by' : 'far off'} to the ${direction(dog.x - a.x, dog.z - a.z)}`;
        host.message(`Woof! You hear Biscuit barking ${where}`, 2.5);
        this.barks.push({ x: dog.x, z: dog.z });
      }
      if (host.mode === 'foot' && d <= R.find) {
        r.found = true;
        host.message('You found Biscuit! Bring him back to Maya.', 3);
        this.onChange?.();
      }
      return;
    }
    // Following: riding along in a vehicle, trotting behind you on foot.
    dog.riding = host.mode !== 'foot';
    if (dog.riding) {
      dog.x = a.x;
      dog.z = a.z;
      dog.speed = 0;
    } else if (d > R.behind) {
      const step = Math.min(d - R.behind, R.follow * dt);
      dog.x += ((a.x - dog.x) / d) * step;
      dog.z += ((a.z - dog.z) / d) * step;
      dog.yaw = Math.atan2(-(a.x - dog.x), -(a.z - dog.z));
      dog.speed = step / dt;
    } else dog.speed = 0;
    if (Math.hypot(this.map.maya.x - a.x, this.map.maya.z - a.z) <= R.home) {
      this.progress.rescues++;
      this.dog = null;
      this.running = null;
      host.message(`Biscuit is home! Maya says thank you! (${this.progress.rescues} rescued)`, 4);
      this.save();
    }
  }

  // Pizza -----------------------------------------------------------------------------

  private order(host: ActivityHost, orders: number) {
    const P = activityRules.pizza;
    const a = host.active;
    const near = this.map.houses.filter((h) => {
      const d = Math.hypot(h.x - a.x, h.z - a.z);
      return d >= P.near && d <= P.far;
    });
    if (!near.length) return null;
    const target = near[Math.floor(hashed(this.progress.pizzas.delivered * 31 + orders * 7) * near.length)];
    const meters = this.route(a, target) ?? Math.hypot(target.x - a.x, target.z - a.z) * 1.4;
    const limit = Math.ceil((meters / P.speed + P.extra) / 5) * 5;
    return { target, limit };
  }

  private startPizza(host: ActivityHost) {
    const o = this.order(host, 0);
    if (!o) return;
    this.begin({ kind: 'pizza', target: o.target, left: o.limit, limit: o.limit, done: 0, stars: 0, orders: 1, guest: null }, host);
    host.message(`Pizza order! Deliver it in ${clockTime(o.limit).replace(/\.0$/, '')}`, 3);
  }

  private pizza(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'pizza' }>) {
    const P = activityRules.pizza;
    r.left -= dt;
    if (r.left <= 0) {
      this.running = null;
      host.message(`Oh no, the pizza got cold! Shift over: ${r.done} delivered.`, 4);
      this.endShift(r);
      return;
    }
    const wrong = r.guest?.step(dt, host, r.target);
    if (wrong) host.message(wrong === 'woke' ? 'WAAAH! The baby’s awake.' : 'The tower’s tipping! Easy!', 3);
    if (host.plane) return;
    const a = host.active;
    if (Math.hypot(r.target.x - a.x, r.target.z - a.z) > P.reach || Math.abs(a.speed) > P.stopSpeed) return;
    if (r.guest && !r.guest.passes(host.mode === 'foot')) return;
    const stars = r.left >= r.limit / 2 ? 3 : r.left >= r.limit / 4 ? 2 : 1;
    r.done++;
    this.progress.pizzas.delivered++;
    const paid = this.pay('pizza', stars, r);
    const cheer = r.guest ? quoted(r.guest.who.name, r.guest.ride.bye) : `Delivered! ${stars === 3 ? 'Piping hot!' : stars === 2 ? 'Still warm.' : 'A bit lukewarm…'}`;
    if (r.guest) this.seeOff(host, r.target, r.guest.who);
    if (r.done >= P.shift) {
      this.running = null;
      host.message(`${cheer} ${paid}. Shift complete: ${r.stars} stars!`, r.guest ? 6 : 4);
      this.endShift(r);
      return;
    }
    const next = this.order(host, r.orders);
    if (!next) {
      this.running = null;
      host.message(`${cheer} ${paid}. No more orders today.`, r.guest ? 6 : 4);
      this.endShift(r);
      return;
    }
    const was = r.guest;
    const guest = this.guestFor('pizza', r.orders);
    const limit = guest?.limit(next.limit) ?? next.limit;
    Object.assign(r, { target: next.target, left: limit, limit, orders: r.orders + 1, guest });
    host.message(`${cheer} ${paid}. Next order: ${r.done + 1} / ${P.shift}`, was ? 5.5 : 3.5);
    if (guest) this.say(quoted(guest.who.name, guest.ride.hello), was ? 5.5 : 3.5, 6);
    this.save();
  }

  private endShift(r: Extract<Running, { kind: 'pizza' }>) {
    this.progress.pizzas.bestShift = Math.max(this.progress.pizzas.bestShift, r.done);
    this.save();
  }

  // Taxi and ambulance -----------------------------------------------------------------

  /** The time limit for a leg of `meters` by road. */
  private limit(meters: number, job: FareJob) {
    const R = activityRules[job];
    return Math.ceil((meters / R.speed + R.extra) / 5) * 5;
  }

  /** On foot along the woods' winding trails, m: the roads' route would send you the long way round. */
  private walking(a: { x: number; z: number }, b: { x: number; z: number }) {
    return Math.hypot(a.x - b.x, a.z - b.z) * 1.4;
  }

  private meters(a: { x: number; z: number }, b: { x: number; z: number }) {
    return this.route(a, b) ?? Math.hypot(a.x - b.x, a.z - b.z) * 1.4;
  }

  /** The next fare or call from where you are: where to pick them up, and where they're going. */
  private nextFare(job: FareJob, host: ActivityHost, orders: number) {
    const a = host.active;
    const pick = (list: { x: number; z: number }[], from: { x: number; z: number }, near: number, far: number, seed: number) => {
      const ok = list.filter((q) => {
        const d = Math.hypot(q.x - from.x, q.z - from.z);
        return d >= near && d <= far;
      });
      return ok.length ? ok[Math.floor(hashed(seed) * ok.length)] : null;
    };
    const p = this.progress[job];
    if (job === 'taxi') {
      const T = activityRules.taxi;
      const at = pick(this.map.houses, a, T.near, T.far, p.runs * 31 + orders * 7);
      if (!at) return null;
      const to = pick(this.map.places, at, T.trip[0], T.trip[1], p.runs * 17 + orders * 13 + 5) as { x: number; z: number; name: string } | null;
      if (!to) return null;
      return { pick: { x: at.x, z: at.z }, drop: to, limit: this.limit(this.meters(a, at), 'taxi') + T.patience };
    }
    const A = activityRules.ambulance;
    const d = this.map.dana;
    const hiker = pick(this.map.hikers, d, A.near, A.far, p.runs * 29 + orders * 11 + 3) as (typeof this.map.hikers)[number] | null;
    if (!hiker) return null;
    return { pick: { x: hiker.x, z: hiker.z }, drop: { x: d.x, z: d.z, name: 'Dana' }, limit: this.limit(this.meters(a, hiker.curb), 'ambulance') };
  }

  private startFares(job: FareJob, host: ActivityHost) {
    const f = this.nextFare(job, host, 0);
    if (!f) return;
    this.begin({ kind: 'fare', job, phase: 'pickup', pick: f.pick, drop: f.drop, then: null, guest: null, passer: this.progress[job].runs, gap: 0, left: f.limit, limit: f.limit, done: 0, stars: 0, orders: 1 }, host);
    host.message(job === 'taxi' ? 'A fare is waiting at the curb!' : 'A hiker needs help! Find them on the map.', 3);
  }

  private fare(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'fare' }>) {
    const R = activityRules[r.job];
    const g = r.guest;
    const following = g?.ask === 'follow' && r.phase === 'ride';
    // No clock on a car that waits for you.
    if (!following) r.left -= dt;
    if (r.left <= 0) {
      this.running = null;
      this.lines = this.lines.filter((l) => l.keep);
      host.message(
        r.job === 'taxi'
          ? `Too slow! ${g?.who.name ?? 'Your fare'} got out and walked. Shift over: ${r.done} fare${r.done === 1 ? '' : 's'}.`
          : `Too late: the hiker was picked up by a helicopter instead. Shift over: ${r.done} rescued.`,
        4,
      );
      this.endFares(r);
      return;
    }
    if (host.plane) return;
    const a = host.active;
    const slow = Math.abs(a.speed) <= R.stopSpeed;
    if (r.phase === 'pickup') {
      if (Math.hypot(r.pick.x - a.x, r.pick.z - a.z) > R.pick || !slow) return;
      const seats = host.car ? (host.seats ?? 1) : 0;
      if (seats < 1) {
        if (host.time - this.askedSeat > 5) {
          this.askedSeat = host.time;
          host.message(r.job === 'taxi' ? "You'll need a car with room for me!" : 'They need a car with a seat to lie back in!', 3);
        }
        return;
      }
      // Aboard: now to the drop-off, against a new clock.
      if (g) return this.boarded(r, g, host);
      const limit = this.limit(this.meters(r.pick, r.drop), r.job);
      Object.assign(r, { phase: 'ride', left: limit, limit });
      host.message(r.job === 'taxi' ? `“To ${r.drop.name}, please.”` : 'The hiker is aboard. Get them to Dana!', 3);
      if (r.job === 'taxi') this.say(`“${smallTalk[r.passer % smallTalk.length]}”`, regularRules.chat, 4);
      this.onChange?.();
      return;
    }
    const wrong = g?.step(dt, host, r.drop);
    if (wrong === 'spilled') host.message(`${g!.who.name}: “Oh! The ${g!.who.cargo}!”`, 3);
    let lost = false;
    if (following) {
      const t = this.tail!.step(dt, host);
      const at = this.tail!.at();
      Object.assign(r.drop, at);
      r.gap = t.gap;
      g.parked = t.parked;
      g.share = t.share;
      lost = t.lost;
      if (!lost && !(t.parked && slow && t.gap <= tailRules.stop)) return;
    } else if (Math.hypot(r.drop.x - a.x, r.drop.z - a.z) > R.drop || !slow) return;
    if (r.then) {
      // The stop on the way: back in a moment, with the time for the rest of it.
      const more = this.limit(this.meters(r.drop, r.then), r.job);
      Object.assign(r, { drop: r.then, then: null, left: r.left + more, limit: r.limit + more });
      host.message(quoted(g!.who.name, g!.ride.way ?? ''), 4.5);
      this.onChange?.();
      return;
    }
    let stars = r.left >= r.limit / 2 ? 3 : r.left >= r.limit / 4 ? 2 : 1;
    if (following) {
      stars = lost ? 1 : g.share >= tailRules.good ? 3 : g.share >= tailRules.fair ? 2 : 1;
      this.tail!.stop(host);
      // Lost it: their story keeps for next time.
      if (lost) g.settle();
    }
    r.done++;
    const totals = this.progress[r.job];
    totals.runs++;
    let paid = `${stars} star${stars === 1 ? '' : 's'}`;
    if (r.job === 'taxi') {
      paid = this.pay('taxi', stars, r);
      this.seeOff(host, r.drop, g?.who ?? null, r.passer);
    } else {
      r.stars += stars;
      totals.stars += stars;
    }
    const thanks = lost
      ? quoted(g!.who.name, "We've lost them! Never mind. There's always another car.")
      : g ? quoted(g.who.name, g.ride.bye)
      : r.job === 'taxi' ? (stars === 3 ? 'Great ride!' : stars === 2 ? 'Thanks!' : 'Finally…') : stars === 3 ? 'Just in time!' : stars === 2 ? 'Well done.' : 'Phew, made it.';
    if (r.done >= R.shift) {
      this.running = null;
      host.message(`${thanks} ${paid}. Shift complete: ${r.stars} stars!`, g ? 6 : 4);
      this.endFares(r);
      return;
    }
    const next = this.nextFare(r.job, host, r.orders);
    if (!next) {
      this.running = null;
      host.message(`${thanks} ${paid}. That's all for today.`, g ? 6 : 4);
      this.endFares(r);
      return;
    }
    const guest = r.job === 'taxi' ? this.guestFor('taxi', r.orders) : null;
    Object.assign(r, { phase: 'pickup', pick: next.pick, drop: next.drop, then: null, guest, passer: totals.runs, left: next.limit, limit: next.limit, orders: r.orders + 1 });
    host.message(`${thanks} ${paid}. ${r.job === 'taxi' ? `Next fare${guest ? `, ${guest.who.name}` : ''}` : 'Next call'}: ${r.done + 1} / ${R.shift}`, g ? 5.5 : 3.5);
    this.save();
  }

  /** A regular's in: what they ask for, and where to. */
  private boarded(r: Extract<Running, { kind: 'fare' }>, g: Guest, host: ActivityHost) {
    const name = g.who.name;
    if (g.ask === 'follow') {
      if (this.tail?.start(host)) {
        Object.assign(r, { phase: 'ride', drop: { ...this.tail.at(), name: 'that car' }, gap: 0 });
        host.message(quoted(name, g.ride.hello), 6);
        this.say(quoted(name, g.ride.way ?? ''), regularRules.chat, 4.5);
        this.onChange?.();
        return;
      }
      g.settle();
    }
    let stop: { x: number; z: number; name: string } | null = null;
    if (g.ask === 'via') {
      // The least out of the way, and neither where they got in nor where they're going.
      const way = (q: { x: number; z: number }) => Math.hypot(q.x - r.pick.x, q.z - r.pick.z) + Math.hypot(q.x - r.drop.x, q.z - r.drop.z);
      const apart = (q: { x: number; z: number }) => Math.hypot(q.x - r.pick.x, q.z - r.pick.z) > 150 && Math.hypot(q.x - r.drop.x, q.z - r.drop.z) > 150;
      for (const q of this.map.places) if (apart(q) && (!stop || way(q) < way(stop))) stop = q;
      if (!stop) g.settle();
    }
    const to = stop ?? r.drop;
    const limit = g.limit(this.limit(this.meters(r.pick, to), 'taxi'));
    const hello = g.ask ? spoken(g.ride.hello, r.drop.name, stop?.name) : `No car worth following today. Just ${r.drop.name}, please.`;
    Object.assign(r, { phase: 'ride', left: limit, limit, then: stop ? r.drop : null, drop: to });
    host.message(quoted(name, hello), 6);
    if (g.ask && !stop) this.say(quoted(name, g.ride.way ?? ''), regularRules.chat, 4.5);
    this.onChange?.();
  }

  /** Whoever's next of a job's regulars. */
  private nextRegular(job: RegularJob) {
    return regularAt(job, this.progress.regulars?.[job] ?? 0).who;
  }

  /** The regular whose run it is, the shift's `turn`th from 0, or null. */
  private guestFor(job: RegularJob, turn: number) {
    return regularRules.turns.includes(turn) ? new Guest(job, this.progress.regulars?.[job] ?? 0) : null;
  }

  /** Stars for a run, with a regular's tip; the words for them. Whatever they earn is told after. */
  private pay(job: RegularJob, stars: number, r: { stars: number; left: number; limit: number; guest: Guest | null }) {
    // Whatever they'd still have said on the way.
    this.lines = this.lines.filter((l) => l.keep);
    const tip = r.guest?.tip(r.left / r.limit) ?? 0;
    const had = jobStars(this.progress, job);
    r.stars += stars + tip;
    (job === 'taxi' ? this.progress.taxi : this.progress.pizzas).stars += stars + tip;
    // After the story's last part they still take turns.
    if (r.guest && (r.guest.story || r.guest.ask)) (this.progress.regulars ??= { taxi: 0, pizza: 0 })[job]++;
    for (const w of jobRewards) if (w.job === job && had < w.stars && had + stars + tip >= w.stars) this.say(w.news, 6, 5, true);
    return `${stars} star${stars === 1 ? '' : 's'}${tip ? ` + ${tip} tip` : ''}`;
  }

  /** Whether stars have earned `id` (specs/42-jobs.md#what-stars-earn). */
  earned(id: RewardId) {
    return isEarned(this.progress, id);
  }

  /** Things still to be said, one after another: what, after how long, and for how long. News is kept when the job ends. */
  private lines: { text: string; after: number; hold: number; keep: boolean }[] = [];

  private say(text: string, after: number, hold: number, keep = false) {
    // News waits for what somebody has to say.
    if (text) this.lines[keep ? 'push' : 'unshift']({ text, after, hold, keep });
  }

  private sayNext(dt: number, host: ActivityHost) {
    const next = this.lines[0];
    if (!next || (next.after -= dt) > 0) return;
    this.lines.shift();
    host.message(next.text, next.hold);
    if (this.lines[0]) this.lines[0].after = Math.max(this.lines[0].after, next.hold);
  }

  /** Somebody waving where they got out, or at their door with a pizza: a regular, or a passer-by's look. */
  seenOff: { x: number; z: number; who: Regular | null; passer: number; left: number } | null = null;

  private seeOff(host: ActivityHost, at: { x: number; z: number }, who: Regular | null, passer = 0) {
    // On the car's right, clear of it; at the curb if you came on foot.
    const a = host.active;
    const out = host.mode === 'foot' ? at : { x: a.x + Math.cos(a.yaw) * 2.4, z: a.z - Math.sin(a.yaw) * 2.4 };
    this.seenOff = { x: out.x, z: out.z, who, passer, left: regularRules.wave };
  }

  /** Who's waiting for you: a fare to pick up, or a regular at the curb for a pizza. */
  get waiting(): { x: number; z: number; who: Regular | null; passer: number } | null {
    const r = this.running;
    if (r?.kind === 'fare' && r.job === 'taxi' && r.phase === 'pickup') return { ...r.pick, who: r.guest?.who ?? null, passer: r.passer };
    return r?.kind === 'pizza' && r.guest ? { ...r.target, who: r.guest.who, passer: 0 } : null;
  }

  private askedSeat = -Infinity;

  /** Who of the jobs' people ride with you now (specs/08-player-and-carjacking.md#whos-aboard). */
  passengers(host: ActivityHost) {
    const r = this.running;
    const out: { name: string; color: string }[] = [];
    if (host.mode === 'foot') return out;
    if (r?.kind === 'fare' && r.phase === 'ride' && host.car) out.push({ name: r.guest?.who.name ?? (r.job === 'taxi' ? 'Taxi fare' : 'Hurt hiker'), color: r.guest?.who.color ?? '#ffd166' });
    if (r?.kind === 'tour' && r.phase !== 'board' && host.plane) out.push({ name: 'Tourists', color: '#ffd166' });
    if (r?.kind === 'dog' && r.found && this.dog?.riding) out.push({ name: 'Biscuit', color: '#e8b27a' });
    return out;
  }

  private endFares(r: Extract<Running, { kind: 'fare' }>) {
    const t = this.progress[r.job];
    t.bestShift = Math.max(t.bestShift, r.done);
    this.save();
  }

  /** Stars for a run with `left` of `limit` seconds to spare. */
  private starsFor(left: number, limit: number) {
    return left >= limit / 2 ? 3 : left >= limit / 4 ? 2 : 1;
  }

  /** A shift's best saved. */
  private endTotals(job: 'tours' | 'drops' | 'fires', done: number) {
    const t = this.progress[job];
    t.bestShift = Math.max(t.bestShift, done);
    this.save();
  }

  // Seaplane tours --------------------------------------------------------------------

  /** Three sights for tour `n`, in a loop around the base. */
  private sightsFor(n: number) {
    const T = activityRules.tour;
    const m = this.map.mara;
    const ok = this.map.sights.filter((s) => {
      const d = Math.hypot(s.x - m.x, s.z - m.z);
      return d >= T.near && d <= T.far;
    });
    const out: typeof ok = [];
    for (let k = 0; out.length < Math.min(T.sights, ok.length) && k < 50; k++) {
      const s = ok[Math.floor(hashed(this.progress.tours.runs * 37 + n * 101 + k * 7) * ok.length)];
      if (!out.includes(s)) out.push(s);
    }
    return out.sort((a, b) => Math.atan2(a.z - m.z, a.x - m.x) - Math.atan2(b.z - m.z, b.x - m.x));
  }

  private tour(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'tour' }>) {
    const T = activityRules.tour;
    const air = host.aircraft;
    const m = this.map.mara;
    if (r.phase === 'board') {
      if (!air?.seaplane || air.seats < 1) return;
      const sights = this.sightsFor(r.done);
      if (!sights.length) return;
      let meters = 0,
        at: { x: number; z: number } = m;
      for (const s of [...sights, m]) {
        meters += Math.hypot(s.x - at.x, s.z - at.z);
        at = s;
      }
      const limit = Math.ceil((meters / T.speed + T.extra) / 5) * 5;
      Object.assign(r, { phase: 'sights', sights, next: 0, left: limit, limit });
      host.message('Tourists aboard!', 3);
      this.onChange?.();
      return;
    }
    r.left -= dt;
    if (r.left <= 0 || !air) {
      this.running = null;
      host.message(r.left <= 0 ? `The tourists missed their dinner reservation. Shift over: ${r.done} tour${r.done === 1 ? '' : 's'}.` : `You left the tourists behind! Shift over: ${r.done} tour${r.done === 1 ? '' : 's'}.`, 4);
      this.endTotals('tours', r.done);
      return;
    }
    const a = host.active;
    if (r.phase === 'sights') {
      const s = r.sights[r.next];
      if (Math.hypot(s.x - a.x, s.z - a.z) > T.see || air.agl > T.low) return;
      r.next++;
      host.message(`Ooh, ${s.name}!`, 2.5);
      if (r.next >= r.sights.length) r.phase = 'home';
      this.onChange?.();
      return;
    }
    if (!air.afloat || Math.abs(a.speed) > T.stopSpeed || Math.hypot(m.x - a.x, m.z - a.z) > T.home) return;
    const stars = this.starsFor(r.left, r.limit);
    r.done++;
    r.stars += stars;
    const totals = this.progress.tours;
    totals.runs++;
    totals.stars += stars;
    if (r.done >= T.shift) {
      this.running = null;
      host.message(`What a view! ${stars} stars. Shift complete: ${r.stars} stars!`, 4);
      this.endTotals('tours', r.done);
      return;
    }
    // The next tourists climb aboard right away.
    Object.assign(r, { phase: 'board' });
    host.message(`What a view! ${stars} stars. Next tour: ${r.done + 1} / ${T.shift}`, 3.5);
    this.save();
  }

  // Cargo drops -----------------------------------------------------------------------

  /** A crate falling from the C-130: where it is, how fast it goes, and how long since it left. */
  crate: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; zone: { x: number; z: number }; low: boolean } | null = null;

  private startDrop(host: ActivityHost, orders: number, so: { done: number; stars: number }) {
    const D = activityRules.drop;
    const j = this.map.jo;
    const ok = this.map.zones.filter((z) => {
      const d = Math.hypot(z.x - j.x, z.z - j.z);
      return d >= D.near && d <= D.far;
    });
    if (!ok.length) return false;
    const zone = ok[Math.floor(hashed(this.progress.drops.runs * 43 + orders * 19 + 1) * ok.length)];
    const a = host.active;
    const limit = Math.ceil((this.meters(a, zone) / D.speed + D.extra) / 5) * 5;
    if (!this.running || this.running.kind !== 'drop') this.begin({ kind: 'drop', zone, left: limit, limit, done: so.done, stars: so.stars, orders: orders + 1 }, host);
    else Object.assign(this.running, { zone, left: limit, limit, orders: orders + 1 });
    host.message(`Drop zone: ${zone.name}. Fly the C-130 there!`, 3);
    return true;
  }

  /** A job flown in an airplane is under way: its objective leads, not the airfield's. */
  flying() {
    const k = this.running?.kind;
    return k === 'tour' || k === 'drop' || k === 'challenge' || k === 'airAttack' || k === 'dangerClose' || k === 'burnover' || (isFireRun(this.running) && !!this.fireRun?.tanker);
  }

  /** Whether F would push a crate out now: on a drop, in the air with the ramp open, none falling. */
  canDrop(host: ActivityHost) {
    if (this.fireRun) return this.fireRun.canGo?.(host) ?? false;
    const air = host.aircraft;
    return this.running?.kind === 'drop' && !this.crate && !!air && air.airborne && air.ramp >= 1;
  }

  /** The drop button: a crate out the back, or the green light. */
  drop(host: ActivityHost) {
    if (!this.canDrop(host)) return false;
    if (this.fireRun) return this.fireRun.go?.(host) ?? false;
    const air = host.aircraft!;
    const a = host.active;
    const r = this.running as Extract<Running, { kind: 'drop' }>;
    const ground = host.groundAt?.(a.x, a.z) ?? air.y - air.agl;
    this.crate = { x: a.x, y: ground + air.agl, z: a.z, vx: air.vx, vy: 0, vz: air.vz, t: 0, zone: { x: r.zone.x, z: r.zone.z }, low: air.agl < activityRules.drop.low };
    host.message('Crate away!', 2);
    return true;
  }

  private fallCrate(dt: number, host: ActivityHost) {
    const D = activityRules.drop;
    const c = this.crate!;
    const wind = host.wind ?? { x: 0, z: 0 };
    c.t += dt;
    const chute = c.t >= D.chute && !c.low;
    if (chute) {
      // Under the canopy: slowing to the wind's drift and a steady descent.
      const k = 1 - Math.exp(-dt / D.drag);
      c.vx += (wind.x - c.vx) * k;
      c.vz += (wind.z - c.vz) * k;
      c.vy += (-D.fall - c.vy) * Math.min(1, dt * 2);
    } else c.vy -= 9.8 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
    const ground = host.groundAt?.(c.x, c.z) ?? 0;
    if (c.y > ground) return;
    this.crate = null;
    const r = this.running;
    if (r?.kind !== 'drop') return;
    // Smashed if it was still falling free; else scored by where it landed.
    const off = Math.hypot(c.x - c.zone.x, c.z - c.zone.z);
    const smashed = c.low;
    const stars = smashed ? 0 : off <= D.rings[0] ? 3 : off <= D.rings[1] ? 2 : off <= D.rings[2] ? 1 : 0;
    r.done++;
    r.stars += stars;
    const totals = this.progress.drops;
    totals.runs++;
    totals.stars += stars;
    const what = smashed ? 'Smash! Too low for the parachute.' : stars ? `On target! ${stars} star${stars > 1 ? 's' : ''}.` : `A miss: ${Math.round(off)} m off.`;
    if (r.done >= D.shift) {
      this.running = null;
      host.message(`${what} Shift complete: ${r.stars} stars!`, 4);
      this.endTotals('drops', r.done);
      return;
    }
    this.save();
    host.message(`${what} Next drop: ${r.done + 1} / ${D.shift}`, 3.5);
    this.startDrop(host, r.orders, r);
  }

  private dropping(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'drop' }>) {
    if (this.crate) return;
    r.left -= dt;
    if (r.left > 0) return;
    this.running = null;
    host.message(`The rangers couldn't wait any longer. Shift over: ${r.done} drop${r.done === 1 ? '' : 's'}.`, 4);
    this.endTotals('drops', r.done);
  }

  // Fires ------------------------------------------------------------------------------

  /** The fires burning in town, set by the game. */
  fires?: Fires;

  private startFire(host: ActivityHost, orders: number, so: { done: number; stars: number }) {
    const F = activityRules.fire;
    const station = this.map.ruiz;
    const ok = this.map.brushFires.filter((h) => {
      const d = Math.hypot(h.x - station.x, h.z - station.z);
      return d >= F.near && d <= F.far;
    });
    if (!ok.length || !this.fires) return false;
    const spot = ok[Math.floor(hashed(this.progress.fires.runs * 53 + orders * 23 + 9) * ok.length)];
    const at = { x: spot.x, z: spot.z, name: 'the brush fire' };
    this.fires.ignite(at.x, host.groundAt?.(at.x, at.z) ?? 0, at.z, F.patches);
    const limit = Math.ceil((this.meters(host.active, spot.curb) / F.speed + F.extra) / 5) * 5;
    const run = { kind: 'fire' as const, at, left: limit, limit, done: so.done, stars: so.stars, orders: orders + 1 };
    if (this.running?.kind === 'fire') Object.assign(this.running, run);
    else this.begin(run, host);
    host.message('Fire! Get the engine out there!', 3);
    return true;
  }

  /** Puts out what's left of a fire (it burned out, or someone else handled it). */
  private douseAll(at: { x: number; z: number }) {
    if (!this.fires) return;
    this.fires.burning = this.fires.burning.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) > activityRules.fire.reach);
  }

  private burn(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'fire' }>) {
    const F = activityRules.fire;
    r.left -= dt;
    if (this.fires && this.fires.near(r.at.x, r.at.z, F.reach).length === 0) {
      const stars = this.starsFor(r.left, r.limit);
      r.done++;
      r.stars += stars;
      const totals = this.progress.fires;
      totals.runs++;
      totals.stars += stars;
      if (r.done >= F.shift) {
        this.running = null;
        host.message(`Fire's out! ${stars} stars. Shift complete: ${r.stars} stars!`, 4);
        this.endTotals('fires', r.done);
        return;
      }
      host.message(`Fire's out! ${stars} stars. Next fire: ${r.done + 1} / ${F.shift}`, 3.5);
      this.save();
      this.startFire(host, r.orders, r);
      return;
    }
    if (r.left > 0) return;
    this.running = null;
    this.douseAll(r.at);
    host.message(`The fire spread too far, and the forest service took over. Shift over: ${r.done} out.`, 4);
    this.endTotals('fires', r.done);
  }

  // Wildfires ---------------------------------------------------------------------------

  /** The wildfire burning, while Hollis's run is on. */
  wildfire: Wildfire | null = null;
  /** The ground wildfires burn over, set by the game. */
  wildGround?: WildGround;
  /** Whether the weather is fire weather now (specs/42-jobs.md#wildfires), set by the game. */
  fireWeather: () => boolean = () => true;
  /** Wildfires started this session, so each starts somewhere new. */
  private wildfireTries = 0;

  /** A clear, dry day, out of winter: a wildfire can start. */
  private burnDay() {
    return this.season !== 'winter' && (this.storyWeather !== null || this.fireWeather());
  }

  /** Hollis's wildfire, or with `air` Vega's air attack on Mt. Tam (specs/42-jobs.md#air-attack). */
  private startWildfire(host: ActivityHost, air = false) {
    const spots = air ? this.map.airAttacks : this.map.wildfires;
    if (!spots.length || !this.fires || !this.wildGround) return false;
    const n = ((air ? this.progress.airAttacks : this.progress.wildfires)?.contained ?? 0) * 31 + this.wildfireTries++ * 17;
    const spot = spots[Math.floor(hashed(n + 5) * spots.length)];
    this.begin({ kind: air ? 'airAttack' : 'wildfire' }, host);
    this.wildfire = new Wildfire(this.fires, this.wildGround, spot, 1 + Math.floor(hashed(n + 11) * 1e6), air ? airAttackFire : {});
    host.message(air ? 'Fire on Mt. Tam! Get Tanker 122 in the air!' : 'Smoke on the mountain! Get the wildland engine up there!', 3.5);
    return true;
  }

  /** Retardant from the tanker has landed at (x, z): the wildfire's ground there is coated (specs/27-cargo-plane.md#retardant). */
  retardant(x: number, z: number, radius: number) {
    const drops = this.drops();
    if (drops) drops.retardant?.(x, z, radius);
    else this.wildfire?.coat(x, z, radius);
  }

  /** Puts the wildfire's flames out, whatever became of it. */
  private endWildfire() {
    this.wildfire?.extinguish();
    this.wildfire = null;
  }

  private wildfireStep(dt: number, host: ActivityHost, air: boolean) {
    const fire = this.wildfire;
    if (!fire) {
      this.running = null;
      return;
    }
    // Rain or a storm rolling in puts it out: not counted.
    if (!this.burnDay()) {
      this.running = null;
      this.endWildfire();
      host.message("The rain's put it out. Good work holding it till then!", 4);
      this.onChange?.();
      return;
    }
    fire.step(dt, host.wind ?? { x: 0, z: 0 }, host.active);
    if (fire.lost) {
      this.running = null;
      this.endWildfire();
      host.message(air ? "It's past what one tanker can hold. The hotshot crews have it from here." : "It's jumped the line. We're calling in the air tankers!", 4);
      this.onChange?.();
      return;
    }
    if (fire.contained) {
      const stars = fire.starsFor();
      const t = air ? (this.progress.airAttacks ??= { contained: 0, stars: 0, best: 0 }) : (this.progress.wildfires ??= { contained: 0, stars: 0, best: 0 });
      t.contained++;
      t.stars += stars;
      t.best = Math.max(t.best, stars);
      this.running = null;
      this.endWildfire();
      host.message(
        air
          ? `Air attack contained! ${stars} star${stars > 1 ? 's' : ''}: ${fire.caught} patches caught. Bring her home.`
          : `Wildfire contained! ${stars} star${stars > 1 ? 's' : ''}: ${fire.caught} patches caught.`,
        4,
      );
      this.save();
    }
  }

  // Danger Close -----------------------------------------------------------------------

  /** The run under way (specs/63-fire-season.md#danger-close). */
  danger: DangerClose | null = null;
  /** Where it's been this session, so each run from Vega is somewhere new. */
  private dangerFlown: { x: number; z: number }[] = [];
  /** The run Delete would fly again, and for how much longer once it's over. */
  private dangerAgain: { site: DangerSite; left: number } | null = null;

  private retryableDanger(host: Pick<ActivityHost, 'helpless'>): DangerSite | null {
    if (host.helpless || !this.burnDay()) return null;
    const r = this.running;
    if (r) return r.kind === 'dangerClose' ? r.site : null;
    return this.dangerAgain?.site ?? null;
  }

  /** Cuts to Tanker 122 in the air, in line with the first drop: at `site`, or somewhere new. */
  private startDangerClose(host: ActivityHost, site?: DangerSite) {
    if (!this.fires || !this.wildGround) return false;
    const n = (this.progress.fireSeason?.dangerClose?.runs ?? 0) * 31 + this.dangerFlown.length * 17;
    const to = site ?? this.map.dangerSite(hashed(n + 23), this.dangerFlown);
    if (!to || !host.startFlight?.('cargo', to.start)) return false;
    // A restart, not an ending: the run before just stops.
    if (this.running?.kind === 'dangerClose') {
      this.running = null;
      this.endDanger(to);
    }
    this.cutTo(host, `Over ${to.name} · Tanker 122`);
    this.begin({ kind: 'dangerClose', site: to, out: 0 }, host);
    if (!this.dangerFlown.some((f) => f.x === to.fire.x && f.z === to.fire.z)) this.dangerFlown.push({ x: to.fire.x, z: to.fire.z });
    this.dangerAgain = null;
    this.danger = new DangerClose(to, this.wildGround, this.fires, 1 + Math.floor(hashed(n + 11) * 1e6), (text, seconds) => host.message(text, seconds));
    // Its flames, smoke and painted ground are drawn as any wildfire's.
    this.wildfire = this.danger.fire;
    return true;
  }

  private endDanger(site: DangerSite) {
    this.danger?.stop();
    this.danger = null;
    this.endWildfire();
    this.dangerAgain = { site, left: challengeRules.again };
  }

  /** Tanker 122 on either job: where it is and where a drop would land; null while you're out of it. Undefined once that, a wreck or the rain has ended the job. */
  private tankerOver(dt: number, host: ActivityHost, r: { out: number }, job: string): Dropper | null | undefined {
    if (!this.burnDay()) return void this.quit(host, "The rain's put it out. The crew's walking down. Good flying!");
    if (host.craft?.crashed) return void this.quit(host, `Tanker 122's down! ${job} is over.`);
    const aboard = host.mode === 'cargo';
    r.out = aboard ? 0 : r.out + dt;
    if (r.out > dangerCloseRules.out) return void this.quit(host, `Tanker 122's out of the fight. ${job} is over.`);
    const air = aboard ? host.aircraft : undefined;
    return air ? { x: host.active.x, z: host.active.z, vx: air.vx, vz: air.vz, aim: host.retardantAim?.() ?? null } : null;
  }

  private dangerStep(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'dangerClose' }>) {
    const d = this.danger;
    if (!d) {
      this.running = null;
      return;
    }
    const tanker = this.tankerOver(dt, host, r, 'Danger Close');
    if (tanker === undefined) return;
    d.step(dt, tanker, host.wind ?? { x: 0, z: 0 });
    const e = d.ended;
    if (!e) return;
    this.running = null;
    this.endDanger(r.site);
    if (!e.won) {
      if (e.why === 'thin') host.message(`📻 Teo: That line won't hold. We're backing off to the next ridge. ${percent(e.share)} of it coated.`, 5);
      this.onChange?.();
      return;
    }
    const crew = e.mistakes ? `${e.mistakes} drop${e.mistakes > 1 ? 's' : ''} on the crew` : 'nobody painted';
    host.message(`Danger Close! ${e.stars} star${e.stars > 1 ? 's' : ''}: ${percent(e.share)} of the line, ${crew}.`, 5);
    this.fireWon('dangerClose', e.stars, e.mistakes > 0, 5);
  }

  // Burnover --------------------------------------------------------------------------

  /** The run under way (specs/63-fire-season.md#burnover). */
  burnover: Burnover | null = null;
  private burnoverFlown: { x: number; z: number }[] = [];
  /** The run Delete would fly again, from the checkpoint if it got that far, and for how much longer once it's over. */
  private burnoverAgain: { site: BurnoverSite; boxed: Boxed | null; left: number } | null = null;

  private retryableBurnover(host: Pick<ActivityHost, 'helpless'>): { site: BurnoverSite; boxed: Boxed | null } | null {
    if (host.helpless || !this.burnDay()) return null;
    const r = this.running;
    if (r) return r.kind === 'burnover' ? { site: r.site, boxed: this.burnover?.boxed ?? null } : null;
    return this.burnoverAgain;
  }

  /** Cuts to Tanker 122 in the air, in line with the worst side, somewhere new; or `again` at the same place, from the checkpoint if it was reached. */
  private startBurnover(host: ActivityHost, again?: { site: BurnoverSite; boxed: Boxed | null }) {
    if (!this.fires || !this.wildGround) return false;
    const n = (this.progress.fireSeason?.burnover?.runs ?? 0) * 31 + this.burnoverFlown.length * 17;
    const site = again?.site ?? this.map.burnoverSite(hashed(n + 41), this.burnoverFlown);
    if (!site) return false;
    const first = firstSide(site, host.wind ?? { x: 0, z: 0 });
    const boxed = again?.boxed ?? undefined;
    const { pose } = site.starts.find((s) => s.side === (boxed ? 'out' : first))!;
    if (!host.startFlight?.('cargo', pose)) return false;
    // A restart, not an ending: the run before just stops.
    if (this.running?.kind === 'burnover') {
      this.running = null;
      this.endBurnover(site);
    }
    this.cutTo(host, `Over ${site.name} · Tanker 122`);
    this.begin({ kind: 'burnover', site, out: 0 }, host);
    if (!again) this.burnoverFlown.push({ x: site.crew.x, z: site.crew.z });
    this.burnoverAgain = null;
    this.burnover = new Burnover(site, this.wildGround, this.fires, first, (text, seconds) => host.message(text, seconds), boxed);
    this.wildfire = this.burnover.fire;
    return true;
  }

  private endBurnover(site: BurnoverSite) {
    const b = this.burnover;
    b?.stop();
    this.burnover = null;
    this.endWildfire();
    // Won, or sent home, it's from the start; otherwise from as far as it got.
    this.burnoverAgain = { site, boxed: b && (!b.ended || b.ended.why === 'late') ? b.boxed : null, left: challengeRules.again };
  }

  private burnoverStep(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'burnover' }>) {
    const b = this.burnover;
    if (!b) {
      this.running = null;
      return;
    }
    const tanker = this.tankerOver(dt, host, r, 'Burnover');
    if (tanker === undefined) return;
    b.step(dt, tanker, host.wind ?? { x: 0, z: 0 });
    const e = b.ended;
    if (!e) return;
    this.running = null;
    this.endBurnover(r.site);
    if (!e.won) {
      if (e.why === 'late') {
        // Wings level again while the screen's black, as you were busy turning.
        if (host.mode === 'cargo' && host.startFlight?.('cargo', r.site.starts[0].pose)) host.cut?.('Later · Tanker 122');
        host.message("📻 Vega: Another tanker got there in time. Everybody's walking out. Let's get there sooner next time.", 7);
      }
      this.onChange?.();
      return;
    }
    const crew = e.mistakes ? `${e.mistakes} drop${e.mistakes > 1 ? 's' : ''} on the crew` : 'nobody painted';
    host.message(`📻 Teo: We're out! I owe you one, 122. · Burnover! ${e.stars} star${e.stars > 1 ? 's' : ''}: all eight out, with ${clockTime(b.boxed!.left).replace(/\.\d$/, '')} to spare, ${crew}.`, 8);
    this.fireWon('burnover', e.stars, e.mistakes > 0, 8);
  }

  // The story's other missions -------------------------------------------------------

  /** The one under way (specs/63-fire-season.md). */
  fireRun: FireRun | null = null;
  /** Where each has been this session, so each run is somewhere new. */
  private fireRunFlown: Partial<Record<FireRunJob, { x: number; z: number }[]>> = {};
  /** How to start the last one over, from its checkpoint if it has one, and for how much longer once it's over. */
  private fireRunAgain: { job: FireRunJob; make: FireRunMake; from?: FireRun; left: number } | null = null;
  /** The same for the one under way. */
  private fireRunMake: FireRunMake | null = null;

  private retryableFireRun(host: Pick<ActivityHost, 'helpless'>): { job: FireRunJob; make: FireRunMake; from?: FireRun } | null {
    if (host.helpless || !this.burnDay()) return null;
    const r = this.running;
    if (r) return isFireRun(r) && this.fireRunMake ? { job: r.kind, make: this.fireRunMake, from: this.fireRun ?? undefined } : null;
    return this.fireRunAgain;
  }

  /** Puts you on foot at `at`, out of whatever you're in, with the tanker sent home. */
  private onFoot(host: ActivityHost, at: { x: number; z: number; yaw: number }) {
    if (host.mode === 'foot' && host.placeWalker) host.placeWalker(at);
    else if (!host.travel?.(at)) return false;
    host.bringHome?.('cargo');
    return true;
  }

  /** The cut to a mission, with how long it's been as the story starts one. */
  private cutTo(host: ActivityHost, title: string) {
    host.cut?.(this.storyWhen ? `${this.storyWhen} · ${title}` : title);
    this.storyWhen = '';
  }

  // The story (specs/63-fire-season.md#the-story) --------------------------------------

  /** The story's mission under way, or lost and Delete would still start it over. */
  private storyRun: FireJob | null = null;
  private storyWhen = '';
  /** Who's brought up its next mission in the talk you're having. */
  private storyTalk: GiverId | null = null;
  /** What's still to be said between missions, and how long till each. */
  private storyNews: { text: string; seconds: number; left: number }[] = [];
  /** The next is the same day, and starts by itself in `left` s: the one just won, and where it was. */
  private storyOn: { job: FireJob; left: number; near: { x: number; z: number } | null } | null = null;
  /** What's next is on the HUD for this much longer after a win, s, with Y to go on to it. */
  private nextFor = 0;

  /** The story's mission Y would start: the next, a while after a win; or the one just lost, while Delete would start it over. */
  get storyOffer(): { name: string; again: boolean } | null {
    const m = this.storyMission;
    if (!m || this.running || this.storyOn || this.season === 'winter') return null;
    const again = this.storyRun !== null && this.storyAgain();
    return again || this.nextFor > 0 ? { name: m.name, again } : null;
  }

  /** Y: on to it, or that one again from as far as it got; false if not from here (specs/63-fire-season.md#the-story). */
  goOn(host: ActivityHost) {
    const offer = this.storyOffer;
    if (!offer) return false;
    if (offer.again ? this.retry(host) : this.startStory(host)) return true;
    host.message('You can’t go on from here right now', 3);
    return false;
  }

  /** Its next mission; null once it's finished. */
  get storyMission() {
    return fireStoryMissions[this.progress.fireStory?.step ?? 0] ?? null;
  }

  /** What the weather's held at for it: dry for a mission, breaking at Homecoming; null for the forecast's. */
  get storyWeather(): 'dry' | 'home' | null {
    // Still in the square, it doesn't clear up around you.
    if (this.lingering instanceof Homecoming && this.season !== 'winter') return 'home';
    return this.storyRun === null ? (this.storyOn ? 'dry' : null) : this.storyRun === 'homecoming' ? 'home' : 'dry';
  }

  /** The hour a job holds, the sun setting at `sunset`; `still` while you're among its crew afterwards too. Null for the clock's. */
  heldHour(sunset: number, still: boolean): number | null {
    return (this.fireRun ?? (still ? this.lingering : null))?.hour?.(sunset) ?? null;
  }

  /** How far the weather's broken at Homecoming, 0–1. */
  get breaking() {
    const run = this.fireRun ?? this.lingering;
    return run instanceof Homecoming ? run.breaking : 0;
  }

  /** How orange its smoke turns the daylight, 0–1. */
  get storySmoke() {
    const job = this.storyRun ?? this.storyOn?.job;
    return (job && fireStoryRules.smoke[job]) ?? 0;
  }

  /** The mission `id` would bring up, once the story's begun. */
  private storyNext(id: GiverId) {
    const m = this.progress.fireStory ? this.storyMission : null;
    return m && m.giver === id && this.season !== 'winter' && !this.running ? m : null;
  }

  /** Delete would still start the story's last mission over. */
  private storyAgain() {
    const job = this.storyRun;
    return job === 'dangerClose' ? this.dangerAgain !== null : job === 'burnover' ? this.burnoverAgain !== null : this.fireRunAgain?.job === job;
  }

  /** The card's Start, Continue or Play again: cuts to the story's next mission; false if it can't now. */
  startStory(host: ActivityHost, near?: { x: number; z: number }) {
    if (this.season === 'winter' || !this.fires || !this.wildGround) return false;
    if (this.running) this.quit(host);
    const kept = this.progress.fireStory;
    const story = !kept || kept.step >= fireStoryMissions.length ? { step: 0, ...(kept?.helmet ? { helmet: true } : {}) } : kept;
    const { job, when } = fireStoryMissions[story.step];
    this.storyRun = job;
    this.storyWhen = when;
    const site = near && job === 'dangerClose' ? (this.map.dangerSite(0, [], near) ?? undefined) : undefined;
    const on = job === 'dangerClose' ? this.startDangerClose(host, site) : job === 'burnover' ? this.startBurnover(host) : this.startFireRun(job, host, undefined, near);
    this.storyWhen = '';
    if (!on) {
      this.storyRun = null;
      return false;
    }
    if (story !== kept) {
      this.progress.fireStory = story;
      this.save();
    }
    return true;
  }

  /** A fire job's won, its last word said for `seconds`: counted, and the story moved on if it was its. */
  private fireWon(job: FireJob, stars: number, painted: boolean, seconds: number) {
    if (job !== 'homecoming') {
      const t = ((this.progress.fireSeason ??= {})[job] ??= { runs: 0, stars: 0, best: 0 });
      t.runs++;
      t.stars += stars;
      t.best = Math.max(t.best, stars);
    }
    const story = this.progress.fireStory;
    if (story && this.storyRun === job && this.storyMission?.job === job) {
      story.step++;
      if (painted) story.painted = true;
      if (job === 'homecoming') story.helmet = true;
      const { after, wait } = fireStoryMissions[story.step - 1];
      const next = this.storyMission;
      const R = fireStoryRules;
      if (after && next) {
        this.storyNews = [
          { text: after, seconds: R.after, left: seconds + R.pause },
          ...(wait ? [] : [this.storyNextUp(R.after + R.pause)!]),
        ];
        if (!wait) this.nextFor = R.offer;
        else this.storyOn = { job, left: seconds + 2 * R.pause + R.after, near: this.lingering?.scene?.()?.center ?? null };
      }
      this.storyRun = null;
    }
    this.save();
  }

  /** "Next: Danger Close", said in `left` s. */
  private storyNextUp(left: number) {
    const next = this.storyMission;
    return next && { text: `Next: ${next.name} · whenever you’re ready`, seconds: fireStoryRules.next, left };
  }

  private tellStory(dt: number, host: ActivityHost) {
    this.nextFor = Math.max(0, this.nextFor - dt);
    const on = this.storyOn;
    if (on && !this.running && (on.left -= dt) <= 0 && !host.helpless) {
      // Straight on; or, if it can't cut from here, whenever you like.
      if (this.startStory(host, on.near ?? undefined)) return;
      this.storyOn = null;
      this.nextFor = fireStoryRules.offer;
      const next = this.storyNextUp(0);
      if (next) this.storyNews = [next];
    }
    const news = this.storyNews[0];
    if (!news || (news.left -= dt) > 0) return;
    this.storyNews.shift();
    host.message(news.text, news.seconds);
  }

  /** Somewhere new for `job`: what starts it there, as often as it's asked; or null with nowhere for it. */
  private fireRunAt(job: FireRunJob, near?: { x: number; z: number }): FireRunMake | null {
    const { fires, wildGround: ground } = this;
    if (!fires || !ground) return null;
    const flown = (this.fireRunFlown[job] ??= []);
    const n = (this.progress.fireSeason?.[job]?.runs ?? 0) * 31 + flown.length * 17;
    const seed = 1 + Math.floor(hashed(n + 11) * 1e6);
    switch (job) {
      case 'redFlag': {
        const site = this.map.redFlagSite(hashed(n + 59), flown);
        if (!site) return null;
        flown.push(site.fires[0]);
        return (host) => {
          if (!host.startFlight?.('cargo', site.start)) return null;
          this.cutTo(host, `Over ${site.fires[0].name} · Tanker 122`);
          return new RedFlag(site, ground, fires, seed, (text, seconds) => host.message(text, seconds));
        };
      }
      case 'smokejumpers': {
        const site = this.map.jumpSite(hashed(n + 71), flown);
        if (!site) return null;
        flown.push(site.clearing);
        return (host, from) => {
          const jumped = from instanceof Smokejumpers ? from.checkpoint() : null;
          const start = site.start(host.wind ?? { x: 0, z: 0 });
          if (!start || !host.startFlight?.('cargo', start)) return null;
          const run = new Smokejumpers(site, ground, fires, seed, (text, seconds) => host.message(text, seconds), jumped ?? undefined);
          if (jumped) run.toBack(host);
          else this.cutTo(host, `Over ${site.name} · Tanker 122`);
          return run;
        };
      }
      case 'radio': {
        const line = this.map.radioLine(hashed(n + 71), flown, near);
        if (!line) return null;
        flown.push(line.pieces[0]);
        return (host) => {
          const run = new HaveTheRadio(line, ground, fires, seed, (text, seconds) => host.message(text, seconds));
          if (!this.onFoot(host, run.start)) return null;
          this.cutTo(host, `Dusk · ${line.name}`);
          return run;
        };
      }
      case 'homecoming': {
        const site = this.map.homecoming();
        if (!site) return null;
        return (host) => {
          if (!this.onFoot(host, site.start)) return null;
          this.cutTo(host, 'Lytton Square');
          return new Homecoming(site, this.season === 'autumn', this.progress.fireStory?.painted === true, (text, seconds) => host.message(text, seconds));
        };
      }
      case 'firstSmoke': {
        const site = this.map.smokeSite(hashed(n + 71), flown);
        if (!site) return null;
        flown.push(site.smoke);
        return (host, from) => {
          const called = from instanceof FirstSmoke ? from.checkpoint() : null;
          if (!called && !this.onFoot(host, site.post)) return null;
          if (!called) this.cutTo(host, 'Gardner Lookout · East Peak');
          return new FirstSmoke(site, ground, fires, seed, (text, seconds) => host.message(text, seconds), called ?? undefined);
        };
      }
      case 'backburn': {
        const line = this.map.burnLine(hashed(n + 71), flown);
        if (!line) return null;
        flown.push(line.pieces[0]);
        return (host) => {
          const run = new Backburn(line, ground, fires, seed, (text, seconds) => host.message(text, seconds));
          if (!this.onFoot(host, run.start)) return null;
          this.cutTo(host, `The last ridge · ${line.name}`);
          return run;
        };
      }
    }
  }

  /** Cuts to one of the story's missions, somewhere new; or the same again, by `again`. */
  private startFireRun(job: FireRunJob, host: ActivityHost, again?: { make: FireRunMake; from?: FireRun }, near?: { x: number; z: number }) {
    const make = again?.make ?? this.fireRunAt(job, near);
    if (!make) return false;
    // A restart, not an ending: the run before just stops.
    if (isFireRun(this.running)) {
      this.running = null;
      this.endFireRun(host);
    }
    const run = make(host, again?.from);
    if (!run) return false;
    this.begin({ kind: job, out: 0 }, host);
    this.fireRun = run;
    this.fireRunMake = make;
    this.fireRunAgain = null;
    return true;
  }

  /** The mission just won, its crew still there and at work till you've left them (specs/63-fire-season.md#smokejumpers). */
  private lingering: FireRun | null = null;

  private leaveCrew(host: ActivityHost) {
    if (this.lingering?.burnsOn) this.lingering.stop(host);
    this.lingering = null;
  }

  private endFireRun(host: ActivityHost) {
    const run = this.fireRun;
    if (run?.ended?.won && run.linger) this.lingering = run;
    if (run !== this.lingering || !run?.burnsOn) run?.stop(host);
    this.fireRun = null;
    this.fireRunMake = null;
  }

  private fireRunStep(dt: number, host: ActivityHost, r: Extract<Running, { kind: FireRunJob }>) {
    const run = this.fireRun;
    const make = this.fireRunMake;
    if (!run || !make) {
      this.running = null;
      return;
    }
    // Won, it's from the start again; otherwise from as far as it got.
    const again = () => (this.fireRunAgain = r.kind === 'homecoming' ? null : { job: r.kind, make, from: run.ended?.won ? undefined : run, left: challengeRules.again });
    const plane = run.tanker ? this.tankerOver(dt, host, r, run.name) : null;
    if (plane === undefined) return void again();
    if (!run.tanker && !this.burnDay()) return this.quit(host, "The rain's put it out. The crew's walking down. Good work!");
    run.step(dt, plane, host.wind ?? { x: 0, z: 0 }, host);
    const e = run.ended;
    if (!e) return;
    this.running = null;
    this.endFireRun(host);
    again();
    host.message(e.said, e.seconds ?? 5);
    if (!e.won) return void this.onChange?.();
    this.fireWon(r.kind, e.stars, run instanceof HaveTheRadio && run.painted, e.seconds ?? 5);
  }

  /** The mission that retardant counts in, if one's under way: what it hits, and what there is of it to draw. */
  drops(): Pick<FireRun, 'retardant' | 'aimAt' | 'scene'> | null {
    return this.danger ?? this.burnover ?? this.fireRun;
  }

  /** The crew and all that's round them, to draw: a mission's, or the last one's while you're still among them. */
  scene() {
    return (this.running ? this.drops() : this.lingering)?.scene?.() ?? null;
  }

  /** Ground kept clear of monsters and the like. */
  quietGround() {
    return (this.fireRun ?? this.lingering)?.quiet?.() ?? null;
  }

  /** Every wildfire burning, whichever job it's in, to draw. */
  blazes(): readonly Wildfire[] {
    return (this.fireRun ?? (this.lingering?.burnsOn ? this.lingering : null))?.wildfires() ?? (this.wildfire ? [this.wildfire] : []);
  }

  // The sergeant's missions -----------------------------------------------------------

  /** Runs the sergeant's missions, set by the game. */
  missions?: MissionRunner;
  /** The car a fare wants followed (specs/42-jobs.md#regulars). */
  tail?: TailRunner;

  private startMission(host: ActivityHost) {
    if ((host.wantedStars ?? 0) > 0) return host.message("Come back when you're not on our list", 3);
    const id = missionOrder[this.progress.missions.turn % missionOrder.length];
    if (!this.missions?.start(id, host)) return host.message('No mission around here right now', 3);
    this.begin({ kind: 'mission', id }, host);
    host.message(`${missionNames[id]}!`, 2.5);
  }

  private mission(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'mission' }>) {
    const out = this.missions?.step(dt, host);
    if (!out) return;
    this.running = null;
    // A mission lost is offered again; the next one comes once it's won.
    if (out.won) {
      this.progress.missions[r.id]++;
      this.progress.missions.turn++;
    }
    host.message(out.message, 4);
    this.save();
  }

  // Photos ----------------------------------------------------------------------------

  /** P: a photo if you're at a spot facing its subject; otherwise a hint. */
  snap(host: ActivityHost, camera: { x: number; z: number; dx: number; dz: number }): PhotoSpot | null {
    const R = activityRules.photo;
    const a = host.active;
    const spot = this.map.photos.map((s) => ({ s, d: Math.hypot(s.x - a.x, s.z - a.z) })).sort((u, v) => u.d - v.d)[0];
    if (!spot || spot.d > R.reach) {
      const left = this.map.photos.filter((s) => !this.progress.photos.includes(s.id)).map((s) => ({ s, d: Math.hypot(s.x - a.x, s.z - a.z) }));
      left.sort((u, v) => u.d - v.d);
      if (left[0]) host.message(`No view here. Nearest photo spot: ${left[0].s.name}, ${distanceText(left[0].d)} ${direction(left[0].s.x - a.x, left[0].s.z - a.z)}`, 3);
      else host.message('No view here. You have photographed every spot!', 3);
      return null;
    }
    const s = spot.s;
    const tx = s.subject.x - camera.x,
      tz = s.subject.z - camera.z;
    const cos = (tx * camera.dx + tz * camera.dz) / (Math.hypot(tx, tz) * Math.hypot(camera.dx, camera.dz) || 1);
    if (cos < Math.cos(R.aim)) {
      host.message(`Turn toward ${s.subject.name} (to the ${direction(tx, tz)}) for the photo`, 2.5);
      return null;
    }
    const fresh = !this.progress.photos.includes(s.id);
    if (fresh) this.progress.photos.push(s.id);
    host.message(`Snap! ${s.subject.name} from ${s.name}${fresh ? ` · ${this.progress.photos.length} / ${this.map.photos.length} photos` : ''}`, 3);
    this.save();
    return s;
  }

  // -------------------------------------------------------------------------------------
  // What the HUD and journal show

  objective(host: ActivityHost): FireObjective | null {
    const r = this.running;
    if (!r) {
      const next = this.nextLeg;
      if (next) return { text: `Y · Next leg → ${next.voyage?.to}`, target: null, here: true };
      // Straight on to the next in a moment: nowhere to go meanwhile.
      const wait = this.storyOn && fireStoryMissions.find((m) => m.job === this.storyOn!.job)?.wait;
      if (wait) return { text: `Fire Season · ${wait}`, target: null, here: true };
      const offer = this.storyOffer;
      return offer && { text: `Fire Season · ${offer.again ? '' : 'Next: '}${offer.name}`, target: null, here: true };
    }
    if (r.kind === 'trial') {
      const t = this.map.trials[r.trial];
      const ghost = this.ghosts?.ghost;
      if (r.phase === 'countdown') return { text: `${t.name} · get ready${ghost ? ` · chasing ${clockTime(ghost.time)} in the ${ghost.name}` : ''}`, target: null };
      const g: Gate = t.gates[r.next];
      const goal = r.clock <= t.gold ? `gold ${clockTime(t.gold)}` : r.clock <= t.silver ? `silver ${clockTime(t.silver)}` : `bronze ${clockTime(t.bronze)}`;
      const split = r.split === null ? '' : ` · ${splitText(r.split, true)}`;
      return { text: `${t.name} · ${clockTime(r.clock)} · checkpoint ${r.next + 1} / ${t.gates.length} · ${goal}${split}`, target: { x: g.x, z: g.z, label: r.next === t.gates.length - 1 ? 'Finish' : 'Checkpoint' } };
    }
    if (r.kind === 'salmon') {
      const S = activityRules.salmon;
      const next = r.redds.find((d) => d.state === 'hidden');
      const counted = r.redds.filter((d) => d.state === 'counted').length;
      const clock = `${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left`;
      return { text: `Salmon count · ${counted} / ${r.redds.length} redds · ${clock}`, target: next ? { ...next.circle, label: 'Redd', radius: S.circle } : null };
    }
    if (r.kind === 'hiker') {
      const clock = `${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left`;
      if (r.found) return { text: `Bring the hiker back to Ranger Ash · ${clock}`, target: { x: this.map.ash.x, z: this.map.ash.z, label: 'Ranger Ash' } };
      return { text: `Find the lost hiker · listen for calls · ${clock}`, target: { ...r.circle, label: 'Search here', radius: activityRules.lostHiker.circle } };
    }
    if (r.kind === 'dog') {
      if (r.found) return { text: 'Bring Biscuit back to Maya', target: { ...this.map.maya, label: 'Maya' } };
      return { text: 'Find Biscuit · listen for barking', target: { ...r.circle, label: 'Search here', radius: activityRules.dog.circle } };
    }
    void host;
    if (r.kind === 'tour') {
      const T = activityRules.tour;
      if (r.phase === 'board') return { text: `Board a floatplane with the tourists · ${r.done + 1} / ${T.shift}`, target: { x: this.map.mara.x, z: this.map.mara.z, label: 'Seaplane base' } };
      const clock = `${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${T.shift}`;
      if (r.phase === 'home') return { text: `Land back at the dock · ${clock}`, target: { x: this.map.mara.x, z: this.map.mara.z, label: 'Dock', radius: T.home } };
      const s = r.sights[r.next];
      return { text: `Fly low past ${s.name} (${r.next + 1} / ${r.sights.length}) · ${clock}`, target: { x: s.x, z: s.z, label: s.name, radius: T.see } };
    }
    if (r.kind === 'mission') return this.missions?.objective() ?? null;
    if (r.kind === 'challenge') return this.challengeObjective(r, host);
    if (r.kind === 'canopy') {
      const c = this.map.canopy!;
      const k = r.grades.length;
      const post = c.posts[k];
      if (r.phase === 'ready') return { text: 'Canopy Line · clip onto the first line to start the clock', target: { x: post.x, z: post.z, label: 'First line', top: post.y + 3 } };
      const where = post ? { x: post.x, z: post.z, label: `Line ${k + 1}`, top: post.y + 3 } : { x: c.landing.x, z: c.landing.z, label: 'Landing', top: c.landing.y + 3 };
      return { text: `Canopy Line · ${clockTime(r.clock)} · line ${Math.min(k + 1, c.posts.length)} / ${c.posts.length} · par ${clockTime(c.par())}`, target: where };
    }
    if (r.kind === 'fire') {
      const F = activityRules.fire;
      const left = this.fires?.near(r.at.x, r.at.z, F.reach).length ?? 0;
      return {
        text: `Put out the fire · ${left} patch${left === 1 ? '' : 'es'} burning · ${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${F.shift}`,
        target: { x: r.at.x, z: r.at.z, label: 'Fire', radius: F.reach },
      };
    }
    if (r.kind === 'wildfire' || r.kind === 'airAttack') {
      const f = this.wildfire;
      if (!f) return null;
      // The air attack starts with boarding the tanker (its id is still the C-130's, 'cargo').
      if (r.kind === 'airAttack' && host.mode !== 'cargo') return { text: 'Board Tanker 122 · then fly to the fire on Mt. Tam', target: { x: this.map.tanker.x, z: this.map.tanker.z, label: 'Tanker 122' } };
      const hot = f.hottest() ?? f.origin;
      const { radius } = f.extent();
      const counts = `${f.burning.length} burning · ${f.burned} / ${wildfireRules.limit} burned`;
      return {
        text: r.kind === 'airAttack' ? `Air attack · ${counts} · Hold ${keyWord('primary')} to drop retardant` : `Contain the wildfire · ${counts}`,
        target: { x: hot.x, z: hot.z, label: 'Wildfire', radius },
      };
    }
    if (r.kind === 'dangerClose') return this.danger?.objective() ?? null;
    if (r.kind === 'burnover') return this.burnover?.objective() ?? null;
    if (isFireRun(r)) return this.fireRun?.objective() ?? null;
    if (r.kind === 'drop') {
      const D = activityRules.drop;
      return {
        text: `Drop a crate on ${r.zone.name} · ${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${D.shift}`,
        target: { x: r.zone.x, z: r.zone.z, label: 'Drop zone', radius: D.rings[2] },
      };
    }
    if (r.kind === 'fare') {
      const R = activityRules[r.job];
      const clock = `${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${R.shift}`;
      if (r.phase === 'pickup')
        return r.job === 'taxi'
          ? { text: `Pick up ${r.guest?.who.name ?? 'your fare'} · ${clock}`, target: { ...r.pick, label: 'Fare' } }
          : { text: `Reach the hurt hiker · ${clock}`, target: { ...r.pick, label: 'Hiker' } };
      const g = r.guest;
      if (g?.ask === 'follow') {
        const how = r.gap < tailRules.keep[0] ? 'too close!' : r.gap > tailRules.keep[1] ? 'catch up!' : 'not too close';
        return { text: `${g.parked ? 'Stop by the car' : `Follow that car · ${how}`} · ${r.done + 1} / ${R.shift}`, target: { x: r.drop.x, z: r.drop.z, label: 'the car' } };
      }
      if (r.then) return { text: `Stop at ${r.drop.name} for ${g!.who.name} · ${clock}`, target: { x: r.drop.x, z: r.drop.z, label: r.drop.name } };
      const how = g?.status ? ` · ${g.status}` : '';
      return r.job === 'taxi'
        ? { text: `Drive ${g?.who.name ?? 'your fare'} to ${r.drop.name}${how} · ${clock}`, target: { x: r.drop.x, z: r.drop.z, label: r.drop.name } }
        : { text: `Bring the hiker to Dana · ${clock}`, target: { x: r.drop.x, z: r.drop.z, label: 'Dana' } };
    }
    const how = r.guest?.status ? ` · ${r.guest.status}` : '';
    return {
      text: `${r.guest ? `Deliver to ${r.guest.who.name}` : 'Deliver the pizza'}${how} · ${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${activityRules.pizza.shift}`,
      target: { ...r.target, label: 'Delivery' },
    };
  }

  /** A challenge's HUD line and beacon: the next ring, else the next balloon, the climb or the target. */
  private challengeObjective(r: Extract<Running, { kind: 'challenge' }>, host: ActivityHost) {
    const c = this.map.courses[r.course];
    const run = r.run;
    const parts = [c.name, clockTime(run.clock)];
    const boat = c.craft === 'speedboat';
    const f = host.craft;
    const docking = boat && c.target && f && (c.id === 'sugarRun' || run.next === c.rings.length) &&
      Math.hypot(c.target.x - f.x, c.target.z - f.z) <= 250;
    const ring = docking ? undefined : c.rings[run.next];
    if (c.parts.sugar) parts.push(`sugar ${percent(run.sugar)}`);
    if (docking) parts.push('Slow to a stop');
    else if (c.rings.length && (!boat || ring)) parts.push(`${boat ? 'gate' : 'ring'} ${Math.min(run.next + 1, c.rings.length)} / ${c.rings.length}`);
    if (c.parts.sugar && run.sugarWarning) parts.push(run.sugarWarning);
    if (c.voyage) parts.push(c.voyage.to);
    if (c.balloons.length) parts.push(`${run.popped.size} / ${c.balloons.length} balloons`);
    if (c.climb !== undefined && f) parts.push(`climb ${Math.max(0, Math.round((c.climb - f.y) * 3.28084)).toLocaleString('en-US')} ft more`);
    const balloon = c.balloons.find((_, i) => !run.popped.has(i));
    // The beacon over a ring or a balloon stops at its bottom (specs/43-flight-challenges.md#whats-in-a-course).
    const target: ObjectiveTarget | null = ring
      ? { x: ring.x, z: ring.z, label: `${boat ? 'Gate' : 'Ring'} ${run.next + 1}`, ...(boat ? { preview: c.rings[run.next + 1] } : { top: ring.y - ring.radius }) }
      : c.target
        ? { x: c.target.x, z: c.target.z, label: boat ? (c.id === 'slalom' ? "Ruth's dock" : "Grandma's dock") : 'Landing target', radius: c.target.radius }
        : balloon
          ? { x: balloon.x, z: balloon.z, label: 'Balloon', top: balloon.y - challengeRules.balloonBottom }
          : null;
    return { text: parts.join(' · '), target };
  }

  /** Map markers: trial starts, photo spots and the people with activities. */
  places() {
    return [
      ...this.map.trials.map((t) => ({ x: t.start.x, z: t.start.z, kind: 'trial' as const, done: Boolean(this.progress.trials[t.id]?.medal) })),
      ...this.map.photos.map((p) => ({ x: p.x, z: p.z, kind: 'photo' as const, done: this.progress.photos.includes(p.id) })),
      ...giverIds.filter((id) => !isInstructor(id) || this.coursesOf(id).length).map((id) => ({ x: this.map[id].x, z: this.map[id].z, kind: 'giver' as const, done: !this.hasNews(id) })),
    ];
  }

  journal() {
    const p = this.progress;
    const more = (job: RegularJob) => ` · regulars’ stories ${Math.min(p.regulars?.[job] ?? 0, storyRides(job))} of ${storyRides(job)} · ${rewardStatus(p, job)}`;
    return {
      trials: this.map.trials.map((t) => {
        const rec = p.trials[t.id];
        return rec ? `${t.name}: ${rec.medal ? rec.medal[0].toUpperCase() + rec.medal.slice(1) : 'no medal'} · best ${clockTime(rec.best)}` : `${t.name}: not raced yet`;
      }),
      rescues: p.rescues ? `Biscuit found ${p.rescues} time${p.rescues > 1 ? 's' : ''}` : 'Biscuit is safe at home (for now)',
      pizzas: p.pizzas.delivered ? `${p.pizzas.delivered} pizza${p.pizzas.delivered > 1 ? 's' : ''} delivered · ${p.pizzas.stars} stars · best shift ${p.pizzas.bestShift}${more('pizza')}` : 'No pizzas delivered yet',
      taxi: p.taxi.runs ? `${p.taxi.runs} fare${p.taxi.runs > 1 ? 's' : ''} driven · ${p.taxi.stars} stars · best shift ${p.taxi.bestShift}${more('taxi')}` : 'No fares driven yet',
      missions: missionOrder.some((k) => p.missions[k]) ? `Missions for Sergeant Ogden: ${missionOrder.map((k) => `${missionNames[k]} ${p.missions[k]}`).join(' · ')}` : 'No missions for Sergeant Ogden yet',
      fires: p.fires.runs ? `${p.fires.runs} fire${p.fires.runs > 1 ? 's' : ''} put out · ${p.fires.stars} stars · best shift ${p.fires.bestShift}` : 'No fires put out yet',
      wildfires: p.wildfires?.contained
        ? `${p.wildfires.contained} wildfire${p.wildfires.contained > 1 ? 's' : ''} contained · ${p.wildfires.stars} stars · best ${'★'.repeat(p.wildfires.best)}`
        : 'No wildfires contained yet',
      airAttacks: p.airAttacks?.contained
        ? `${p.airAttacks.contained} air attack${p.airAttacks.contained > 1 ? 's' : ''} contained · ${p.airAttacks.stars} stars · best ${'★'.repeat(p.airAttacks.best)}`
        : 'No air attacks flown yet',
      dangerClose: p.fireSeason?.dangerClose?.runs
        ? `Danger Close: ${p.fireSeason.dangerClose.runs} line${p.fireSeason.dangerClose.runs > 1 ? 's' : ''} laid · ${p.fireSeason.dangerClose.stars} stars · best ${'★'.repeat(p.fireSeason.dangerClose.best)}`
        : 'Danger Close: no lines laid yet',
      burnover: p.fireSeason?.burnover?.runs
        ? `Burnover: ${p.fireSeason.burnover.runs} crew${p.fireSeason.burnover.runs > 1 ? 's' : ''} brought out · ${p.fireSeason.burnover.stars} stars · best ${'★'.repeat(p.fireSeason.burnover.best)}`
        : 'Burnover: nobody brought out yet',
      redFlag: p.fireSeason?.redFlag?.runs
        ? `Red Flag Day: ${p.fireSeason.redFlag.runs} day${p.fireSeason.redFlag.runs > 1 ? 's' : ''} held · ${p.fireSeason.redFlag.stars} stars · best ${'★'.repeat(p.fireSeason.redFlag.best)}`
        : 'Red Flag Day: not flown yet',
      smokejumpers: p.fireSeason?.smokejumpers?.runs
        ? `Smokejumpers: ${p.fireSeason.smokejumpers.runs} jump${p.fireSeason.smokejumpers.runs > 1 ? 's' : ''} · ${p.fireSeason.smokejumpers.stars} stars · best ${'★'.repeat(p.fireSeason.smokejumpers.best)}`
        : 'Smokejumpers: no jumps yet',
      backburn: p.fireSeason?.backburn?.runs
        ? `Backburn: ${p.fireSeason.backburn.runs} ridge${p.fireSeason.backburn.runs > 1 ? 's' : ''} held · ${p.fireSeason.backburn.stars} stars · best ${'★'.repeat(p.fireSeason.backburn.best)}`
        : 'Backburn: not lit yet',
      radio: p.fireSeason?.radio?.runs
        ? `You Have the Radio: ${p.fireSeason.radio.runs} night${p.fireSeason.radio.runs > 1 ? 's' : ''} held · ${p.fireSeason.radio.stars} stars · best ${'★'.repeat(p.fireSeason.radio.best)}`
        : 'You Have the Radio: not yet',
      firstSmoke: p.fireSeason?.firstSmoke?.runs
        ? `First Smoke: ${p.fireSeason.firstSmoke.runs} smoke${p.fireSeason.firstSmoke.runs > 1 ? 's' : ''} found · ${p.fireSeason.firstSmoke.stars} stars · best ${'★'.repeat(p.fireSeason.firstSmoke.best)}`
        : 'First Smoke: not found yet',
      tours: p.tours.runs ? `${p.tours.runs} seaplane tour${p.tours.runs > 1 ? 's' : ''} flown · ${p.tours.stars} stars · best shift ${p.tours.bestShift}` : 'No seaplane tours flown yet',
      drops: p.drops.runs ? `${p.drops.runs} crate${p.drops.runs > 1 ? 's' : ''} dropped · ${p.drops.stars} stars · best shift ${p.drops.bestShift}` : 'No cargo dropped yet',
      ambulance: p.ambulance.runs ? `${p.ambulance.runs} hiker${p.ambulance.runs > 1 ? 's' : ''} rescued · ${p.ambulance.stars} stars · best shift ${p.ambulance.bestShift}` : 'No hikers rescued yet',
      photos: `${p.photos.length} / ${this.map.photos.length}`,
      challenges: this.map.courses.map((c) => {
        const rec = p.challenges[c.id];
        const lidTime = c.id === 'goldenGate' && p.dashRecord ? ` · ${p.dashRecord.name} ${clockTime(p.dashRecord.time)}` : '';
        return rec ? `${c.name}: ${rec.medal ? rec.medal[0].toUpperCase() + rec.medal.slice(1) : 'no medal'} · best ${rec.best} points${lidTime}` : `${c.name}: ${c.voyage ? "not raced" : "not flown"} yet`;
      }),
      canopy: p.canopy
        ? `Canopy Line: ${p.canopy.medal ? p.canopy.medal[0].toUpperCase() + p.canopy.medal.slice(1) : 'no medal'} · best ${p.canopy.best} points · ${clockTime(p.canopy.time)}`
        : 'Canopy Line: not ridden against the clock yet',
      salmon: p.salmon?.fish
        ? `Salmon counts: ${p.salmon.counts} finished · ${p.salmon.fish} coho counted${p.salmon.stars ? ` · best ${'★'.repeat(p.salmon.stars)}` : ''}`
        : 'Salmon counts: none yet (the coho come in winter)',
      hikers: p.hikers?.found ? `Lost hikers brought back: ${p.hikers.found} · best ${'★'.repeat(p.hikers.stars)}` : 'Lost hikers brought back: none yet',
    };
  }
}
