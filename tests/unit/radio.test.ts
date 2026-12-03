import { describe, expect, it } from 'vitest';
import { radioSpeaker, radioVoices } from '../../src/audio/radio';
import { ambushLines, drivePlans } from '../../src/gameplay/drives';

// The radio (specs/10-sound.md#the-radio): who's calling, and their voice.
describe('radio calls', () => {
  it("knows every speaker of the story's radio calls, read from the message", () => {
    const calls = [...Object.values(drivePlans).flatMap((p) => p.radio.map((l) => l.text)), ...Object.values(ambushLines).flatMap((l) => [l.call, l.won])];
    for (const text of calls) {
      const who = radioSpeaker(text);
      expect(who, text).not.toBeNull();
      expect(radioVoices[who!], text).toBeDefined();
    }
    expect(radioSpeaker('Kai: Road’s clear!')).toBeNull();
  });

  it('pitches Coach Sam lowest and Dr. Patel highest, all within 15% of the recording', () => {
    const rates = Object.values(radioVoices);
    expect(Math.min(...rates)).toBe(radioVoices['Coach Sam']);
    expect(Math.max(...rates)).toBe(radioVoices['Dr. Patel']);
    for (const r of rates) expect(Math.abs(r - 1)).toBeLessThanOrEqual(0.15);
  });
});
