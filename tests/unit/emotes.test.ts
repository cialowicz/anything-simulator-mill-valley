import { describe, expect, it } from 'vitest';
import { Emotes, emoteRules, emotes } from '../../src/gameplay/emotes';

const free = { free: true, moving: false };

describe('emotes', () => {
  it('Z opens the picker, a number picks one, and the picker closes by itself', () => {
    const e = new Emotes();
    expect(e.pick(1)).toBe(false);
    e.open();
    expect(e.picking).toBe(true);
    expect(e.pick(3)).toBe(true);
    expect(e.shown).toBe('cheer');
    expect(e.picking).toBe(false);
    const f = new Emotes();
    f.open();
    f.update(emoteRules.menu + 0.1, free);
    expect(f.picking).toBe(false);
    expect(f.pick(1)).toBe(false);
    // Only 1 to 4.
    f.open();
    expect(f.pick(5)).toBe(false);
    expect(f.picking).toBe(true);
  });

  it('plays each for its time, then stops', () => {
    for (const kind of emotes) {
      const e = new Emotes();
      e.play(kind);
      e.update(emoteRules.last[kind] - 0.05, free);
      expect(e.shown).toBe(kind);
      e.update(0.1, free);
      expect(e.shown).toBeNull();
    }
  });

  it('stops when you walk off, get in something or are knocked down', () => {
    const walk = new Emotes();
    walk.play('wave');
    walk.update(0.1, { free: true, moving: true });
    expect(walk.shown).toBeNull();
    const busy = new Emotes();
    busy.play('point');
    busy.update(0.1, { free: false, moving: false });
    expect(busy.shown).toBeNull();
    // And can't start then.
    busy.open();
    busy.update(0.1, { free: false, moving: false });
    expect(busy.picking).toBe(false);
  });

  it('names its picker for the prompt', () => {
    expect(Emotes.menuText()).toBe('1 Wave · 2 Point · 3 Cheer · 4 Hands up');
  });
});
