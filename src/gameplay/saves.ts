// Everything the game keeps in the browser, in one list (specs/41-menus.md#your-save): each key,
// what it holds, and what kind of thing it is.
//   progress  what you've done: backed up, restored, and cleared by Start over
//   yours     how you play: your character, car, start place and settings; backed up and
//             restored, kept by Start over
//   device    this browser's own: never backed up, restored or cleared

export type SaveKind = 'progress' | 'yours' | 'device';

export const saveKeys = {
  story: { key: 'anything-simulator.story.v1', kind: 'progress', what: 'The story: missions, items, acorns and discoveries' },
  formula: { key: 'anything-simulator.formula.v1', kind: 'progress', what: 'Your fastest clean Formula practice lap and its replay' },
  laps: { key: 'anything-simulator.laps.v1', kind: 'progress', what: 'Your best lap of Lagunitas Ridge in each vehicle, and its ghost' },
  trialGhosts: { key: 'anything-simulator.trial-ghosts.v1', kind: 'progress', what: 'The ghosts of your best runs on time trials and rally stages' },
  drivingPoints: { key: 'anything-simulator.driving-points.v1', kind: 'progress', what: 'Your driving points and your best chain' },
  activities: { key: 'anything-simulator.activities.v1', kind: 'progress', what: 'Jobs, time trials, challenges and medals' },
  horses: { key: 'anything-simulator.horses.v1', kind: 'progress', what: 'The horses you have tamed' },
  park: { key: 'anything-simulator.park.v1', kind: 'progress', what: "Mesozoic Mountain's story and extras" },
  blackout: { key: 'anything-simulator.blackout.v1', kind: 'progress', what: "How far you are through Mesozoic Mountain's island story, playing alone" },
  islandApache: { key: 'anything-simulator:island-apache', kind: 'progress', what: "The Apache on the island, once you've earned it" },
  photos: { key: 'anything-simulator.photos.v1', kind: 'progress', what: 'The photos you have taken' },
  santa: { key: 'anything-simulator.santa.v1', kind: 'progress', what: "Santa's rescue and the presents delivered" },
  ski: { key: 'anything-simulator.ski.v1', kind: 'progress', what: "Your best runs down Birch's ski runs" },
  mtb: { key: 'anything-simulator.mtb.v1', kind: 'progress', what: "Your best runs down Mt. Tam's downhill mountain bike trails" },
  halloween: { key: 'anything-simulator.halloween.v1', kind: 'progress', what: 'Your best Halloween trick-or-treat candy haul' },
  pumpkinHaul: { key: 'anything-simulator.pumpkin-haul.v1', kind: 'progress', what: 'Your heaviest Bolinas pumpkin haul' },
  cornMaze: { key: 'anything-simulator.corn-maze.v2', kind: 'progress', what: 'Your fastest Bolinas corn maze run through all five punch stations' },
  pumpkinChunkin: { key: 'anything-simulator.pumpkin-chunkin.v1', kind: 'progress', what: "Your best round of pumpkin chunkin' at the Bolinas farm" },
  plow: { key: 'anything-simulator.plow.v1', kind: 'progress', what: "Your best runs at Hal's snowplow routes" },
  rescues: { key: 'anything-simulator.rescues.v1', kind: 'progress', what: "Your hero rescues from Vindicators Viewtower: each one's best medal and time" },
  dipsea: { key: 'anything-simulator.dipsea.v1', kind: 'progress', what: 'Your best places in the Dipsea, with each runner' },
  hero: { key: 'anything-simulator:hero', kind: 'yours', what: 'Your character' },
  car: { key: 'anything-simulator.car.v1', kind: 'yours', what: 'Your car and what it carries' },
  start: { key: 'anything-simulator:start', kind: 'yours', what: 'Where you start' },
  settings: { key: 'anything-simulator:settings', kind: 'yours', what: 'Settings' },
  lobbyName: { key: 'anything-simulator:lobby-name', kind: 'yours', what: 'Your name in a lobby' },
  welcomed: { key: 'anything-simulator:welcomed', kind: 'yours', what: "You've played before, so the menu no longer greets you as new" },
  touchTip: { key: 'anything-simulator:touch-tip', kind: 'device', what: 'The touch controls tip has been shown here' },
  radioTip: { key: 'anything-simulator:radio-tip', kind: 'device', what: 'The car radio tip has been shown here' },
  lobbyToken: { key: 'anything-simulator:lobby-token', kind: 'device', what: "This tab's seat in a lobby (in the tab's session storage)" },
  qualityPicked: { key: 'anything-simulator:quality-picked', kind: 'device', what: 'Whether a graphics level was picked here' },
} as const satisfies Record<string, { key: string; kind: SaveKind; what: string }>;

/** Keys from before the list, and where they live now. */
const moved: Record<string, string> = { 'tamed-horses': saveKeys.horses.key };

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** What a backup file names itself as, and its format's version. */
const file = { game: 'anything-simulator', version: 1 };
/** The longest value a backup may hold, characters (photos are small pictures). */
const longest = 8_000_000;

const list = Object.values(saveKeys);
const kept = (kind: SaveKind) => kind !== 'device';

/** Moves saves from old keys to the list's, once: a newer save under the new key wins. */
export function migrateSaves(storage: SaveStorage | undefined) {
  try {
    for (const [old, now] of Object.entries(moved)) {
      const value = storage?.getItem(old);
      if (value === null || value === undefined) continue;
      if (storage!.getItem(now) === null) storage!.setItem(now, value);
      storage!.removeItem(old);
    }
  } catch {
    // Storage blocked: nothing to move.
  }
}

/** Your progress and your setup, as a file's text to keep somewhere safe. */
export function exportSave(storage: SaveStorage | undefined, now = new Date()) {
  const keys: Record<string, string> = {};
  for (const s of list) {
    if (!kept(s.kind)) continue;
    const value = storage?.getItem(s.key);
    if (value !== null && value !== undefined) keys[s.key] = value;
  }
  return JSON.stringify({ ...file, saved: now.toISOString(), keys });
}

/**
 * A backup file's text put back: its progress replaces this browser's (what it lacks is
 * cleared) and its setup is put in place; this device's own keys stay. Nothing changes if the
 * file isn't a backup of this game.
 */
export function importSave(storage: SaveStorage | undefined, text: string): { ok: true } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "That file isn't a saved game" };
  }
  const p = parsed as { game?: unknown; version?: unknown; keys?: unknown } | null;
  // An array of keys would read as none at all and clear every bit of progress.
  if (
    !p ||
    typeof p !== 'object' ||
    p.game !== file.game ||
    typeof p.version !== 'number' ||
    !(p.version >= 1) ||
    !p.keys ||
    typeof p.keys !== 'object' ||
    Array.isArray(p.keys)
  )
    return { ok: false, reason: "That file isn't a saved game" };
  if (p.version > file.version) return { ok: false, reason: 'That save is from a newer version of the game' };
  const entries = Object.entries(p.keys as Record<string, unknown>);
  const known = new Set<string>(list.filter((s) => kept(s.kind)).map((s) => s.key));
  for (const [key, value] of entries) if (!known.has(key) || typeof value !== 'string' || value.length > longest) return { ok: false, reason: "That file isn't a saved game" };
  if (!storage) return { ok: false, reason: "This browser can't save" };
  try {
    for (const s of list) if (s.kind === 'progress' && !(s.key in (p.keys as object))) storage.removeItem(s.key);
    for (const [key, value] of entries) storage.setItem(key, value as string);
  } catch {
    return { ok: false, reason: "This browser couldn't store the save" };
  }
  return { ok: true };
}

/** Start over: every bit of progress cleared; your character, car, settings and this device's keys kept. */
export function resetProgress(storage: SaveStorage | undefined) {
  try {
    for (const s of list) if (s.kind === 'progress') storage?.removeItem(s.key);
  } catch {
    // Storage blocked: nothing saved to clear.
  }
}

/**
 * Whether asking the browser to keep the save (`navigator.storage.persist`) would ask the player
 * in a prompt: Firefox's own engine does, and the prompt then blocks capturing the mouse as Play
 * is pressed. Elsewhere the browser decides by itself. Firefox on iOS is WebKit and doesn't ask.
 */
export function asksBeforeKeeping(userAgent: string) {
  return /\bFirefox\//.test(userAgent);
}
