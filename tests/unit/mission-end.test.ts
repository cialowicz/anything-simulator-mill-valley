import { describe, expect, it } from 'vitest';
import { askAgain, EndKey, endRules, firstRunning, travelQuestion } from '../../src/gameplay/mission-end';

const running = (name: string) => {
  const r = { name, ended: 0, end: () => r.ended++ };
  return r;
};

describe('ending what’s running (specs/24-activities.md#ending-early)', () => {
  it('asks on the first X and ends on the second, within a few seconds', () => {
    const key = new EndKey();
    const pizza = running('the pizza shift');
    expect(key.press(10, null)).toBeNull();
    expect(key.press(10, pizza)).toBe('asked');
    expect(pizza.ended).toBe(0);
    expect(key.press(10 + endRules.again - 0.1, pizza)).toBe('ended');
    expect(pizza.ended).toBe(1);
    // Asked afresh after that.
    expect(key.press(11 + endRules.again, pizza)).toBe('asked');
  });

  it('asks again once the moment has passed, or for something else', () => {
    const key = new EndKey();
    const pizza = running('the pizza shift');
    const trial = running('Miller Avenue Sprint');
    expect(key.press(0, pizza)).toBe('asked');
    expect(key.press(endRules.again + 0.1, pizza)).toBe('asked');
    expect(key.press(endRules.again + 0.5, trial)).toBe('asked');
    expect(pizza.ended + trial.ended).toBe(0);
  });

  it('picks the first thing running, and says what ends', () => {
    const story = running('the island story');
    expect(firstRunning([null, story, running('Cascade Run')])).toBe(story);
    expect(firstRunning([null, null])).toBeNull();
    expect(travelQuestion('the island story')).toBe('Fast travel ends the island story. End it and go?');
    expect(askAgain('the pizza shift', false)).toBe('Press X again to end the pizza shift');
    expect(askAgain('the pizza shift', true)).toBe('Tap End again to end the pizza shift');
  });
});
