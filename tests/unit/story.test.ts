import { describe, expect, it } from 'vitest';
import { Story, loadProgress, saveProgress, freshProgress, characterIds, characterNames, stepIds, storyRules, onMayoralBusiness, type StoryMap } from '../../src/gameplay/story';
import { giverNames } from '../../src/gameplay/activities';
import { linesFor } from '../../src/gameplay/dialogue';
import { namesKeys, touchSpeech } from '../../src/controls/touch-layout';
import { Monsters, type Monster } from '../../src/gameplay/monsters';
import { healthRules, type Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';
import { nestRules } from '../../src/gameplay/nest-fight';
import { sendoffs } from '../../src/gameplay/rides';
import { tripRules } from '../../src/gameplay/trips';
import { clutchLines, lastClutchTag } from '../../src/gameplay/last-clutch';

/** A flat little town: downtown safe around the origin, the school safe 1 km east. */
const map: StoryMap = {
  characters: {
    mayor: { x: 5, z: 0, yaw: 0 },
    scientist: { x: 30, z: 10, yaw: 0 },
    mechanic: { x: -30, z: 10, yaw: 0 },
    coach: { x: 1000, z: 20, yaw: 0 },
    ranger: { x: 0, z: -200, yaw: 0 },
    pilot: { x: 200, z: 200, yaw: 0 },
  },
  sightings: [
    { x: 400, z: 0, name: 'Claw marks' },
    { x: 0, z: 400, name: 'A slime trail' },
    { x: -400, z: 0, name: 'A smashed fence' },
  ],
  slimeCreek: { x: 0, z: -400 },
  school: { x: 1000, z: 0, radius: 300 },
  waveStarts: [
    { x: 1150, z: 0 },
    { x: 1000, z: 150 },
    { x: 850, z: 0 },
  ],
  nest: { x: 2000, z: 0 },
  // The grade, far from everything else: north along x = 3000.
  climb: [0, 400, 800, 1200].map((z, i) => ({ name: `Fight ${i}`, x: 3000, z, dx: 0, dz: 1, lurk: { x: i === 1 ? 3030 : 3000, z } })),
  // A drive to the school, east along z = -3000.
  drives: [{ step: 'defend', from: { x: 0, z: -3000 }, to: { x: 4000, z: -3000 }, ambushes: [] }],
  // Lytton Square's gathering round Mayor Rosa at (5, 0), and the Golden Pickle.
  gathering: {
    mayor: { x: 5, z: 0, yaw: 0 },
    scientist: { x: 10, z: 0, yaw: 0 },
    mechanic: { x: 0, z: 0, yaw: 0 },
    coach: { x: 5, z: 5, yaw: 0 },
    ranger: { x: 9, z: 4, yaw: 0 },
    pilot: { x: 1, z: 4, yaw: 0 },
  },
  keepsake: { x: 5, z: -12 },
  // The Last Clutch, inside the test world (±3 km) and far from everything else.
  clutch: { x: 2500, z: -2500 },
  // The second act's three green glows, out at the edges (specs/49-the-tide-things.md#glow-watch).
  glows: [
    { x: -2500, z: 2000, name: 'Muir Beach' },
    { x: -2500, z: -2600, name: 'Stinson Beach' },
    { x: 2600, z: 2600, name: 'Bolinas Lagoon' },
  ],
  // Tide Pools' clusters along the beach from Muir Beach's glow, the surf 40 m out, and where you wake.
  pools: {
    eggs: [
      { x: -2500, z: 2000 },
      { x: -2480, z: 2015 },
      { x: -2460, z: 2030 },
    ],
    surf: [
      { x: -2540, z: 2000 },
      { x: -2520, z: 2015 },
      { x: -2500, z: 2030 },
    ],
    wake: { x: -2400, z: 1800, yaw: 0 },
  },
  // Run the Bay's rafts in a row, and Kai's spot on the dock by the Sea Pickle (id 'pickle').
  bay: {
    rafts: [
      { x: -1500, z: -2500 },
      { x: -800, z: -2500 },
      { x: -100, z: -2500 },
    ],
    kai: { x: -1600, z: -2400, yaw: 0 },
    pickle: 'pickle',
  },
  // The Dive's pods (on the flat test ground, reached on foot), Dee's dock and the wake-up spot.
  dive: {
    pods: [
      { x: 2400, y: 0.5, z: 2500 },
      { x: 2415, y: 0.5, z: 2500 },
      { x: 2430, y: 0.5, z: 2500 },
    ],
    dee: { x: 2000, z: 2000, yaw: 0 },
    wake: { x: 2300, z: 2400, yaw: 0 },
  },
  // The Tide Mother's three spots down a line of water, the swims between them, and the shore by the last.
  mother: {
    spots: [
      { x: 2700, z: 2700 },
      { x: 2700, z: 1700 },
      { x: 2700, z: 700 },
    ],
    paths: [
      [
        { x: 2700, z: 2700 },
        { x: 2700, z: 2200 },
        { x: 2700, z: 1700 },
      ],
      [
        { x: 2700, z: 1700 },
        { x: 2700, z: 700 },
      ],
    ],
    shore: { x: 2600, z: 500, yaw: 0 },
  },
  discoveries: [
    { id: 'test-park', name: 'Test Park', x: 60, z: 60 },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `spot-${i}`, name: `Spot ${i}`, x: -500 - i * 100, z: 300 })),
  ],
  acorns: [
    { x: 20, z: -20 },
    { x: 40, z: -20 },
  ],
  aid: [{ x: -20, z: -20 }],
};

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function setup(step?: (typeof stepIds)[number], more: { id: string; model: string; x: number; z: number; yaw: number }[] = []) {
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 10, z: 30, yaw: 0 }, ...(more as never[])]);
  game.resume();
  const monsters = new Monsters(game.world, () => 'open', {
    seed: 4,
    night: () => false,
    safe: [
      { x: 0, z: 0, radius: 300 },
      { ...map.school },
    ],
    groupsDay: 2,
    groupsNight: 4,
  });
  game.monsters = monsters;
  const storage = new MemoryStorage();
  const story = new Story(map, { storage, monsters });
  if (step) story.progress.step = step;
  game.story = story;
  let talked: string | undefined;
  game.onTalk = (id) => (talked = id);
  const messages: string[] = [];
  const original = game.message.bind(game);
  game.message = (text: string, seconds?: number) => {
    messages.push(text);
    original(text, seconds);
  };
  return { game, story, monsters, storage, messages, talked: () => talked };
}

const run = (game: Simulation, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, new Set());
    each?.();
  }
};
const go = (game: Simulation, x: number, z: number) => Object.assign(game.walker, { x, z });

describe('talking to people', () => {
  it('starts with Mayor Rosa, talks with E nearby, and moves the story on', () => {
    const { game, story, talked } = setup();
    const o = story.objective(game);
    expect(o.text).toMatch(/Mayor Rosa/);
    expect(o.target).toMatchObject({ x: 5, z: 0 });
    expect(story.hasNews('mayor')).toBe(true);
    go(game, 3, 0);
    game.interact();
    expect(talked()).toBe('mayor');
    const lines = story.conversation('mayor', 'Alex');
    expect(lines.length).toBeGreaterThan(1);
    story.finishTalk('mayor', game);
    expect(story.progress.step).toBe('scout');
    expect(story.hasNews('mayor')).toBe(false);
  });

  it('names who E would talk to, for the prompt, only while E would talk to them', () => {
    const { game } = setup();
    go(game, -10, 0);
    expect(game.talkTarget()).toBeUndefined();
    go(game, 3, 0);
    expect(game.talkTarget()).toMatchObject({ id: 'mayor', name: 'Mayor Rosa' });
    // Knocked down, E does nothing.
    game.knockedOut = 5;
    expect(game.talkTarget()).toBeUndefined();
    game.knockedOut = 0;
    // At the car's door, nearer than anyone, E gets in instead.
    go(game, 9, 30);
    expect(game.talkTarget()).toBeUndefined();
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.talkTarget()).toBeUndefined();
  });

  it('has lines for every person at every step, using your name, with real choices', () => {
    for (const id of characterIds)
      for (const step of stepIds) {
        const lines = linesFor(id, step, { name: 'Alex', samples: 1, acorns: 3, found: 5 });
        expect(lines.length, `${id} at ${step}`).toBeGreaterThan(0);
        for (const line of lines) {
          expect(line.text.length).toBeGreaterThan(0);
          for (const c of line.choices ?? []) expect(c.next).toBeGreaterThanOrEqual(0), expect(c.next).toBeLessThanOrEqual(lines.length);
        }
      }
    expect(linesFor('mayor', 'meet', { name: 'Alex', samples: 0, acorns: 0, found: 0 }).some((l) => l.text.includes('Alex'))).toBe(true);
  });

  it('tells you the bat is what beats slimes, before you go after them (finding 7.19)', () => {
    const context = { name: 'Alex', samples: 0, acorns: 3, found: 5 };
    expect(linesFor('scientist', 'report', context).some((l) => /\bbat\b/i.test(l.text))).toBe(true);
    expect(linesFor('scientist', 'samples', context).some((l) => /\bbat\b/i.test(l.text))).toBe(true);
  });

  it('keeps acorn and exploring tips out of story briefings, for idle talk (finding 7.5)', () => {
    const context = { name: 'Alex', samples: 1, acorns: 3, found: 5 };
    const tip = (l: { text: string }) => /acorn|places in Mill Valley/i.test(l.text);
    expect(linesFor('ranger', 'source', context).some(tip)).toBe(false);
    expect(linesFor('ranger', 'nest', context).some(tip)).toBe(false);
    expect(linesFor('ranger', 'samples', context).some(tip)).toBe(true);
    expect(linesFor('pilot', 'samples', context).some(tip)).toBe(true);
  });

  it("doesn't tell a superhero, who has no car to arm, to get one armed", () => {
    const hero = { name: 'Alex', samples: 3, acorns: 3, found: 5, hero: true };
    const arm = (l: { text: string }) => /\b(your car|onto the garage pad|drive any car|on (?:your|a) car)\b/i.test(l.text);
    for (const [id, step] of [
      ['mechanic', 'gear'],
      ['scientist', 'samples'],
      ['scientist', 'gear'],
    ] as const) {
      expect(linesFor(id, step, { ...hero, hero: false }).some(arm), `${id}:${step} without powers`).toBe(true);
      expect(linesFor(id, step, hero).some(arm), `${id}:${step} as a hero: ${linesFor(id, step, hero).map((l) => l.text).join(' | ')}`).toBe(false);
    }
  });

  it('names buttons, not keys or the mouse, on a touch screen', () => {
    for (const id of characterIds)
      for (const step of stepIds)
        for (const line of linesFor(id, step, { name: 'Alex', samples: 1, acorns: 3, found: 5 }))
          expect(namesKeys(touchSpeech(line.text)), `${id} at ${step}: ${line.text}`).toBe(false);
  });
});

describe('the mystery (specs/22-story.md#the-mystery)', () => {
  const context = { name: 'Alex', samples: 3, acorns: 3, found: 5 };
  const says = (id: Parameters<typeof linesFor>[0], step: Parameters<typeof linesFor>[1], what: RegExp) => linesFor(id, step, context).some((l) => what.test(l.text));

  it('starts with nobody having had a good look, and adds up the clues as you go', () => {
    expect(says('mayor', 'meet', /zombie|slime|brute/i)).toBe(false);
    expect(says('scientist', 'samples', /railroad gravel/i)).toBe(true);
    expect(says('coach', 'samples', /green glow/i)).toBe(true);
    expect(says('ranger', 'source', /storm/i) && says('ranger', 'source', /redwood/i)).toBe(true);
  });

  it('shows what you find at each sighting', () => {
    const { game, messages } = setup('scout');
    go(game, 400, 0);
    run(game, 0.1);
    expect(messages.at(-1)).toMatch(/^Found: Claw marks\. .+ · 1 \/ 3$/);
  });
});

describe('the ending (specs/22-story.md#the-ending)', () => {
  const mayor = map.characters.mayor;
  const others = characterIds.filter((id) => id !== 'mayor');

  it('gathers everyone round Mayor Rosa, has each say a line, and ends the story', () => {
    const { game, story } = setup('nest');
    for (const id of others) expect(story.placeOf(id)).toEqual(map.characters[id]);
    story.progress.step = 'home';
    for (const id of others) {
      const d = Math.hypot(story.placeOf(id).x - mayor.x, story.placeOf(id).z - mayor.z);
      expect(d, id).toBeGreaterThanOrEqual(3);
      expect(d, id).toBeLessThanOrEqual(9);
    }
    const lines = story.conversation('mayor', 'Alex');
    expect(new Set(lines.map((l) => l.who ?? 'mayor'))).toEqual(new Set(characterIds));
    expect(lines.at(-1)!.who ?? 'mayor').toBe('mayor');
    expect(lines.some((l) => /smells like\.\.\. the sea/.test(l.text))).toBe(true);
    // Talking to someone else gathered there is small talk; the mayor ends it.
    go(game, story.placeOf('coach').x + 1, story.placeOf('coach').z);
    expect(game.talkTarget()?.id).toBe('coach');
    story.finishTalk('mayor', game);
    expect(story.progress.step).toBe('done');
    // They stay for the party, then go back to their places once you're away.
    go(game, 300, 0);
    run(game, 0.2);
    expect(story.placeOf('coach')).toEqual(map.gathering.coach);
    go(game, 400, 0);
    run(game, 0.2);
    go(game, 5, 5);
    run(game, 0.2);
    for (const id of others) expect(story.placeOf(id)).toEqual(map.characters[id]);
  });

  it('puts them at their places on loading a finished story', () => {
    const { story } = setup('done');
    for (const id of others) expect(story.placeOf(id)).toEqual(map.characters[id]);
  });

  it("reads the Golden Pickle's plaque when you walk up to it, once each visit", () => {
    const { game, story, messages } = setup('done');
    story.heroName = 'Alex';
    const plaque = () => messages.filter((m) => m.startsWith('The Golden Pickle')).length;
    go(game, map.keepsake.x, map.keepsake.z + 6);
    run(game, 0.2);
    expect(plaque()).toBe(0);
    go(game, map.keepsake.x, map.keepsake.z + 3);
    run(game, 0.5);
    expect(plaque()).toBe(1);
    expect(messages.find((m) => m.startsWith('The Golden Pickle'))).toMatch(/For Alex, who saved the town/);
    go(game, map.keepsake.x, map.keepsake.z + 30);
    run(game, 0.2);
    go(game, map.keepsake.x, map.keepsake.z + 2);
    run(game, 0.2);
    expect(plaque()).toBe(2);
    // Not before the story's done.
    const early = setup('home');
    go(early.game, map.keepsake.x, map.keepsake.z + 2);
    run(early.game, 0.2);
    expect(early.messages.some((m) => m.startsWith('The Golden Pickle'))).toBe(false);
  });
});

describe('the missions', () => {
  it('checks the three sightings one by one', () => {
    const { game, story } = setup('scout');
    for (const [i, s] of map.sightings.entries()) {
      expect(story.objective(game).text).toContain(`${i} / 3`);
      go(game, s.x + 10, s.z);
      run(game, 0.1);
    }
    expect(story.progress.step).toBe('report');
    expect(story.objective(game).target).toMatchObject({ x: 30, z: 10 });
    story.finishTalk('scientist', game);
    expect(story.progress.step).toBe('samples');
  });

  it("doesn't count a sighting flown over: you have to be down at it", () => {
    const { game, story } = setup('scout');
    const s = map.sightings[0];
    // 300 m up, right over it: not seen.
    Object.assign(game.walker, { x: s.x, z: s.z, y: game.world.ground(s.x, s.z, 1e4).y + 300 });
    run(game, 0.1);
    expect(story.progress.sightings).toEqual([]);
    // On the ground beside it: seen.
    Object.assign(game.walker, { x: s.x + 5, z: s.z, y: game.world.ground(s.x + 5, s.z, 1e4).y });
    run(game, 0.1);
    expect(story.progress.sightings).toEqual([0]);
  });

  it('collects slime samples from defeated slimes, waiting by the creek, and hands them in', () => {
    const { game, story, monsters } = setup('samples');
    go(game, 0, -380);
    run(game, 0.2);
    // A group of slimes waits by the creek.
    const slimes = monsters.monsters.filter((m) => m.kind === 'slime');
    expect(slimes.length).toBeGreaterThanOrEqual(3);
    expect(story.objective(game).target).toMatchObject({ x: 0, z: -400 });
    for (const s of slimes.slice(0, 3)) {
      monsters.hit(s, 999, { x: 0, z: 0 }, false);
      run(game, 0.1);
      const drop = story.pickups.find((p) => p.item === 'goo')!;
      expect(drop).toBeDefined();
      go(game, drop.x, drop.z);
      run(game, 0.1);
    }
    expect(story.progress.items.goo).toBe(3);
    expect(story.objective(game).text).toMatch(/Dr\. Patel/);
    story.finishTalk('scientist', game);
    expect(story.progress.step).toBe('gear');
    expect(story.progress.items.goo).toBe(0);
  });

  it('moves on once you drive a car with a weapon', () => {
    const { game, story } = setup('gear');
    run(game, 0.1);
    expect(story.progress.step).toBe('gear');
    game.fit(game.entry('maluch')!, { weapon: 'guns' });
    // Armed but standing somewhere else: not yet (an armed car anywhere skipped Dee).
    run(game, 0.1);
    expect(story.progress.step).toBe('gear');
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    run(game, 0.1);
    expect(story.progress.step).toBe('defend');
  });

  it('counts a vehicle with its own weapons, like a tank', () => {
    const { game, story } = setup('gear', [{ id: 'tank', model: 'tank', x: 40, z: 30, yaw: 0 }]);
    Object.assign(game.walker, game.entryPoint('tank', -1));
    game.interact();
    expect(game.mode).toBe('tank');
    run(game, 0.1);
    expect(story.progress.step).toBe('defend');
  });

  it('lets a superhero, armed with powers, gear up by talking to Dee', () => {
    const { game, story } = setup('gear');
    story.finishTalk('mechanic', game);
    expect(story.progress.step).toBe('gear');
    game.hero = 'steelsuit';
    expect(story.objective(game).text).toBe('Talk to Dee at the garage');
    story.finishTalk('mechanic', game);
    expect(story.progress.step).toBe('defend');
  });

  it('starts the wave once you talk to Coach Sam; three monsters reaching it restart it; defeating all twelve wins', () => {
    const { game, story, monsters, messages } = setup('defend');
    go(game, 880, 0);
    run(game, 0.5);
    // Arriving isn't enough: Coach Sam tells you what's coming first (finding 7.15).
    expect(monsters.monsters.filter((m) => m.tag === 'wave')).toHaveLength(0);
    expect(story.objective(game).text).toMatch(/Talk to Coach Sam/);
    story.finishTalk('coach', game);
    run(game, 0.2);
    expect(story.objective(game).text).toMatch(/Stop the monsters/);
    const wave = () => monsters.monsters.filter((m) => m.tag === 'wave' && m.state !== 'defeated');
    expect(wave()).toHaveLength(storyRules.wave.size);
    expect(monsters.options.safe[1].radius).toBe(storyRules.wave.yard);
    // Hang back: the runners get there first.
    go(game, 1000, -350);
    let restarted = false;
    run(game, 45, () => (restarted ||= messages.some((m) => /doors held/i.test(m))));
    expect(restarted).toBe(true);
    // Defeat them all.
    go(game, 880, 0);
    run(game, 0.2);
    for (const m of [...wave()]) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    run(game, 0.2);
    expect(story.progress.step).toBe('source');
    expect(monsters.options.safe[1].radius).toBe(300);
  });

  it('spawns the nest, which stays put, sends out helpers only when you are close, and ends the story', () => {
    const { game, story, monsters } = setup('nest');
    go(game, 1700, 0);
    run(game, 0.2);
    const nest = monsters.monsters.find((m) => m.kind === 'nest') as Monster;
    expect(nest).toBeDefined();
    expect(nest.health).toBe(1500);
    const helpers = () => monsters.monsters.filter((m) => m.tag === 'nestHelper' && m.state !== 'defeated').length;
    run(game, 12);
    expect(helpers()).toBe(0);
    go(game, 1930, 0);
    run(game, 10.5);
    expect(helpers()).toBe(1);
    run(game, 80);
    expect(helpers()).toBeLessThanOrEqual(6);
    expect(Math.hypot(nest.x - 2000, nest.z)).toBeLessThan(0.01);
    // Rockets count like shotgun blasts against monsters: 1.5×, once its pods are popped.
    for (const p of monsters.monsters.filter((m) => m.kind === 'pod')) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    const before = nest.health;
    monsters.hit(nest, 100, { x: 0, z: 0 }, false, 'shotgun');
    expect(before - nest.health).toBeCloseTo(150, 6);
    monsters.hit(nest, 99999, { x: 0, z: 0 }, false);
    run(game, 0.2);
    expect(story.progress.step).toBe('home');
    story.finishTalk('mayor', game);
    expect(story.progress.step).toBe('done');
    expect(monsters.options.groupsDay).toBe(1);
    expect(monsters.options.groupsNight).toBe(2);
  });
});

describe('checkpoints', () => {
  /** Knocked out where you stand, then awake again. */
  const knockOut = (game: Simulation) => {
    game.hurt(healthRules.max * 3);
    expect(game.knockedOut).toBeGreaterThan(0);
    run(game, healthRules.knockout + 1);
    expect(game.knockedOut).toBe(0);
  };

  // A knockout at the school or the nest sent you downtown, the armed car left behind.
  it('at the school, wakes you beside the car you came in, to get back into the fight', () => {
    const { game } = setup('defend');
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const car = game.entry('maluch')!;
    car.physics.place(game.world, 960, 40, 0);
    run(game, 0.2);
    game.interact();
    expect(game.mode).toBe('foot');
    go(game, 1000, 0);
    knockOut(game);
    const door = game.entryPoint('maluch', -1);
    expect(Math.hypot(game.walker.x - door.x, game.walker.z - door.z)).toBeLessThan(1);
  });

  it('without a car near, wakes you beside Coach Sam at the school, or Ranger Kai below the nest', () => {
    const coach = setup('defend');
    go(coach.game, 1000, 0);
    knockOut(coach.game);
    expect(Math.hypot(coach.game.walker.x - 1000, coach.game.walker.z - 20)).toBeLessThan(6);
    const ranger = setup('nest');
    go(ranger.game, 2000, 0);
    knockOut(ranger.game);
    expect(Math.hypot(ranger.game.walker.x - 0, ranger.game.walker.z + 200)).toBeLessThan(6);
  });

  // Continue and fast travel set you down at the school on foot, the armed car left behind (finding 7.15).
  it('brings your armed car along when you fast-travel to a fight, but not between the fights', () => {
    for (const step of ['defend', 'nest', 'scout'] as const) {
      const { game } = setup(step);
      Object.assign(game.walker, game.entryPoint('maluch', -1));
      game.interact();
      const e = game.entry('maluch')!;
      e.loadout = { weapon: 'guns', ram: false, armor: false, ammo: 100 };
      run(game, 0.2);
      game.interact();
      expect(game.mode).toBe('foot');
      expect(game.travel({ x: 990, z: 60, yaw: 0 })).toBe(true);
      run(game, 0.2);
      const at = e.physics.body.position;
      const away = Math.hypot(at.x - game.walker.x, at.z - game.walker.z);
      if (step === 'scout') expect(away, step).toBeGreaterThan(500);
      else expect(away, step).toBeLessThan(6);
    }
  });

  it('leaves an unarmed car where it was', () => {
    const { game } = setup('defend');
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    run(game, 0.2);
    game.interact();
    game.travel({ x: 990, z: 60, yaw: 0 });
    const at = game.entry('maluch')!.physics.body.position;
    expect(Math.hypot(at.x - game.walker.x, at.z - game.walker.z)).toBeGreaterThan(500);
  });

  it('wakes you at the start as usual between the fights', () => {
    const { game } = setup('scout');
    go(game, 1000, 0);
    knockOut(game);
    expect(Math.hypot(game.walker.x - game.layout.start.x, game.walker.z - game.layout.start.z)).toBeLessThan(15);
  });
});

describe('the climb (specs/22-story.md#the-climb)', () => {
  const knockOut = (game: Simulation) => {
    game.hurt(healthRules.max * 3);
    run(game, healthRules.knockout + 1);
    expect(game.knockedOut).toBe(0);
  };
  const fight = (monsters: Monsters, i: number) => monsters.monsters.filter((m) => m.tag === `climb:${i}` && m.state !== 'defeated');

  it('saves a fight won, said by Kai', () => {
    const { game, story, monsters, storage, messages } = setup('nest');
    go(game, 3000, -200);
    run(game, 0.2);
    expect(messages.at(-1)).toMatch(/^Kai: /);
    for (const m of fight(monsters, 0)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    run(game, 0.2);
    expect(story.progress.climb).toEqual([0]);
    expect(loadProgress(storage).climb).toEqual([0]);
    expect(messages.at(-1)).toMatch(/^Kai: /);
  });

  it("keeps the Hairpin's runners still until you come within 45 m, then they all charge", () => {
    const { game, story, monsters } = setup('nest');
    story.progress.climb = [0];
    go(game, 3000, 400 - 70);
    run(game, 0.2);
    const runners = fight(monsters, 1).filter((m) => m.kind === 'runner');
    expect(runners).toHaveLength(6);
    const before = runners.map((m) => ({ x: m.x, z: m.z }));
    run(game, 3);
    runners.forEach((m, i) => expect(Math.hypot(m.x - before[i].x, m.z - before[i].z)).toBeLessThan(0.3));
    go(game, 3000, 400 - 40);
    run(game, 0.5);
    for (const m of runners) expect(m.state).toBe('chase');
    expect(runners.some((m, i) => Math.hypot(m.x - before[i].x, m.z - before[i].z) > 1)).toBe(true);
  });

  it('springs the whole ambush when one of the runners is hit', () => {
    const { game, story, monsters } = setup('nest');
    story.progress.climb = [0];
    go(game, 3000, 400 - 120);
    run(game, 0.2);
    const runners = fight(monsters, 1).filter((m) => m.kind === 'runner');
    monsters.hit(runners[0], 1, { x: 0, z: 0 }, false);
    run(game, 0.2);
    for (const m of runners.filter((m) => m.state !== 'defeated' && m.state !== 'down')) expect(m.state).toBe('chase');
    for (const m of runners) expect(m.hold).toBeUndefined();
  });

  it('keeps the fights won in a save during The Nest only', () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'nest', climb: [0, 2] });
    expect(loadProgress(storage).climb).toEqual([0, 2]);
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'nest', climb: [1, 9, 'x', 1] }));
    expect(loadProgress(storage).climb).toEqual([1]);
    saveProgress(storage, { ...freshProgress(), step: 'home', climb: [0, 1, 2, 3] });
    expect(loadProgress(storage).climb).toBeUndefined();
  });

  it('forgets the fights when the story moves on or starts over', () => {
    const { game, story, monsters } = setup('nest');
    story.progress.climb = [0, 1];
    go(game, 1990, 0);
    run(game, 0.2);
    const nest = monsters.monsters.find((m) => m.kind === 'nest')!;
    monsters.hit(nest, 99999, { x: 0, z: 0 }, false);
    run(game, 0.2);
    expect(story.progress.step).toBe('home');
    expect(story.progress.climb).toBeUndefined();
  });

  it('with no car to wake beside, wakes you on the road past the highest fight won', () => {
    const { game, story } = setup('nest');
    story.progress.climb = [0, 1];
    go(game, 3000, 900);
    knockOut(game);
    expect(game.walker.x).toBeCloseTo(3000, -1);
    expect(game.walker.z).toBeGreaterThan(400);
    expect(game.walker.z).toBeLessThan(440);
  });

  it('takes Kai along in your car near his place, and he shoots monsters out of the window', () => {
    const { game, story, monsters, messages } = setup('nest');
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    game.entry('maluch')!.physics.place(game.world, 0, -185, 0);
    run(game, 0.2);
    expect(story.kai.with).toBe(true);
    expect(messages).toContain("Kai: I'm coming with you. I'll ride shotgun!");
    // Not standing at his place any more.
    expect(story.kaiAway).toBe(true);
    const [zombie] = monsters.addGroup('zombie', 25, -185, 1);
    run(game, 3);
    expect(zombie.health < 60 || zombie.state === 'defeated').toBe(true);
    expect(story.kaiShots.length).toBeGreaterThan(0);
    // Over, he rides on till you get out, then he's back at his place.
    story.progress.step = 'home';
    run(game, 0.1);
    expect(story.kai.with).toBe(true);
    game.interact();
    run(game, 0.1);
    expect(story.kai.with).toBe(false);
  });

  it('says to fight up the grade until the Guardian is won or the nest is near', () => {
    const { game, story } = setup('nest');
    go(game, 0, -150);
    expect(story.objective(game).text).toMatch(/^Fight your way up the grade to the nest/);
    expect(story.objective(game).target).toMatchObject({ x: 2000, z: 0 });
    story.progress.climb = [3];
    expect(story.objective(game).text).toMatch(/^Destroy the nest/);
    story.progress.climb = [];
    go(game, 1900, 0);
    expect(story.objective(game).text).toMatch(/^Destroy the nest/);
  });
});

describe('the nest fight (specs/22-story.md#the-nest-fight)', () => {
  const pop = (monsters: Monsters) => {
    for (const p of monsters.monsters.filter((m) => m.kind === 'pod')) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
  };

  it('counts the pods left, then shows the open nest’s health', () => {
    const { game, story, monsters } = setup('nest');
    go(game, 1900, 0);
    run(game, 0.2);
    expect(story.objective(game).text).toBe('Pop the glowing pods on the nest · 3 left');
    pop(monsters);
    run(game, 0.2);
    expect(story.objective(game).text).toBe('Destroy the nest · 100%');
  });

  it('knocks you over with a lob of goo that lands on you, and leaves it slippery', () => {
    const { game, story, monsters } = setup('nest');
    go(game, 1960, 0);
    run(game, 0.2);
    pop(monsters);
    let lob: { x: number; z: number } | undefined;
    for (let t = 0; t < 6 && !lob; t += dt) {
      run(game, dt);
      lob = story.boss()?.lobs[0];
    }
    expect(lob).toBeDefined();
    expect(Math.hypot(lob!.x - 1960, lob!.z)).toBeLessThan(1);
    const before = game.health;
    run(game, nestRules.lob.flight + 0.1);
    expect(before - game.health).toBeGreaterThanOrEqual(nestRules.lob.foot);
    expect(game.helpless).toBe(true);
    expect(story.gripAt(lob!.x, lob!.z)).toBe(nestRules.puddle.grip);
    // Down, and just up again: nothing more knocks you over for a moment.
    const hurt = game.health;
    for (let t = 0; t < 6 && game.helpless; t += dt) run(game, dt);
    run(game, nestRules.grace - 0.2);
    expect(game.helpless).toBe(false);
    expect(game.health).toBeGreaterThanOrEqual(hurt);
    // Out of its reach, so no more come down there: the puddle dries.
    for (let t = 0; t < 6 && game.helpless; t += dt) run(game, dt);
    go(game, 1850, 0);
    // (One more may be in the air as you go.)
    run(game, nestRules.puddle.life + nestRules.lob.flight + 1);
    expect(story.gripAt(lob!.x, lob!.z)).toBe(1);
  });
});

describe('the second act (specs/49-the-tide-things.md)', () => {
  it('begins once the gathering breaks up, with Dr. Patel to see', () => {
    const { game, story, messages } = setup('home');
    story.finishTalk('mayor', game);
    go(game, 300, 0);
    run(game, 0.2);
    expect(story.progress.step).toBe('done');
    go(game, 400, 0);
    run(game, 0.2);
    expect(story.progress.step).toBe('sea');
    expect(messages).toContain('Dr. Patel has found something in the last of the goo. Visit her at the library!');
    expect(story.hasNews('scientist')).toBe(true);
    // The Golden Pickle stays.
    expect(story.keepsake).toBe(true);
  });

  it('begins at once on loading a finished story, and New story goes back to the first act', () => {
    const { game, story } = setup('done');
    run(game, 0.1);
    expect(story.progress.step).toBe('sea');
    story.reset();
    expect(story.progress.step).toBe('meet');
    expect(story.keepsake).toBe(false);
  });

  it('moves from Sea Smell to Glow Watch when Dr. Patel has told you', () => {
    const { game, story, messages } = setup('sea');
    expect(story.objective(game).target).toMatchObject({ x: map.characters.scientist.x, z: map.characters.scientist.z });
    expect(story.conversation('scientist').some((l) => /sea water/i.test(l.text))).toBe(true);
    story.finishTalk('scientist', game);
    expect(story.progress.step).toBe('glow');
    expect(messages).toContain('New mission: fly the coast at night with Pilot Frank');
  });

  it("points at Frank until he's briefed you, then at the nearest glow, counting", () => {
    const { game, story } = setup('glow');
    expect(story.objective(game).text).toBe('Talk to Pilot Frank at the airfield');
    expect(story.hasNews('pilot')).toBe(true);
    expect(story.nightHeld).toBe(false);
    expect(story.flown).toBe(false);
    story.finishTalk('pilot', game);
    expect(story.progress.rallied).toBe(true);
    expect(story.hasNews('pilot')).toBe(false);
    expect(story.nightHeld).toBe(true);
    // A mission flown: its objective shows in the air, in place of the flying hints.
    expect(story.flown).toBe(true);
    const o = story.objective(game);
    expect(o.text).toBe('Fly the coast and spot the green glows · 0 / 3');
    expect(o.target).toMatchObject({ x: -2500, z: 2000, label: 'Glow' });
    story.progress.glows = [0];
    expect(story.objective(game).target).toMatchObject({ x: -2500, z: -2600 });
    expect(story.objective(game).text).toMatch(/· 1 \/ 3$/);
  });

  it('spots a glow from 30 m up and within 600 m, once each, and moves on to Tide Pools with all three', () => {
    const { game, story, messages } = setup('glow');
    const over = (i: number, y: number) => {
      const g = map.glows[i];
      Object.assign(game.walker, { x: g.x + (g.x < 0 ? 300 : -300), y, z: g.z });
      run(game, dt);
    };
    // Not before Frank's briefing, and not from the ground.
    over(0, 120);
    expect(story.progress.glows ?? []).toEqual([]);
    story.finishTalk('pilot', game);
    over(0, 0);
    expect(story.progress.glows ?? []).toEqual([]);
    over(0, 120);
    expect(story.progress.glows).toEqual([0]);
    expect(messages).toContain('Spotted: a green glow at Muir Beach · 1 / 3');
    over(0, 120);
    expect(story.progress.glows).toEqual([0]);
    over(1, 120);
    over(2, 120);
    expect(story.progress.step).toBe('pools');
    expect(messages).toContain("All three glows spotted! Coach Sam's kids found something at Muir Beach.");
    expect(story.nightHeld).toBe(false);
    // Coach Sam has the news now.
    expect(story.objective(game).text).toBe('Talk to Coach Sam at Tam Valley Elementary');
    expect(story.hasNews('coach')).toBe(true);
  });

  it('takes Frank along in an aircraft near him after his briefing, not in a car, and he stays till you get out after', () => {
    const f = map.characters.pilot;
    const { game, story, messages } = setup('glow', [
      { id: 'cessna', model: 'plane', x: f.x + 12, z: f.z, yaw: 0 },
      { id: 'van', model: 'minivan', x: f.x - 12, z: f.z, yaw: 0 },
    ]);
    const board = (id: string) => {
      if (game.mode !== 'foot') game.interact();
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
      expect(game.mode).toBe(id);
      run(game, 0.2);
    };
    board('cessna');
    expect(story.frank.with).toBe(false);
    game.interact();
    story.finishTalk('pilot', game);
    board('van');
    expect(story.frank.with).toBe(false);
    board('cessna');
    expect(story.frank.with).toBe(true);
    expect(story.frank.aboard).toBe('cessna');
    expect(messages).toContain("Frank: Mind if I ride along? I'll keep an eye out for those glows!");
    expect(story.away('pilot')).toBe(true);
    story.progress.step = 'pools';
    run(game, 0.1);
    expect(story.frank.with).toBe(true);
    expect(story.away('pilot')).toBe(true);
    run(game, 6);
    expect(messages).toContain(sendoffs.pilot!.pools);
    game.interact();
    run(game, 0.1);
    expect(story.frank.with).toBe(false);
    expect(story.away('pilot')).toBe(false);
  });

  it('keeps the briefing and the glows spotted in a save on Glow Watch only', () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'glow', rallied: true, glows: [0, 2] });
    expect(loadProgress(storage)).toMatchObject({ step: 'glow', rallied: true, glows: [0, 2] });
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'glow', glows: [1, 7, 'x', 1] }));
    expect(loadProgress(storage).glows).toEqual([1]);
    saveProgress(storage, { ...freshProgress(), step: 'bay', rallied: true, glows: [0, 1, 2] });
    expect(loadProgress(storage).glows).toBeUndefined();
    expect(loadProgress(storage).rallied).toBeUndefined();
  });

  it("on Tide Pools, sends you to Coach Sam, then to the nearest cluster standing, counting", () => {
    const { game, story } = setup('pools');
    expect(story.objective(game)).toMatchObject({ text: 'Talk to Coach Sam at Tam Valley Elementary', target: { x: map.characters.coach.x, z: map.characters.coach.z } });
    expect(story.hasNews('coach')).toBe(true);
    expect(story.conversation('coach').some((l) => /Muir Beach/.test(l.text))).toBe(true);
    story.finishTalk('coach', game);
    expect(story.progress.rallied).toBe(true);
    expect(story.hasNews('coach')).toBe(false);
    go(game, -2440, 2040);
    expect(story.objective(game)).toMatchObject({ text: 'Smash the eggs at Muir Beach · 0 / 3', target: { x: -2460, z: 2030, label: 'Eggs' } });
    story.progress.eggs = [2];
    expect(story.objective(game)).toMatchObject({ text: 'Smash the eggs at Muir Beach · 1 / 3', target: { x: -2480, z: 2015 } });
  });

  it("smashing the clusters saves each, and with all three moves on to Dee's Boat", () => {
    const { game, story, monsters, messages, storage } = setup('pools');
    story.finishTalk('coach', game);
    go(game, -2470, 1990);
    run(game, 0.1);
    const clutches = monsters.monsters.filter((m) => m.kind === 'clutch');
    expect(clutches).toHaveLength(3);
    monsters.hit(clutches[0], 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.eggs).toEqual([0]);
    expect(messages).toContain('Eggs smashed · 1 / 3');
    expect(loadProgress(storage)).toMatchObject({ step: 'pools', rallied: true, eggs: [0] });
    for (const c of clutches.slice(1)) monsters.hit(c, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.step).toBe('boat');
    expect(story.progress.eggs).toBeUndefined();
    expect(messages).toContain('The eggs are smashed! The scuttlers fled into the sea, toward the bay. You’ll need a boat…');
    // Dee has the news now.
    expect(story.objective(game).text).toBe('Talk to Dee at the garage');
    expect(story.hasNews('mechanic')).toBe(true);
  });

  it("takes Kai along after Coach Sam's briefing, not before, and he stays till you get out after", () => {
    const { game, story, messages } = setup('pools', [{ id: 'jeep', model: 'maluch', x: 12, z: -200, yaw: 0 }]);
    const board = () => {
      if (game.mode !== 'foot') game.interact();
      Object.assign(game.walker, game.entryPoint('jeep', -1));
      game.interact();
      expect(game.mode).toBe('jeep');
      run(game, 0.2);
    };
    board();
    expect(story.kai.with).toBe(false);
    expect(story.kaiAway).toBe(false);
    story.finishTalk('coach', game);
    board();
    expect(story.kai.with).toBe(true);
    expect(story.kaiAway).toBe(true);
    expect(messages).toContain("Kai: Eggs on the beach? I'm coming. I'll ride shotgun!");
    story.progress.step = 'boat';
    run(game, 0.1);
    expect(story.kai.with).toBe(true);
    game.interact();
    run(game, 0.1);
    expect(story.kai.with).toBe(false);
    expect(story.kaiAway).toBe(false);
  });

  it('on Tide Pools wakes you beside your car near the beach, or else at Muir Beach', () => {
    const { game, story } = setup('pools', [{ id: 'jeep', model: 'maluch', x: -2440, z: 1900, yaw: 0 }]);
    expect(story.checkpoint(game)).toBeNull();
    story.finishTalk('coach', game);
    expect(story.checkpoint(game)).toEqual({ ...map.pools.wake, text: 'You come to at Muir Beach. Back into the fight!' });
    Object.assign(game.walker, game.entryPoint('jeep', -1));
    game.interact();
    run(game, 0.1);
    game.interact();
    expect(story.checkpoint(game)?.text).toBe('You come to beside the Maluch 126p. Back into the fight!');
  });

  it('keeps the briefing and the clusters smashed in a save on Tide Pools only', () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'pools', rallied: true, eggs: [2, 0] });
    expect(loadProgress(storage)).toMatchObject({ step: 'pools', rallied: true, eggs: [2, 0] });
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'pools', eggs: [1, 3, 'x', 1] }));
    expect(loadProgress(storage).eggs).toEqual([1]);
    saveProgress(storage, { ...freshProgress(), step: 'boat', eggs: [0, 1, 2] });
    expect(loadProgress(storage).eggs).toBeUndefined();
  });

  const pickle = (x: number, z: number) => ({ id: 'pickle', model: 'seaPickle', x, z, yaw: 0 });

  it("on Dee's Boat, Dee has news until her talk; then the Sea Pickle waits, and at its helm Run the Bay begins at night", () => {
    const { game, story, messages } = setup('boat', [pickle(-1590, -2380)]);
    expect(story.pickleReady).toBe(false);
    run(game, 0.1);
    expect(game.entry('pickle')).toBeUndefined();
    expect(story.objective(game)).toMatchObject({ text: 'Talk to Dee at the garage', target: { x: map.characters.mechanic.x, z: map.characters.mechanic.z } });
    expect(story.hasNews('mechanic')).toBe(true);
    expect(story.conversation('mechanic').some((l) => /Sea Pickle/.test(l.text))).toBe(true);
    story.finishTalk('mechanic', game);
    expect(story.progress.rallied).toBe(true);
    expect(story.hasNews('mechanic')).toBe(false);
    expect(story.pickleReady).toBe(true);
    run(game, 0.1);
    const at = game.entry('pickle')!.physics.body.position;
    expect(story.objective(game)).toMatchObject({ text: 'Take the Sea Pickle out at Schoonmaker Point Marina', target: { x: at.x, z: at.z, label: 'Sea Pickle' } });
    expect(story.nightHeld).toBe(false);
    Object.assign(game.walker, game.entryPoint('pickle', -1));
    game.interact();
    run(game, 0.1);
    expect(story.progress.step).toBe('bay');
    expect(messages).toContain("Dee: She's all yours! Run the bay tonight and sink those pod rafts. Kai's on the dock!");
    expect(story.nightHeld).toBe(true);
    // Hers for good, but not before the act gets to her.
    story.progress.step = 'dive';
    expect(story.pickleReady).toBe(true);
    story.progress.step = 'pools';
    expect(story.pickleReady).toBe(false);
  });

  it('on Run the Bay, Kai boards from the dock, the rafts are the objective, each sunk saved, and three move on to The Dive', () => {
    const { game, story, monsters, messages, storage } = setup('bay', [pickle(-1590, -2380)]);
    expect(story.placeOf('ranger')).toEqual(map.bay.kai);
    Object.assign(game.walker, game.entryPoint('pickle', -1));
    game.interact();
    run(game, 0.2);
    expect(story.kai.with).toBe(true);
    expect(messages).toContain("Kai: Ready to run the bay! You drive, I'll watch the water.");
    expect(story.objective(game)).toMatchObject({ text: 'Sink the pod rafts on Richardson Bay · 0 / 3', target: { x: -1500, z: -2500, label: 'Raft' } });
    game.interact();
    go(game, -1520, -2500);
    run(game, 0.1);
    const podsOf = (i: number) => monsters.monsters.filter((m) => m.kind === 'pod' && Math.hypot(m.x - map.bay.rafts[i].x, m.z - map.bay.rafts[i].z) < 10);
    expect(podsOf(0)).toHaveLength(3);
    for (const p of podsOf(0)) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.rafts).toEqual([0]);
    expect(messages).toContain('Raft sunk · 1 / 3');
    expect(loadProgress(storage)).toMatchObject({ step: 'bay', rafts: [0] });
    expect(story.objective(game).text).toBe('Sink the pod rafts on Richardson Bay · 1 / 3');
    for (const p of [...podsOf(1), ...podsOf(2)]) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.step).toBe('dive');
    expect(messages).toContain('All three rafts sunk! Their last pods drifted off toward Fort Baker…');
    expect(story.nightHeld).toBe(false);
    expect(story.objective(game).text).toBe('Talk to Dee on the dock at Schoonmaker Point');
    expect(story.hasNews('mechanic')).toBe(true);
    // He's in the boat you left, farther off than he waits for you (specs/22-story.md#ranger-kai-rides-along).
    run(game, 0.1);
    expect(story.kai.with).toBe(false);
  });

  it('on The Dive, Dee waits on the dock with news; after her talk she rides along in a boat, not a car, and the pods are the objective', () => {
    const d = map.dive.dee;
    const { game, story, messages } = setup('dive', [
      { id: 'skiff', model: 'runabout', x: d.x + 12, z: d.z, yaw: 0 },
      { id: 'van', model: 'minivan', x: d.x - 12, z: d.z, yaw: 0 },
    ]);
    expect(story.placeOf('mechanic')).toEqual(d);
    expect(story.hasNews('mechanic')).toBe(true);
    expect(story.conversation('mechanic').some((l) => /hold C/.test(l.text))).toBe(true);
    expect(story.objective(game)).toMatchObject({ text: 'Talk to Dee on the dock at Schoonmaker Point', target: { x: d.x, z: d.z } });
    const board = (id: string) => {
      if (game.mode !== 'foot') game.interact();
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
      expect(game.mode).toBe(id);
      run(game, 0.2);
    };
    board('skiff');
    expect(story.dee.with).toBe(false);
    game.interact();
    story.finishTalk('mechanic', game);
    expect(story.progress.rallied).toBe(true);
    expect(story.hasNews('mechanic')).toBe(false);
    board('van');
    expect(story.dee.with).toBe(false);
    board('skiff');
    expect(story.dee.with).toBe(true);
    expect(story.dee.aboard).toBe('skiff');
    expect(messages).toContain("Dee: Off to Fort Baker! I'll hold the boat while you dive.");
    expect(story.away('mechanic')).toBe(true);
    const [a] = map.dive.pods;
    expect(story.objective(game)).toMatchObject({ text: 'Dive for the pods off Fort Baker · 0 / 3', target: { x: a.x, z: a.z, label: 'Pod' } });
    story.progress.step = 'mother';
    run(game, 0.1);
    expect(story.dee.with).toBe(true);
    game.interact();
    run(game, 0.1);
    expect(story.dee.with).toBe(false);
    expect(story.away('mechanic')).toBe(false);
    expect(story.placeOf('mechanic')).toEqual(map.characters.mechanic);
  });

  it('on The Dive, calls the spot once within 60 m, saves each pod popped, and three move on to The Tide Mother', () => {
    const { game, story, messages, storage } = setup('dive');
    story.progress.rallied = true;
    const [a, b, c] = map.dive.pods;
    const spot = () => messages.filter((m) => /This is the spot/.test(m));
    go(game, a.x - 100, a.z);
    run(game, 0.1);
    expect(spot()).toHaveLength(0);
    go(game, a.x - 50, a.z);
    run(game, 0.1);
    expect(spot()).toEqual(['📻 Dee: This is the spot! Over the side, dive down and swim into the pods. Come up for air!']);
    go(game, a.x - 1, a.z);
    run(game, 0.1);
    expect(story.progress.pods).toEqual([0]);
    expect(messages).toContain('Pod popped · 1 / 3');
    expect(loadProgress(storage)).toMatchObject({ step: 'dive', pods: [0] });
    go(game, a.x - 50, a.z);
    run(game, 0.1);
    expect(spot()).toHaveLength(1);
    expect(story.objective(game)).toMatchObject({ text: 'Dive for the pods off Fort Baker · 1 / 3', target: { x: b.x, z: b.z, label: 'Pod' } });
    go(game, b.x, b.z + 1);
    run(game, 0.1);
    go(game, c.x, c.z + 1);
    run(game, 0.1);
    expect(story.progress.step).toBe('mother');
    expect(messages).toContain('All three pods popped! Far out past the Golden Gate, something huge is stirring…');
    expect(story.objective(game).text).toBe('Talk to Dr. Patel at the library');
    expect(story.hasNews('scientist')).toBe(true);
  });

  it('on The Dive wakes you on the dock at Horseshoe Cove', () => {
    const { game, story } = setup('dive');
    expect(story.checkpoint(game)).toEqual({ ...map.dive.wake, text: 'You come to on the dock at Horseshoe Cove. Catch your breath and dive again!' });
  });

  it('keeps the pods popped and the briefing on The Dive in a save', () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'dive', rallied: true, pods: [2, 0] });
    expect(loadProgress(storage)).toMatchObject({ step: 'dive', rallied: true, pods: [2, 0] });
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'dive', pods: [1, 3, 'x'] }));
    expect(loadProgress(storage).pods).toEqual([1]);
    saveProgress(storage, { ...freshProgress(), step: 'homecoming', rallied: true, pods: [0, 1, 2] });
    expect(loadProgress(storage).pods).toBeUndefined();
    expect(loadProgress(storage).rallied).toBeUndefined();
  });

  it('on Run the Bay wakes you on the dock', () => {
    const { game, story } = setup('bay');
    expect(story.checkpoint(game)).toEqual({ ...map.bay.kai, text: 'You come to on the dock at Schoonmaker Point. Back out on the bay!' });
  });

  it("keeps Dee's briefing on Dee's Boat and the rafts sunk on Run the Bay in a save", () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'boat', rallied: true });
    expect(loadProgress(storage)).toMatchObject({ step: 'boat', rallied: true });
    saveProgress(storage, { ...freshProgress(), step: 'bay', rafts: [2, 0] });
    expect(loadProgress(storage)).toMatchObject({ step: 'bay', rafts: [2, 0] });
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'bay', rafts: [1, 3, 'x'] }));
    expect(loadProgress(storage).rafts).toEqual([1]);
    saveProgress(storage, { ...freshProgress(), step: 'dive', rafts: [0, 1, 2] });
    expect(loadProgress(storage).rafts).toBeUndefined();
  });

  it('on The Tide Mother, Patel has news until her talk; then the night holds, Kai waits on the dock, and the objective follows her', () => {
    const { game, story, monsters, messages } = setup('mother');
    const [s1] = map.mother.spots;
    expect(story.objective(game)).toMatchObject({ text: 'Talk to Dr. Patel at the library', target: { x: map.characters.scientist.x, z: map.characters.scientist.z } });
    expect(story.hasNews('scientist')).toBe(true);
    expect(story.conversation('scientist').some((l) => /Tide Mother/.test(l.text))).toBe(true);
    expect(story.nightHeld).toBe(false);
    story.finishTalk('scientist', game);
    expect(story.progress.rallied).toBe(true);
    expect(story.hasNews('scientist')).toBe(false);
    expect(story.nightHeld).toBe(true);
    expect(story.placeOf('ranger')).toEqual(map.bay.kai);
    expect(story.objective(game)).toMatchObject({ text: 'Stop the Tide Mother off Sausalito', target: { x: s1.x, z: s1.z, label: 'Tide Mother' } });
    go(game, s1.x - 300, s1.z);
    run(game, 0.1);
    expect(messages).toContain('The Tide Mother rises off Sausalito! Shoot her glowing barnacles!');
    expect(story.objective(game)).toMatchObject({ text: "Shoot the Tide Mother's glowing barnacles · 4 left", target: { x: s1.x, z: s1.z, label: 'Tide Mother' } });
    for (const b of monsters.monsters.filter((m) => m.kind === 'barnacle')) monsters.hit(b, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.tide).toBe(1);
    expect(messages).toContain("She's diving! After her, up the bay!");
    expect(story.objective(game).text).toBe("After her! She's heading up the bay");
  });

  it('on The Tide Mother, her last stand shows her health, and beating her moves on to Homecoming at dawn', () => {
    const { game, story, monsters, messages } = setup('mother');
    Object.assign(story.progress, { rallied: true, tide: 2 });
    const s3 = map.mother.spots[2];
    go(game, s3.x - 100, s3.z);
    run(game, 0.1);
    const m = monsters.monsters.find((q) => q.kind === 'mother')!;
    expect(story.objective(game)).toMatchObject({ text: 'Finish the Tide Mother · 100%', target: { x: s3.x, z: s3.z, label: 'Tide Mother' } });
    monsters.hit(m, 740, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.objective(game).text).toBe('Finish the Tide Mother · 63%');
    monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.step).toBe('homecoming');
    expect(messages).toContain("The Tide Mother sinks beneath the bay for good! Everyone's gathering at Lytton Square.");
    expect(story.nightHeld).toBe(false);
    expect(story.objective(game)).toMatchObject({ text: 'Tell Mayor Rosa the good news', target: { x: map.characters.mayor.x, z: map.characters.mayor.z } });
  });

  it('on The Tide Mother wakes you on the dock, or on the shore in her last stand', () => {
    const { game, story } = setup('mother');
    expect(story.checkpoint(game)).toEqual({ ...map.bay.kai, text: 'You come to on the dock at Schoonmaker Point. Back after her!' });
    story.progress.tide = 2;
    expect(story.checkpoint(game)).toEqual({ ...map.mother.shore, text: 'You come to on the shore. Back into the fight!' });
  });

  it('keeps the stages won and the briefing on The Tide Mother in a save', () => {
    const { storage } = setup();
    saveProgress(storage, { ...freshProgress(), step: 'mother', rallied: true, tide: 2 });
    expect(loadProgress(storage)).toMatchObject({ step: 'mother', rallied: true, tide: 2 });
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'mother', tide: 7 }));
    expect(loadProgress(storage).tide).toBeUndefined();
    saveProgress(storage, { ...freshProgress(), step: 'homecoming', rallied: true, tide: 2 });
    expect(loadProgress(storage).tide).toBeUndefined();
    expect(loadProgress(storage).rallied).toBeUndefined();
  });

  it("on Homecoming gathers everyone round Rosa; her talk ends the act, everyone stays a while, and the plaque names both acts", () => {
    const { game, story, messages } = setup('homecoming');
    story.heroName = 'Alex';
    const others = characterIds.filter((id) => id !== 'mayor');
    for (const id of others) expect(story.placeOf(id)).toEqual(map.gathering[id]);
    expect(story.hasNews('mayor')).toBe(true);
    const lines = story.conversation('mayor');
    expect(new Set(lines.map((l) => l.who ?? 'mayor'))).toEqual(new Set(characterIds));
    expect(lines.at(-1)!.who ?? 'mayor').toBe('mayor');
    story.finishTalk('mayor', game);
    expect(story.progress.step).toBe('over');
    expect(messages).toContain('The bay is safe! Thank you, Alex!');
    for (const id of characterIds) expect(story.hasNews(id), id).toBe(false);
    expect(story.objective(game).text).toMatch(/^Explore · /);
    go(game, 300, 0);
    run(game, 0.2);
    expect(story.placeOf('coach')).toEqual(map.gathering.coach);
    go(game, 400, 0);
    run(game, 0.2);
    for (const id of others) expect(story.placeOf(id)).toEqual(map.characters[id]);
    expect(story.progress.step).toBe('over');
    go(game, map.keepsake.x, map.keepsake.z + 2);
    run(game, 0.2);
    expect(messages.find((m) => m.startsWith('The Golden Pickle'))).toBe("The Golden Pickle · Mill Valley's highest honor · For Alex, who saved the town from the Night Things and the Tide Things");
  });

  it("lists the act's missions in the journal, and not the first act's end as one", () => {
    const { game, story } = setup('glow');
    const j = story.journal(game);
    expect(j.mission).toBe('Glow Watch');
    expect(j.finished).toContain('Sea Smell');
    expect(j.finished).toContain('Home');
    expect(j.finished).not.toContain('Mill Valley is safe (mostly)');
  });
});

describe('items and discoveries', () => {
  it('uses a first-aid kit above 100 health with a cat', () => {
    const { game, story } = setup();
    game.pet = 'cat';
    game.health = 110;
    go(game, -20, -20);
    run(game, 0.1);
    expect(game.health).toBe(125);
    expect(story.progress.items.firstAid).toBe(0);
  });

  it('heals with first aid when hurt, keeps up to three, and uses one below 30', () => {
    const { game, story } = setup();
    game.health = 40;
    go(game, -20, -20);
    run(game, 0.1);
    expect(game.health).toBeGreaterThanOrEqual(89);
    expect(story.progress.items.firstAid).toBe(0);
    // Full health: it goes in your pocket (the kit comes back after 2 minutes).
    game.health = healthRules.max;
    run(game, storyRules.aidRespawn + 1);
    expect(story.progress.items.firstAid).toBe(1);
    game.health = 20;
    go(game, 300, 300);
    run(game, 0.1);
    expect(story.progress.items.firstAid).toBe(0);
    expect(game.health).toBeGreaterThanOrEqual(69);
  });

  it('counts each acorn and discovery once, with a message, and unlocks gold paint at ten', () => {
    const { game, story, messages } = setup();
    go(game, 20, -20);
    run(game, 0.1);
    go(game, 20, -20);
    run(game, 0.1);
    expect(story.progress.acorns).toEqual([0]);
    go(game, 60 + 25, 60);
    run(game, 0.1);
    expect(story.progress.found).toEqual(['test-park']);
    expect(messages.some((m) => /Discovered: Test Park/.test(m))).toBe(true);
    expect(story.unlockedPaints()).toEqual([]);
    for (let i = 0; i < 9; i++) {
      go(game, -500 - i * 100, 300);
      run(game, 0.05);
    }
    expect(story.progress.found).toHaveLength(10);
    expect(story.unlockedPaints()).toHaveLength(1);
  });

  it('with discovering off, finds nothing and says nothing, and keeps what was found before', () => {
    const { game, story, messages } = setup();
    go(game, 60 + 25, 60);
    run(game, 0.1);
    expect(story.progress.found).toEqual(['test-park']);
    story.discovering = false;
    messages.length = 0;
    for (let i = 0; i < 3; i++) {
      go(game, -500 - i * 100, 300);
      run(game, 0.05);
    }
    expect(story.progress.found).toEqual(['test-park']);
    expect(messages.filter((m) => /Discovered|discovered/.test(m))).toEqual([]);
  });

  it('saves progress and loads it back; broken saves start fresh', () => {
    const { game, story, storage } = setup();
    go(game, 20, -20);
    run(game, 0.1);
    story.finishTalk('mayor', game);
    const loaded = loadProgress(storage);
    expect(loaded.step).toBe('scout');
    expect(loaded.acorns).toEqual([0]);
    storage.setItem(storyRules.storageKey, '{"step":"teleport","acorns":"x"}');
    expect(loadProgress(storage)).toEqual(freshProgress());
    storage.setItem(storyRules.storageKey, 'not json');
    expect(loadProgress(storage)).toEqual(freshProgress());
    saveProgress(storage, { ...freshProgress(), step: 'nest', found: ['a', 'a', 'b'] });
    expect(loadProgress(storage)).toMatchObject({ step: 'nest', found: ['a', 'b'] });
  });

  // One field out of bounds (a step renamed, a cap lowered in an update) threw the whole save
  // away, acorns and discoveries with it.
  it('keeps what is good in a save and drops only what isn’t', () => {
    const { storage } = setup();
    storage.setItem(storyRules.storageKey, JSON.stringify({ step: 'nest', sightings: [0, 7], items: { goo: 2, firstAid: 9 }, acorns: [1, 2, 'x'], found: ['a', 4] }));
    expect(loadProgress(storage)).toEqual({ step: 'nest', sightings: [0], items: { goo: 2, firstAid: storyRules.aid.keep }, acorns: [1, 2], found: ['a'] });
    storage.setItem(storyRules.storageKey, JSON.stringify({ step: 'renamed', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [3], found: ['b'] }));
    expect(loadProgress(storage)).toMatchObject({ step: 'meet', acorns: [3], found: ['b'] });
  });

  // New story took the acorns and discoveries (and the gold paint they unlock) with it.
  it('keeps your golden acorns and discoveries when you start a new story', () => {
    const { story } = setup('nest');
    story.progress.acorns.push(0, 1);
    story.progress.found.push('test-park');
    story.progress.items.goo = 2;
    story.reset();
    expect(story.progress).toMatchObject({ step: 'meet', acorns: [0, 1], found: ['test-park'], items: { goo: 0 } });
  });

  // After the samples mission, slimes still left samples to pick up, counted and listed forever.
  it('picks up slime samples only while the mission needs them', () => {
    const { game, story, monsters } = setup('defend');
    const [slime] = monsters.addGroup('slime', 600, 0, 1);
    monsters.hit(slime, 999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.pickups.some((p) => p.item === 'goo')).toBe(false);
    go(game, 600, 0);
    run(game, 0.5);
    expect(story.progress.items.goo).toBe(0);
  });
});

describe('co-op', () => {
  it('plays from the party’s progress, keeps its own first-aid kits, sends its changes, and leaves the single-player save alone', () => {
    const { game, story, storage } = setup();
    story.progress.items.firstAid = 2;
    saveProgress(storage, story.progress);
    const solo = storage.getItem(storyRules.storageKey);
    const sent: { step: string; acorns: number[] }[] = [];
    story.joinParty({ ...freshProgress(), step: 'scout', sightings: [1] }, { send: (p) => sent.push(p), takeGoo: () => {} });
    expect(story.inParty).toBe(true);
    expect(story.progress).toMatchObject({ step: 'scout', sightings: [1], items: { firstAid: 2 } });
    // An acorn found here goes to the party, not the save.
    go(game, 20, -20);
    run(game, 0.1);
    expect(sent.at(-1)).toMatchObject({ step: 'scout', acorns: [0] });
    expect(storage.getItem(storyRules.storageKey)).toBe(solo);
    // The party moves on (someone else checked the last sightings): so does this device.
    expect(story.partyUpdate({ ...freshProgress(), step: 'report', sightings: [0, 1, 2], acorns: [1] }, null)).toBe(true);
    expect(story.progress).toMatchObject({ step: 'report', acorns: [0, 1], items: { firstAid: 2 } });
    // The second acorn, found by someone else, is gone from here too.
    expect(story.pickups.filter((p) => p.item === 'acorn')).toHaveLength(0);
    // Out of co-op: back to your own story.
    story.leaveParty();
    expect(story.inParty).toBe(false);
    expect(story.progress.step).toBe('meet');
    expect(story.progress.items.firstAid).toBe(2);
  });

  it('takes the party’s story started over, though this device was further on', () => {
    const { story } = setup();
    story.joinParty({ ...freshProgress(), step: 'nest', acorns: [0, 1] }, { send: () => {}, takeGoo: () => {} });
    story.partyUpdate({ ...freshProgress(), step: 'nest', acorns: [0, 1] }, null);
    story.partyUpdate({ ...freshProgress(), run: 1 }, null);
    expect(story.progress.step).toBe('meet');
    expect(story.progress.acorns).toEqual([]);
  });

  it("shows the server's wave and nest, and picks up its slime samples for the party", () => {
    const { game, story, monsters } = setup();
    const taken: number[] = [];
    story.joinParty({ ...freshProgress(), step: 'defend' }, { send: () => {}, takeGoo: (id) => taken.push(id) });
    story.partyUpdate({ ...freshProgress(), step: 'defend' }, { wave: true, left: 7, nest: null, goo: [] });
    expect(story.objective(game).text).toBe('Stop the monsters attacking the school · 7 left');
    // No wave of its own here.
    go(game, 900, 0);
    run(game, 0.2);
    expect(monsters.monsters.filter((m) => m.tag === 'wave')).toHaveLength(0);
    // On the samples mission, the server's samples are there to pick up for the party.
    const two = setup();
    two.story.joinParty({ ...freshProgress(), step: 'samples' }, { send: () => {}, takeGoo: (id) => taken.push(id) });
    two.story.partyUpdate({ ...freshProgress(), step: 'samples' }, { wave: false, left: 0, nest: null, goo: [{ id: 9, x: 900, z: 0 }] });
    go(two.game, 900, 0);
    run(two.game, 0.1);
    expect(taken).toEqual([9]);
    expect(two.story.progress.items.goo).toBe(1);
  });

  it("feels the server's nest fight: its pods counted, and a lob landing on you", () => {
    const { game, story } = setup();
    story.joinParty({ ...freshProgress(), step: 'nest' }, { send: () => {}, takeGoo: () => {} });
    go(game, 1960, 0);
    const world = (boss: NonNullable<Parameters<typeof story.partyUpdate>[1]>['boss']) => ({ wave: false, left: 0, nest: 100, goo: [], boss });
    story.partyUpdate({ ...freshProgress(), step: 'nest' }, world({ stage: 1, pods: 2, lobs: [], puddles: [], slams: 0 }));
    run(game, 0.1);
    expect(story.objective(game).text).toBe('Pop the glowing pods on the nest · 2 left');
    story.partyUpdate({ ...freshProgress(), step: 'nest' }, world({ stage: 2, pods: 0, lobs: [{ id: 5, x: 1960, z: 0 }], puddles: [], slams: 0 }));
    const before = game.health;
    run(game, nestRules.lob.flight + 0.2);
    expect(before - game.health).toBeGreaterThanOrEqual(nestRules.lob.foot);
  });
});

describe('seeing you home (specs/22-story.md#ranger-kai-rides-along)', () => {
  it('has Kai stay in the car when the nest dies, say so once the news has gone, and shoot on', () => {
    const { game, story, monsters, messages } = setup('nest', [{ id: 'jeep', model: 'maluch', x: 12, z: -200, yaw: 0 }]);
    Object.assign(game.walker, game.entryPoint('jeep', -1));
    game.interact();
    run(game, 0.2);
    expect(story.kai.with).toBe(true);
    game.interact();
    const jeep = game.entry('jeep')!.physics;
    jeep.place(game.world, 1950, 0, 0);
    go(game, 1955, 0);
    run(game, 0.2);
    monsters.hit(monsters.monsters.find((m) => m.kind === 'nest')!, 999999, { x: 0, z: 0 }, false);
    run(game, 0.2);
    expect(story.progress.step).toBe('home');
    expect(story.kai.with).toBe(true);
    expect(messages).not.toContain(sendoffs.ranger!.home);
    run(game, 6);
    expect(messages.filter((m) => m === sendoffs.ranger!.home)).toHaveLength(1);
    story.reset();
    expect(story.kai.with).toBe(false);
  });

  it('has a line for each mission someone rides along on', () => {
    for (const [id, step] of [['ranger', 'home'], ['ranger', 'boat'], ['ranger', 'dive'], ['ranger', 'homecoming'], ['pilot', 'pools'], ['mechanic', 'mother']] as const) expect(sendoffs[id]?.[step], `${id} ${step}`).toMatch(new RegExp(`^${id === 'ranger' ? 'Kai' : id === 'pilot' ? 'Frank' : 'Dee'}: `));
  });
});

describe('skipping a dull drive (specs/22-story.md#skipping-a-dull-drive)', () => {
  const beside = (p: { x: number; z: number }) => ({ x: p.x + 4, z: p.z, yaw: 0 });

  it('offers it more than 2 km from the next stop, and not nearer', () => {
    const { game, story } = setup('home');
    go(game, 2000, 0);
    expect(story.trip(game)).toBeNull();
    go(game, 2100, 0);
    expect(story.trip(game)).toEqual({ title: 'A little later · Lytton Square', to: { x: 5, z: 0 } });
    expect(tripRules.far).toBe(2000);
  });

  it('offers none on a drive with an ambush, on the way up to the nest, before the story starts, or knocked out', () => {
    for (const step of ['meet', 'scout', 'gear', 'defend', 'source', 'nest', 'bay', 'done', 'over'] as const) {
      const { game, story } = setup(step);
      go(game, -2900, -2900);
      expect(story.trip(game), step).toBeNull();
    }
    const { game, story } = setup('home');
    go(game, 2500, 0);
    game.knockedOut = 2;
    expect(story.trip(game)).toBeNull();
  });

  it('goes where each briefing is, then to the beach or the dock once briefed', () => {
    const { game, story } = setup('glow');
    go(game, 2900, -2900);
    expect(story.trip(game)?.to).toMatchObject({ x: 200, z: 200 });
    story.progress.rallied = true;
    // The flight is the mission.
    expect(story.trip(game)).toBeNull();
    story.progress.step = 'pools';
    expect(story.trip(game)).toMatchObject({ title: 'A little later · Muir Beach' });
    for (const step of ['boat', 'mother'] as const) {
      story.progress.step = step;
      expect(story.trip(game), step).toMatchObject({ title: 'A little later · Schoonmaker Point Marina', to: { x: map.bay.kai.x, z: map.bay.kai.z } });
    }
  });

  it('cuts to black and puts you there with the last car you drove, and Kai no longer aboard', () => {
    const { game, story } = setup('home');
    const cuts: string[] = [];
    game.onCut = (title) => cuts.push(title);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    run(game, 0.2);
    game.entry('maluch')!.physics.place(game.world, 2500, 100, 0);
    run(game, 0.1);
    // Nowhere to go without the town's places: nothing happens.
    expect(story.skip(game)).toBe(false);
    story.landing = () => beside(map.characters.mayor);
    expect(story.skip(game)).toBe(true);
    expect(cuts).toEqual(['A little later · Lytton Square']);
    expect(game.mode).toBe('foot');
    expect(Math.hypot(game.walker.x - 9, game.walker.z)).toBeLessThan(1);
    const car = game.entry('maluch')!.physics.body.position;
    expect(Math.hypot(car.x - 9, car.z)).toBeLessThan(10);
    expect(story.trip(game)).toBeNull();
    expect(story.skip(game)).toBe(false);
  });

  it('sends the airplane you skip out of home, and still brings the car you drove before it', () => {
    const { game, story } = setup('pools', [{ id: 'cessna', model: 'plane', x: 60, z: 60, yaw: 0 }]);
    story.landing = () => beside(map.characters.coach);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    run(game, 0.2);
    game.interact();
    Object.assign(game.walker, game.entryPoint('cessna', -1));
    game.interact();
    expect(game.mode).toBe('cessna');
    game.entry('cessna')!.physics.place(game.world, -2500, 500, 0);
    run(game, 0.1);
    expect(story.skip(game)).toBe(true);
    const plane = game.entry('cessna')!.physics.body.position;
    expect(Math.hypot(plane.x - 60, plane.z - 60)).toBeLessThan(3);
    const car = game.entry('maluch')!.physics.body.position;
    expect(Math.hypot(car.x - 1004, car.z - 20)).toBeLessThan(10);
  });
});

describe('names (specs/22-story.md#the-people)', () => {
  /** The words a person goes by, without their title. */
  const titles = new Set(['Mayor', 'Dr.', 'Coach', 'Ranger', 'Pilot', 'Captain', 'Sergeant', 'Chief', 'Chef', 'Grandma']);
  const words = (name: string) => name.replace(/,.*/, '').split(' ').filter((w) => !titles.has(w));
  /** Letters to change, add or drop to turn `a` into `b`. */
  const apart = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };

  it('gives the story’s people and the job givers names no one could mix up', () => {
    const people = [...Object.values(characterNames).map((c) => c.short), ...Object.values(giverNames)];
    for (let i = 0; i < people.length; i++)
      for (let j = i + 1; j < people.length; j++)
        for (const a of words(people[i]))
          for (const b of words(people[j])) expect(apart(a.toLowerCase(), b.toLowerCase()), `${people[i]} and ${people[j]}`).toBeGreaterThan(1);
    expect(characterNames.pilot.full).toBe('Pilot Frank Fontaine');
    expect(giverNames.lou).toBe('Lou');
  });
});

describe('official mayoral business (specs/32-wanted.md#official-mayoral-business)', () => {
  it('is on from the second mission through the last of each act, not before the mayor, between the acts or after the end', () => {
    const off = ['meet', 'done', 'over'];
    for (const step of stepIds) expect(onMayoralBusiness(step), step).toBe(!off.includes(step));
  });
});

describe('The Last Clutch in the story (specs/55-muir-woods.md#the-last-clutch)', () => {
  const c = map.clutch!;
  it('smashed, is kept in the story save at any step after, shows in the journal, and comes back with a new story', () => {
    const { game, story, monsters, messages, storage } = setup('boat');
    expect(story.lastClutch).toBe('out');
    go(game, c.x + 10, c.z);
    run(game, 0.1);
    const [m] = monsters.monsters.filter((x) => x.tag === lastClutchTag);
    expect(m).toBeTruthy();
    monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    run(game, 0.1);
    expect(story.progress.clutch).toBe(true);
    expect(story.lastClutch).toBe('smashed');
    expect(messages).toContain(clutchLines.smashed);
    expect(loadProgress(storage).clutch).toBe(true);
    expect(story.journal(game).finished).toContain(clutchLines.journal);
    // Kept through the act's missions, which don't touch it.
    story.progress.step = 'over';
    saveProgress(storage, story.progress);
    expect(loadProgress(storage)).toMatchObject({ step: 'over', clutch: true });
    // A new story brings it back, once Tide Pools is done again.
    story.reset();
    expect(story.progress.clutch).toBeUndefined();
    expect(story.lastClutch).toBe('later');
    story.progress.step = 'bay';
    expect(story.lastClutch).toBe('out');
  });

  it("isn't out before Tide Pools is done, and a save can't claim it smashed before then", () => {
    const { story, storage } = setup('pools');
    expect(story.lastClutch).toBe('later');
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'glow', clutch: true }));
    expect(loadProgress(storage).clutch).toBeUndefined();
    storage.setItem(storyRules.storageKey, JSON.stringify({ ...freshProgress(), step: 'boat', clutch: 'yes' }));
    expect(loadProgress(storage).clutch).toBeUndefined();
  });
});
