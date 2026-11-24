import { describe, expect, it } from 'vitest';
import { inputMode } from '../../src/controls/input-mode';

const media = (matching: string[]) => (query: string) => matching.includes(query);

describe('which controls a device gets', () => {
  it('uses touch on a touch screen with no mouse or trackpad', () => {
    expect(inputMode('', media(['(pointer: coarse)']))).toBe('touch');
  });

  it('keeps the mouse when a mouse or trackpad is attached to a touch screen', () => {
    expect(inputMode('', media(['(pointer: coarse)', '(any-pointer: fine)']))).toBe('mouse');
  });

  it('uses the mouse on a desktop', () => {
    expect(inputMode('', media(['(pointer: fine)', '(any-pointer: fine)']))).toBe('mouse');
  });

  it('lets the address override the choice', () => {
    expect(inputMode('?quality=low&input=touch', media(['(pointer: fine)', '(any-pointer: fine)']))).toBe('touch');
    expect(inputMode('?input=mouse', media(['(pointer: coarse)']))).toBe('mouse');
    expect(inputMode('?input=joystick', media(['(pointer: coarse)']))).toBe('touch');
  });
});
