// Co-op's one party save: the story's progress shared by everyone in the lobby, merged from
// what each device sends, checked, and kept on the server. Only erasable TypeScript and .ts
// imports, so Node runs it as is. See specs/31-multiplayer.md#co-op.

/** The story's missions, in order (the same as `stepIds` in src/gameplay/story.ts). */
export const partySteps = ['meet', 'scout', 'report', 'samples', 'gear', 'defend', 'source', 'nest', 'home', 'done'] as const;
export type PartyStep = (typeof partySteps)[number];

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
  /** Hold the Line: Coach Sam has called the wave. */
  rallied?: boolean;
}

export const freshParty = (): PartyProgress => ({ step: 'meet', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [], found: [] });

const count = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/**
 * `a` and `b` together: the later mission, with its slime count (the higher on the same
 * mission); sightings, acorns and discoveries joined. No first-aid kits: they're each player's.
 */
export function mergeProgress(a: PartyProgress, b: PartyProgress): PartyProgress {
  const ra = a.run ?? 0,
    rb = b.run ?? 0;
  if (ra !== rb) return structuredClone(rb > ra ? b : a);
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
    ...(step === 'defend' && ((a.step === 'defend' && a.rallied) || (b.step === 'defend' && b.rallied)) ? { rallied: true } : {}),
  };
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
  return {
    step: p.step as PartyStep,
    sightings: union(p.sightings as number[], []),
    items: { goo: items.goo as number, firstAid: 0 },
    acorns: union(p.acorns as number[], []),
    found: union(p.found as string[], []),
    ...(p.run ? { run: p.run as number } : {}),
    ...(p.step === 'defend' && p.rallied === true ? { rallied: true } : {}),
  };
}
