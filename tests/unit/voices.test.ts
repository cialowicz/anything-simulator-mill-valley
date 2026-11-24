import { describe, expect, it } from 'vitest';
import { animalCall, dogCry, monsterCall, personCry, voiceOf } from '../../src/audio/events';
import { samples } from '../../src/audio/samples';
import { randomLook, type PersonLook } from '../../src/world/models';

const adult = (look: Partial<PersonLook>): PersonLook => ({ ...randomLook(() => 0.5), beard: 'none', hairStyle: 'short', height: 1.75, ...look });

describe('voices', () => {
  it('gives bearded people lower voices, long hair higher ones, and children the highest', () => {
    expect(voiceOf(adult({ beard: 'full', hairStyle: 'long' }), false).high).toBe(false);
    expect(voiceOf(adult({ hairStyle: 'ponytail' }), false).high).toBe(true);
    expect(voiceOf(adult({ hairStyle: 'long' }), false).high).toBe(true);
    const kid = voiceOf(randomLook(() => 0.5, true), true);
    expect(kid.high).toBe(true);
    expect(kid.pitch).toBeGreaterThan(voiceOf(adult({ hairStyle: 'long' }), false).pitch);
    // Shorter people sound a little higher.
    expect(voiceOf(adult({ height: 1.6 }), false).pitch).toBeGreaterThan(voiceOf(adult({ height: 1.85 }), false).pitch);
  });

  it("cries out in the person's own register when hit or startled", () => {
    const low = voiceOf(adult({ beard: 'full' }), false),
      high = voiceOf(adult({ hairStyle: 'long' }), false);
    expect(personCry('hurt', low).sample).toBe('hurtLow');
    expect(personCry('hurt', high).sample).toBe('hurtHigh');
    expect(personCry('startled', low).sample).toBe('startledLow');
    expect(personCry('startled', high).sample).toBe('startledHigh');
    expect(personCry('hurt', low).pitch).toBe(low.pitch);
  });

  it('gives every animal and monster a recorded call, and coyotes a far-carrying howl', () => {
    const voices = [
      dogCry('bark'),
      dogCry('yelp'),
      ...(['doe', 'buck', 'fawn', 'coyote', 'lion'] as const).flatMap((s) => (['alarm', 'attack', 'hurt'] as const).map((w) => animalCall(s, w))),
      animalCall('coyote', 'howl'),
      ...(['zombie', 'runner', 'brute', 'slime', 'smallSlime'] as const).map(monsterCall),
    ];
    for (const v of voices) {
      expect(v.sample in samples, v.sample).toBe(true);
      expect(v.level).toBeGreaterThan(0);
      expect(v.level).toBeLessThanOrEqual(1);
      expect(v.pitch).toBeGreaterThan(0.5);
      expect(v.pitch).toBeLessThan(2);
    }
    expect(animalCall('coyote', 'howl').range).toBeGreaterThan(animalCall('coyote', 'attack').range * 2);
    // Fawns and small slimes are higher than their elders.
    expect(animalCall('fawn', 'hurt').pitch).toBeGreaterThan(animalCall('doe', 'hurt').pitch);
    expect(monsterCall('smallSlime').pitch).toBeGreaterThan(monsterCall('slime').pitch);
    expect(monsterCall('runner').sample).toBe(monsterCall('zombie').sample);
  });
});
