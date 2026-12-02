// The flight HUD's layout (specs/05-flight.md): the yoke gauge keeps clear of the prompt and the keys.
import { describe, expect, it } from 'vitest';
import { gaugeTop, gaugeRules } from '../../src/gameplay/hud-layout';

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
