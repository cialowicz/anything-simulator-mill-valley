import { describe, expect, it } from 'vitest';
import { freshParty, mergeProgress, mergeSanta, parseParty, partySantaSteps, partySteps } from '../../src/net/party';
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

  // The host's restart was merged away: devices sent their old progress back, and the later
  // mission won.
  it('lets a story started over replace an older one outright, whichever comes first', () => {
    const old = { ...freshParty(), step: 'nest' as const, acorns: [1, 2], found: ['park'] };
    const over = { ...freshParty(), run: 1 };
    expect(mergeProgress(over, old)).toEqual(over);
    expect(mergeProgress(old, over)).toEqual(over);
    // Within the same run, merging goes on as before.
    expect(mergeProgress(over, { ...over, step: 'scout', acorns: [3] })).toMatchObject({ run: 1, step: 'scout', acorns: [3] });
    expect(parseParty(JSON.parse(JSON.stringify(over)))).toEqual(over);
    expect(parseParty({ ...over, run: -1 })).toBeNull();
    // A save from before runs reads as run 0.
    expect(parseParty(old)?.run ?? 0).toBe(0);
  });

  it('reads a save back, and refuses a broken one', () => {
    const p = at('defend', { sightings: [0, 1, 2], acorns: [4], found: ['a', 'b'] });
    expect(parseParty(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseParty({ ...p, step: 'party' })).toBeNull();
    expect(parseParty({ ...p, sightings: [7] })).toBeNull();
    expect(parseParty({ ...p, found: [1] })).toBeNull();
    expect(parseParty({ ...p, items: { goo: -1, firstAid: 0 } })).toBeNull();
    expect(parseParty('nonsense')).toBeNull();
    // Whether Coach Sam has called the wave, on Hold the Line only.
    const rallied = at('defend', { rallied: true });
    expect(parseParty(JSON.parse(JSON.stringify(rallied)))).toEqual(rallied);
    expect(parseParty({ ...rallied, rallied: 'yes' })).toBeNull();
    expect(parseParty({ ...at('source'), rallied: true })).toEqual(at('source'));
  });

  it('keeps the Last Clutch smashed when either device has it, at any later mission (specs/55-muir-woods.md#the-last-clutch)', () => {
    expect(mergeProgress(at('boat', { clutch: true }), at('boat')).clutch).toBe(true);
    expect(mergeProgress(at('bay'), at('boat', { clutch: true })).clutch).toBe(true);
    expect(mergeProgress(at('bay'), at('bay')).clutch).toBeUndefined();
    const p = at('over', { clutch: true });
    expect(parseParty(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseParty({ ...p, clutch: 'yes' })).toBeNull();
    // Not before Tide Pools is done.
    expect(parseParty({ ...at('glow'), clutch: true })).toEqual(at('glow'));
    expect(mergeProgress(at('pools', { clutch: true }), at('pools')).clutch).toBeUndefined();
  });

  it('keeps Coach Sam’s call when either device has it, on the same mission', () => {
    expect(mergeProgress(at('defend', { rallied: true }), at('defend')).rallied).toBe(true);
    expect(mergeProgress(at('defend'), at('defend', { rallied: true })).rallied).toBe(true);
    expect(mergeProgress(at('defend', { rallied: true }), at('source')).rallied).toBeUndefined();
  });
});

// Santa's rescue in co-op (specs/48-seasons.md#santa).
describe("the party's Santa rescue", () => {
  it('has the same steps as the quest, in order', async () => {
    const { santaSteps } = await import('../../src/gameplay/santa');
    expect(partySantaSteps).toEqual(santaSteps);
  });

  it('takes the later step and every reindeer either has home', () => {
    expect(mergeSanta({ step: 'reindeer', found: [1, 4] }, { step: 'santa', found: [] })).toEqual({ step: 'reindeer', found: [1, 4] });
    expect(mergeSanta({ step: 'reindeer', found: [4, 1] }, { step: 'reindeer', found: [2, 1] })).toEqual({ step: 'reindeer', found: [1, 2, 4] });
    expect(mergeSanta(undefined, { step: 'fix', found: [] })).toEqual({ step: 'fix', found: [] });
    expect(mergeSanta(undefined, undefined)).toBeUndefined();
  });

  it('rides along with the story, survives a restart, and refuses a broken one', () => {
    const santa = { step: 'runners' as const, found: [0, 1, 2, 3, 4, 5, 6, 7] };
    expect(mergeProgress(at('scout'), { ...at('meet'), santa }).santa).toEqual(santa);
    // The story starts over; the rescue doesn't.
    expect(mergeProgress({ ...at('nest'), santa }, { ...freshParty(), run: 1 })).toEqual({ ...freshParty(), run: 1, santa });
    const p = { ...at('gear'), santa };
    expect(parseParty(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseParty({ ...p, santa: { step: 'sleigh', found: [] } })).toBeNull();
    expect(parseParty({ ...p, santa: { step: 'fix', found: [8] } })).toBeNull();
    expect(parseParty({ ...p, santa: { step: 'fix', found: 'all' } })).toBeNull();
    expect(parseParty(at('gear'))?.santa).toBeUndefined();
  });

  it('joins the fights won on the climb, on The Nest only (specs/22-story.md#the-climb)', () => {
    expect(mergeProgress(at('nest', { climb: [0] }), at('nest', { climb: [2, 0] })).climb).toEqual([0, 2]);
    expect(mergeProgress(at('nest', { climb: [0, 1] }), at('home')).climb).toBeUndefined();
    expect(mergeProgress(at('nest'), at('nest')).climb).toBeUndefined();
    expect(parseParty(at('nest', { climb: [1, 3] }))?.climb).toEqual([1, 3]);
    expect(parseParty(at('nest', { climb: [4] }))).toBeNull();
    expect(parseParty(at('home', { climb: [1] }))?.climb).toBeUndefined();
  });
  it("joins the glows spotted and keeps Frank's briefing, on Glow Watch only (specs/49-the-tide-things.md#glow-watch)", () => {
    expect(mergeProgress(at('glow', { glows: [2] }), at('glow', { glows: [0, 2] })).glows).toEqual([0, 2]);
    expect(mergeProgress(at('glow', { rallied: true }), at('glow')).rallied).toBe(true);
    expect(mergeProgress(at('glow', { rallied: true, glows: [0, 1] }), at('pools'))).toMatchObject({ step: 'pools' });
    expect(mergeProgress(at('glow', { rallied: true, glows: [0, 1] }), at('pools')).glows).toBeUndefined();
    expect(mergeProgress(at('glow', { rallied: true, glows: [0, 1] }), at('pools')).rallied).toBeUndefined();
    expect(parseParty(at('glow', { rallied: true, glows: [1, 2] }))).toEqual(at('glow', { rallied: true, glows: [1, 2] }));
    expect(parseParty(at('glow', { glows: [3] }))).toBeNull();
    expect(parseParty(at('sea', { glows: [1] }))?.glows).toBeUndefined();
  });
  it("joins the clusters smashed and keeps Coach Sam's briefing, on Tide Pools only (specs/49-the-tide-things.md#tide-pools)", () => {
    expect(mergeProgress(at('pools', { eggs: [2] }), at('pools', { rallied: true, eggs: [0] }))).toMatchObject({ rallied: true, eggs: [0, 2] });
    expect(mergeProgress(at('pools', { rallied: true, eggs: [0, 1] }), at('boat'))).toEqual(at('boat'));
    expect(parseParty(at('pools', { rallied: true, eggs: [1, 2] }))).toEqual(at('pools', { rallied: true, eggs: [1, 2] }));
    expect(parseParty(at('pools', { eggs: [3] }))).toBeNull();
    expect(parseParty(at('glow', { eggs: [1] }))?.eggs).toBeUndefined();
  });
  it("joins the rafts sunk on Run the Bay, and keeps Dee's briefing on Dee's Boat (specs/49-the-tide-things.md#run-the-bay)", () => {
    expect(mergeProgress(at('boat', { rallied: true }), at('boat')).rallied).toBe(true);
    expect(mergeProgress(at('bay', { rafts: [2] }), at('bay', { rafts: [0] })).rafts).toEqual([0, 2]);
    expect(mergeProgress(at('bay', { rafts: [0, 1] }), at('dive'))).toEqual(at('dive'));
    expect(parseParty(at('bay', { rafts: [1, 2] }))).toEqual(at('bay', { rafts: [1, 2] }));
    expect(parseParty(at('bay', { rafts: [3] }))).toBeNull();
    expect(parseParty(at('pools', { rafts: [1] }))?.rafts).toBeUndefined();
  });

  it('keeps the furthest stage won on The Tide Mother, and the briefing there (specs/49-the-tide-things.md#the-tide-mother)', () => {
    expect(mergeProgress(at('mother', { rallied: true }), at('mother')).rallied).toBe(true);
    expect(mergeProgress(at('mother', { tide: 1 }), at('mother', { tide: 2 })).tide).toBe(2);
    expect(mergeProgress(at('mother', { tide: 2 }), at('mother')).tide).toBe(2);
    expect(mergeProgress(at('mother', { tide: 2 }), at('homecoming'))).toEqual(at('homecoming'));
    expect(parseParty(at('mother', { tide: 2 }))).toEqual(at('mother', { tide: 2 }));
    expect(parseParty(at('mother', { tide: 3 }))).toBeNull();
    expect(parseParty(at('dive', { tide: 1 }))?.tide).toBeUndefined();
  });

  it('joins the pods popped on The Dive, and keeps the briefing there (specs/49-the-tide-things.md#the-dive)', () => {
    expect(mergeProgress(at('dive', { rallied: true }), at('dive')).rallied).toBe(true);
    expect(mergeProgress(at('dive', { pods: [2] }), at('dive', { pods: [0] })).pods).toEqual([0, 2]);
    expect(mergeProgress(at('dive', { pods: [0, 1] }), at('mother'))).toEqual(at('mother'));
    expect(parseParty(at('dive', { pods: [1, 2] }))).toEqual(at('dive', { pods: [1, 2] }));
    expect(parseParty(at('dive', { pods: [3] }))).toBeNull();
    expect(parseParty(at('bay', { pods: [1] }))?.pods).toBeUndefined();
  });
});
