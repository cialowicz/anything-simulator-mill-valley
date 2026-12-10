// The first visit: the menu opens on Stories with New here? (specs/41-menus.md#the-first-visit), and the touch controls tip.
import { describe, expect, it } from 'vitest';
import { firstVisit, needsTouchTip, touchTipShown, welcome } from '../../src/gameplay/first-run';
import { saveKeys } from '../../src/gameplay/saves';

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe('the first visit', () => {
  // The menu said "Free roam" and never mentioned the story (finding 8.1).
  it('offers how to start once, to someone who has not begun the story', () => {
    const storage = new Memory();
    expect(firstVisit(storage, 'meet')).toBe(true);
    welcome(storage);
    expect(storage.getItem(saveKeys.welcomed.key)).toBe('1');
    expect(firstVisit(storage, 'meet')).toBe(false);
    // Someone already into the story isn't asked, saved choice or not.
    expect(firstVisit(new Memory(), 'scout')).toBe(false);
    // With storage blocked, nobody is asked twice in a visit, and nothing throws.
    expect(firstVisit(undefined, 'meet')).toBe(true);
  });

  // Touch players got no help: the Controls tab lists keys and the mouse (finding 8.2).
  it('shows the touch controls tip once per device', () => {
    const storage = new Memory();
    expect(needsTouchTip(storage)).toBe(true);
    touchTipShown(storage);
    expect(needsTouchTip(storage)).toBe(false);
    expect(saveKeys.touchTip.kind).toBe('device');
  });
});
