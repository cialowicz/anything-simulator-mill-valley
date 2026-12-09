// Co-op's one party save: the story's progress shared by everyone in the lobby, merged from
// what each device sends, checked, and kept on the server. Only erasable TypeScript and .ts
// imports, so Node runs it as is. See specs/31-multiplayer.md#co-op.

/** The story's missions, in order (the same as `stepIds` in src/gameplay/story.ts). */
export const partySteps = ['meet', 'scout', 'report', 'samples', 'gear', 'defend', 'source', 'nest', 'home', 'done', 'sea', 'glow', 'pools', 'boat', 'bay', 'dive', 'mother', 'homecoming', 'over'] as const;
export type PartyStep = (typeof partySteps)[number];

/** Santa's rescue, in order (the same as `santaSteps` in src/gameplay/santa.ts), and how many reindeer. */
export const partySantaSteps = ['meet', 'santa', 'reindeer', 'runners', 'fix', 'ready'] as const;
export type PartySantaStep = (typeof partySantaSteps)[number];
const reindeer = 8;
/** How many fights there are on the climb up the grade (src/gameplay/climb.ts). */
const climbFights = 4;
/** How many green glows there are on Glow Watch (specs/49-the-tide-things.md#glow-watch). */
const glowCount = 3;
/** The missions whose giver's talk starts them: Coach Sam's wave, Frank's watch. */
const rallySteps: readonly PartyStep[] = ['defend', 'glow', 'pools', 'boat', 'dive', 'mother'];
/** How many egg clusters there are on Tide Pools (specs/49-the-tide-things.md#tide-pools). */
const eggCount = 3;
/** Run the Bay's rafts (specs/49-the-tide-things.md#run-the-bay). */
const raftCount = 3;
/** The Dive's pods (specs/49-the-tide-things.md#the-dive). */
const podCount = 3;

/** Santa's rescue for the party (specs/48-seasons.md#santa): its step, and the reindeer home. Delivery rounds stay each player's. */
export interface PartySanta {
  step: PartySantaStep;
  found: number[];
}

export interface PartyProgress {
  step: PartyStep;
  sightings: number[];
  items: { goo: number; firstAid: number };
  acorns: number[];
  found: string[];
  /**
   * How many times the host has started the party's story over. A later run replaces an
   * earlier one outright: merged, a device's old progress would undo the restart.
   */
  run?: number;
  /** Hold the Line: Coach Sam has called the wave. Glow Watch: Frank has briefed you. Tide Pools: Coach Sam has. */
  rallied?: boolean;
  /** The Nest: the fights won on the climb up the grade (the same as in src/gameplay/climb.ts). */
  climb?: number[];
  /** Glow Watch: the green glows spotted. */
  glows?: number[];
  /** Tide Pools: the egg clusters smashed. */
  eggs?: number[];
  /** Run the Bay: the rafts sunk. */
  rafts?: number[];
  /** The Dive: the pods popped. */
  pods?: number[];
  /** The Tide Mother: the stages won (1–2). */
  tide?: number;
  /** The Last Clutch up Redwood Creek smashed, at any step after Tide Pools (specs/55-muir-woods.md#the-last-clutch). */
  clutch?: true;
  /** Santa's rescue, once anyone has started it in co-op. It isn't the story: starting the story over keeps it. */
  santa?: PartySanta;
}

export const freshParty = (): PartyProgress => ({ step: 'meet', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [], found: [] });

/** After Tide Pools, when the Last Clutch can be up the creek. */
const afterPools = (step: PartyStep) => partySteps.indexOf(step) > partySteps.indexOf('pools');
const count = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/**
 * `a` and `b` together: the later mission, with its slime count (the higher on the same
 * mission); sightings, acorns and discoveries joined. No first-aid kits: they're each player's.
 */
export function mergeProgress(a: PartyProgress, b: PartyProgress): PartyProgress {
  const ra = a.run ?? 0,
    rb = b.run ?? 0;
  const santa = mergeSanta(a.santa, b.santa);
  if (ra !== rb) {
    const later = structuredClone(rb > ra ? b : a);
    delete later.santa;
    return { ...later, ...(santa ? { santa } : {}) };
  }
  const ia = partySteps.indexOf(a.step),
    ib = partySteps.indexOf(b.step);
  const step = ib > ia ? b.step : a.step;
  const goo = ia === ib ? Math.max(a.items.goo, b.items.goo) : ib > ia ? b.items.goo : a.items.goo;
  return {
    step,
    sightings: union(a.sightings, b.sightings),
    items: { goo, firstAid: 0 },
    acorns: union(a.acorns, b.acorns),
    found: union(a.found, b.found),
    ...(ra ? { run: ra } : {}),
    ...(rallySteps.includes(step) && ((a.step === step && a.rallied) || (b.step === step && b.rallied)) ? { rallied: true } : {}),
    ...mergeClimb(step, a, b),
    ...mergeSet('glows', 'glow', step, a, b),
    ...mergeSet('eggs', 'pools', step, a, b),
    ...mergeSet('rafts', 'bay', step, a, b),
    ...mergeSet('pods', 'dive', step, a, b),
    ...mergeTide(step, a, b),
    ...(afterPools(step) && (a.clutch || b.clutch) ? { clutch: true as const } : {}),
    ...(santa ? { santa } : {}),
  };
}

/** A mission's set (the glows spotted on Glow Watch, the clusters smashed on Tide Pools), from either, on that mission only. */
function mergeSet<K extends 'glows' | 'eggs' | 'rafts' | 'pods'>(key: K, on: PartyStep, step: PartyStep, a: PartyProgress, b: PartyProgress): Partial<Record<K, number[]>> {
  if (step !== on) return {};
  const seen = union(a.step === on ? (a[key] ?? []) : [], b.step === on ? (b[key] ?? []) : []).sort((x, y) => x - y);
  return seen.length ? ({ [key]: seen } as Partial<Record<K, number[]>>) : {};
}

/** The Tide Mother's stages won, the furthest of either, on that mission only. */
function mergeTide(step: PartyStep, a: PartyProgress, b: PartyProgress): { tide?: number } {
  if (step !== 'mother') return {};
  const won = Math.max(a.step === 'mother' ? (a.tide ?? 0) : 0, b.step === 'mother' ? (b.tide ?? 0) : 0);
  return won ? { tide: won } : {};
}

/** The fights won on the climb, from either, on The Nest only. */
function mergeClimb(step: PartyStep, a: PartyProgress, b: PartyProgress): { climb?: number[] } {
  if (step !== 'nest') return {};
  const won = union(a.step === 'nest' ? (a.climb ?? []) : [], b.step === 'nest' ? (b.climb ?? []) : []).sort((x, y) => x - y);
  return won.length ? { climb: won } : {};
}

/** Two rescues together: the later step, and every reindeer either has home. */
export function mergeSanta(a: PartySanta | undefined, b: PartySanta | undefined): PartySanta | undefined {
  if (!a || !b) return a || b ? structuredClone((a ?? b)!) : undefined;
  const step = partySantaSteps.indexOf(b.step) > partySantaSteps.indexOf(a.step) ? b.step : a.step;
  return { step, found: union(a.found, b.found).sort((x, y) => x - y) };
}

/** A rescue in `v`, checked, or null. */
export function parseSanta(v: unknown): PartySanta | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const s = v as Record<string, unknown>;
  if (!partySantaSteps.includes(s.step as PartySantaStep)) return null;
  if (!Array.isArray(s.found) || s.found.length > reindeer || !s.found.every((i) => count(i, reindeer - 1))) return null;
  return { step: s.step as PartySantaStep, found: union(s.found as number[], []).sort((x, y) => x - y) };
}

/** The party's progress in `v` (a save, or a device's message), or null if it isn't one. */
export function parseParty(v: unknown): PartyProgress | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const p = v as Record<string, unknown>;
  if (!partySteps.includes(p.step as PartyStep)) return null;
  const items = p.items as Record<string, unknown> | undefined;
  if (!items || !count(items.goo, 999) || !count(items.firstAid ?? 0, 999)) return null;
  if (!Array.isArray(p.sightings) || p.sightings.length > 3 || !p.sightings.every((s) => count(s, 2))) return null;
  if (!Array.isArray(p.acorns) || p.acorns.length > 999 || !p.acorns.every((s) => count(s, 999))) return null;
  if (!Array.isArray(p.found) || p.found.length > 999 || !p.found.every((s) => typeof s === 'string' && s.length <= 64)) return null;
  if (p.run !== undefined && !count(p.run, 1e6)) return null;
  if (p.rallied !== undefined && typeof p.rallied !== 'boolean') return null;
  if (p.climb !== undefined && (!Array.isArray(p.climb) || p.climb.length > climbFights || !p.climb.every((c) => count(c, climbFights - 1)))) return null;
  if (p.glows !== undefined && (!Array.isArray(p.glows) || p.glows.length > glowCount || !p.glows.every((c) => count(c, glowCount - 1)))) return null;
  if (p.eggs !== undefined && (!Array.isArray(p.eggs) || p.eggs.length > eggCount || !p.eggs.every((c) => count(c, eggCount - 1)))) return null;
  if (p.rafts !== undefined && (!Array.isArray(p.rafts) || p.rafts.length > raftCount || !p.rafts.every((c) => count(c, raftCount - 1)))) return null;
  if (p.pods !== undefined && (!Array.isArray(p.pods) || p.pods.length > podCount || !p.pods.every((c) => count(c, podCount - 1)))) return null;
  if (p.tide !== undefined && !count(p.tide, 2)) return null;
  if (p.clutch !== undefined && p.clutch !== true) return null;
  const santa = p.santa === undefined ? undefined : parseSanta(p.santa);
  if (santa === null) return null;
  return {
    step: p.step as PartyStep,
    sightings: union(p.sightings as number[], []),
    items: { goo: items.goo as number, firstAid: 0 },
    acorns: union(p.acorns as number[], []),
    found: union(p.found as string[], []),
    ...(p.run ? { run: p.run as number } : {}),
    ...(rallySteps.includes(p.step as PartyStep) && p.rallied === true ? { rallied: true } : {}),
    ...(p.step === 'nest' && Array.isArray(p.climb) && p.climb.length ? { climb: union(p.climb as number[], []) } : {}),
    ...(p.step === 'glow' && Array.isArray(p.glows) && p.glows.length ? { glows: union(p.glows as number[], []) } : {}),
    ...(p.step === 'pools' && Array.isArray(p.eggs) && p.eggs.length ? { eggs: union(p.eggs as number[], []) } : {}),
    ...(p.step === 'bay' && Array.isArray(p.rafts) && p.rafts.length ? { rafts: union(p.rafts as number[], []) } : {}),
    ...(p.step === 'dive' && Array.isArray(p.pods) && p.pods.length ? { pods: union(p.pods as number[], []) } : {}),
    ...(p.step === 'mother' && p.tide ? { tide: p.tide as number } : {}),
    ...(afterPools(p.step as PartyStep) && p.clutch === true ? { clutch: true as const } : {}),
    ...(santa ? { santa } : {}),
  };
}
