import { describe, expect, it } from 'vitest';
import { callRepeat, voiceOf } from '../../src/gameplay/dino-voice';
import { dinoVoice } from '../../src/audio/events';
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

  it('are recordings, at a sensible level, pitch and range, all but the honk, footfalls and swish', () => {
    for (const what of calls) {
      const v = dinoVoice(what);
      if (['honk', 'stamp', 'swish', 'step'].includes(what)) {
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
