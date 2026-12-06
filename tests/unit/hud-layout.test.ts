// The flight HUD's layout (specs/05-flight.md): the yoke gauge keeps clear of the prompt and the keys.
import { describe, expect, it } from 'vitest';
import { clearBelow, gaugeTop, gaugeRules, panelGap } from '../../src/gameplay/hud-layout';

describe('the yoke gauge', () => {
  it('sits at its usual place with nothing below it, and rises above a prompt or a tall key list', () => {
    const h = 900;
    const usual = gaugeTop(h, []);
    expect(usual).toBe(h - gaugeRules.size - gaugeRules.bottom);
    // A prompt whose top is 110 px up: the gauge and its slip ball end above it.
    const raised = gaugeTop(h, [h - 110]);
    expect(raised + gaugeRules.size + gaugeRules.below).toBeLessThanOrEqual(h - 110);
    // Something lower than the usual place doesn't pull it down.
    expect(gaugeTop(h, [h - 20])).toBe(usual);
  });
});

// On a phone the ammo panel sits under the status panel, which grows with the Vehicle bar and the
// Aboard list (specs/30-touch-controls.md): it moves down to stay clear of it.
describe('the panel under the status panel', () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

  it('stays put while the status panel ends above it', () => {
    expect(clearBelow(box(10, 100, 170, 160), box(10, 170, 170, 220), 0)).toBe(0);
  });

  it('moves down just far enough to keep a gap below a taller status panel', () => {
    // Its top, without the push, is 170 - 0; the status panel now ends at 180.
    expect(clearBelow(box(10, 100, 170, 180), box(10, 170, 170, 220), 0)).toBe(180 + panelGap - 170);
    // Measured while already pushed by 20: the same answer.
    expect(clearBelow(box(10, 100, 170, 180), box(10, 190, 170, 240), 20)).toBe(180 + panelGap - 170);
  });

  it("doesn't move a panel in another column", () => {
    expect(clearBelow(box(10, 100, 170, 300), box(400, 170, 560, 220), 0)).toBe(0);
  });
});
