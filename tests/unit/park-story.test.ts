import { describe, expect, it } from 'vitest';
import { ParkStory, parkStoryRules, parkStorySpots } from '../../src/gameplay/park-story';
import { blackoutRules, blackoutState } from '../../src/gameplay/blackout';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import { SharedState } from '../../src/net/shared-state';
import { fenceSegments, type MesozoicPark, type Paddock } from '../../src/world/mesozoic';
import { pointInRing } from '../../src/world/map';
import { flatWorld } from '../../src/physics/world';

const paddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10880, z: 5360, radius: 115 },
  { name: 'Triceratops Flats', x: 9660, z: 5340, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10820, z: 4940, radius: 85 },
  { name: 'Rex Paddock', x: 10080, z: 5160, radius: 100 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
];
const huts = [
  [9964, 4277],
  [11226, 4955],
  [10827, 5477],
  [9559, 5388],
  [10785, 4845],
  [10057, 5276],
  [10094, 5490],
  [9272, 5232],
].map(([x, z]) => ({ x, z, yaw: 0 }));
const park: MesozoicPark = { gate: { x: 0, z: 0, yaw: 0 }, helipads: [], watchtowers: [], huts, paddocks, fences: paddocks.map(fenceSegments) };
const ring = (i: number) => park.fences[i].map((s) => s.a);
const world = flatWorld({ height: () => 2 });

function make() {
  const dinos = new Dinosaurs(park, world, { seed: 45 });
  const state = new SharedState(blackoutState());
  return { dinos, state, story: new ParkStory(park, dinos, state), spots: parkStorySpots(park) };
}
const at = (p: { x: number; z: number }, sheltered = false) => ({ x: p.x, z: p.z, sheltered });

describe('Blackout on the island', () => {
  const penned = (dinos: Dinosaurs) => dinos.dinos.filter((d) => d.paddock >= 0);
  const inPen = (d: { paddock: number; x: number; z: number }) => pointInRing(ring(d.paddock), d.x, d.z);
  /** Someone hidden in the middle of the island, so the dinosaurs move and nothing hunts them. */
  const watch = (dinos: Dinosaurs, story: ParkStory, seconds: number) => {
    for (let s = 0; s < seconds; s += 1 / 10) {
      dinos.step(1 / 10, { time: s, world, players: [{ ...dummy, x: 10200, z: 4920 }], vehicles: [] });
      story.step(1 / 10, []);
    }
  };
  const powerOut = (story: ParkStory, spots: ReturnType<typeof parkStorySpots>) => {
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
  };

  it('lets every dinosaur out when the power goes, clear of the players, and they stay out', () => {
    const { dinos, story, spots } = make();
    powerOut(story, spots);
    expect(penned(dinos).filter(inPen)).toEqual([]);
    for (const d of penned(dinos)) expect(Math.hypot(d.x - spots.tour[2].x, d.z - spots.tour[2].z), d.species).toBeGreaterThan(40);
    watch(dinos, story, 60);
    expect(penned(dinos).filter(inPen).length).toBeLessThanOrEqual(2);
  });

  it('sends the plant eaters walking home when the power returns, leaving the strays to lure', () => {
    const { dinos, state, story, spots } = make();
    powerOut(story, spots);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    expect(state.get('bo:stage')).toBe('roundup');
    watch(dinos, story, 120);
    const eaters = penned(dinos).filter((d) => d.species !== 'rex' && d.species !== 'raptor');
    expect(eaters.filter((d) => !inPen(d)).map((d) => d.species)).toEqual([]);
    expect(dinos.strays().length).toBeGreaterThan(0);
    expect(state.get('bo:stage')).toBe('roundup');
  });

  it('lets the T. rex out when the power goes, and raptors once the generator is filled', () => {
    const { dinos, state, story, spots } = make();
    expect(story.act('start', spots.ranger)).toBe(true);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    expect(state.get('bo:stage')).toBe('crossing');
    expect(dinos.fenced).toBe(false);
    expect(dinos.strays().map((d) => d.species).sort()).toEqual(['raptor', 'raptor', 'raptor', 'raptor', 'raptor', 'raptor', 'rex']);
    const near = () => dinos.dinos.filter((d) => d.species === 'raptor' && Math.hypot(d.x - spots.generator.x, d.z - spots.generator.z) < 100);
    for (const d of near()) Object.assign(d, { x: 0, z: 0 });
    story.step(0.1, [at(spots.generator)]);
    expect(state.get('bo:stage')).toBe('generator');
    // Hopping out at the generator, nothing is waiting.
    expect(near()).toHaveLength(0);
    expect(story.act('fuel', spots.fuel)).toBe(true);
    expect(story.act('fill', spots.generator)).toBe(true);
    story.step(0.1, [at(spots.generator)]);
    expect(near()).toHaveLength(3);
    for (const d of near()) {
      // About 80 m off, and headed for it.
      expect(Math.hypot(d.x - spots.generator.x, d.z - spots.generator.z)).toBeGreaterThan(60);
      expect(d.home).toEqual(spots.generator);
    }
  });

  it('brings a stray home with a flare thrown over its fence', () => {
    const { dinos, state, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    expect(state.get('bo:stage')).toBe('roundup');
    story.step(0.1, [at(spots.generator)]);
    expect(dinos.fenced).toBe(true);
    // The T. rex led to the outside of its paddock.
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    const post = ring(3)[0];
    const out = { x: post.x + (post.x - paddocks[3].x) * 0.04, z: post.z + (post.z - paddocks[3].z) * 0.04 };
    Object.assign(rex, { x: out.x + 5, z: out.z, state: 'graze', timer: 30 });
    expect(story.offer(out)).toBe('flare');
    expect(story.act('flare', out)).toBe(true);
    const town = { time: 0, world, players: [], vehicles: [] };
    for (let s = 0; s < 60 && !pointInRing(ring(3), rex.x, rex.z); s += 1 / 30) dinos.step(1 / 30, { ...town, players: [{ ...dummy, x: 10200, z: 4920 }] });
    expect(pointInRing(ring(3), rex.x, rex.z)).toBe(true);
    // Its fence holds it now.
    expect(dinos.canReach(rex, out.x, out.z)).toBe(false);
  });

  it('ends only for the host on the home network', () => {
    const { state, story, spots } = make();
    expect(story.use(0, spots.ranger, false)).toBe('started the island story.');
    expect(story.use(parkStoryRules.quit, spots.ranger, false)).toBeNull();
    expect(state.get('bo:stage')).toBe('tour');
    expect(story.use(parkStoryRules.quit, spots.ranger, true)).toBe('ended the island story.');
    expect(state.get('bo:stage')).toBe('off');
  });

  it('puts the dinosaurs back when it is over', () => {
    const { dinos, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    expect(dinos.strays().length).toBeGreaterThan(0);
    story.quit();
    story.step(0.1, [at(spots.ranger)]);
    expect(dinos.strays()).toEqual([]);
    expect(dinos.fenced).toBe(true);
  });
});

const dummy = { id: 'x', x: 0, y: 0, z: 0, yaw: 0, speed: 0, foot: null, helpless: true, hidden: true, vehicle: null, hurt() {}, tumble() {}, offense() {}, thump() {}, damageVehicle() {}, shoveVehicle() {}, grab() {}, drop() {} };

describe('the round-up', () => {
  it('gathers the strays just outside their own paddocks once the power is back', () => {
    const { dinos, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    story.step(0.1, [at(spots.generator)]);
    const strays = dinos.strays();
    expect(strays.length).toBeGreaterThan(0);
    for (const d of strays) {
      const p = paddocks[d.paddock];
      const from = Math.hypot(d.x - p.x, d.z - p.z);
      expect(from, d.species).toBeLessThan(p.radius * 1.5 + 12);
      expect(pointInRing(ring(d.paddock), d.x, d.z), d.species).toBe(false);
    }
  });
});
