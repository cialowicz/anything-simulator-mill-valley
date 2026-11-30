import { describe, expect, it } from 'vitest';
import { HorseVoice, horseVoiceRules } from '../../src/audio/horse-voice';

/** A repeatable stand-in for Math.random. */
const seeded = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

describe('the horse you ride, now and then', () => {
  it('snorts or whinnies at random, every 12–35 s, more often a snort', () => {
    const voice = new HorseVoice(seeded(7));
    const calls: { kind: string; at: number }[] = [];
    for (let t = 0; t < 1200; t += 0.05) {
      const kind = voice.step(0.05, true);
      if (kind) calls.push({ kind, at: t });
    }
    expect(calls.length).toBeGreaterThan(1200 / horseVoiceRules.gap[1] - 2);
    expect(calls.length).toBeLessThan(1200 / horseVoiceRules.gap[0] + 2);
    for (let i = 1; i < calls.length; i++) expect(calls[i].at - calls[i - 1].at).toBeGreaterThanOrEqual(horseVoiceRules.gap[0] - 0.1);
    const whinnies = calls.filter((c) => c.kind === 'whinny').length;
    expect(whinnies).toBeGreaterThan(0);
    expect(whinnies).toBeLessThan(calls.length - whinnies);
  });

  it('keeps quiet while nobody rides it', () => {
    const voice = new HorseVoice(seeded(3));
    for (let t = 0; t < 600; t += 0.05) expect(voice.step(0.05, false)).toBeNull();
  });
});
