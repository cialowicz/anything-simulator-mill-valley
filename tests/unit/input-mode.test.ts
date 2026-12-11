import { describe, expect, it } from 'vitest';
import { inputMode, playMode, touchScreen } from '../../src/controls/input-mode';

const media = (matching: string[]) => (query: string) => matching.includes(query);
const desktop = media(['(pointer: fine)', '(any-pointer: fine)']);
/** iPads that support the Apple Pencil report a fine pointer among their others. */
const ipad = media(['(pointer: coarse)', '(any-pointer: coarse)', '(any-pointer: fine)']);
const ipadWithTrackpad = media(['(pointer: fine)', '(any-pointer: coarse)', '(any-pointer: fine)']);

describe('which controls a device gets', () => {
  it('goes by the main pointer: coarse means touch', () => {
    expect(inputMode('', ipad)).toBe('touch');
    expect(inputMode('', media(['(pointer: coarse)']))).toBe('touch');
  });

  it('uses the mouse on a desktop, or an iPad whose main pointer is a trackpad', () => {
    expect(inputMode('', desktop)).toBe('mouse');
    expect(inputMode('', ipadWithTrackpad)).toBe('mouse');
  });

  it('lets the address override the choice', () => {
    expect(inputMode('?quality=low&input=touch', desktop)).toBe('touch');
    expect(inputMode('?input=mouse', ipad)).toBe('mouse');
    expect(inputMode('?input=joystick', ipad)).toBe('touch');
  });
});

describe('a touch screen, for the settings it starts on', () => {
  it('is one with touch points or a coarse main pointer, or asked for by the address', () => {
    expect(touchScreen('', 5, ipadWithTrackpad)).toBe(true);
    expect(touchScreen('', 0, ipad)).toBe(true);
    expect(touchScreen('', 0, desktop)).toBe(false);
    // ?input=touch plays by touch, so it starts as a touch screen would (Arcade flying, specs/59-flight-controls.md).
    expect(touchScreen('?input=touch', 0, desktop)).toBe(true);
  });
});

describe('how Play was pressed', () => {
  it('a finger or a pencil means touch, even where the device reports a fine pointer', () => {
    expect(playMode('', 'touch', desktop)).toBe('touch');
    expect(playMode('', 'pen', ipadWithTrackpad)).toBe('touch');
  });

  it('a mouse or trackpad click captures the mouse, even on a touch screen', () => {
    expect(playMode('', 'mouse', ipad)).toBe('mouse');
  });

  it('a press with no pointer goes by the device', () => {
    expect(playMode('', '', ipad)).toBe('touch');
    expect(playMode('', undefined, desktop)).toBe('mouse');
  });

  it('lets the address override the press', () => {
    expect(playMode('?input=mouse', 'touch', ipad)).toBe('mouse');
    expect(playMode('?input=touch', 'mouse', desktop)).toBe('touch');
  });
});
