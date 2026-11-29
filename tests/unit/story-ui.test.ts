import { describe, expect, it } from 'vitest';
import { dialogueKey } from '../../src/engine/story-ui';

const key = (code: string, repeat = false) => ({ code, repeat });

describe('keys in a conversation', () => {
  it('moves on one line for each press of E, Space or Enter', () => {
    for (const code of ['KeyE', 'Space', 'Enter']) expect(dialogueKey(key(code), false)).toBe('next');
  });

  // E opens the conversation: held a moment too long, it ran through every line and agreed
  // to the mission unread.
  it('swallows a held key rather than running through the lines or picking an answer', () => {
    for (const code of ['KeyE', 'Space', 'Enter'])
      for (const choices of [false, true]) expect(dialogueKey(key(code, true), choices)).toBe('swallow');
  });

  it('leaves a fresh press to the focused answer button where there are choices', () => {
    expect(dialogueKey(key('Enter'), true)).toBeNull();
    expect(dialogueKey(key('Space'), true)).toBeNull();
  });

  it('closes on Escape and leaves other keys alone', () => {
    expect(dialogueKey(key('Escape'), true)).toBe('close');
    expect(dialogueKey(key('KeyW'), false)).toBeNull();
  });
});
