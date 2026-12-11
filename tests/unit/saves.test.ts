// Everything the game keeps in the browser, in one list (specs/41-menus.md#your-save).
import { describe, expect, it } from 'vitest';
import { asksBeforeKeeping, exportSave, importSave, migrateSaves, resetProgress, saveKeys } from '../../src/gameplay/saves';
import { loadTamed } from '../../src/gameplay/horses';
import { loadProgress, storyRules } from '../../src/gameplay/story';
import { activityRules } from '../../src/gameplay/activities';

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

const all = Object.values(saveKeys);

describe('the save', () => {
  // `tamed-horses` was unprefixed, on an origin other GitHub Pages sites share (finding 6.33).
  it('keeps every key under the game’s own name, one list for all of them', () => {
    for (const s of all) expect(s.key).toMatch(/^anything-simulator[.:]/);
    expect(new Set(all.map((s) => s.key)).size).toBe(all.length);
    // The story and activities read their keys from the list.
    expect(storyRules.storageKey).toBe(saveKeys.story.key);
    expect(activityRules.storageKey).toBe(saveKeys.activities.key);
  });

  it('moves tamed horses from the old unprefixed key, once', () => {
    const storage = new Memory();
    storage.setItem('tamed-horses', '["comet"]');
    migrateSaves(storage);
    expect(storage.getItem('tamed-horses')).toBeNull();
    expect(storage.getItem(saveKeys.horses.key)).toBe('["comet"]');
    // A newer save under the new key isn't overwritten by an old one left behind.
    storage.setItem('tamed-horses', '[]');
    migrateSaves(storage);
    expect(storage.getItem(saveKeys.horses.key)).toBe('["comet"]');
    expect(loadTamed(storage)).toEqual(['comet']);
  });

  // Safari can delete a site's data after a week without a visit (finding 8.5).
  it('backs up your progress and your looks, but not this device’s lobby seat, and restores them', () => {
    const storage = new Memory();
    storage.setItem(saveKeys.story.key, JSON.stringify({ step: 'gear', sightings: [0, 1, 2], items: { goo: 0, firstAid: 1 }, acorns: [3], found: ['a'] }));
    storage.setItem(saveKeys.hero.key, '{"name":"Alex"}');
    storage.setItem(saveKeys.lobbyToken.key, 'secret');
    const file = exportSave(storage, new Date('2026-12-01T10:00:00Z'));
    const parsed = JSON.parse(file);
    expect(parsed.game).toBe('anything-simulator');
    expect(Object.keys(parsed.keys).sort()).toEqual([saveKeys.hero.key, saveKeys.story.key].sort());
    // On another device (or after Safari cleared it), with some other progress there.
    const other = new Memory();
    other.setItem(saveKeys.activities.key, '{"pizzas":{"delivered":3}}');
    other.setItem(saveKeys.lobbyToken.key, 'mine');
    expect(importSave(other, file)).toEqual({ ok: true });
    expect(loadProgress(other).step).toBe('gear');
    expect(other.getItem(saveKeys.hero.key)).toBe('{"name":"Alex"}');
    // Restoring replaces the progress: what the backup didn't have is gone. The seat stays.
    expect(other.getItem(saveKeys.activities.key)).toBeNull();
    expect(other.getItem(saveKeys.lobbyToken.key)).toBe('mine');
  });

  it('refuses a file that isn’t a save, and changes nothing', () => {
    const storage = new Memory();
    storage.setItem(saveKeys.story.key, '{"step":"scout"}');
    for (const bad of ['', 'nonsense', '{}', '{"game":"other","keys":{}}', JSON.stringify({ game: 'anything-simulator', version: 1, keys: { 'tamed-horses': '[]' } }), JSON.stringify({ game: 'anything-simulator', version: 1, keys: { [saveKeys.story.key]: 5 } }),
      // An array of keys would have cleared every bit of progress; a version below 1 was never written.
      JSON.stringify({ game: 'anything-simulator', version: 1, keys: [] }),
      JSON.stringify({ game: 'anything-simulator', version: -1, keys: {} }),
      JSON.stringify({ game: 'anything-simulator', version: 0, keys: {} }),
    ]) {
      expect(importSave(storage, bad).ok, bad).toBe(false);
      expect(storage.getItem(saveKeys.story.key)).toBe('{"step":"scout"}');
    }
  });

  it('starts over: progress gone, your looks, car, settings and seat kept', () => {
    const storage = new Memory();
    for (const s of all) storage.setItem(s.key, 'x');
    resetProgress(storage);
    for (const s of all) expect(storage.getItem(s.key) === null, s.key).toBe(s.kind === 'progress');
  });
});

// Asking the browser to keep the save (specs/41-menus.md#your-save): Firefox asked in a prompt
// as Play captured the mouse, and the prompt blocked it (every Firefox browser test that resumed
// play failed from 668ec0f on).
describe('asking to keep the save', () => {
  it('asks where the browser decides by itself, and not in Firefox, which would prompt', () => {
    const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:135.0) Gecko/20100101 Firefox/135.0';
    const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
    const safari = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
    const firefoxIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/135.0 Mobile/15E148 Safari/605.1.15';
    expect(asksBeforeKeeping(firefox)).toBe(true);
    expect(asksBeforeKeeping(chrome)).toBe(false);
    expect(asksBeforeKeeping(safari)).toBe(false);
    // Firefox on iOS is WebKit underneath: it decides as Safari does.
    expect(asksBeforeKeeping(firefoxIos)).toBe(false);
  });
});
