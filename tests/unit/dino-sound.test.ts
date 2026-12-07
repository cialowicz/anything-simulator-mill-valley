import { describe, expect, it } from 'vitest';
import { callRepeat, voiceOf } from '../../src/gameplay/dino-voice';
import { dinoVoice, stompMix } from '../../src/audio/events';
import { samples } from '../../src/audio/samples';
import type { DinoCall } from '../../src/gameplay/dinosaurs';

const calls: DinoCall['what'][] = ['honk', 'bellow', 'grunt', 'stamp', 'swish', 'roar', 'growl', 'screech', 'shriek', 'chirp', 'snarl', 'step'];

describe('dinosaur calls', () => {
  it('fit what each is doing', () => {
    expect(voiceOf({ species: 'rex', state: 'hunt' })).toBe('roar');
    // Prowling, the T. rex gives itself away.
    expect(voiceOf({ species: 'rex', state: 'graze' })).toBe('growl');
    expect(voiceOf({ species: 'trike', state: 'graze' })).toBeNull();
    expect(voiceOf({ species: 'raptor', state: 'stalk' })).toBe('snarl');
    expect(voiceOf({ species: 'raptor', state: 'lunge' })).toBe('screech');
    for (const state of ['circle', 'dive', 'flee'] as const) expect(voiceOf({ species: 'ptero', state })).toBe('shriek');
    expect(voiceOf({ species: 'compy', state: 'flee' })).toBe('chirp');
    expect(voiceOf({ species: 'brachio', state: 'flee' })).toBe('bellow');
  });

  it('keep coming from a circling pteranodon', () => {
    expect(callRepeat({ species: 'ptero', state: 'circle' })).toBeGreaterThan(1);
    expect(callRepeat({ species: 'ptero', state: 'circle' })).toBeLessThan(4);
    expect(callRepeat({ species: 'ptero', state: 'fly' })).toBeNull();
    expect(callRepeat({ species: 'rex', state: 'hunt' })).toBeNull();
  });

  it('are recordings, at a sensible level, pitch and range, all but the honk, stamps and swish', () => {
    for (const what of calls) {
      const v = dinoVoice(what);
      if (['honk', 'stamp', 'swish'].includes(what)) {
        expect(v, what).toBeNull();
        continue;
      }
      expect(Object.keys(samples), what).toContain(v!.sample);
      expect(v!.level, what).toBeGreaterThan(0);
      expect(v!.level, what).toBeLessThanOrEqual(1);
      expect(v!.pitch, what).toBeGreaterThan(0.5);
      expect(v!.pitch, what).toBeLessThan(2);
      expect(v!.range, what).toBeGreaterThanOrEqual(80);
      expect(v!.range, what).toBeLessThanOrEqual(400);
    }
    // A T. rex is heard farthest.
    expect(dinoVoice('roar')!.range).toBe(400);
  });
});

describe('a T. rex\'s stomp (specs/45-mesozoic-mountain.md#footfalls)', () => {
  it('is a recording, heard far', () => {
    const v = dinoVoice('step')!;
    expect(v.sample).toBe('dinoStep');
    expect(samples.dinoStep.files).toHaveLength(2);
    expect(v.range).toBe(350);
  });

  it('is mostly the thud close up and mostly echo far off, deeper and fading with distance', () => {
    const near = stompMix(10, 4),
      mid = stompMix(60, 4),
      far = stompMix(200, 4);
    expect(near.dry).toBeGreaterThan(0.8);
    expect(near.dry).toBeGreaterThan(near.wet * 4);
    expect(far.wet).toBeGreaterThan(far.dry * 2);
    expect(mid.dry).toBeLessThan(near.dry);
    expect(far.dry).toBeLessThan(mid.dry);
    expect(far.wet).toBeLessThan(stompMix(120, 4).wet);
    expect(far.cutoff).toBeLessThan(near.cutoff);
    expect(stompMix(360, 4).dry).toBe(0);
    expect(stompMix(360, 4).wet).toBeGreaterThan(0);
    expect(stompMix(610, 4)).toMatchObject({ dry: 0, wet: 0 });
  });

  it('lands harder running than walking', () => {
    expect(stompMix(20, 17).dry).toBeGreaterThan(stompMix(20, 1.5).dry);
    expect(stompMix(20, 17).dry).toBeLessThanOrEqual(1);
  });
});
