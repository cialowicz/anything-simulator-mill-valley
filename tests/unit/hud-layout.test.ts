// The flight HUD's layout (specs/05-flight.md): the yoke gauge keeps clear of the prompt and the keys.
import { describe, expect, it } from 'vitest';
import { controlHints, clearBelow, gaugeTop, gaugeRules, panelGap, powerGauge } from '../../src/gameplay/hud-layout';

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

// The throttle gauge beside the speed, flying with the keys (specs/05-flight.md#the-hud-in-the-air).
describe('the throttle gauge', () => {
  const plane = { throttle: 0.42, brake: 0, onGround: false };

  it("reads the throttle's percentage, rounded, and fills that far", () => {
    expect(powerGauge(plane)).toEqual({ label: 'Throttle', share: 0.42, text: '42%', braking: false });
    expect(powerGauge({ ...plane, throttle: 1 })?.text).toBe('100%');
  });

  it('reads IDLE at no power', () => {
    expect(powerGauge({ ...plane, throttle: 0 })).toMatchObject({ share: 0, text: 'IDLE', braking: false });
  });

  it('reads BRK with the wheel brakes on, on the ground only', () => {
    expect(powerGauge({ ...plane, throttle: 0, brake: 0.3, onGround: true })).toMatchObject({ text: 'BRK', braking: true, share: 0 });
    // Pivoting: the power on, one wheel braked, still braking.
    expect(powerGauge({ ...plane, throttle: 0.3, brake: 1, onGround: true })).toMatchObject({ text: 'BRK', braking: true, share: 0.3 });
    expect(powerGauge({ ...plane, throttle: 0, brake: 1, onGround: false })).toMatchObject({ text: 'IDLE', braking: false });
  });

  it("reads a helicopter's collective, labeled so", () => {
    expect(powerGauge({ ...plane, collective: 0.6 })).toEqual({ label: 'Collective', share: 0.6, text: '60%', braking: false });
  });

  it('is not there without an engine', () => {
    expect(powerGauge({ ...plane, feet: true })).toBeNull();
  });
});

it('keeps each shortcut with its description and leaves instructions without shortcuts intact', () => {
  expect(controlHints('WASD walk · Shift+W boost · Right button look · 1–5 weapons · ↓/↑ pitch · Look up and hold to swing')).toEqual([
    ['WASD', 'walk'], ['Shift+W', 'boost'], ['Right button', 'look'], ['1–5', 'weapons'], ['↓/↑', 'pitch'], ['', 'Look up and hold to swing'],
  ]);
});
