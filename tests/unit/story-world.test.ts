import { describe, expect, it } from 'vitest';
import { StoryWorld, storyWorldRules } from '../../src/gameplay/story-world';
import { freshProgress, type Progress, type StoryMap } from '../../src/gameplay/story';
import { Monsters } from '../../src/gameplay/monsters';
import { testGame } from './helpers';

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
  discoveries: [],
  acorns: [],
  aid: [],
};

function setup() {
  const game = testGame({}, []);
  const monsters = new Monsters(game.world, () => 'open', { seed: 4, night: () => false, safe: [{ x: 0, z: 0, radius: 300 }, { ...map.school }], groupsDay: 0, groupsNight: 0 });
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
