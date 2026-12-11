import { describe, expect, it } from 'vitest';
import { ParkStory, parkStoryRules, parkStorySpots } from '../../src/gameplay/park-story';
import { blackoutRules, blackoutState, type BlackoutSave } from '../../src/gameplay/blackout';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import { SharedState } from '../../src/net/shared-state';
import { testPark } from './park-fixture';
import { closestOnSegment, pointInRing } from '../../src/world/map';
import { flatWorld } from '../../src/physics/world';
import { stormRules } from '../../src/gameplay/storm';
import { storySpots } from '../../src/world/mesozoic';

/** Seconds from the last tour stop through the power cut to the crossing. */
const outage = blackoutRules.outage.cut + blackoutRules.outage.talk + 0.2;
/** Waits by the last tour stop through the power cut, as the game steps. */
const throughCut = (story: ParkStory, stop: { x: number; z: number }) => {
  for (let t = 0; t < outage; t += 0.1) story.step(0.1, [{ x: stop.x, z: stop.z, sheltered: false }]);
};

const park = testPark;
const huts = testPark.huts;
const ring = (i: number) => park.fences[i].map((s) => s.a);
const world = flatWorld({ height: () => 2 });

function make() {
  const dinos = new Dinosaurs(park, world, { seed: 45 });
  const state = new SharedState(blackoutState());
  return { dinos, state, story: new ParkStory(park, dinos, state), spots: parkStorySpots(park) };
}
const at = (p: { x: number; z: number }, sheltered = false) => ({ x: p.x, z: p.z, sheltered });
/** From the generator's last breaker, back to the landing: the round-up follows. */
const home = (story: ParkStory, spots: ReturnType<typeof parkStorySpots>) => {
  expect(story.story.stage).toBe('escape');
  for (let s = 0; s < 1 && story.story.stage === 'escape'; s += 0.1) story.step(0.1, [at(spots.ranger)]);
  expect(story.story.stage).toBe('roundup');
};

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
    // Through the power cut.
    throughCut(story, spots.tour[2]);
  };

  it('lets every dinosaur out when the power goes, clear of the players, and they stay out', () => {
    const { dinos, story, spots } = make();
    powerOut(story, spots);
    expect(penned(dinos).filter(inPen)).toEqual([]);
    for (const d of penned(dinos)) expect(Math.hypot(d.x - spots.tour[2].x, d.z - spots.tour[2].z), d.species).toBeGreaterThan(40);
    watch(dinos, story, 60);
    // With the fences down a few wander back in on their own; most stay out.
    expect(penned(dinos).filter(inPen).length).toBeLessThanOrEqual(3);
  });

  it('sends the plant eaters walking home when the power returns, leaving the strays to lure', () => {
    const { dinos, state, story, spots } = make();
    powerOut(story, spots);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    home(story, spots);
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
    // Through the power cut.
    throughCut(story, spots.tour[2]);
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
    // Two scouts first.
    expect(near()).toHaveLength(parkStoryRules.raptors.scouts);
    const scouts = near();
    for (const d of scouts) {
      // About 80 m off, and headed for it.
      expect(Math.hypot(d.x - spots.generator.x, d.z - spots.generator.z)).toBeGreaterThan(60);
      expect(d.home).toEqual(spots.generator);
    }
    // Primed, the rest of the pack comes from the other side, and wakes the scouts.
    scouts[0].state = 'asleep';
    scouts[0].timer = 25;
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    story.step(0.1, [at(spots.generator)]);
    expect(near()).toHaveLength(6);
    const side = (d: { x: number; z: number }) => (d.x - spots.generator.x) * parkStoryRules.raptors.x + (d.z - spots.generator.z) * parkStoryRules.raptors.z;
    const pack = near().filter((d) => !scouts.includes(d));
    expect(pack).toHaveLength(4);
    for (const d of pack) {
      expect(Math.hypot(d.x - spots.generator.x, d.z - spots.generator.z)).toBeGreaterThan(60);
      expect(side(d)).toBeLessThan(0);
      expect(d.home).toEqual(spots.generator);
    }
    expect(scouts[0].timer).toBeLessThanOrEqual(0.1);
    // Only once.
    const where = pack.map((d) => ({ x: d.x, z: d.z }));
    story.step(0.1, [at(spots.generator)]);
    expect(pack.map((d) => ({ x: d.x, z: d.z }))).toEqual(where);
  });

  it('cuts you off with two raptors on the way back from the fuel can, and brings two more when it’s filled', () => {
    const { dinos, story, spots } = make();
    const r = parkStoryRules.raptors.ambush;
    powerOut(story, spots);
    const gen = spots.generator;
    const near = () => dinos.dinos.filter((d) => d.species === 'raptor' && Math.hypot(d.x - gen.x, d.z - gen.z) < 100);
    for (const d of near()) Object.assign(d, { x: 0, z: 0 });
    story.step(0.1, [at(gen)]);
    expect(story.story.stage).toBe('generator');
    expect(story.act('fuel', spots.fuel)).toBe(true);
    // Walking back with it, slowly.
    const toward = { x: gen.x - spots.fuel.x, z: gen.z - spots.fuel.z };
    const l = Math.hypot(toward.x, toward.z);
    const walk = (t: number) => ({ x: spots.fuel.x + (toward.x / l) * t * 1.5, z: spots.fuel.z + (toward.z / l) * t * 1.5 });
    let t = 0;
    for (; t < r.at - 0.15; t += 0.1) story.step(0.1, [at(walk(t))]);
    expect(near()).toHaveLength(0);
    for (; t < r.at + 0.3; t += 0.1) story.step(0.1, [at(walk(t))]);
    const me = walk(t);
    const scouts = near();
    expect(scouts).toHaveLength(parkStoryRules.raptors.scouts);
    const side = (d: { x: number; z: number }) => Math.sign((d.x - me.x) * toward.z - (d.z - me.z) * toward.x);
    for (const d of scouts) {
      // Ahead, between you and the generator, coming for you.
      const off = Math.hypot(d.x - me.x, d.z - me.z);
      expect(off).toBeGreaterThan(r.ahead - 4);
      expect(off).toBeLessThan(r.ahead + 4);
      expect((d.x - me.x) * toward.x + (d.z - me.z) * toward.z).toBeGreaterThan(0);
      expect(Math.hypot(d.target!.x - me.x, d.target!.z - me.z)).toBeLessThan(3);
      expect(d.home).toEqual(gen);
    }
    // One either side of the way.
    expect(scouts.map(side).sort()).toEqual([-1, 1]);
    // Filling it brings two more, out where the scouts come from; priming brings the rest.
    expect(story.act('fill', gen)).toBe(true);
    story.step(0.1, [at(gen)]);
    expect(near()).toHaveLength(parkStoryRules.raptors.scouts * 2);
    const second = near().filter((d) => !scouts.includes(d));
    for (const d of second) expect(Math.hypot(d.x - gen.x, d.z - gen.z)).toBeGreaterThan(50);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', gen);
    story.step(0.1, [at(gen)]);
    expect(near()).toHaveLength(6);
  });

  it('leaves the scouts for the fill if you’re already at the generator with the can', () => {
    const { dinos, story, spots } = make();
    powerOut(story, spots);
    const gen = spots.generator;
    const near = () => dinos.dinos.filter((d) => d.species === 'raptor' && Math.hypot(d.x - gen.x, d.z - gen.z) < 100);
    for (const d of near()) Object.assign(d, { x: 0, z: 0 });
    story.step(0.1, [at(gen)]);
    story.act('fuel', spots.fuel);
    for (let t = 0; t < parkStoryRules.raptors.ambush.at + 2; t += 0.1) story.step(0.1, [at({ x: gen.x + 5, z: gen.z })]);
    expect(near()).toHaveLength(0);
    story.act('fill', gen);
    story.step(0.1, [at(gen)]);
    expect(near()).toHaveLength(parkStoryRules.raptors.scouts);
  });

  it('keeps the raptors at the generator coming back for you', () => {
    const { dinos, story, spots } = make();
    powerOut(story, spots);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    story.step(0.1, [at(spots.generator)]);
    const [lost, hunting] = dinos.dinos.filter((d) => d.species === 'raptor' && Math.hypot(d.x - spots.generator.x, d.z - spots.generator.z) < 100);
    // One scattered far off, grazing; one hunting with its pack.
    Object.assign(lost, { x: spots.generator.x + 110, z: spots.generator.z, state: 'graze', timer: 20, target: null });
    Object.assign(hunting, { state: 'stalk', timer: 1e6 });
    const others = dinos.dinos.filter((d) => d.species === 'raptor' && d !== lost && d !== hunting);
    const me = { x: spots.generator.x + 5, z: spots.generator.z + 3 };
    for (let s = 0; s < parkStoryRules.raptors.every + 0.2; s += 0.1) story.step(0.1, [at(me)]);
    expect(lost.state).toBe('walk');
    expect(Math.hypot(lost.target!.x - me.x, lost.target!.z - me.z)).toBeLessThan(1);
    expect(hunting.state).toBe('stalk');
    // Raptors that never came out to the generator are left be.
    for (const d of others) expect(d.target && Math.hypot(d.target.x - me.x, d.target.z - me.z) < 1).toBeFalsy();
    // Not once the generator is done.
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    story.step(0.1, [at(me)]);
    Object.assign(lost, { state: 'graze', timer: 20, target: null });
    for (let s = 0; s < parkStoryRules.raptors.every + 0.2; s += 0.1) story.step(0.1, [at(me)]);
    expect(lost.target).toBeNull();
  });

  it('brings a stray home with a flare thrown over its fence', () => {
    const { dinos, state, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    // Through the power cut.
    throughCut(story, spots.tour[2]);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    home(story, spots);
    expect(state.get('bo:stage')).toBe('roundup');
    story.step(0.1, [at(spots.generator)]);
    expect(dinos.fenced).toBe(true);
    // The T. rex led to the outside of its paddock.
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    const post = ring(3)[0];
    const out = { x: post.x + (post.x - park.paddocks[3].x) * 0.04, z: post.z + (post.z - park.paddocks[3].z) * 0.04 };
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
    // Through the power cut.
    throughCut(story, spots.tour[2]);
    expect(dinos.strays().length).toBeGreaterThan(0);
    story.quit();
    story.step(0.1, [at(spots.ranger)]);
    expect(dinos.strays()).toEqual([]);
    expect(dinos.fenced).toBe(true);
  });
});

const dummy = { id: 'x', x: 0, y: 0, z: 0, yaw: 0, speed: 0, foot: null, helpless: true, hidden: true, vehicle: null, hurt() {}, tumble() {}, offense() {}, thump() {}, damageVehicle() {}, shoveVehicle() {}, grab() {}, drop() {} };

describe('the round-up', () => {
  const roundup = () => {
    const made = make();
    const { story, spots } = made;
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    // Through the power cut.
    throughCut(story, spots.tour[2]);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    home(story, spots);
    story.step(0.1, [at(spots.generator)]);
    return made;
  };

  it('points at the fence of the nearest stray’s own pen, never at the stray', () => {
    const { dinos, story } = roundup();
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    const from = { x: rex.x + 30, z: rex.z + 30 };
    for (const d of dinos.strays()) if (d !== rex) Object.assign(d, { x: d.x + 5000 });
    const goal = story.goal(from)!;
    expect(goal.text).toBe('Lure the T. rex home · go to the red lamp');
    expect(goal.target.label).toBe('Rex Paddock');
    // Just outside the fence, near the T. rex, and a flare works from there.
    const fence = Math.min(...park.fences[3].map((s) => closestOnSegment(goal.target.x, goal.target.z, s.a, s.b).distance));
    expect(fence).toBeLessThan(parkStoryRules.flare.fence - 2);
    expect(pointInRing(ring(3), goal.target.x, goal.target.z)).toBe(false);
    expect(Math.hypot(goal.target.x - rex.x, goal.target.z - rex.z)).toBeLessThan(parkStoryRules.flare.near - 20);
    expect(Math.hypot(goal.target.x - rex.x, goal.target.z - rex.z)).toBeGreaterThan(3);
    expect(story.offer(goal.target)).toBe('flare');
    // At the lamp, it says what to do there; and a car pulled up on a road a little way off the fence still throws one.
    expect(story.goal(goal.target)!.text).toBe('At the red lamp, press E: throw a flare');
    expect(parkStoryRules.flare.fence).toBeGreaterThanOrEqual(10);
  });

  it('names the raptors’ pen for a raptor, and gives nothing once none is out', () => {
    const { dinos, story } = roundup();
    const raptor = dinos.strays().find((d) => d.species === 'raptor')!;
    for (const d of dinos.strays()) if (d !== raptor) Object.assign(d, { x: d.x + 5000 });
    const goal = story.goal({ x: raptor.x + 70, z: raptor.z })!;
    expect(goal.text).toBe('Lure the raptors home · go to the red lamp');
    expect(goal.text.length).toBeLessThanOrEqual(44);
    expect(story.goal(goal.target)!.text.length).toBeLessThanOrEqual(44);
    expect(goal.target.label).toBe('Raptor Pen');
    expect(story.offer(goal.target)).toBe('flare');
    for (const d of dinos.strays()) Object.assign(d, { x: park.paddocks[d.paddock].x, z: park.paddocks[d.paddock].z });
    expect(story.goal({ x: raptor.x, z: raptor.z })).toBeNull();
  });

  it('says which pen it is at another pen’s fence', () => {
    const { story } = roundup();
    const post = ring(0)[0];
    const p = park.paddocks[0];
    const out = { x: post.x + (post.x - p.x) * 0.03, z: post.z + (post.z - p.z) * 0.03 };
    expect(story.offer(out)).toBeNull();
    expect(story.wrongPen(out)).toBe('Brachiosaur Valley');
    expect(story.wrongPen({ x: p.x + p.radius + 60, z: p.z })).toBeNull();
  });

  it('gives where a flare lands, inside the pen', () => {
    const { dinos, story } = roundup();
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    const goal = story.goal({ x: rex.x, z: rex.z })!;
    const lands = story.flareAt(goal.target)!;
    expect(pointInRing(ring(3), lands.x, lands.z)).toBe(true);
    expect(story.flareAt({ x: 0, z: 0 })).toBeNull();
  });

  it('gathers the strays just outside their own paddocks once the power is back', () => {
    const { dinos, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    // Through the power cut.
    throughCut(story, spots.tour[2]);
    story.step(0.1, [at(spots.generator)]);
    story.act('fuel', spots.fuel);
    story.act('fill', spots.generator);
    for (let i = 0; i < blackoutRules.primes; i++) story.act('prime', spots.generator);
    for (let i = 0; i < blackoutRules.breakers; i++) story.act('breaker', spots.generator);
    home(story, spots);
    const strays = dinos.strays();
    expect(strays.length).toBeGreaterThan(0);
    for (const d of strays) {
      const p = park.paddocks[d.paddock];
      const from = Math.hypot(d.x - p.x, d.z - p.z);
      expect(from, d.species).toBeLessThan(p.radius * 1.5 + 12);
      expect(pointInRing(ring(d.paddock), d.x, d.z), d.species).toBe(false);
    }
  });
});

describe('the tour', () => {
  it('stops at Triceratops Flats, then Brachiosaur Valley, then Stegosaur Ridge', () => {
    const { spots } = make();
    expect(spots.tour).toEqual([huts[3], huts[2], huts[4]].map(({ x, z }) => ({ x, z })));
  });

  it('brings each stop’s herd over to the road side as you near', () => {
    const { dinos, state, story, spots } = make();
    story.act('start', spots.ranger);
    const trikes = dinos.dinos.filter((d) => d.species === 'trike');
    const before = trikes.map((d) => Math.hypot(d.x - huts[3].x, d.z - huts[3].z));
    story.step(0.1, [at({ x: huts[3].x - 600, z: huts[3].z })]);
    expect(trikes.every((d) => !d.lured)).toBe(true);
    story.step(0.1, [at({ x: huts[3].x - 300, z: huts[3].z })]);
    for (const [i, d] of trikes.entries()) {
      expect(d.lured).toBeTruthy();
      expect(Math.hypot(d.lured!.x - huts[3].x, d.lured!.z - huts[3].z)).toBeLessThanOrEqual(before[i] + 1);
      expect(pointInRing(ring(1), d.lured!.x, d.lured!.z)).toBe(true);
    }
    // Only once.
    for (const d of trikes) d.lured = null;
    story.step(0.1, [at({ x: huts[3].x - 300, z: huts[3].z })]);
    expect(trikes.every((d) => !d.lured)).toBe(true);
    expect(state.get('bo:stage')).toBe('tour');
  });

  it('makes the storm fiercer at each step, fiercest at the generator (specs/45-mesozoic-mountain.md#how-fierce)', () => {
    const { story, spots } = make();
    expect(story.story.fierceness()).toBe(0);
    story.act('start', spots.ranger);
    expect(story.story.fierceness()).toBe(stormRules.gather[0]);
    story.step(0.1, [at(spots.tour[0])]);
    expect(story.story.fierceness()).toBe(stormRules.gather[1]);
    story.step(0.1, [at(spots.tour[1])]);
    expect(story.story.fierceness()).toBe(stormRules.gather[2]);
    story.step(0.1, [at(spots.tour[2])]);
    // The power cut, a little fiercer, then the crossing.
    expect(story.story.stage).toBe('outage');
    expect(story.story.fierceness()).toBeGreaterThan(stormRules.gather[2]);
    expect(story.story.fierceness()).toBeLessThan(stormRules.stages.crossing);
    throughCut(story, spots.tour[2]);
    expect(story.story.stage).toBe('crossing');
    expect(story.story.fierceness()).toBe(stormRules.stages.crossing);
    story.step(0.1, [at(spots.generator)]);
    expect(story.story.stage).toBe('generator');
    expect(story.story.fierceness()).toBe(1);
    // And as fierce as it gets for the escape.
    expect(stormRules.stages.escape).toBe(1);
    for (const stage of ['roundup', 'radio', 'camp'] as const) expect(stormRules.stages[stage]).toBeLessThan(1);
    expect(stormRules.stages.camp).toBeGreaterThan(stormRules.grounds);
  });
});


describe('sightings (specs/45-mesozoic-mountain.md#sightings)', () => {
  const r = parkStoryRules.sightings;
  const crossing = () => {
    const made = make();
    made.story.act('start', made.spots.ranger);
    for (const stop of made.spots.tour) made.story.step(0.1, [at(stop)]);
    // Through the power cut.
    throughCut(made.story, made.spots.tour[2]);
    expect(made.state.get('bo:stage')).toBe('crossing');
    return made;
  };
  const wait = (story: ParkStory, where: { x: number; z: number }, seconds: number) => {
    for (let s = 0; s < seconds; s += 0.1) story.step(0.1, [at(where)]);
  };

  it('shows the T. rex on the crossing at its time, then at the fork', () => {
    const { state, story, spots } = crossing();
    const far = spots.tour[2];
    wait(story, far, r.at[0] - 0.5);
    expect(state.get('bo:sight')).toBe(0);
    wait(story, far, 1);
    expect(state.get('bo:sight')).toBe(1);
    // No second one by the clock any more: it waits at the fork.
    wait(story, far, 60);
    expect(state.get('bo:sight')).toBe(1);
    wait(story, { x: storySpots.fork.x, z: storySpots.fork.z + parkStoryRules.fork.reach + 10 }, 1);
    expect(state.get('bo:sight')).toBe(1);
    wait(story, { x: storySpots.fork.x, z: storySpots.fork.z + parkStoryRules.fork.reach - 5 }, 0.2);
    expect(state.get('bo:sight')).toBe(2);
  });

  it('shows none to someone already near the fort', () => {
    const { state, story, spots } = crossing();
    const close = { x: spots.generator.x - r.fort + 20, z: spots.generator.z };
    wait(story, close, r.at[1] + 5);
    expect(state.get('bo:sight')).toBe(0);
    expect(state.get('bo:stage')).toBe('crossing');
  });

  it('shows the raptors in the trees once the fuel can is taken', () => {
    const { state, story, spots } = crossing();
    story.step(0.1, [at(spots.generator)]);
    expect(state.get('bo:stage')).toBe('generator');
    wait(story, spots.fuel, 10);
    expect(state.get('bo:sight')).toBe(0);
    story.act('fuel', spots.fuel);
    wait(story, spots.fuel, r.raptors - 0.3);
    expect(state.get('bo:sight')).toBe(0);
    wait(story, spots.fuel, 0.6);
    expect(state.get('bo:sight')).toBe(3);
  });
});

describe('the fork (specs/45-mesozoic-mountain.md#the-fork)', () => {
  const fork = storySpots.fork;
  const crossing = () => {
    const made = make();
    made.story.act('start', made.spots.ranger);
    for (const stop of made.spots.tour) made.story.step(0.1, [at(stop)]);
    // Through the power cut.
    throughCut(made.story, made.spots.tour[2]);
    expect(made.state.get('bo:stage')).toBe('crossing');
    return made;
  };
  /** Steps the dinosaurs and the story with `me` at `where`, in a car going `speed` (0 on foot). */
  const live = (made: ReturnType<typeof crossing>, where: { x: number; z: number }, seconds: number, speed = 10) => {
    const vehicle = speed ? { circles: [], position: { x: where.x, y: 2, z: where.z }, speed } : null;
    for (let s = 0; s < seconds; s += 1 / 10) {
      const me = { ...dummy, id: 'me', hidden: false, helpless: false, x: where.x, y: 2, z: where.z, speed, vehicle, foot: speed ? null : { x: where.x, y: 2, z: where.z } } as never;
      made.dinos.step(1 / 10, { time: s, world, players: [me], vehicles: [] });
      made.story.step(1 / 10, [{ id: 'me', ...at(where), ...(speed ? { driving: speed } : {}) }]);
    }
  };

  it('stands the T. rex in the road down the left branch, facing the junction, and keeps it there', () => {
    const made = crossing();
    const rex = made.dinos.dinos.find((d) => d.species === 'rex')!;
    expect(Math.hypot(rex.x - fork.rex.x, rex.z - fork.rex.z)).toBeLessThan(1);
    // Facing the junction: forward is (−sin yaw, −cos yaw).
    const to = { x: fork.x - rex.x, z: fork.z - rex.z };
    expect((-Math.sin(rex.yaw) * to.x - Math.cos(rex.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.9);
    // A car driving by close: it roars, but doesn't hunt or chase it.
    made.dinos.calls.length = 0;
    live(made, { x: fork.rex.x + 15, z: fork.rex.z }, 6);
    expect(Math.hypot(rex.x - fork.rex.x, rex.z - fork.rex.z)).toBeLessThan(3);
    expect(['hunt', 'chase', 'hold']).not.toContain(rex.state);
    expect(rex.state === 'roar' || made.dinos.calls.some((c) => c.what === 'roar') || rex.calm > 0).toBe(true);
    live(made, { x: fork.x, z: fork.z + 30 }, 20);
    expect(Math.hypot(rex.x - fork.rex.x, rex.z - fork.rex.z)).toBeLessThan(3);
  });

  it('hunts someone who walks right up to it', () => {
    const made = crossing();
    const rex = made.dinos.dinos.find((d) => d.species === 'rex')!;
    live(made, { x: fork.rex.x + 10, z: fork.rex.z }, 1, 0);
    expect(rex.guard).toBeNull();
    expect(['hunt', 'hold']).toContain(rex.state);
  });

  it('sends it off once the generator is reached', () => {
    const made = crossing();
    const rex = made.dinos.dinos.find((d) => d.species === 'rex')!;
    made.story.step(0.1, [at(made.spots.generator)]);
    expect(made.state.get('bo:stage')).toBe('generator');
    expect(rex.guard ?? null).toBeNull();
    expect(rex.lured).toBeTruthy();
  });
});

describe('saving your place (specs/45-mesozoic-mountain.md#saving-your-place)', () => {
  const penned = (dinos: Dinosaurs) => dinos.dinos.filter((d) => d.paddock >= 0);
  const inPen = (d: { paddock: number; x: number; z: number }) => pointInRing(ring(d.paddock), d.x, d.z);
  const saved = (stage: BlackoutSave['stage']) => ({ stage, tour: stage === 'tour' ? 1 : 7, fuel: false, fill: false, prime: 0, breakers: 0 });
  /** Somewhere far from every stop, as after a reload at home. */
  const away = { x: 10200, z: 4920 };

  it('picks the tour up with every dinosaur in its paddock', () => {
    const { dinos, story } = make();
    story.resume(saved('tour'));
    story.step(0.1, [at(away)]);
    expect(story.story.stage).toBe('tour');
    expect(penned(dinos).filter((d) => !inPen(d))).toEqual([]);
    expect(dinos.fenced).toBe(true);
  });

  it('picks the crossing up with every dinosaur out and the T. rex at the fork', () => {
    const { dinos, story } = make();
    story.resume(saved('crossing'));
    story.step(0.1, [at(away)]);
    expect(penned(dinos).filter(inPen)).toEqual([]);
    expect(dinos.fenced).toBe(false);
    const rex = dinos.dinos.find((d) => d.species === 'rex')!;
    expect(Math.hypot(rex.x - storySpots.fork.rex.x, rex.z - storySpots.fork.rex.z)).toBeLessThan(1);
  });

  it('picks the generator and the escape up with the dinosaurs out again', () => {
    for (const stage of ['generator', 'escape'] as const) {
      const { dinos, story } = make();
      story.resume(saved(stage));
      story.step(0.1, [at(away)]);
      expect(story.story.stage).toBe(stage);
      expect(penned(dinos).filter(inPen), stage).toEqual([]);
    }
  });

  it('picks the round-up up with the strays out by their own pens, and the plant eaters walking home', () => {
    const { dinos, state, story } = make();
    story.resume(saved('roundup'));
    story.step(0.1, [at(away)]);
    expect(story.story.stage).toBe('roundup');
    expect(dinos.strays().length).toBeGreaterThan(0);
    expect(state.get('bo:strays')).toBeGreaterThan(0);
    for (const d of dinos.strays()) {
      const p = park.paddocks[d.paddock];
      expect(Math.hypot(d.x - p.x, d.z - p.z), d.species).toBeLessThan(p.radius * 1.12 + 40);
    }
  });

  it('picks the radio up with every dinosaur home', () => {
    const { dinos, story } = make();
    story.resume(saved('radio'));
    story.step(0.1, [at(away)]);
    expect(story.story.stage).toBe('radio');
    expect(dinos.strays()).toEqual([]);
  });

  it('starts over cleanly from a story already going', () => {
    const { dinos, story, spots } = make();
    story.act('start', spots.ranger);
    for (const stop of spots.tour) story.step(0.1, [at(stop)]);
    throughCut(story, spots.tour[2]);
    story.step(0.1, [at(spots.generator)]);
    expect(story.story.stage).toBe('generator');
    story.resume(saved('radio'));
    story.step(0.1, [at(away)]);
    expect(story.story.stage).toBe('radio');
    expect(dinos.strays()).toEqual([]);
    expect(dinos.fenced).toBe(true);
  });
});
