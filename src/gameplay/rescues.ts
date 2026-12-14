// Rescues from Vindicators Viewtower's Mission Room (specs/57-rescues.md): eighteen, three for
// each hero; their medals, Nova's choice of which to hand you, and what's saved.
import type { Medal } from './activities';
import { heroIds, type HeroId } from './heroes';
import { saveKeys } from './saves';

export const rescueRules = {
  storageKey: saveKeys.rescues.key,
  /**
   * Getting there (specs/57-rescues.md#every-rescue): the straight line from the Mission Room at
   * `speed` m/s plus `extra` s; you've arrived within `arrive` m of the scene.
   */
  travel: { speed: 15, extra: 60, arrive: 400 },
  /** The scene clears once you're this far from it, after. */
  clear: 200,
  /** The way out of the tower: the objective points you to the elevator and the launcher within `reach` m of its axis. */
  tower: { reach: 70 },
};

export type RescueId =
  | 'capsized'
  | 'canopyLine'
  | 'duxbury'
  | 'quake'
  | 'bus'
  | 'trees'
  | 'truck'
  | 'crane'
  | 'horses'
  | 'pileup'
  | 'gym'
  | 'marina'
  | 'rockslide'
  | 'fog'
  | 'firebreak'
  | 'roof'
  | 'stinson'
  | 'lights';

export interface RescueInfo {
  id: RescueId;
  hero: HeroId;
  name: string;
  /** Where it is, for the board. */
  where: string;
  /** What Nova says has happened. */
  brief: string;
  /** Just down the road: no launch to it, and Nova sends you to the garage instead. */
  drive?: boolean;
}

/** All eighteen, each hero's three in order (specs/57-rescues.md#the-rescues). */
export const rescueList: readonly RescueInfo[] = [
  { id: 'capsized', hero: 'steelsuit', name: 'Capsized in the Bay', where: 'Richardson Bay, off Sausalito', brief: 'A sailboat’s gone over off Sausalito. Three sailors in the water, and it’s cold out there.' },
  { id: 'canopyLine', hero: 'steelsuit', name: 'Stuck on the Canopy Line', where: 'Muir Woods', brief: 'A zip line’s brake has jammed in Muir Woods. Riders are hanging up in the redwoods.' },
  { id: 'duxbury', hero: 'steelsuit', name: 'Adrift off Duxbury Reef', where: 'Duxbury Point', brief: 'A tour yacht’s lost its engines in the fog, drifting for Duxbury Reef.' },
  { id: 'quake', hero: 'hangreen', name: 'Earthquake at Tam High', where: 'Tamalpais High School', brief: 'A quake at Tam High. Cars have tipped onto people beside the school.' },
  { id: 'bus', hero: 'hangreen', name: 'Bus on the Brink', where: 'Panoramic Highway', brief: 'A school bus has skidded off Panoramic Highway. It’s hanging over the edge.' },
  { id: 'trees', hero: 'hangreen', name: 'Trees Down on Bolinas Road', where: 'Fairfax-Bolinas Road', brief: 'The storm’s dropped trees across Bolinas Road, and an ambulance is stuck behind them.', drive: true },
  { id: 'truck', hero: 'webshot', name: 'Runaway Truck', where: 'Into Mill Valley', brief: 'A delivery truck’s brakes have failed at the top of the hill into town.' },
  { id: 'crane', hero: 'webshot', name: 'Crane Collapse', where: 'Downtown Larkspur', brief: 'A crane’s cable has snapped in downtown Larkspur. Steel beams are slipping off over the sidewalk.' },
  { id: 'horses', hero: 'webshot', name: 'Loose Horses', where: 'Horse Hill', brief: 'The fence is down at Horse Hill, and six horses are wandering toward the road.' },
  { id: 'pileup', hero: 'wolfclaw', name: 'Pile-up in the Smoke', where: 'Shoreline Highway', brief: 'A brush fire’s caused a pile-up on Shoreline Highway. Drivers are trapped in the smoke.' },
  { id: 'gym', hero: 'wolfclaw', name: 'Fire at Redwood High', where: 'Redwood High School, Larkspur', brief: 'The gym at Redwood High is on fire, with students shut in behind jammed doors.' },
  { id: 'marina', hero: 'wolfclaw', name: 'Tangled at the Marina', where: 'Schoonmaker Point Marina', brief: 'Sea lions are tangled in a fishing net among the docks at Schoonmaker Point.' },
  { id: 'rockslide', hero: 'eyeblast', name: 'Rockslide on the Grade', where: 'Old Railroad Grade', brief: 'A rockslide’s cut off hikers on the Old Railroad Grade.' },
  { id: 'fog', hero: 'eyeblast', name: 'Lost in the Fog', where: 'Above Pantoll', brief: 'Hikers have lost the trail in thick fog above Pantoll, near the cliffs.' },
  { id: 'firebreak', hero: 'eyeblast', name: 'Firebreak on Homestead Hill', where: 'Homestead Hill', brief: 'A grass fire is creeping up Homestead Hill toward four hikers on top.' },
  { id: 'roof', hero: 'billionaire', name: 'Fire on the Roof', where: 'Downtown', brief: 'A fire downtown has trapped people on a roof.' },
  { id: 'stinson', hero: 'billionaire', name: 'Snagged above Stinson', where: 'Above Stinson Beach', brief: 'Paragliders are caught in the treetops above Stinson Beach.' },
  { id: 'lights', hero: 'billionaire', name: 'Lights in the Dark', where: 'Above Lake Lagunitas', brief: 'Three hikers are lost on Mt. Tam’s north side, in the dark.' },
];

export const rescueById = new Map(rescueList.map((r) => [r.id, r]));

export interface RescueProgress {
  /** Each rescue's best medal, and the best time (s on the scene) for that medal. */
  best: Partial<Record<RescueId, { medal: Medal; time: number }>>;
  /** The rescue each hero played last, for Nova's turns. */
  last: Partial<Record<HeroId, RescueId>>;
}

const medalRank: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };
const medals: Medal[] = ['bronze', 'silver', 'gold'];

/**
 * The medal for a rescue (specs/57-rescues.md#every-rescue): everyone saved with half the
 * rescue's time left is gold, a quarter silver, else bronze; half saved is bronze, fewer none.
 * Each slip costs a step, down to bronze.
 */
export function rescueMedal(r: { saved: number; total: number; left: number; limit: number; slips: number }): Medal | null {
  let medal: Medal | null;
  if (r.saved >= r.total) medal = r.left >= r.limit / 2 ? 'gold' : r.left >= r.limit / 4 ? 'silver' : 'bronze';
  else medal = r.saved * 2 >= r.total ? 'bronze' : null;
  if (!medal) return null;
  return medals[Math.max(0, medalRank[medal] - 1 - r.slips)];
}

/** Whether `hero` has gold in all three of his rescues: Chrome and Neon at the Suit Station (specs/57-rescues.md#rewards). */
export function rewardPaints(progress: RescueProgress, hero: HeroId) {
  return rescueList.filter((r) => r.hero === hero).every((r) => progress.best[r.id]?.medal === 'gold');
}

/** Whether every rescue is won, any medal: the Vindicators badge (specs/57-rescues.md#rewards). */
export function allRescuesWon(progress: RescueProgress) {
  return rescueList.every((r) => progress.best[r.id]);
}

/** Seconds allowed to reach a scene `distance` m (straight) from the Mission Room. */
export function travelAllowance(distance: number) {
  return distance / rescueRules.travel.speed + rescueRules.travel.extra;
}

/**
 * The rescue Nova hands `hero` (specs/57-rescues.md#nova-and-the-rescue-board): his first not
 * yet won, then the one with his lowest medal, then (all gold) the one after the last played.
 * Only those `built`; null for a Human or a hero with none.
 */
export function novaPick(hero: HeroId | null, progress: RescueProgress, built: readonly RescueId[]): RescueId | null {
  if (!hero) return null;
  const his = rescueList.filter((r) => r.hero === hero && built.includes(r.id)).map((r) => r.id);
  if (!his.length) return null;
  const unwon = his.find((id) => !progress.best[id]);
  if (unwon) return unwon;
  const rank = (id: RescueId) => medalRank[progress.best[id]!.medal];
  const lowest = Math.min(...his.map(rank));
  if (lowest < medalRank.gold) return his.find((id) => rank(id) === lowest)!;
  const last = progress.last[hero];
  const i = last ? his.indexOf(last) : -1;
  return his[(i + 1) % his.length];
}

/** Records a rescue won: true if it's a new best (a better medal, or the same one faster). Always its hero's last played. */
export function recordRescue(progress: RescueProgress, id: RescueId, medal: Medal, time: number): boolean {
  const info = rescueById.get(id)!;
  progress.last[info.hero] = id;
  const old = progress.best[id];
  if (old && (medalRank[old.medal] > medalRank[medal] || (old.medal === medal && old.time <= time))) return false;
  progress.best[id] = { medal, time };
  return true;
}

/** A time, s, as the board and the journal show it: 2:05. */
export function rescueClock(s: number) {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** The journal's lines (specs/57-rescues.md#activities-journal-and-saving): each rescue won, its best medal and time. */
export function rescueJournal(progress: RescueProgress): string[] {
  return rescueList.flatMap((r) => {
    const b = progress.best[r.id];
    return b ? [`${r.name} · ${b.medal[0].toUpperCase()}${b.medal.slice(1)} · ${rescueClock(b.time)}`] : [];
  });
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadRescueProgress(storage: StorageLike | undefined): RescueProgress {
  const progress: RescueProgress = { best: {}, last: {} };
  let raw: unknown;
  try {
    raw = JSON.parse(storage?.getItem(rescueRules.storageKey) ?? 'null');
  } catch {
    return progress;
  }
  if (!raw || typeof raw !== 'object') return progress;
  const r = raw as { best?: Record<string, { medal?: unknown; time?: unknown }>; last?: Record<string, unknown> };
  for (const [id, b] of Object.entries(r.best ?? {})) {
    if (!rescueById.has(id as RescueId) || !b || typeof b !== 'object') continue;
    if (!medals.includes(b.medal as Medal) || typeof b.time !== 'number' || !(b.time >= 0) || !Number.isFinite(b.time)) continue;
    progress.best[id as RescueId] = { medal: b.medal as Medal, time: b.time };
  }
  for (const h of heroIds) {
    const id = r.last?.[h];
    if (typeof id === 'string' && rescueById.get(id as RescueId)?.hero === h) progress.last[h] = id as RescueId;
  }
  return progress;
}

export function saveRescueProgress(storage: StorageLike | undefined, progress: RescueProgress) {
  try {
    storage?.setItem(rescueRules.storageKey, JSON.stringify(progress));
  } catch {
    // Storage full or blocked: the rescue still counted for this visit.
  }
}
