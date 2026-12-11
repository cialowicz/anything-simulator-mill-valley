import { describe, expect, it } from 'vitest';
import { Blackout, blackoutRules, blackoutSave, blackoutState, readBlackoutSave, type BlackoutSave, type BlackoutSpots, type StoryWorldView } from '../../src/gameplay/blackout';
import { SharedState } from '../../src/net/shared-state';

const spots: BlackoutSpots = {
  ranger: { x: 0, z: 0 },
  tour: [
    { x: 100, z: 0 },
    { x: 200, z: 0 },
    { x: 300, z: 0 },
  ],
  fuel: { x: 400, z: 0 },
  generator: { x: 420, z: 0 },
  radio: { x: 500, z: 0 },
  camp: { x: 600, z: 0 },
  apache: { x: 700, z: 0 },
  tourNames: ['Triceratops Flats', 'Brachiosaur Valley', 'Stegosaur Ridge'],
};
const make = () => {
  const state = new SharedState(blackoutState());
  return { state, story: new Blackout(spots, state) };
};
const at = (x: number, extra: Partial<{ sheltered: boolean }> = {}) => ({ x, z: 0, sheltered: false, ...extra });
const nobody = { strays: () => 0 };
const step = (story: Blackout, players: ReturnType<typeof at>[], seconds = 1, world: StoryWorldView = nobody) => {
  for (let t = 0; t < seconds; t += 1 / 10) story.step(1 / 10, players, world);
};

describe('the Blackout story', () => {
  it('starts at the ranger, tours the park, then the storm takes the power', () => {
    const { state, story } = make();
    expect(state.get('bo:stage')).toBe('off');
    expect(story.offer(at(50))).toBeNull();
    expect(story.offer(at(1))).toBe('start');
    expect(story.act('start', at(50))).toBe(false);
    expect(story.act('start', at(1))).toBe(true);
    expect(state.get('bo:stage')).toBe('tour');
    expect(state.get('park:storm')).toBe(false);
    for (const p of spots.tour.slice(0, 2)) step(story, [at(p.x)]);
    expect(state.get('bo:stage')).toBe('tour');
    expect(story.objective().target).toEqual(spots.tour[2]);
    step(story, [at(300)]);
    // The storm breaks, the lamps still lit (specs/45-mesozoic-mountain.md#the-power-cut).
    expect(state.get('bo:stage')).toBe('outage');
    expect(state.get('park:storm')).toBe(true);
    expect(state.get('park:power')).toBe(true);
    expect(story.objective().target).toBeNull();
    // A moment later a bolt takes the power; while everyone works out what happened, no goal yet.
    const { cut, talk } = blackoutRules.outage;
    step(story, [at(300)], cut + 0.2);
    expect(state.get('park:power')).toBe(false);
    expect(state.get('bo:stage')).toBe('outage');
    expect(story.objective().target).toBeNull();
    expect(story.objective().text).toMatch(/lights/i);
    expect(talk).toBeGreaterThanOrEqual(8);
    // Then the drive to the fort.
    step(story, [at(300)], talk);
    expect(state.get('bo:stage')).toBe('crossing');
    expect(story.objective().target).toEqual(spots.generator);
  });

  /** A story past its tour. */
  function crossing() {
    const s = make();
    s.story.act('start', at(0));
    for (const p of spots.tour) step(s.story, [at(p.x)]);
    // Through the power cut.
    step(s.story, [at(spots.tour[2].x)], blackoutRules.outage.cut + blackoutRules.outage.talk + 0.2);
    return s;
  }

  it('fuels the generator, primes it and throws the breakers, and the power comes back', () => {
    const { state, story } = crossing();
    step(story, [at(420)]);
    expect(state.get('bo:stage')).toBe('generator');
    // No fuel yet: the generator wants it.
    expect(story.offer(at(420))).toBeNull();
    expect(story.objective().target).toEqual(spots.fuel);
    expect(story.act('fuel', at(400))).toBe(true);
    expect(story.offer(at(420))).toBe('fill');
    expect(story.act('fill', at(420))).toBe(true);
    for (let i = 0; i < blackoutRules.primes; i++) expect(story.act('prime', at(420))).toBe(true);
    expect(story.act('prime', at(420))).toBe(false);
    for (let i = 0; i < blackoutRules.breakers; i++) expect(story.act('breaker', at(420))).toBe(true);
    expect(state.get('park:power')).toBe(true);
    // Now get out of there, back to the landing.
    expect(state.get('bo:stage')).toBe('escape');
    expect(state.get('park:storm')).toBe(true);
  });

  /** A story with the power just back. */
  function escaping() {
    const s = crossing();
    step(s.story, [at(420)]);
    s.story.act('fuel', at(400));
    s.story.act('fill', at(420));
    for (let i = 0; i < blackoutRules.primes; i++) s.story.act('prime', at(420));
    for (let i = 0; i < blackoutRules.breakers; i++) s.story.act('breaker', at(420));
    return s;
  }

  it('escapes to the landing, the round-up starting once the danger has turned back', () => {
    const { state, story } = escaping();
    expect(story.objective()).toEqual({ text: 'Drive back to the landing at Ayala Cove', target: spots.ranger, label: 'Ayala Cove landing' });
    // Not yet there.
    step(story, [at(blackoutRules.home + 5)], 30);
    expect(state.get('bo:stage')).toBe('escape');
    // There, but with the T. rex still close by: not until it's gone, or after a while.
    let calm = false;
    const world = { strays: () => 3, calm: () => calm };
    step(story, [at(blackoutRules.home - 5)], 3, world);
    expect(state.get('bo:stage')).toBe('escape');
    calm = true;
    step(story, [at(blackoutRules.home - 5)], 0.2, world);
    expect(state.get('bo:stage')).toBe('roundup');
    const late = escaping();
    step(late.story, [at(0)], blackoutRules.turnBack - 1, { strays: () => 3, calm: () => false });
    expect(late.state.get('bo:stage')).toBe('escape');
    step(late.story, [at(0)], 1.5, { strays: () => 3, calm: () => false });
    expect(late.state.get('bo:stage')).toBe('roundup');
  });

  it('says to keep driving while the T. rex is after you, and to keep going in the lull', () => {
    const { state, story } = escaping();
    for (const [chase, words] of [
      [1, /T\. rex.*behind you/i],
      [2, /keep going.*landing/i],
      [3, /T\. rex.*behind you/i],
    ] as const) {
      state.set('bo:chase', chase);
      expect(story.objective().text).toMatch(words);
      expect(story.objective().target).toEqual(spots.ranger);
      expect(story.objective().text.length).toBeLessThanOrEqual(44);
    }
    // Not on the crossing: there's no chase there any more.
    state.set('bo:stage', 'crossing');
    state.set('bo:chase', 1);
    expect(story.objective().text).toBe('The power is out! Get to Fort McDowell');
  });

  it('rounds up the strays, restores the radio and rides the storm out at Camp Reynolds', () => {
    const { state, story } = crossing();
    step(story, [at(420)]);
    story.act('fuel', at(400));
    story.act('fill', at(420));
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', at(420));
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', at(420));
    expect(state.get('bo:stage')).toBe('escape');
    let out = 3;
    step(story, [at(0)], 1, { strays: () => out });
    expect(state.get('bo:stage')).toBe('roundup');
    expect(state.get('bo:strays')).toBe(3);
    out = 0;
    step(story, [at(0)], 1, { strays: () => out });
    expect(state.get('bo:stage')).toBe('radio');
    expect(story.act('radio', at(500))).toBe(true);
    expect(state.get('bo:stage')).toBe('camp');
    // Sheltering at the camp long enough; walking about doesn't count.
    step(story, [at(600)], blackoutRules.rest + 1);
    expect(state.get('bo:stage')).toBe('camp');
    step(story, [at(600, { sheltered: true })], blackoutRules.rest + 1);
    expect(state.get('bo:stage')).toBe('done');
    expect(state.get('park:storm')).toBe(false);
    expect(state.get('park:apache')).toBe(true);
    // And it can be played again.
    expect(story.offer(at(0))).toBe('start');
  });

  it('can be quit, putting the park back', () => {
    const { state, story } = crossing();
    story.quit();
    expect(state.values()).toEqual(new SharedState(blackoutState()).values());
  });

  it('keeps the Apache once earned, even when played again', () => {
    const { state, story } = make();
    state.set('park:apache', true);
    story.act('start', at(0));
    expect(state.get('park:apache')).toBe(true);
    story.quit();
    expect(state.get('park:apache')).toBe(true);
  });
});

describe('the story’s instructions', () => {
  it('say what to press at each step of the generator, on foot', () => {
    const { state, story } = make();
    state.set('bo:stage', 'generator');
    for (const [set, words] of [
      [() => {}, /fuel can.*press E/i],
      [() => state.set('bo:fuel', true), /fill the generator.*press E/i],
      [() => state.set('bo:fill', true), /prime.*press E.*0 \/ 2/i],
      [() => state.set('bo:prime', 2), /breakers.*press E.*0 \/ 3/i],
    ] as const) {
      set();
      expect(story.objective().text).toMatch(words);
      // Short enough to sit clear of the direction sign.
      expect(story.objective().text.length).toBeLessThanOrEqual(44);
    }
  });
});

describe('the story’s directions (specs/45-mesozoic-mountain.md#directions)', () => {
  it('points at the ranger post before it starts, and names every step’s place', () => {
    const { state, story } = make();
    expect(story.objective()).toEqual({ text: 'Start the island story at the ranger post', target: spots.ranger, label: 'Ranger post' });
    step(story, [at(0)]);
    story.act('start', at(0));
    const labels: (string | undefined)[] = [];
    const texts: string[] = [];
    const seen = () => {
      labels.push(story.objective().label);
      texts.push(story.objective().text);
    };
    seen();
    for (const p of spots.tour) {
      step(story, [at(p.x)]);
      seen();
    }
    // Through the power cut, which points nowhere, to the drive to the fort.
    step(story, [at(spots.tour[2].x)], blackoutRules.outage.cut + blackoutRules.outage.talk + 0.2);
    seen();
    expect(labels).toEqual(['Triceratops Flats', 'Brachiosaur Valley', 'Stegosaur Ridge', undefined, 'Fort McDowell']);
    // The tour says where to go next, not just to tour the park.
    expect(texts.slice(0, 3)).toEqual([1, 2, 3].map((n) => `Opening night: drive to tour stop ${n} of 3`));
    for (const t of texts) expect(t.length).toBeLessThanOrEqual(44);
    for (const [stage, label] of [
      ['escape', 'Ayala Cove landing'],
      ['radio', 'Radio mast'],
      ['camp', 'Camp Reynolds'],
      ['done', 'Point Blunt'],
    ] as const) {
      state.set('bo:stage', stage);
      expect(story.objective().label).toBe(label);
    }
    state.set('bo:stage', 'generator');
    expect(story.objective().label).toBe('Fuel can');
    state.set('bo:fuel', true);
    expect(story.objective().label).toBe('Generator');
  });
});

describe('saving your place (specs/45-mesozoic-mountain.md#saving-your-place)', () => {
  /** Through the tour and the power cut to the crossing. */
  const toCrossing = (story: Blackout) => {
    story.act('start', spots.ranger);
    step(story, [at(100)], 0.2);
    step(story, [at(200)], 0.2);
    step(story, [at(300)], blackoutRules.outage.cut + blackoutRules.outage.talk + 0.5);
  };

  it('saves nothing before the story or once it is done', () => {
    const { state } = make();
    expect(blackoutSave(state)).toBeNull();
    state.set('bo:stage', 'done');
    expect(blackoutSave(state)).toBeNull();
  });

  it('saves the tour stops visited, and the power cut as the crossing', () => {
    const { state, story } = make();
    story.act('start', spots.ranger);
    step(story, [at(200)], 0.2);
    expect(blackoutSave(state)).toEqual({ stage: 'tour', tour: 2, fuel: false, fill: false, prime: 0, breakers: 0 });
    step(story, [at(100)], 0.2);
    step(story, [at(300)], 0.2);
    expect(state.get('bo:stage')).toBe('outage');
    expect(blackoutSave(state)?.stage).toBe('crossing');
  });

  it('keeps the generator’s tasks, and only at the generator', () => {
    const { state, story } = make();
    toCrossing(story);
    step(story, [at(420)], 0.2);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    story.act('prime', spots.generator);
    expect(blackoutSave(state)).toEqual({ stage: 'generator', tour: 7, fuel: true, fill: true, prime: 1, breakers: 0 });
    story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    expect(blackoutSave(state)).toEqual({ stage: 'escape', tour: 7, fuel: false, fill: false, prime: 0, breakers: 0 });
  });

  it('picks each step up with the storm and the power as that step has them', () => {
    const cases: [BlackoutSave['stage'], boolean, boolean][] = [
      ['tour', false, true],
      ['crossing', true, false],
      ['generator', true, false],
      ['escape', true, true],
      ['roundup', true, true],
      ['radio', true, true],
      ['camp', true, true],
    ];
    for (const [stage, storm, power] of cases) {
      const { state, story } = make();
      story.resume({ stage, tour: stage === 'tour' ? 1 : 7, fuel: false, fill: false, prime: 0, breakers: 0 });
      expect(story.stage, stage).toBe(stage);
      expect(state.get('park:storm'), stage).toBe(storm);
      expect(state.get('park:power'), stage).toBe(power);
      expect(state.get('bo:tour'), stage).toBe(stage === 'tour' ? 1 : 7);
      // The chase is over once past the escape, and the sightings once past the crossing.
      expect(state.get('bo:chase'), stage).toBe(['roundup', 'radio', 'camp'].includes(stage) ? 4 : 0);
      expect(state.get('bo:sight'), stage).toBe(['tour', 'crossing', 'generator'].includes(stage) ? 0 : 3);
    }
  });

  it('picks the generator up with its tasks done, and goes on from there', () => {
    const { state, story } = make();
    story.resume({ stage: 'generator', tour: 7, fuel: true, fill: true, prime: 2, breakers: 1 });
    expect(story.objective().text).toContain('breakers');
    story.act('breaker', spots.generator);
    story.act('breaker', spots.generator);
    expect(story.stage).toBe('escape');
    expect(state.get('park:power')).toBe(true);
  });

  it('keeps an Apache already earned', () => {
    const { state, story } = make();
    state.set('park:apache', true);
    story.resume({ stage: 'radio', tour: 7, fuel: false, fill: false, prime: 0, breakers: 0 });
    expect(state.get('park:apache')).toBe(true);
  });

  it('reads back what it saved, and refuses anything unreadable or out of range', () => {
    const { state, story } = make();
    toCrossing(story);
    const saved = blackoutSave(state)!;
    expect(readBlackoutSave(JSON.stringify(saved))).toEqual(saved);
    const good = { stage: 'generator', tour: 7, fuel: true, fill: false, prime: 0, breakers: 0 };
    expect(readBlackoutSave(JSON.stringify(good))).toEqual(good);
    for (const bad of [
      null,
      '',
      'not json',
      '[]',
      JSON.stringify({ ...good, stage: 'outage' }),
      JSON.stringify({ ...good, stage: 'done' }),
      JSON.stringify({ ...good, stage: 'off' }),
      JSON.stringify({ ...good, tour: 8 }),
      JSON.stringify({ ...good, tour: -1 }),
      JSON.stringify({ ...good, tour: 1.5 }),
      JSON.stringify({ ...good, prime: blackoutRules.primes + 1 }),
      JSON.stringify({ ...good, breakers: blackoutRules.breakers }),
      JSON.stringify({ ...good, fuel: 'yes' }),
    ])
      expect(readBlackoutSave(bad), String(bad)).toBeNull();
  });
});
