import { describe, expect, it } from 'vitest';
import { StoryWorld, storyWorldRules } from '../../src/gameplay/story-world';
import { freshProgress, type Progress, type StoryMap } from '../../src/gameplay/story';
import { Monsters } from '../../src/gameplay/monsters';
import { testGame } from './helpers';
import { obstacleContact } from '../../src/physics/world';
import { barricade, climbLines, climbRules, slickGrip, slicks } from '../../src/gameplay/climb';
import { ambushLines, driveRules } from '../../src/gameplay/drives';
import { poolRules } from '../../src/gameplay/tide-pools';
import { bayRules } from '../../src/gameplay/run-the-bay';
import { diveRules } from '../../src/gameplay/the-dive';
import { motherRules } from '../../src/gameplay/tide-mother';
import { clutchLines, clutchRules, lastClutchTag } from '../../src/gameplay/last-clutch';

const map: StoryMap = {
  characters: {
    mayor: { x: 5, z: 0, yaw: 0 },
    scientist: { x: 30, z: 10, yaw: 0 },
    mechanic: { x: -30, z: 10, yaw: 0 },
    coach: { x: 1000, z: 20, yaw: 0 },
    ranger: { x: 0, z: -200, yaw: 0 },
    pilot: { x: 200, z: 200, yaw: 0 },
  },
  sightings: [],
  slimeCreek: { x: 0, z: -400 },
  school: { x: 1000, z: 0, radius: 300 },
  waveStarts: [
    { x: 1150, z: 0 },
    { x: 1000, z: 150 },
    { x: 850, z: 0 },
  ],
  nest: { x: 2000, z: 0 },
  // The grade, far from everything else: north along x = 3000.
  climb: [0, 400, 800, 1200].map((z, i) => ({ name: climbRules.names[i], x: 3000, z, dx: 0, dz: 1, lurk: { x: i === 1 ? 3030 : 3000, z } })),
  // The drives, far from everything else: east along z = -3000 and z = -4000.
  drives: [
    { step: 'defend', from: { x: 0, z: -3000 }, to: { x: 2000, z: -3000 }, ambushes: [{ kind: 'crossing', x: 1000, z: -3000, dx: 1, dz: 0, lurk: { x: 1000, z: -3025 } }] },
    {
      step: 'source',
      from: { x: 0, z: -4000 },
      to: { x: 3000, z: -4000 },
      ambushes: [
        { kind: 'pack', x: 1000, z: -4000, dx: 1, dz: 0, lurk: { x: 1000, z: -4025 } },
        { kind: 'bigOne', x: 2000, z: -4000, dx: 1, dz: 0, lurk: { x: 2000, z: -4025 } },
      ],
    },
  ],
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
  // The Last Clutch up a creek, far from everything else, in a safe area like Muir Woods'.
  clutch: { x: 7000, z: 0 },
  glows: [],
  // Tide Pools' beach, far from everything else: three clusters along it, the surf 40 m off.
  pools: {
    eggs: [
      { x: -2000, z: 2000 },
      { x: -1980, z: 2015 },
      { x: -1960, z: 2030 },
    ],
    surf: [
      { x: -2040, z: 2000 },
      { x: -2020, z: 2015 },
      { x: -2000, z: 2030 },
    ],
    wake: { x: -1900, z: 1800, yaw: 0 },
  },
  // Run the Bay's three rafts, far from everything else, and Kai's spot on the dock by the Sea Pickle.
  bay: {
    rafts: [
      { x: 2500, z: -1500 },
      { x: 2500, z: -800 },
      { x: 2500, z: -100 },
    ],
    kai: { x: 2000, z: -1500, yaw: 0 },
    pickle: 'pickle',
  },
  // The Dive's pods on the bottom, in a row.
  dive: {
    pods: [
      { x: -2500, y: -6, z: 2500 },
      { x: -2485, y: -6, z: 2500 },
      { x: -2470, y: -6, z: 2500 },
    ],
    dee: { x: -2000, z: 2000, yaw: 0 },
    wake: { x: -2300, z: 2400, yaw: 0 },
  },
  // The Tide Mother's three spots down a line of water, the swims between them, and the shore by the last.
  mother: {
    spots: [
      { x: -2500, z: -2500 },
      { x: -2500, z: -1500 },
      { x: -2500, z: -500 },
    ],
    paths: [
      [
        { x: -2500, z: -2500 },
        { x: -2500, z: -2000 },
        { x: -2500, z: -1500 },
      ],
      [
        { x: -2500, z: -1500 },
        { x: -2500, z: -500 },
      ],
    ],
    shore: { x: -2600, z: -300, yaw: 0 },
  },
  discoveries: [],
  acorns: [],
  aid: [],
};

function setup() {
  const game = testGame({}, []);
  const monsters = new Monsters(game.world, () => 'open', { seed: 4, night: () => false, safe: [{ x: 0, z: 0, radius: 300 }, { ...map.school }, { x: 7000, z: 0, radius: 600 }], groupsDay: 0, groupsNight: 0 });
  return { world: new StoryWorld(map, monsters), monsters };
}
const at = (step: Progress['step']): Progress => ({ ...freshProgress(), step, ...(step === 'defend' ? { rallied: true } : {}) });
const far = { x: 5000, z: 5000 };

describe("the story's monsters for a party", () => {
  it('puts slimes by the creek for whoever is near, and a defeated one leaves a sample one player gets', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [far], at('samples'));
    expect(monsters.monsters).toHaveLength(0);
    world.step(0.1, 2, [far, { x: 0, z: -380 }], at('samples'));
    const slimes = monsters.monsters.filter((m) => m.kind === 'slime');
    expect(slimes.length).toBeGreaterThanOrEqual(3);
    monsters.hit(slimes[0], 999, { x: 0, z: 0 }, false);
    world.step(0.1, 3, [far], at('samples'));
    expect(world.goo).toHaveLength(1);
    const id = world.goo[0].id;
    expect(world.takeGoo(id)).toBe(true);
    expect(world.takeGoo(id)).toBe(false);
  });

  // The wave started on arriving within 120 m, so Continue or fast travel set you down on foot
  // in the middle of it, the armed car left behind (finding 7.15).
  it('waits for someone to talk to Coach Sam before the wave comes', () => {
    const { world } = setup();
    expect(world.step(0.1, 1, [{ x: 900, z: 0 }], { ...at('defend'), rallied: undefined })).toEqual([]);
    expect(world.waveOn).toBe(false);
    expect(world.step(0.1, 2, [{ x: 900, z: 0 }], at('defend'))).toEqual([{ news: 'Here they come! Protect the school!' }]);
  });

  it('runs the wave for whoever reaches the school, and moves the party on when it falls', () => {
    const { world, monsters } = setup();
    expect(world.step(0.1, 1, [far, { x: 900, z: 0 }], at('defend'))).toEqual([{ news: 'Here they come! Protect the school!' }]);
    expect(world.waveLeft()).toBe(storyWorldRules.wave.size);
    for (const m of monsters.monsters.filter((m) => m.tag === 'wave')) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    const events = world.step(0.1, 2, [far], at('defend'));
    expect(events.at(-1)).toMatchObject({ advance: 'source' });
  });

  // A knockout wakes you downtown: the wave went on without you, restarting every 17 s with
  // its message wherever you were.
  it('lets the wave go once nobody is left near the school, until someone comes back', () => {
    const { world, monsters } = setup();
    const near = { x: 900, z: 0 };
    world.step(0.1, 1, [near], at('defend'));
    // One player still there keeps it on.
    expect(world.step(0.1, 2, [far, near], at('defend'))).toEqual([]);
    expect(world.waveOn).toBe(true);
    expect(world.step(0.1, 3, [far], at('defend'))).toEqual([{ news: 'The monsters at the school slunk back into the hills. They’ll return when you do.' }]);
    expect(world.waveOn).toBe(false);
    expect(monsters.monsters.filter((m) => m.tag === 'wave')).toHaveLength(0);
    expect(monsters.options.safe[1].radius).toBe(300);
    expect(world.step(0.1, 4, [far], at('defend'))).toEqual([]);
    expect(world.step(0.1, 5, [near], at('defend'))).toEqual([{ news: 'Here they come! Protect the school!' }]);
  });

  it('puts out the nest for whoever is within 400 m, and its end moves the party home', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [far], at('nest'));
    expect(world.nestHealth()).toBeNull();
    world.step(0.1, 2, [{ x: 1700, z: 0 }], at('nest'));
    expect(world.nestHealth()).toBe(100);
    const nest = monsters.monsters.find((m) => m.kind === 'nest')!;
    monsters.hit(nest, 99999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [{ x: 1700, z: 0 }], at('nest'))).toEqual([{ news: 'The nest is destroyed! Tell Mayor Rosa!', advance: 'home' }]);
  });

  it('clears a mission’s monsters when the party has moved past it', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [{ x: 900, z: 0 }], at('defend'));
    expect(world.waveLeft()).toBeGreaterThan(0);
    world.step(0.1, 2, [{ x: 900, z: 0 }], at('meet'));
    expect(world.waveOn).toBe(false);
    expect(monsters.monsters.filter((m) => m.tag === 'wave')).toHaveLength(0);
  });
});

describe('ambushes on the drives (specs/22-story.md#on-the-road)', () => {
  const of = (monsters: Monsters, step: string, i: number) => monsters.monsters.filter((m) => m.tag === `ambush:${step}:${i}` && m.state !== 'defeated');
  const crossing = { x: 1000 - 200, z: -3000 };

  it('puts out an ambush within 250 m on its mission only, and takes it away with nobody within 600 m', () => {
    const { world, monsters } = setup();
    expect(world.step(0.1, 1, [{ x: 1000 - 300, z: -3000 }], at('defend'))).toEqual([]);
    expect(world.step(0.1, 2, [crossing], at('source'))).toEqual([]);
    expect(of(monsters, 'defend', 0)).toHaveLength(0);
    expect(world.step(0.1, 3, [crossing], at('defend'))).toEqual([{ news: ambushLines.crossing.call }]);
    const out = of(monsters, 'defend', 0);
    expect(out.filter((m) => m.kind === 'zombie')).toHaveLength(5);
    expect(out.filter((m) => m.kind === 'runner')).toHaveLength(2);
    for (const m of out.filter((m) => m.kind === 'runner')) expect(m.hold).toEqual({ x: 1000, z: -3000, radius: driveRules.spring });
    world.step(0.1, 4, [far], at('defend'));
    expect(of(monsters, 'defend', 0)).toHaveLength(0);
    world.step(0.1, 5, [crossing], at('defend'));
    expect(of(monsters, 'defend', 0)).toHaveLength(7);
    // Its mission over: gone.
    world.step(0.1, 6, [crossing], at('source'));
    expect(of(monsters, 'defend', 0)).toHaveLength(0);
  });

  it('reports an ambush won once, and it stays won for the mission', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [crossing], at('defend'));
    for (const m of of(monsters, 'defend', 0)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [crossing], at('defend'))).toEqual([{ news: ambushLines.crossing.won }]);
    world.step(0.1, 3, [far], at('defend'));
    expect(world.step(0.1, 4, [crossing], at('defend'))).toEqual([]);
    expect(of(monsters, 'defend', 0)).toHaveLength(0);
    // Starting over brings it back.
    world.reset();
    expect(world.step(0.1, 5, [crossing], at('defend'))).toEqual([{ news: ambushLines.crossing.call }]);
  });

  it("puts The Source's two out: the Pack in the trees, the Big One on the road", () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [{ x: 1000, z: -4200 }, { x: 2000, z: -4200 }], at('source'));
    const pack = of(monsters, 'source', 0);
    expect(pack.map((m) => m.kind)).toEqual(Array(6).fill('runner'));
    for (const m of pack) {
      expect(m.hold).toMatchObject({ x: 1000, z: -4000, radius: driveRules.pack.spring });
      // Onto the road first.
      expect(m.hold!.rush!.z).toBe(-4000);
      expect(Math.abs(m.hold!.rush!.x - 1000)).toBeLessThanOrEqual(10);
      expect(Math.hypot(m.x - 1000, m.z + 4025)).toBeLessThan(8);
    }
    expect(of(monsters, 'source', 1).map((m) => m.kind).sort()).toEqual(['brute', 'slime', 'slime']);
  });
});

describe('the ambushes on The Source, met by car (specs/22-story.md#on-the-road)', () => {
  it('has the Pack out on the road in front of a car going by at 20 m/s, clawing at it as it passes', () => {
    const { world, monsters } = setup();
    const town = (x: number) => ({ time: 0, world: testGame({}, []).world, players: [{ x, y: 0, z: -4000, foot: false, yaw: 0, speed: 20, hurt: () => clawed++, tumble: () => {}, offense: () => {} }], vehicles: [] });
    let clawed = 0;
    const scene = town(800);
    let ahead = 0;
    for (let x = 800; x < 1000; x += 1) {
      scene.players[0].x = x;
      scene.time += 0.05;
      world.step(0.05, scene.time, [{ x, z: -4000 }], at('source'));
      monsters.step(0.05, scene as never);
      const pack = monsters.monsters.filter((m) => m.tag === 'ambush:source:0');
      if (x < 880) for (const m of pack) expect(m.hold).toBeDefined();
      ahead = Math.max(ahead, pack.filter((m) => Math.abs(m.z + 4000) < 4 && m.x > x + 5).length);
    }
    expect(ahead).toBeGreaterThanOrEqual(3);
    expect(clawed).toBeGreaterThan(0);
  });

  it('calls the Big One from far off, and again with room to brake, once each', () => {
    const { world } = setup();
    const news: { x: number; news: string }[] = [];
    for (let x = 1300; x < 1990; x += 2) for (const e of world.step(0.1, x / 20, [{ x, z: -4000 }], at('source'))) if (e.news !== ambushLines.pack.call) news.push({ x, news: e.news });
    expect(news.map((n) => n.news)).toEqual([ambushLines.bigOne.call, ambushLines.bigOne.near]);
    expect(2000 - news[0].x).toBeGreaterThan(340);
    expect(2000 - news[1].x).toBeGreaterThan(120);
    expect(news[0].news).toMatch(/Slow down/);
    expect(news[1].news).toMatch(/BRAKE/);
  });
});

describe('the climb up the grade (specs/22-story.md#the-climb)', () => {
  const near = (i: number, back = 200) => ({ x: 3000, z: map.climb[i].z - back });
  const of = (monsters: Monsters, i: number) => monsters.monsters.filter((m) => m.tag === `climb:${i}` && m.state !== 'defeated');
  const won = (climb: number[]): Progress => ({ ...at('nest'), climb });

  it("puts out a fight's monsters within 250 m, on The Nest only, and they go with nobody within 600 m", () => {
    const { world, monsters } = setup();
    expect(world.step(0.1, 1, [near(0, 300)], at('nest'))).toEqual([]);
    expect(world.step(0.1, 2, [near(0)], at('defend'))).toEqual([]);
    expect(of(monsters, 0)).toHaveLength(0);
    const events = world.step(0.1, 3, [near(0)], at('nest'));
    expect(events).toHaveLength(1);
    expect(events[0].news).toMatch(/^Kai: /);
    expect(of(monsters, 0).map((m) => m.kind)).toEqual(Array(6).fill('zombie'));
    // Nobody near: they go, and come back fresh.
    world.step(0.1, 4, [far], at('nest'));
    expect(of(monsters, 0)).toHaveLength(0);
    world.step(0.1, 5, [near(0)], at('nest'));
    expect(of(monsters, 0)).toHaveLength(6);
  });

  it('reports a fight won once, and never puts a won one out again', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(0)], at('nest'));
    for (const m of of(monsters, 0)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    const events = world.step(0.1, 2, [near(0)], at('nest'));
    expect(events).toEqual([{ news: expect.stringMatching(/^Kai: /), won: 0 }]);
    expect(world.step(0.1, 3, [near(0)], won([0]))).toEqual([]);
    // Won elsewhere (another player, in co-op): its monsters go.
    const other = setup();
    other.world.step(0.1, 1, [near(0)], at('nest'));
    expect(of(other.monsters, 0)).toHaveLength(6);
    expect(other.world.step(0.1, 2, [near(0)], won([0]))).toEqual([]);
    expect(of(other.monsters, 0)).toHaveLength(0);
  });

  it("keeps the Hairpin's runners waiting in the woods, ready to spring", () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(1)], won([0]));
    const fight = of(monsters, 1);
    expect(fight.filter((m) => m.kind === 'runner')).toHaveLength(6);
    expect(fight.filter((m) => m.kind === 'zombie')).toHaveLength(2);
    for (const m of fight.filter((m) => m.kind === 'runner')) {
      expect(m.hold).toEqual({ x: 3000, z: 400, radius: climbRules.spring });
      expect(Math.hypot(m.x - 3030, m.z - 400)).toBeLessThan(8);
    }
    for (const m of fight.filter((m) => m.kind === 'zombie')) expect(m.hold).toBeUndefined();
  });

  it('wins the Goo once every slime is gone, the small ones it splits into too', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(2)], won([0, 1]));
    expect(of(monsters, 2).map((m) => m.kind)).toEqual(['slime', 'slime', 'slime']);
    for (let k = 0; k < 4; k++) for (const m of of(monsters, 2)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [near(2)], won([0, 1]))).toContainEqual({ news: expect.stringMatching(/^Kai: /), won: 2 });
  });

  it('puts the Guardian on the road: a brute and three zombies', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(3)], won([0, 1, 2]));
    expect(of(monsters, 3).map((m) => m.kind).sort()).toEqual(['brute', 'zombie', 'zombie', 'zombie']);
  });

  it("sends the Hairpin's second bunch down once two are left, and it's won once they're beaten too", () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(1)], won([0]));
    const first = of(monsters, 1);
    for (const m of first.slice(0, 5)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [near(1)], won([0]))).toEqual([]);
    for (const m of first.slice(5)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [near(1)], won([0]))).toEqual([{ news: climbLines[1].more }]);
    const second = of(monsters, 1);
    expect(second.map((m) => m.kind)).toEqual(Array(climbRules.second.runners).fill('runner'));
    for (const m of second) expect(m.hold).toBeUndefined();
    expect(world.step(0.1, 4, [near(1)], won([0]))).toEqual([]);
    for (const m of second) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 5, [near(1)], won([0]))).toEqual([{ news: climbLines[1].won, won: 1 }]);
  });

  it('has the Guardian, twice as tough, call for help at half its health, once', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [near(3)], won([0, 1, 2]));
    const brute = of(monsters, 3).find((m) => m.kind === 'brute')!;
    expect(brute.health).toBe(climbRules.guardian.health);
    monsters.hit(brute, climbRules.guardian.health * 0.4, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [near(3)], won([0, 1, 2]))).toEqual([]);
    monsters.hit(brute, climbRules.guardian.health * 0.2, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [near(3)], won([0, 1, 2]))).toEqual([{ news: climbLines[3].more }]);
    expect(of(monsters, 3).filter((m) => m.kind === 'runner')).toHaveLength(climbRules.guardian.runners);
    expect(world.step(0.1, 4, [near(3)], won([0, 1, 2]))).toEqual([]);
    // Left behind and come back to, it all starts afresh; beaten at a stroke, help still comes.
    world.step(0.1, 5, [far], won([0, 1, 2]));
    world.step(0.1, 6, [near(3)], won([0, 1, 2]));
    expect(of(monsters, 3)).toHaveLength(4);
    for (const m of of(monsters, 3)) monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 7, [near(3)], won([0, 1, 2]))).toEqual([{ news: climbLines[3].more }]);
  });

  it('blocks the road at the Wreck until it is won', () => {
    const ground = () => 10;
    const w = map.climb[0];
    expect(barricade(map, at('defend'), ground)).toEqual([]);
    const solid = barricade(map, at('nest'), ground);
    expect(solid.length).toBeGreaterThan(0);
    // Across the whole road, 8 m wide, higher than a car.
    for (const across of [-4, -2, 0, 2, 4]) expect(solid.some((o) => obstacleContact(o, w.x + across, w.z, 0.5))).toBe(true);
    expect(Math.max(...solid.map((o) => o.height))).toBeGreaterThan(11);
    expect(barricade(map, won([0]), ground)).toEqual([]);
  });

  it('makes the Goo slippery, a quarter of the grip, until it is won', () => {
    const goo = slicks(map);
    expect(goo).toHaveLength(3);
    expect(Math.hypot(goo[2].x - goo[0].x, goo[2].z - goo[0].z)).toBeCloseTo(climbRules.slick.spread, 0);
    const grip = slickGrip(map, at('nest'));
    for (const g of goo) expect(grip(g.x, g.z)).toBe(climbRules.slick.grip);
    expect(grip(goo[0].x + climbRules.slick.radius + 1, goo[0].z)).toBe(1);
    expect(slickGrip(map, won([0, 1, 2]))(goo[0].x, goo[0].z)).toBe(1);
    expect(slickGrip(map, at('home'))(goo[0].x, goo[0].z)).toBe(1);
  });
});

describe('the nest fight (specs/22-story.md#the-nest-fight)', () => {
  const by = (x: number) => ({ x: 2000 - x, z: 0 });
  /** Out, at the given distance, with its pods popped (`open`). */
  function fight(open: boolean, distance = 50) {
    const s = setup();
    s.world.step(0.1, 1, [by(distance)], at('nest'));
    const nest = s.monsters.monsters.find((m) => m.kind === 'nest')!;
    if (open) {
      for (const p of s.monsters.monsters.filter((m) => m.kind === 'pod')) s.monsters.hit(p, 9999, { x: 0, z: 0 }, false);
      s.world.step(0.1, 1.1, [by(distance)], at('nest'));
    }
    return { ...s, nest };
  }
  /** Runs it for `seconds` with players at `where`, and the lobs it threw. */
  function run(world: StoryWorld, from: number, seconds: number, where: { x: number; z: number }[]) {
    const lobs = new Map<number, { x: number; z: number }>();
    const news: string[] = [];
    let t = from;
    for (; t < from + seconds; t += 0.1) {
      for (const e of world.step(0.1, t, where, at('nest'))) news.push(e.news);
      for (const l of world.boss()?.lobs ?? []) lobs.set(l.id, l);
    }
    return { lobs: [...lobs.values()], news, end: t };
  }

  it('comes armored with three pods round it, and takes a tenth of a hit while any stands', () => {
    const { world, monsters, nest } = fight(false);
    const pods = monsters.monsters.filter((m) => m.kind === 'pod');
    expect(pods).toHaveLength(3);
    for (const p of pods) expect(Math.hypot(p.x - 2000, p.z)).toBeCloseTo(4.5, 0);
    expect(world.boss()).toMatchObject({ stage: 1, pods: 3 });
    monsters.hit(nest, 100, { x: 0, z: 0 }, false);
    expect(nest.health).toBeCloseTo(1490, 6);
    // Kai says why, once.
    const said = run(world, 2, 1, [by(50)]).news;
    expect(said.filter((n) => /Pop the glowing pods/.test(n))).toHaveLength(1);
    monsters.hit(pods[0], 9999, { x: 0, z: 0 }, false);
    world.step(0.1, 4, [by(50)], at('nest'));
    expect(world.boss()).toMatchObject({ stage: 1, pods: 2 });
  });

  it('opens with the last pod gone: full hits now, and a brute climbs out, once', () => {
    const { world, monsters, nest } = fight(true);
    expect(world.boss()?.stage).toBe(2);
    const brutes = () => monsters.monsters.filter((m) => m.kind === 'brute' && m.tag === 'nestHelper').length;
    expect(brutes()).toBe(1);
    run(world, 2, 20, [by(50)]);
    expect(brutes()).toBe(1);
    const before = nest.health;
    monsters.hit(nest, 100, { x: 0, z: 0 }, false);
    expect(before - nest.health).toBeCloseTo(100, 6);
  });

  it('lobs at the nearest player within 80 m every 4 s once open, and at nobody out of reach', () => {
    const { world } = fight(true, 100);
    expect(run(world, 2, 12, [by(100)]).lobs).toHaveLength(0);
    const { lobs } = run(world, 20, 8.05, [by(100), by(50)]);
    expect(lobs).toHaveLength(2);
    for (const l of lobs) expect(Math.hypot(l.x - by(50).x, l.z)).toBeLessThan(0.5);
    // Not while armored.
    const shut = fight(false, 50);
    expect(run(shut.world, 2, 12, [by(50)]).lobs).toHaveLength(0);
  });

  it('leaves a puddle where a lob lands, and lets it go after 10 s', () => {
    const { world } = fight(true, 50);
    const first = run(world, 2, 4.1, [by(50)]);
    expect(first.lobs).toHaveLength(1);
    const after = run(world, first.end, 2, [by(90)]);
    expect(world.boss()?.puddles).toEqual([expect.objectContaining({ x: first.lobs[0].x, z: first.lobs[0].z })]);
    run(world, after.end, 10.5, [by(90)]);
    expect(world.boss()?.puddles).toEqual([]);
  });

  it('slams only while someone is within 9 m, every 3 s', () => {
    const { world } = fight(true, 30);
    run(world, 2, 10, [by(30)]);
    expect(world.boss()?.slams).toBe(0);
    run(world, 20, 9.05, [by(5)]);
    expect(world.boss()?.slams).toBe(3);
  });

  it('at half health lobs every 2.5 s, and sends runners, at most eight helpers', () => {
    const { world, monsters, nest } = fight(true, 50);
    nest.health = storyWorldRules.nest.health * 0.45;
    const { lobs } = run(world, 2, 10.05, [by(50)]);
    expect(world.boss()?.stage).toBe(3);
    expect(lobs).toHaveLength(4);
    run(world, 20, 120, [by(50)]);
    const helpers = monsters.monsters.filter((m) => m.tag === 'nestHelper' && m.state !== 'defeated');
    expect(helpers.length).toBeGreaterThan(6);
    expect(helpers.length).toBeLessThanOrEqual(8);
    expect(helpers.some((m) => m.kind === 'runner')).toBe(true);
  });
});

describe('Tide Pools (specs/49-the-tide-things.md#tide-pools)', () => {
  const pools = (rallied = true, eggs: number[] = []): Progress => ({ ...freshProgress(), step: 'pools', ...(rallied ? { rallied: true } : {}), ...(eggs.length ? { eggs } : {}) });
  const beach = map.pools.eggs[0];
  const by = (d: number) => ({ x: beach.x + d, z: beach.z });
  const of = (monsters: Monsters, kind: string) => monsters.monsters.filter((m) => m.kind === kind && m.state !== 'defeated');

  it("brings out the clusters after Coach Sam's briefing for whoever is near, not those smashed, and takes them away with nobody near", () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(50)], pools(false));
    expect(of(monsters, 'clutch')).toHaveLength(0);
    world.step(0.1, 2, [by(poolRules.appear + 50)], pools());
    expect(of(monsters, 'clutch')).toHaveLength(0);
    world.step(0.1, 3, [far, by(poolRules.appear - 50)], pools(true, [1]));
    const clutches = of(monsters, 'clutch');
    expect(clutches).toHaveLength(2);
    expect(clutches.map((c) => [c.x, c.z])).toEqual([
      [map.pools.eggs[0].x, map.pools.eggs[0].z],
      [map.pools.eggs[2].x, map.pools.eggs[2].z],
    ]);
    world.step(0.1, 4, [far], pools(true, [1]));
    expect(monsters.monsters).toHaveLength(0);
  });

  it('sends scuttlers out of the surf for whoever is within 120 m: two every 5 s, six at most', () => {
    const { world, monsters } = setup();
    const out = world.step(0.1, 1, [by(200)], pools());
    expect(of(monsters, 'scuttler')).toHaveLength(0);
    expect(out).toEqual([]);
    let news: string[] = [];
    let t = 2;
    const step = (seconds: number, at = by(10)) => {
      for (const end = t + seconds; t < end - 1e-9; t += 0.1) news = [...news, ...world.step(0.1, t, [at], pools()).map((e) => e.news)];
    };
    step(0.1);
    const first = of(monsters, 'scuttler');
    expect(first).toHaveLength(poolRules.per);
    expect(news).toEqual(["Scuttlers! They're coming out of the surf!"]);
    // Out of the water off a cluster, coming for you.
    for (const s of first) {
      expect(Math.min(...map.pools.surf.map((p) => Math.hypot(s.x - p.x, s.z - p.z)))).toBeLessThan(5);
      expect(s.state).toBe('chase');
    }
    step(poolRules.every - 0.3);
    expect(of(monsters, 'scuttler')).toHaveLength(2);
    step(0.4);
    expect(of(monsters, 'scuttler')).toHaveLength(4);
    step(60);
    expect(of(monsters, 'scuttler')).toHaveLength(poolRules.most);
    // Said once.
    expect(news).toEqual(["Scuttlers! They're coming out of the surf!"]);
    // One down: another in its place, in time.
    monsters.hit(of(monsters, 'scuttler')[0], 999, { x: 0, z: 0 }, false);
    step(poolRules.every + 0.1);
    expect(of(monsters, 'scuttler')).toHaveLength(poolRules.most);
  });

  it('says which cluster is smashed, and the last sends the scuttlers back to the sea and moves on to Dee\'s Boat', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(10)], pools());
    const clutch = (i: number) => monsters.monsters.find((m) => m.kind === 'clutch' && m.x === map.pools.eggs[i].x)!;
    monsters.hit(clutch(1), 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [by(10)], pools())).toEqual([{ news: 'Eggs smashed · 1 / 3', smashed: 1 }]);
    monsters.hit(clutch(0), 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [by(10)], pools(true, [1]))).toEqual([{ news: 'Eggs smashed · 2 / 3', smashed: 0 }]);
    monsters.hit(clutch(2), 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 4, [by(10)], pools(true, [0, 1]))).toEqual([
      { news: 'The eggs are smashed! The scuttlers fled into the sea, toward the bay. You’ll need a boat…', smashed: 2, advance: 'boat' },
    ]);
    // The scuttlers left head back into the water, and nothing more comes.
    const fled = of(monsters, 'scuttler');
    expect(fled.length).toBeGreaterThan(0);
    for (const s of fled) expect(map.pools.surf.some((p) => s.goal && Math.hypot(s.goal.x - p.x, s.goal.z - p.z) < 1)).toBe(true);
    world.step(0.1, 5, [by(10)], { ...freshProgress(), step: 'boat' });
    expect(of(monsters, 'clutch')).toHaveLength(0);
    expect(of(monsters, 'scuttler').length).toBe(fled.length);
    for (let t = 6; t < 20; t += 0.1) world.step(0.1, t, [by(10)], { ...freshProgress(), step: 'boat' });
    expect(of(monsters, 'scuttler').length).toBe(fled.length);
  });

  it('starts over clean', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(10)], pools());
    expect(monsters.monsters.length).toBeGreaterThan(0);
    world.reset();
    expect(monsters.monsters).toHaveLength(0);
  });
});

describe('The Tide Mother (specs/49-the-tide-things.md#the-tide-mother)', () => {
  const fight = (tide = 0, rallied = true): Progress => ({ ...freshProgress(), step: 'mother', ...(rallied ? { rallied: true } : {}), ...(tide ? { tide } : {}) });
  const [s1, s2, s3] = map.mother.spots;
  const by = (p: { x: number; z: number }, d: number) => ({ x: p.x + d, z: p.z });
  /** The bay: water up to z = −400, the shore beyond. */
  function bay() {
    const game = testGame({ waterLevel: 0 }, []);
    const monsters = new Monsters(game.world, (_x, z) => (z < -400 ? 'water' : 'open'), { seed: 4, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    return { world: new StoryWorld(map, monsters), monsters };
  }
  const mother = (monsters: Monsters) => monsters.monsters.find((m) => m.kind === 'mother');
  const barnacles = (monsters: Monsters) => monsters.monsters.filter((m) => m.kind === 'barnacle' && m.state !== 'defeated');
  const brood = (monsters: Monsters) => monsters.monsters.filter((m) => (m.kind === 'swimmer' || m.kind === 'scuttler') && m.state !== 'defeated');
  const pop = (monsters: Monsters, list: ReturnType<typeof barnacles>) => list.forEach((q) => monsters.hit(q, 9999, { x: 0, z: 0 }, false));

  it('rises off Sausalito for whoever is within 1500 m after the briefing, four barnacles on her, and shrugs off hits while they stand', () => {
    const { world, monsters } = bay();
    expect(world.step(0.1, 1, [by(s1, 100)], fight(0, false))).toEqual([]);
    expect(mother(monsters)).toBeUndefined();
    expect(world.step(0.1, 2, [by(s1, motherRules.appear + 50)], fight())).toEqual([]);
    expect(mother(monsters)).toBeUndefined();
    expect(world.step(0.1, 3, [far, by(s1, motherRules.appear - 50)], fight())).toEqual([{ news: 'The Tide Mother rises off Sausalito! Shoot her glowing barnacles!' }]);
    const m = mother(monsters)!;
    expect(Math.hypot(m.x - s1.x, m.z - s1.z)).toBeLessThan(1e-6);
    const b = barnacles(monsters);
    expect(b).toHaveLength(motherRules.barnacles.count);
    for (const q of b) {
      expect(Math.hypot(q.x - m.x, q.z - m.z)).toBeCloseTo(motherRules.barnacles.ring, 6);
      expect(q.y).toBeGreaterThanOrEqual(motherRules.barnacles.low - 1e-6);
      expect(q.y).toBeLessThanOrEqual(motherRules.barnacles.high + 1e-6);
    }
    monsters.hit(m, 9999, { x: 0, z: 0 }, false);
    world.step(0.1, 4, [by(s1, motherRules.appear - 50)], fight());
    expect(m.state).not.toBe('defeated');
    expect(world.mother()).toMatchObject({ stage: 1, barnacles: 4, swimming: false, x: s1.x, z: s1.z, health: 100 });
    // With nobody within 2500 m she goes back under.
    world.step(0.1, 5, [far], fight());
    expect(monsters.monsters).toHaveLength(0);
    expect(world.mother()).toBeNull();
  });

  it('dives with the four popped and swims up the bay at 6 m/s to fight with four new, and starts there after a reset with the stage saved', () => {
    const { world, monsters } = bay();
    world.step(0.1, 1, [by(s1, 300)], fight());
    pop(monsters, barnacles(monsters).slice(0, 3));
    expect(world.step(0.1, 2, [by(s1, 300)], fight())).toContainEqual({ news: 'Barnacles left · 1' });
    pop(monsters, barnacles(monsters));
    expect(world.step(0.1, 3, [by(s1, 300)], fight())).toContainEqual({ news: "She's diving! After her, up the bay!", stage: 1 });
    const m = mother(monsters)!;
    const start = { x: m.x, z: m.z };
    world.step(1, 4, [by(s1, 300)], fight(1));
    expect(Math.hypot(m.x - start.x, m.z - start.z)).toBeCloseTo(motherRules.speed, 5);
    expect(world.mother()).toMatchObject({ stage: 2, swimming: true, barnacles: 0 });
    for (let t = 5; t < 400 && world.mother()?.swimming; t++) world.step(1, t, [by(m, 300)], fight(1));
    expect(Math.hypot(m.x - s2.x, m.z - s2.z)).toBeLessThan(1e-6);
    expect(barnacles(monsters)).toHaveLength(4);
    expect(world.mother()).toMatchObject({ stage: 2, swimming: false });
    world.reset();
    expect(mother(monsters)).toBeUndefined();
    world.step(0.1, 500, [by(s2, 300)], fight(1));
    expect(Math.hypot(mother(monsters)!.x - s2.x, mother(monsters)!.z - s2.z)).toBeLessThan(1e-6);
    expect(barnacles(monsters)).toHaveLength(4);
    // The second four sends her on to the shore.
    pop(monsters, barnacles(monsters));
    expect(world.step(0.1, 501, [by(s2, 300)], fight(1))).toContainEqual({ news: "She's heading for Mill Valley! Stop her at the shore!", stage: 2 });
  });

  it('in the last stand takes hits on her 2000 health, and at zero moves the story on as her brood goes', () => {
    const { world, monsters } = bay();
    world.step(0.1, 1, [by(s3, 100)], fight(2));
    const m = mother(monsters)!;
    expect(Math.hypot(m.x - s3.x, m.z - s3.z)).toBeLessThan(1e-6);
    expect(barnacles(monsters)).toHaveLength(0);
    expect(m.health).toBe(motherRules.health);
    monsters.hit(m, 500, { x: 0, z: 0 }, false);
    world.step(0.1, 2, [by(s3, 100)], fight(2));
    expect(world.mother()).toMatchObject({ stage: 3, health: 75, swimming: false });
    expect(brood(monsters).length).toBeGreaterThan(0);
    monsters.hit(m, 1500, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [by(s3, 100)], fight(2))).toContainEqual({ news: "The Tide Mother sinks beneath the bay for good! Everyone's gathering at Lytton Square.", advance: 'homecoming' });
    expect(brood(monsters)).toHaveLength(0);
  });

  it('sends her brood for whoever is within 250 m: two every 6 s round her, six at most, scuttlers too in the last stand', () => {
    const { world, monsters } = bay();
    world.step(0.1, 1, [by(s1, motherRules.brood.near + 50)], fight());
    expect(brood(monsters)).toHaveLength(0);
    const news: string[] = [];
    let t = 2;
    const run = (seconds: number, at: { x: number; z: number }, progress: Progress) => {
      for (const end = t + seconds; t < end - 1e-9; t += 0.1) news.push(...world.step(0.1, t, [at], progress).map((e) => e.news));
    };
    run(0.1, by(s1, 100), fight());
    const first = brood(monsters);
    expect(first).toHaveLength(motherRules.brood.per);
    expect(news).toContain('Her brood is coming! Watch the water!');
    for (const q of first) {
      const d = Math.hypot(q.x - s1.x, q.z - s1.z);
      expect(d).toBeGreaterThanOrEqual(motherRules.brood.ring[0] - 1e-6);
      expect(d).toBeLessThanOrEqual(motherRules.brood.ring[1] + 1e-6);
    }
    run(motherRules.brood.every, by(s1, 100), fight());
    expect(brood(monsters)).toHaveLength(motherRules.brood.per * 2);
    run(60, by(s1, 100), fight());
    expect(brood(monsters).length).toBeLessThanOrEqual(motherRules.brood.most);
    expect(brood(monsters).every((q) => q.kind === 'swimmer')).toBe(true);
    const last = bay();
    for (let k = 0; k < 200; k++) last.world.step(0.1, k / 10, [by(s3, 100)], fight(2));
    expect(brood(last.monsters).some((q) => q.kind === 'scuttler')).toBe(true);
  });

  it('has Frank strafe every 20 s with someone within 600 m: a barnacle, or her in the last stand', () => {
    const { world, monsters } = bay();
    const news: string[] = [];
    let t = 1;
    const run = (seconds: number, at: { x: number; z: number }, progress: Progress) => {
      for (const end = t + seconds; t < end - 1e-9; t += 0.1) news.push(...world.step(0.1, t, [at], progress).map((e) => e.news));
    };
    const strafe = '📻 Pilot Frank: Strafing run! Keep your heads down!';
    run(motherRules.frank.every - 0.5, by(s1, 300), fight());
    expect(news.filter((n) => n === strafe)).toHaveLength(0);
    run(1, by(s1, 300), fight());
    expect(news.filter((n) => n === strafe)).toHaveLength(1);
    expect(barnacles(monsters).map((q) => q.health).sort((a, b) => a - b)).toEqual([150 - motherRules.frank.damage, 150, 150, 150]);
    // Too far: no run.
    run(motherRules.frank.every + 1, by(s1, motherRules.frank.near + 100), fight());
    expect(news.filter((n) => n === strafe)).toHaveLength(1);
    const last = bay();
    for (let k = 0; k <= motherRules.frank.every * 10 + 5; k++) last.world.step(0.1, k / 10, [by(s3, 300)], fight(2));
    expect(mother(last.monsters)!.health).toBe(motherRules.health - motherRules.frank.damage);
  });
});

describe('The Dive (specs/49-the-tide-things.md#the-dive)', () => {
  const dive = (pods: number[] = []): Progress => ({ ...freshProgress(), step: 'dive', rallied: true, ...(pods.length ? { pods } : {}) });
  const [a, b, c] = map.dive.pods;

  it('pops a pod for whoever swims within 2 m of it, once and not from the surface, and the last moves the story on', () => {
    const { world } = setup();
    // At the surface over it, and just out of reach.
    expect(world.step(0.1, 1, [{ x: a.x, y: a.y + 5, z: a.z }], dive())).toEqual([]);
    expect(world.step(0.1, 2, [{ x: a.x + diveRules.touch + 0.1, y: a.y, z: a.z }], dive())).toEqual([]);
    expect(world.step(0.1, 3, [far, { x: a.x + 1, y: a.y - 0.5, z: a.z + 1 }], dive())).toEqual([{ news: 'Pod popped · 1 / 3', popped: 0 }]);
    // Once, before the save catches up, and not again after.
    expect(world.step(0.1, 4, [{ x: a.x, y: a.y, z: a.z }], dive())).toEqual([]);
    expect(world.step(0.1, 5, [{ x: a.x, y: a.y, z: a.z }], dive([0]))).toEqual([]);
    expect(world.step(0.1, 6, [{ x: c.x, y: c.y, z: c.z + diveRules.touch - 0.1 }], dive([0]))).toEqual([{ news: 'Pod popped · 2 / 3', popped: 2 }]);
    expect(world.step(0.1, 7, [{ ...b }], dive([0, 2]))).toEqual([{ news: 'All three pods popped! Far out past the Golden Gate, something huge is stirring…', popped: 1, advance: 'mother' }]);
  });

  it('pops nothing before Dee’s briefing starts the dive', () => {
    const { world } = setup();
    const unbriefed = { ...dive(), rallied: undefined };
    expect(world.step(0.1, 1, [{ ...a }, { ...b }, { ...c }], unbriefed)).toEqual([]);
    expect(world.step(0.1, 2, [{ ...a }], dive())).toEqual([{ news: 'Pod popped · 1 / 3', popped: 0 }]);
  });

  it('starts over after a reset, and pops nothing on another mission', () => {
    const { world } = setup();
    expect(world.step(0.1, 1, [{ ...a }], { ...dive(), step: 'bay' })).toEqual([]);
    expect(world.step(0.1, 2, [{ ...a }], dive())).toHaveLength(1);
    world.reset();
    expect(world.step(0.1, 3, [{ ...a }], dive())).toHaveLength(1);
  });
});

describe('Run the Bay (specs/49-the-tide-things.md#run-the-bay)', () => {
  const bay = (rafts: number[] = []): Progress => ({ ...freshProgress(), step: 'bay', ...(rafts.length ? { rafts } : {}) });
  const raft = map.bay.rafts[0];
  const by = (d: number) => ({ x: raft.x - d, z: raft.z });
  const of = (monsters: Monsters, kind: string) => monsters.monsters.filter((m) => m.kind === kind && m.state !== 'defeated');
  const water = () => testGame({}, []).world.waterLevel;

  it('brings out the rafts afloat for whoever is near, their pods floating, and takes them away with nobody near', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(bayRules.appear + 50)], bay());
    expect(of(monsters, 'pod')).toHaveLength(0);
    world.step(0.1, 2, [far, by(bayRules.appear - 50)], bay([1]));
    const pods = of(monsters, 'pod');
    expect(pods).toHaveLength(6);
    for (const p of pods) {
      const near = map.bay.rafts.filter((r, i) => i !== 1 && Math.hypot(p.x - r.x, p.z - r.z) < bayRules.mat);
      expect(near).toHaveLength(1);
      expect(p.y).toBeCloseTo(water() + bayRules.float, 6);
    }
    world.step(0.1, 3, [by(bayRules.gone - 50)], bay([1]));
    expect(of(monsters, 'pod')).toHaveLength(6);
    world.step(0.1, 4, [far], bay([1]));
    expect(monsters.monsters).toHaveLength(0);
  });

  it('sends swimmers up round a raft for whoever is within 250 m: two every 6 s, six at most', () => {
    const { world, monsters } = setup();
    expect(world.step(0.1, 1, [by(bayRules.near + 50)], bay())).toEqual([]);
    expect(of(monsters, 'swimmer')).toHaveLength(0);
    let news: string[] = [];
    let t = 2;
    const step = (seconds: number) => {
      for (const end = t + seconds; t < end - 1e-9; t += 0.1) news = [...news, ...world.step(0.1, t, [by(30)], bay()).map((e) => e.news)];
    };
    step(0.1);
    const first = of(monsters, 'swimmer');
    expect(first).toHaveLength(bayRules.per);
    expect(news).toEqual(['Swimmers! Watch the water!']);
    for (const s of first) {
      const d = Math.hypot(s.x - raft.x, s.z - raft.z);
      expect(d).toBeGreaterThanOrEqual(bayRules.ring[0] - 1e-6);
      expect(d).toBeLessThanOrEqual(bayRules.ring[1] + 1e-6);
      expect(s.state).toBe('chase');
    }
    step(bayRules.every - 0.3);
    expect(of(monsters, 'swimmer')).toHaveLength(2);
    step(0.4);
    expect(of(monsters, 'swimmer')).toHaveLength(4);
    step(60);
    expect(of(monsters, 'swimmer')).toHaveLength(bayRules.most);
    expect(news).toEqual(['Swimmers! Watch the water!']);
  });

  it("says which raft is sunk, and the last sends the swimmers down and moves on to The Dive", () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(30)], bay());
    const podsOf = (i: number) => monsters.monsters.filter((m) => m.kind === 'pod' && Math.hypot(m.x - map.bay.rafts[i].x, m.z - map.bay.rafts[i].z) < bayRules.mat);
    const [p1, ...rest1] = podsOf(1);
    monsters.hit(p1, 9999, { x: 0, z: 0 }, false);
    // Two pods still afloat on it: not sunk yet.
    expect(world.step(0.1, 2, [by(30)], bay())).toEqual([]);
    for (const p of rest1) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 3, [by(30)], bay())).toEqual([{ news: 'Raft sunk · 1 / 3', sunk: 1 }]);
    for (const p of podsOf(0)) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 4, [by(30)], bay([1]))).toEqual([{ news: 'Raft sunk · 2 / 3', sunk: 0 }]);
    expect(of(monsters, 'swimmer').length).toBeGreaterThan(0);
    for (const p of podsOf(2)) monsters.hit(p, 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 5, [by(30)], bay([0, 1]))).toEqual([{ news: 'All three rafts sunk! Their last pods drifted off toward Fort Baker…', sunk: 2, advance: 'dive' }]);
    expect(of(monsters, 'swimmer')).toHaveLength(0);
    world.step(0.1, 6, [by(30)], { ...freshProgress(), step: 'dive' });
    expect(of(monsters, 'pod')).toHaveLength(0);
  });

  it('starts over clean', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(30)], bay());
    expect(monsters.monsters.length).toBeGreaterThan(0);
    world.reset();
    expect(monsters.monsters).toHaveLength(0);
  });
});

describe('The Last Clutch (specs/55-muir-woods.md#the-last-clutch)', () => {
  const c = map.clutch!;
  const by = (d: number) => ({ x: c.x + d, z: c.z });
  const clutches = (monsters: Monsters) => monsters.monsters.filter((m) => m.tag === lastClutchTag);

  it("isn't there before Tide Pools is done", () => {
    const { world, monsters } = setup();
    for (const step of ['glow', 'pools'] as const) world.step(0.1, 1, [by(20)], { ...at(step), rallied: true });
    expect(clutches(monsters)).toHaveLength(0);
  });

  it('stands in the creek for anyone near once Tide Pools is done, through the rest of the act and after, and goes with nobody near', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(clutchRules.appear + 50)], at('boat'));
    expect(clutches(monsters)).toHaveLength(0);
    for (const step of ['boat', 'mother', 'over'] as const) {
      world.step(0.1, 2, [far, by(clutchRules.appear - 50)], at(step));
      const [m] = clutches(monsters);
      expect(m).toMatchObject({ kind: 'clutch', x: c.x, z: c.z });
      expect(clutches(monsters)).toHaveLength(1);
      world.step(0.1, 3, [far], at(step));
      expect(clutches(monsters)).toHaveLength(0);
    }
  });

  it('brings nothing to fight: no scuttlers, however long you stay', () => {
    const { world, monsters } = setup();
    for (let t = 0; t < 60; t += 0.5) world.step(0.5, t, [by(5)], at('boat'));
    expect(monsters.monsters.filter((m) => m.state !== 'defeated').map((m) => m.kind)).toEqual(['clutch']);
  });

  it('smashed, says so once, and stays gone with the progress saying so', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(10)], at('boat'));
    monsters.hit(clutches(monsters)[0], 9999, { x: 0, z: 0 }, false);
    expect(world.step(0.1, 2, [by(10)], at('boat'))).toEqual([{ news: clutchLines.smashed, clutch: true }]);
    expect(world.step(0.1, 3, [by(10)], { ...at('boat'), clutch: true })).toEqual([]);
    expect(clutches(monsters).filter((m) => m.state !== 'defeated')).toHaveLength(0);
  });

  it('goes when the progress says smashed (another player did it), and on a reset', () => {
    const { world, monsters } = setup();
    world.step(0.1, 1, [by(10)], at('boat'));
    world.step(0.1, 2, [by(10)], { ...at('boat'), clutch: true });
    expect(clutches(monsters)).toHaveLength(0);
    world.step(0.1, 3, [by(10)], at('boat'));
    expect(clutches(monsters)).toHaveLength(1);
    world.reset();
    expect(clutches(monsters)).toHaveLength(0);
  });
});
