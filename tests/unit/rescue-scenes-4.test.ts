// Every hero's third rescue (specs/57-rescues.md#the-rescues, phase 4), each on the real map:
// its site, its own mechanics, then played through to a medal in the simulation.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { Rescues } from '../../src/gameplay/rescue-runner';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { recordRescue, rescueById, rescueList, rescueRules } from '../../src/gameplay/rescues';
import { along, nearestAlong } from '../../src/gameplay/road-path';
import { duxburyRules, reefDistance, type DuxburyScene } from '../../src/gameplay/rescue-duxbury';
import { treesRules, type TreesScene } from '../../src/gameplay/rescue-trees';
import { horsesRules, type HorsesScene } from '../../src/gameplay/rescue-horses';
import { marinaRules, type MarinaScene } from '../../src/gameplay/rescue-marina';
import { nearHome } from '../../src/gameplay/wildfire-map';
import { firebreakRules, type FirebreakScene } from '../../src/gameplay/rescue-firebreak';
import { lightsRules, ridgeLift, type LightsScene } from '../../src/gameplay/rescue-lights';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const dt = 1 / 60;
const sites = rescueSites(world);

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

function game(hero: HeroId, at: { x: number; z: number; y?: number; yaw?: number }) {
  const layout: Layout = { start: { x: at.x, z: at.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.hero = hero;
  g.placeWalker(at);
  const rescues = new Rescues(memory(), () => sites);
  g.launchAim = () => rescues.launchAim();
  g.extraAction = () => rescues.action(g);
  g.sceneTargets = (x, z, r) => rescues.targets(x, z, r);
  g.vehicleHitHook = (e, weapon) => rescues.vehicleHit(e, weapon);
  g.grappleHook = (at) => rescues.grapple(g, at);
  g.sceneCarriables = (x, z, r) => rescues.carriables(x, z, r);
  g.sceneLift = (x, z) => rescues.lift(x, z);
  return { g, rescues };
}

function run(g: Simulation, rescues: Rescues, seconds: number, done: () => boolean = () => false, keys: string[] = []) {
  for (let t = 0; t < seconds && !done(); t += dt) {
    g.step(dt, new Set(keys));
    rescues.step(dt, g);
  }
}

const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const ground = (p: { x: number; z: number }) => world.ground(p.x, p.z, 1e4).y;

/** Started and on the scene: you're at its landing spot. */
function onScene(hero: HeroId, id: Parameters<Rescues['start']>[0], at?: { x: number; z: number; y?: number }) {
  const s = sites[id as keyof typeof sites] as { landing: { x: number; z: number } };
  const { g, rescues } = game(hero, at ?? s.landing);
  expect(rescues.start(id, g)).toBe(true);
  run(g, rescues, 0.1);
  expect(rescues.running?.phase).toBe('scene');
  return { g, rescues };
}

/** Hits each of the scene's targets near `at` as `weapon` would. */
function hitNear(rescues: Rescues, at: { x: number; y: number; z: number }, weapon: 'web' | 'claws' | 'beam' | 'smash', damage = 10) {
  const t = rescues.targets(at.x, at.z, 3).filter((q) => at.y >= q.y0 - 1 && at.y <= q.y1 + 1 && Math.hypot(q.x - at.x, q.z - at.z) <= q.radius + 1.5);
  for (const q of t) q.hit(damage, { x: 0, z: 0 }, new V3(at.x, at.y, at.z), weapon === 'claws' || weapon === 'smash', weapon);
  return t.length;
}

describe('Adrift off Duxbury Reef (Steelsuit)', () => {
  const s = sites.duxbury;

  it('puts the yacht in open water off the reef below the lighthouse, drifting onto it', () => {
    expect(dist(s.lighthouse, s.reef.a)).toBeLessThan(300);
    expect(ground(s.yacht)).toBeLessThan(world.waterLevel - 3);
    expect(reefDistance(s, s.yacht)).toBeCloseTo(duxburyRules.start, 0);
    // The drift takes it nearer the reef.
    expect(reefDistance(s, { x: s.yacht.x + s.drift.x * 10, z: s.yacht.z + s.drift.z * 10 })).toBeLessThan(reefDistance(s, s.yacht));
    // The way out, toward open sea, is deep water.
    for (const k of [100, 200]) expect(ground({ x: s.yacht.x - s.drift.x * k, z: s.yacht.z - s.drift.z * k })).toBeLessThan(world.waterLevel - 3);
    expect(ground(s.landing)).toBeGreaterThan(world.waterLevel);
  });

  it('left alone, drifts onto the reef: no medal', () => {
    const { g, rescues } = onScene('steelsuit', 'duxbury');
    const scene = rescues.running!.scene as DuxburyScene;
    run(g, rescues, 5);
    expect(reefDistance(s, scene.yacht)).toBeCloseTo(duxburyRules.start - duxburyRules.drift * 5, 0);
    run(g, rescues, duxburyRules.rescueTime, () => rescues.running === null);
    expect(scene.aground).toBe(true);
    expect(rescues.progress.best.duxbury).toBeUndefined();
  });

  it('is won flying against its bow and pushing it clear, at no more than its push speed', () => {
    const { g, rescues } = onScene('steelsuit', 'duxbury');
    const scene = rescues.running!.scene as DuxburyScene;
    // Into the air, then low against the hull's reef side, flying away from the reef.
    g.placeWalker({ x: scene.yacht.x, z: scene.yacht.z + 20, y: world.waterLevel + 3, yaw: 0 }, { airborne: true });
    run(g, rescues, dt * 2, () => false, ['Space']);
    expect(g.walker.flight).toBeTruthy();
    const away = { x: -s.drift.x, z: -s.drift.z };
    const yaw = face({ x: 0, z: 0 }, away);
    let fastest = 0;
    for (let t = 0; t < 100 && rescues.running; t += dt) {
      const y = scene.yacht;
      Object.assign(g.walker, { x: y.x - away.x * (duxburyRules.beam / 2 + 0.8), z: y.z - away.z * (duxburyRules.beam / 2 + 0.8), y: world.waterLevel + 1, yaw });
      g.walker.flight!.velocity = new V3(away.x * 8, 0, away.z * 8);
      const before = { x: y.x, z: y.z };
      g.step(dt, new Set(['KeyW']));
      rescues.step(dt, g);
      fastest = Math.max(fastest, dist(before, scene.yacht) / dt);
    }
    expect(fastest).toBeLessThanOrEqual(duxburyRules.push + 0.01);
    expect(scene.aground).toBe(false);
    expect(reefDistance(s, scene.yacht)).toBeGreaterThanOrEqual(duxburyRules.clear - 1);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.duxbury?.medal).toBe('gold');
  });

  it('is foggy while it runs', () => {
    const { rescues } = onScene('steelsuit', 'duxbury');
    expect(rescues.fog()).toBeCloseTo(duxburyRules.fog);
  });
});

describe('Trees Down on Bolinas Road (Mr. Hangreen)', () => {
  const s = sites.trees;

  it('lays five trees across Fairfax-Bolinas Road, the ambulance below them', () => {
    expect(s.trees).toHaveLength(5);
    for (const d of s.trees) expect(d).toBeGreaterThan(s.ambulance);
    const tower = { x: -6115, z: -7458 };
    for (const d of s.trees) expect(dist(along(s.path, d), tower)).toBeGreaterThan(150);
    expect(dist(s.landing, along(s.path, s.trees[0]))).toBeGreaterThan(14);
  });

  it('is just down the road toward Fairfax: far enough to travel to, and no launch to it', () => {
    const tower = { x: -6115, z: -7458 };
    expect(dist(s.center, tower)).toBeGreaterThan(rescueRules.travel.arrive + 150);
    expect(dist(s.center, tower)).toBeLessThan(1200);
    const { g, rescues } = game('hangreen', tower);
    expect(rescues.start('trees', g)).toBe(true);
    expect(rescues.running?.phase).toBe('travel');
    expect(rescues.launchAim()).toBeNull();
    expect(rescueById.get('trees')?.drive).toBe(true);
  });

  it('breaks a tree in two with a smash; only the smash breaks it', () => {
    const { rescues } = onScene('hangreen', 'trees');
    const scene = rescues.running!.scene as TreesScene;
    const t = scene.trees[0];
    const p = along(s.path, t.d);
    hitNear(rescues, { x: p.x, y: ground(p) + 0.8, z: p.z }, 'claws');
    expect(t.halves).toBeNull();
    hitNear(rescues, { x: p.x, y: ground(p) + 0.8, z: p.z }, 'smash');
    expect(t.halves).toHaveLength(2);
  });

  it('breaks under Mr. Hangreen’s smash, swung from beside it in the simulation', () => {
    const { g, rescues } = onScene('hangreen', 'trees');
    const scene = rescues.running!.scene as TreesScene;
    const t = scene.trees[0];
    const a = along(s.path, t.d);
    const at = { x: t.x - a.dx * 2, z: t.z - a.dz * 2 };
    g.placeWalker({ ...at, yaw: face(at, t) });
    g.powers.select('smash');
    run(g, rescues, 0.3);
    for (let i = 0; i < 4 && !t.halves; i++) {
      run(g, rescues, dt * 2, () => false, ['Mouse0']);
      run(g, rescues, 1.2);
    }
    expect(t.halves).toHaveLength(2);
  });

  it('is won smashing each tree and throwing both halves off the road; the ambulance drives on', () => {
    const { g, rescues } = onScene('hangreen', 'trees');
    const scene = rescues.running!.scene as TreesScene;
    const first = scene.ambulanceAt;
    for (const t of scene.trees) {
      const p = along(s.path, t.d);
      hitNear(rescues, { x: p.x, y: ground(p) + 0.8, z: p.z }, 'smash');
      for (const half of t.halves!) {
        // Beside the half, facing it, then picked up and thrown off the road's side.
        const a = along(s.path, t.d);
        const at = { x: half.x + a.dx * 2.2, z: half.z + a.dz * 2.2 };
        g.placeWalker({ ...at, yaw: face(at, half) });
        g.powers.select('throw');
        run(g, rescues, 0.2);
        run(g, rescues, 0.1, () => false, ['Mouse0']);
        run(g, rescues, 0.6);
        expect(g.carrying).not.toBeNull();
        const side = { x: -a.dz * Math.sign(half.side || 1), z: a.dx * Math.sign(half.side || 1) };
        g.walker.yaw = face({ x: 0, z: 0 }, side);
        g.lookPitch = 0.2;
        run(g, rescues, 0.1, () => false, ['Mouse0']);
        // Down the hillside, wherever it lands.
        run(g, rescues, 12, () => !half.flying);
        expect(half.clear).toBe(true);
      }
      expect(t.cleared).toBe(true);
    }
    expect(scene.ambulanceAt).toBeGreaterThan(first);
    run(g, rescues, 30, () => rescues.running === null);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.trees?.medal).toBeTruthy();
  });

  it('rolls the ambulance up to the next tree still down', () => {
    const { g, rescues } = onScene('hangreen', 'trees');
    const scene = rescues.running!.scene as TreesScene;
    run(g, rescues, 10);
    const last = scene.trees[scene.trees.length - 1];
    expect(scene.ambulanceAt).toBeLessThan(last.d - treesRules.stopShort + 0.5);
    expect(scene.ambulanceAt).toBeGreaterThan(last.d - treesRules.stopShort - 3);
  });
});

describe('Loose Horses (Webshot)', () => {
  const s = sites.horses;

  it('sets six horses loose beyond the stable yard, each with a clear way to the road', () => {
    expect(s.horses).toHaveLength(6);
    for (const h of s.horses) {
      expect(dist(h.from, h.to)).toBeGreaterThan(80);
      expect(dist(h.from, s.yard)).toBeLessThan(60);
    }
  });

  it('walks them toward the road, the first reaching it in about a minute: a deputy’s trailer catches it, as not saved', () => {
    const { g, rescues } = onScene('webshot', 'horses');
    const scene = rescues.running!.scene as HorsesScene;
    run(g, rescues, horsesRules.arrive[0] - 3);
    expect(scene.horses.filter((h) => h.state === 'lost')).toHaveLength(0);
    run(g, rescues, 6);
    expect(scene.horses.filter((h) => h.state === 'lost').length).toBeGreaterThanOrEqual(1);
  });

  it('ties a webbed horse in a cocoon, saved; the stable hand leads it home', () => {
    const { g, rescues } = onScene('webshot', 'horses');
    const scene = rescues.running!.scene as HorsesScene;
    run(g, rescues, 2);
    const h = scene.horses[0];
    hitNear(rescues, { x: h.x, y: ground(h) + 1.2, z: h.z }, 'claws');
    expect(h.state).toBe('loose');
    hitNear(rescues, { x: h.x, y: ground(h) + 1.2, z: h.z }, 'web');
    expect(h.state).toBe('webbed');
    expect(scene.saved()).toBe(1);
    run(g, rescues, horsesRules.lead + 1);
    expect(h.state).toBe('led');
    const before = dist(h, s.yard);
    run(g, rescues, 5);
    expect(dist(h, s.yard)).toBeLessThan(before);
  });

  it('is won webbing all six before they reach the road', () => {
    const { g, rescues } = onScene('webshot', 'horses');
    const scene = rescues.running!.scene as HorsesScene;
    run(g, rescues, 3);
    for (const h of scene.horses) hitNear(rescues, { x: h.x, y: ground(h) + 1.2, z: h.z }, 'web');
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.horses?.medal).toBe('gold');
  });
});

describe('Tangled at the Marina (Wolfclaw)', () => {
  const s = sites.marina;

  it('tangles three sea lions on the dock and two in the water off its end', () => {
    expect(s.seaLions.filter((l) => !l.wet)).toHaveLength(3);
    expect(s.seaLions.filter((l) => l.wet)).toHaveLength(2);
    for (const l of s.seaLions.filter((q) => q.wet)) expect(ground(l)).toBeLessThan(world.waterLevel - 1);
  });

  it('frees a sea lion with three slashes; they slide off into the bay', () => {
    const { g, rescues } = onScene('wolfclaw', 'marina');
    const scene = rescues.running!.scene as MarinaScene;
    const l = scene.seaLions[0];
    for (let i = 0; i < marinaRules.slashes; i++) {
      expect(l.state).toBe('tangled');
      hitNear(rescues, { x: l.x, y: l.y + 0.4, z: l.z }, 'claws');
      run(g, rescues, marinaRules.again + 0.05);
    }
    expect(l.state).toBe('free');
    expect(scene.saved()).toBe(1);
    const at = { x: l.x, z: l.z };
    run(g, rescues, 3);
    expect(dist(l, at)).toBeGreaterThan(2);
  });

  it('pulls the net tighter as the tide comes in: more slashes later on', () => {
    const { g, rescues } = onScene('wolfclaw', 'marina');
    const scene = rescues.running!.scene as MarinaScene;
    expect(scene.needed()).toBe(marinaRules.slashes);
    run(g, rescues, marinaRules.tighter + 0.5);
    expect(scene.needed()).toBe(marinaRules.slashes + 1);
  });

  it('lets him slash the ones in the water while he swims', () => {
    const { g, rescues } = onScene('wolfclaw', 'marina');
    const scene = rescues.running!.scene as MarinaScene;
    const l = scene.seaLions.find((q) => q.wet)!;
    const at = { x: l.x + s.out.x * 1.5, z: l.z + s.out.z * 1.5 };
    g.placeWalker({ ...at, yaw: face(at, l) });
    run(g, rescues, 1);
    expect(g.walker.swimming).toBe(true);
    g.powers.select('claws');
    for (let i = 0; i < 8 && l.state === 'tangled'; i++) {
      Object.assign(g.walker, { x: at.x, z: at.z, yaw: face(at, l) });
      run(g, rescues, dt * 2, () => false, ['Mouse0']);
      run(g, rescues, 0.5);
    }
    expect(l.state).toBe('free');
  });

  it('is won freeing all five', () => {
    const { g, rescues } = onScene('wolfclaw', 'marina');
    const scene = rescues.running!.scene as MarinaScene;
    for (const l of scene.seaLions)
      for (let i = 0; i < marinaRules.slashes; i++) {
        hitNear(rescues, { x: l.x, y: l.y + 0.4, z: l.z }, 'claws');
        run(g, rescues, marinaRules.again + 0.05);
      }
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.progress.best.marina?.medal).toBe('gold');
  });
});

describe('Firebreak on Homestead Hill (Eyeblast)', () => {
  const s = sites.firebreak;

  it('runs eight lanes up the slope below the hilltop, a marked tree in each', () => {
    expect(s.lanes).toHaveLength(8);
    for (const l of s.lanes) {
      expect(dist(l.tree, s.top)).toBeGreaterThan(35);
      // Downhill, out where the fire starts.
      expect(ground({ x: s.top.x + l.out.x * firebreakRules.start, z: s.top.z + l.out.z * firebreakRules.start })).toBeLessThan(s.top.y);
    }
    expect(dist(s.landing, s.top)).toBeLessThan(80);
  });

  it('never burns within 300 m of a building (specs/42-jobs.md#no-home-ever-burns)', () => {
    for (const l of s.lanes)
      for (let d = 0; d <= firebreakRules.start; d += 10) expect(nearHome(world, s.top.x + l.out.x * d, s.top.z + l.out.z * d, 300)).toBe(false);
  });

  it('has four hikers on top, who leave once a lane is lost', () => {
    const { g, rescues } = onScene('eyeblast', 'firebreak');
    const scene = rescues.running!.scene as FirebreakScene;
    const hikers = scene.people();
    expect(hikers).toHaveLength(4);
    for (const h of hikers) {
      expect(h.look).toBe('hiker');
      expect(dist(h, s.top)).toBeLessThan(firebreakRules.lost);
    }
    run(g, rescues, 40);
    expect(scene.lanes.some((l) => l.state === 'lost')).toBe(true);
    expect(scene.people()).toHaveLength(0);
  });

  it('fells a marked tree after the beam is held on it for 1 s, stopping its lane', () => {
    const { g, rescues } = onScene('eyeblast', 'firebreak');
    const scene = rescues.running!.scene as FirebreakScene;
    g.powers.select('beam');
    const lane = scene.lanes[0];
    const tree = s.lanes[0].tree;
    const from = { x: s.top.x + s.lanes[0].out.x * 20, z: s.top.z + s.lanes[0].out.z * 20 };
    g.placeWalker({ ...from, yaw: face(from, tree) });
    const origin = new V3(from.x, ground(from) + 1.6, from.z);
    g.aimRay = { origin, dir: new V3(tree.x - origin.x, tree.y + 4 - origin.y, tree.z - origin.z).normalize() };
    let held = 0;
    for (; held < 2 && lane.state === 'burning'; held += dt) run(g, rescues, dt, () => false, ['Mouse0']);
    expect(lane.state).toBe('stopped');
    expect(held).toBeGreaterThan(firebreakRules.hold - 0.2);
    expect(held).toBeLessThan(firebreakRules.hold + 0.4);
    expect(scene.saved()).toBe(1);
  });

  it('loses a lane whose fire reaches the hilltop', () => {
    const { g, rescues } = onScene('eyeblast', 'firebreak');
    const scene = rescues.running!.scene as FirebreakScene;
    const first = Math.min(...scene.lanes.map((l) => l.reach));
    run(g, rescues, first + (firebreakRules.tree - firebreakRules.lost) / ((firebreakRules.start - firebreakRules.tree) / first) + 1);
    expect(scene.lanes.filter((l) => l.state === 'lost').length).toBeGreaterThanOrEqual(1);
  });

  it('is won felling all eight trees before the fire reaches them', () => {
    const { g, rescues } = onScene('eyeblast', 'firebreak');
    const scene = rescues.running!.scene as FirebreakScene;
    g.powers.select('beam');
    for (const [i, lane] of scene.lanes.entries()) {
      const tree = s.lanes[i].tree;
      const from = { x: s.top.x + s.lanes[i].out.x * 20, z: s.top.z + s.lanes[i].out.z * 20 };
      g.placeWalker({ ...from, yaw: face(from, tree) });
      const origin = new V3(from.x, ground(from) + 1.6, from.z);
      g.aimRay = { origin, dir: new V3(tree.x - origin.x, tree.y + 4 - origin.y, tree.z - origin.z).normalize() };
      for (let t = 0; t < 2 && lane.state === 'burning'; t += dt) run(g, rescues, dt, () => false, ['Mouse0']);
      expect(lane.state).toBe('stopped');
    }
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.progress.best.firebreak?.medal).toBe('gold');
  });
});

describe('Lights in the Dark (the Billionaire)', () => {
  const s = sites.lights;

  it('loses three hikers in clearings on Mt. Tam’s north side, the landing on the ridge above', () => {
    expect(s.hikers).toHaveLength(3);
    for (const h of s.hikers) {
      expect(dist(h, s.landing)).toBeGreaterThan(150);
      expect(h.y).toBeLessThan(s.landing.y);
    }
  });

  it('happens at night, each hiker’s light flashing every few seconds', () => {
    const { g, rescues } = onScene('billionaire', 'lights');
    const scene = rescues.running!.scene as LightsScene;
    expect(rescues.night()).toBe(true);
    const seen: boolean[] = [];
    for (let t = 0; t < lightsRules.every * 2; t += 0.1) {
      run(g, rescues, 0.1);
      seen.push(scene.flashing(0));
    }
    expect(seen.filter(Boolean).length).toBeGreaterThan(0);
    expect(seen.filter((x) => !x).length).toBeGreaterThan(seen.length / 2);
  });

  it('lifts the cape where the wind blows up a slope, none over flat ground or the lee', () => {
    // A south-rising slope (the wind from the north blows up it).
    const hill = (_x: number, z: number) => z * 0.5;
    expect(ridgeLift(hill, 0, 0)).toBeGreaterThan(1);
    expect(ridgeLift(hill, 0, 0)).toBeLessThanOrEqual(lightsRules.lift + 1e-9);
    expect(ridgeLift(() => 0, 0, 0)).toBe(0);
    expect(ridgeLift((_x: number, z: number) => -z * 0.5, 0, 0)).toBe(0);
  });

  it('gives a flare within 10 m on foot; a ranger’s truck comes for them', () => {
    const { g, rescues } = onScene('billionaire', 'lights');
    const scene = rescues.running!.scene as LightsScene;
    const h = s.hikers[0];
    g.placeWalker({ x: h.x + 15, z: h.z });
    run(g, rescues, 0.3);
    expect(g.eAction()).not.toMatchObject({ label: 'Give a flare' });
    g.placeWalker({ x: h.x + 6, z: h.z });
    run(g, rescues, 0.3);
    expect(g.eAction()).toMatchObject({ label: 'Give a flare' });
    g.interact();
    expect(scene.hikers[0].safe).toBe(true);
    expect(scene.saved()).toBe(1);
  });

  it('is won reaching all three', () => {
    const { g, rescues } = onScene('billionaire', 'lights');
    for (const h of s.hikers) {
      g.placeWalker({ x: h.x + 4, z: h.z });
      run(g, rescues, 0.3);
      g.interact();
    }
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.progress.best.lights?.medal).toBe('gold');
  });
});

describe('the last of all eighteen (specs/57-rescues.md#rewards)', () => {
  it('has Nova say so when it’s won, once', () => {
    const { g, rescues } = onScene('billionaire', 'lights');
    for (const r of rescueList) if (r.id !== 'lights') recordRescue(rescues.progress, r.id, 'bronze', 60);
    const said: string[] = [];
    const message = g.message.bind(g);
    g.message = (text: string, seconds?: number) => {
      said.push(text);
      message(text, seconds);
    };
    for (const h of sites.lights.hikers) {
      g.placeWalker({ x: h.x + 4, z: h.z });
      run(g, rescues, 0.3);
      g.interact();
    }
    run(g, rescues, 1, () => rescues.running === null);
    expect(said.some((t) => /all eighteen/i.test(t))).toBe(true);
    expect(rescues.results.at(-1)?.everyOne).toBe(true);
  });
});

describe('the cape’s glide', () => {
  it('sinks less over a scene’s rising air', () => {
    const sink = (lift: number) => {
      const { g } = game('billionaire', { x: sites.lights.landing.x, z: sites.lights.landing.z });
      g.sceneLift = () => lift;
      const w = g.walker;
      g.placeWalker({ x: w.x, z: w.z, y: w.y + 200 }, { airborne: true });
      w.glide = { vx: 0, vz: -12, time: 0.2 };
      w.vy = -2.5;
      for (let t = 0; t < 3; t += dt) g.step(dt, new Set());
      return -w.vy;
    };
    expect(sink(0) - sink(1.5)).toBeCloseTo(1.5, 1);
  });
});

void nearestAlong;
