// The first visit: how to start, and the touch controls tip (specs/41-menus.md#the-first-visit).
import { describe, expect, it } from 'vitest';
import { firstVisit, howToPlay, needsTouchTip, touchTipShown, welcome } from '../../src/gameplay/first-run';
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

  // The choice only showed once, so a returning player had to find the Activities tab (specs/41-menus.md#how-to-play).
  it('asks how to play every time: new players are greeted, and the story card follows the story', () => {
    const storage = new Memory();
    expect(howToPlay(storage, 'meet')).toEqual({ prompt: 'New here? How would you like to start?', story: { label: 'The story', note: 'Monsters are coming. Mayor Rosa needs you.' } });
    welcome(storage);
    expect(howToPlay(storage, 'meet').prompt).toBe('How would you like to play?');
    expect(howToPlay(storage, 'meet').story.label).toBe('The story');
    // Into the story: carry on with it, chosen before or not.
    expect(howToPlay(new Memory(), 'scout')).toEqual({ prompt: 'How would you like to play?', story: { label: 'Continue the story', note: 'Pick up where you left off.' } });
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
