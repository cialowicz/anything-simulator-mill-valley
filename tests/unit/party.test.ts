import { describe, expect, it } from 'vitest';
import { freshParty, mergeProgress, parseParty, partySteps } from '../../src/net/party';
import { stepIds } from '../../src/gameplay/story';

const at = (step: (typeof partySteps)[number], more: Partial<ReturnType<typeof freshParty>> = {}) => ({ ...freshParty(), step, ...more });

describe("the party's progress", () => {
  it('has the same missions as the story, in order', () => {
    expect(partySteps).toEqual(stepIds);
  });

  it('takes the later mission with its slime count; on the same mission, the higher count', () => {
    expect(mergeProgress(at('samples', { items: { goo: 2, firstAid: 0 } }), at('gear', { items: { goo: 0, firstAid: 0 } }))).toMatchObject({ step: 'gear', items: { goo: 0 } });
    expect(mergeProgress(at('gear'), at('samples', { items: { goo: 3, firstAid: 0 } }))).toMatchObject({ step: 'gear', items: { goo: 0 } });
    expect(mergeProgress(at('samples', { items: { goo: 1, firstAid: 0 } }), at('samples', { items: { goo: 2, firstAid: 0 } })).items.goo).toBe(2);
  });

  it('joins sightings, acorns and discoveries, each once, oldest first', () => {
    const m = mergeProgress(at('scout', { sightings: [0], acorns: [3], found: ['park'] }), at('scout', { sightings: [2, 0], acorns: [1, 3], found: ['park', 'pier'] }));
    expect(m.sightings).toEqual([0, 2]);
    expect(m.acorns).toEqual([3, 1]);
    expect(m.found).toEqual(['park', 'pier']);
  });

  it('keeps no first-aid kits: those are each player’s own', () => {
    expect(mergeProgress(at('meet', { items: { goo: 0, firstAid: 2 } }), at('meet')).items.firstAid).toBe(0);
  });

  it('reads a save back, and refuses a broken one', () => {
    const p = at('defend', { sightings: [0, 1, 2], acorns: [4], found: ['a', 'b'] });
    expect(parseParty(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseParty({ ...p, step: 'party' })).toBeNull();
    expect(parseParty({ ...p, sightings: [7] })).toBeNull();
    expect(parseParty({ ...p, found: [1] })).toBeNull();
    expect(parseParty({ ...p, items: { goo: -1, firstAid: 0 } })).toBeNull();
    expect(parseParty('nonsense')).toBeNull();
  });
});
