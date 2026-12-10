// Every hero's second rescue (specs/57-rescues.md#the-rescues, phase 3), each on the real map:
// its site, its own mechanics, then played through to a medal in the simulation.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { Rescues } from '../../src/gameplay/rescue-runner';
import { rescueSites } from '../../src/gameplay/rescue-sites';
import { canopyRescueRules, type CanopyScene } from '../../src/gameplay/rescue-canopy';
import { busRules, type BusScene } from '../../src/gameplay/rescue-bus';
import { craneRules, type CraneScene } from '../../src/gameplay/rescue-crane';
import { gymRules, type GymScene } from '../../src/gameplay/rescue-gym';
import { fogRules, stopsAtEdge, type FogScene } from '../../src/gameplay/rescue-fog';
import { stinsonRules, type StinsonScene } from '../../src/gameplay/rescue-stinson';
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
function hitNear(rescues: Rescues, at: { x: number; y: number; z: number }, weapon: 'web' | 'claws' | 'beam' | 'wingblade' | 'blaster', damage = 10) {
  const t = rescues.targets(at.x, at.z, 3).filter((q) => at.y >= q.y0 - 1 && at.y <= q.y1 + 1 && Math.hypot(q.x - at.x, q.z - at.z) <= q.radius + 1.5);
  for (const q of t) q.hit(damage, { x: 0, z: 0 }, new V3(at.x, at.y, at.z), weapon === 'claws', weapon);
  return t.length;
}

describe('Stuck on the Canopy Line (Steelsuit)', () => {
  const s = sites.canopyLine;

  it('hangs four riders along the Canopy Line where it runs highest, 40 m or more up, between its two decks', () => {
    expect(s.cable.length).toBeGreaterThan(100);
    expect(s.riders).toHaveLength(4);
    for (const d of s.riders) {
      const p = s.cable.at(d);
      expect(p.y - ground(p)).toBeGreaterThan(40);
    }
    expect(s.decks).toHaveLength(2);
    expect(dist(s.landing, s.cable.at(s.riders[0]))).toBeGreaterThanOrEqual(40);
  });

  it('sags the line 2 m lower every 30 s, most in its middle', () => {
    const { g, rescues } = onScene('steelsuit', 'canopyLine');
    const scene = rescues.running!.scene as CanopyScene;
    const before = scene.riders.map((r) => r.y);
    run(g, rescues, canopyRescueRules.every + 0.5);
    const drop = scene.riders.map((r, i) => before[i] - r.y);
    for (const d of drop) expect(d).toBeGreaterThan(0.5);
    expect(Math.max(...drop)).toBeLessThanOrEqual(canopyRescueRules.sag + 0.01);
  });

  it('is won picking each rider off the line and setting them down on a deck', () => {
    const { g, rescues } = onScene('steelsuit', 'canopyLine');
    const scene = rescues.running!.scene as CanopyScene;
    const deck = s.decks[1];
    for (let i = 0; i < 4; i++) {
      const r = scene.riders.find((q) => q.state === 'hanging')!;
      // Hovering beside them.
      g.placeWalker({ x: r.x + 1.2, z: r.z, y: r.y - 0.5, yaw: 0 }, { airborne: true });
      run(g, rescues, dt * 2, () => false, ['Space']);
      Object.assign(g.walker, { x: r.x + 1.2, z: r.z, y: r.y - 0.5 });
      expect(g.walker.flight).toBeTruthy();
      expect(g.eAction()).toMatchObject({ label: 'Pick up' });
      g.interact();
      expect(r.state).toBe('carried');
      // Down on the deck, on his feet.
      g.placeWalker({ x: deck.x, z: deck.z, y: deck.y, yaw: 0 });
      run(g, rescues, 0.3);
      expect(g.eAction()).toMatchObject({ label: 'Set down' });
      g.interact();
      expect(r.state).toBe('safe');
    }
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.running).toBeNull();
    expect(rescues.progress.best.canopyLine?.medal).toBe('gold');
  });
});

describe('Bus on the Brink (Mr. Hangreen)', () => {
  const s = sites.bus;

  it('is on a bend of Panoramic Highway with a drop of 8 m or more beside it', () => {
    const below = ground({ x: s.edge.x + s.out.x * 10, z: s.edge.z + s.out.z * 10 });
    expect(s.edge.y - below).toBeGreaterThan(8);
    expect(dist(s.landing, s.edge)).toBeGreaterThanOrEqual(40);
  });

  it('left alone, slides out and its tip meter fills: a tow truck’s winch catches it, and no medal', () => {
    const { g, rescues } = onScene('hangreen', 'bus');
    const scene = rescues.running!.scene as BusScene;
    const start = scene.out;
    // Sliding from the moment you're there.
    expect(start).toBeCloseTo(busRules.start, 1);
    run(g, rescues, 10);
    expect(scene.out).toBeGreaterThan(start);
    expect(scene.tip).toBeGreaterThan(0);
    run(g, rescues, busRules.rescueTime, () => rescues.running === null);
    expect(rescues.running).toBeNull();
    expect(scene.saved()).toBe(0);
    expect(rescues.progress.best.bus).toBeUndefined();
  });

  it('takes Mr. Hangreen to grab; walking back drags it up at no more than 0.5 m/s, and with its wheels on the road the kids climb out', () => {
    const { g, rescues } = onScene('hangreen', 'bus');
    const scene = rescues.running!.scene as BusScene;
    const back = scene.bumper();
    // Just behind the back bumper, facing it.
    const at = { x: back.x - s.out.x * 1.2, z: back.z - s.out.z * 1.2 };
    g.placeWalker({ ...at, yaw: face(at, back) });
    run(g, rescues, 0.2);
    expect(g.eAction()).toMatchObject({ label: 'Grab the bumper' });
    g.interact();
    expect(scene.held).toBe(true);
    // Walk back from the edge a step at a time; it comes, never faster than 0.5 m/s.
    let last = scene.out;
    for (let t = 0; t < 40 && rescues.running; t += 0.25) {
      const w = g.walker;
      Object.assign(w, { x: w.x - s.out.x * 0.25, z: w.z - s.out.z * 0.25 });
      run(g, rescues, 0.25);
      // A quarter second is 15 or 16 frames.
      expect(last - scene.out).toBeLessThanOrEqual(busRules.drag * (0.25 + dt) + 1e-6);
      last = scene.out;
    }
    expect(scene.saved()).toBe(busRules.kids);
    run(g, rescues, 1, () => rescues.running === null);
    expect(rescues.progress.best.bus?.medal).toBe('gold');
  });

  it('can’t be grabbed by anyone but Mr. Hangreen', () => {
    const { g, rescues } = game('webshot', sites.bus.landing);
    // Webshot can't start it at all.
    expect(rescues.start('bus', g)).toBe(false);
  });
});

describe('Crane Collapse (Webshot)', () => {
  const s = sites.crane;

  it('stands its crane on an open lot by Magnolia Avenue in downtown Larkspur, the beams dropping onto the sidewalk', () => {
    expect(dist(s.mast, { x: 1109, z: -3172 })).toBeLessThan(250);
    expect(world.solid(s.mast.x, s.mast.z, 6, s.mast.y, s.mast.y + 20)).toBeNull();
    expect(s.drops).toHaveLength(craneRules.beams);
    for (const d of s.drops) expect(Math.abs(d.y - s.mast.y)).toBeLessThan(6);
  });

  it('drops the beams one at a time, 3–5 s apart, each 2.5 s coming down; one left alone crashes and costs a medal', () => {
    const { g, rescues } = onScene('webshot', 'crane');
    const scene = rescues.running!.scene as CraneScene;
    run(g, rescues, craneRules.first + 0.1);
    expect(scene.beams.filter((b) => b.state === 'falling')).toHaveLength(1);
    run(g, rescues, craneRules.fall);
    expect(scene.beams[0].state).toBe('crashed');
    expect(scene.slips).toBe(1);
    const gap = craneRules.gaps[0];
    expect(gap).toBeGreaterThanOrEqual(3);
    expect(gap).toBeLessThanOrEqual(5);
  });

  it('sticks a falling beam where a web catches it', () => {
    const { g, rescues } = onScene('webshot', 'crane');
    const scene = rescues.running!.scene as CraneScene;
    run(g, rescues, craneRules.first + 1);
    const b = scene.beams[0];
    expect(b.state).toBe('falling');
    expect(hitNear(rescues, b, 'web')).toBeGreaterThan(0);
    expect(b.state).toBe('stuck');
    const y = b.y;
    run(g, rescues, 3);
    expect(b.y).toBeCloseTo(y, 5);
  });

  it('is gold catching all eight, bronze missing two', () => {
    for (const miss of [0, 2]) {
      const { g, rescues } = onScene('webshot', 'crane');
      const scene = rescues.running!.scene as CraneScene;
      let missed = 0;
      for (let t = 0; t < 60 && rescues.running; t += dt) {
        run(g, rescues, dt);
        for (const b of scene.beams)
          if (b.state === 'falling' && b.t > 1) {
            if (missed < miss && scene.beams.indexOf(b) < miss) continue;
            hitNear(rescues, b, 'web');
          }
        missed = scene.beams.filter((b) => b.state === 'crashed').length;
      }
      expect(rescues.running).toBeNull();
      expect(scene.saved()).toBe(craneRules.beams - miss);
      expect(rescues.progress.best.crane?.medal).toBe(miss ? 'bronze' : 'gold');
    }
  });
});

describe('Fire at Redwood High (Wolfclaw)', () => {
  const s = sites.gym;

  it('is Redwood High’s gym, four fire doors along its long side, the field outside', () => {
    expect(dist(s.center, { x: 2160, z: -3465 })).toBeLessThan(60);
    expect(s.doors).toHaveLength(4);
    for (const d of s.doors) expect(dist(d, s.field)).toBeGreaterThan(15);
    expect(dist(s.landing, s.doors[0])).toBeGreaterThanOrEqual(40);
  });

  it('opens a door to two claw slashes, and its student runs out to the field', () => {
    const { g, rescues } = onScene('wolfclaw', 'gym');
    const scene = rescues.running!.scene as GymScene;
    const d = s.doors[3];
    expect(hitNear(rescues, { ...d, y: d.y + 1 }, 'claws')).toBe(1);
    expect(scene.doors[3].slashes).toBe(1);
    run(g, rescues, gymRules.again + 0.05);
    hitNear(rescues, { ...d, y: d.y + 1 }, 'claws');
    expect(scene.doors[3].state).toBe('open');
    run(g, rescues, 20, () => scene.saved() === 1);
    expect(scene.saved()).toBe(1);
  });

  it('burns along the gym past a door every 25 s; a student still in when it gets there is the firefighters’', () => {
    const { g, rescues } = onScene('wolfclaw', 'gym');
    const scene = rescues.running!.scene as GymScene;
    run(g, rescues, gymRules.every + 0.5);
    expect(scene.doors[0].state).toBe('lost');
    expect(scene.doors[1].state).toBe('shut');
  });

  it('is gold freeing all four in good time', () => {
    const { g, rescues } = onScene('wolfclaw', 'gym');
    for (const d of s.doors) {
      hitNear(rescues, { ...d, y: d.y + 1 }, 'claws');
      run(g, rescues, gymRules.again + 0.05);
      hitNear(rescues, { ...d, y: d.y + 1 }, 'claws');
    }
    run(g, rescues, 40, () => rescues.running === null);
    expect(rescues.progress.best.gym?.medal).toBe('gold');
  });
});

describe('Lost in the Fog (Eyeblast)', () => {
  const s = sites.fog;

  it('puts three hikers on the ridge 100–130 m above Pantoll’s trailhead, in thick fog', () => {
    for (const h of s.hikers) {
      expect(dist(h, s.trailhead)).toBeGreaterThan(100);
      expect(dist(h, s.trailhead)).toBeLessThan(130);
    }
    const { rescues } = onScene('eyeblast', 'fog');
    expect(rescues.fog()).toBe(1);
    expect(rescues.night()).toBe(false);
  });

  it('stops a hiker at the edge of a drop rather than walk off it', () => {
    // A cliff 2 m ahead: flat, then 10 m down.
    const cliff = (x: number) => (x < 2 ? 100 : 90);
    expect(stopsAtEdge((x) => cliff(x), 0, 0, 1, 0)).toBe(true);
    expect(stopsAtEdge(() => 100, 0, 0, 1, 0)).toBe(false);
    // A steady slope down is walkable.
    expect(stopsAtEdge((x) => 100 - x * 0.3, 0, 0, 1, 0)).toBe(false);
  });

  it('walks the hikers toward the beam’s bright spot within 20 m, and ignores it farther off', () => {
    const { g, rescues } = onScene('eyeblast', 'fog');
    const scene = rescues.running!.scene as FogScene;
    const h = scene.hikers[0];
    const start = { x: h.x, z: h.z };
    const toward = { x: s.trailhead.x - h.x, z: s.trailhead.z - h.z };
    const n = Math.hypot(toward.x, toward.z);
    const far = { x: h.x + (toward.x / n) * (fogRules.follow + 15), z: h.z + (toward.z / n) * (fogRules.follow + 15) };
    scene.spot = { x: far.x, y: ground(far), z: far.z };
    scene.step(2, g, () => {});
    expect(dist(h, start)).toBeLessThan(0.01);
    const near = { x: h.x + (toward.x / n) * 12, z: h.z + (toward.z / n) * 12 };
    for (let t = 0; t < 2; t += dt) {
      scene.spot = { x: near.x, y: ground(near), z: near.z };
      scene.step(dt, g, () => {});
    }
    expect(dist(h, start)).toBeGreaterThan(fogRules.walk * 2 * 0.8);
  });

  it('knocks over a hiker the beam touches, costing a medal', () => {
    const { rescues } = onScene('eyeblast', 'fog');
    const scene = rescues.running!.scene as FogScene;
    const h = scene.hikers[1];
    hitNear(rescues, { x: h.x, y: ground(h) + 1, z: h.z }, 'beam');
    expect(h.knocked).toBeGreaterThan(0);
    expect(scene.slips).toBe(1);
  });

  it('is won guiding them down to the trailhead with the beam', () => {
    const { g, rescues } = onScene('eyeblast', 'fog');
    const scene = rescues.running!.scene as FogScene;
    for (let t = 0; t < 170 && rescues.running; t += dt) {
      // The spot 8 m ahead of the hiker furthest from the trailhead, toward it.
      const left = scene.hikers.filter((q) => !q.safe);
      if (!left.length) break;
      const back = left.reduce((a, b) => (dist(b, s.trailhead) > dist(a, s.trailhead) ? b : a));
      const d = dist(back, s.trailhead);
      const k = Math.min(1, 8 / d);
      const p = { x: back.x + (s.trailhead.x - back.x) * k, z: back.z + (s.trailhead.z - back.z) * k };
      scene.spot = { x: p.x, y: ground(p), z: p.z };
      g.step(dt, new Set());
      rescues.step(dt, g);
    }
    run(g, rescues, 2, () => rescues.running === null);
    expect(scene.saved()).toBe(3);
    expect(rescues.progress.best.fog?.medal).toBeTruthy();
  });
});

describe('Snagged above Stinson (the Billionaire)', () => {
  const s = sites.stinson;

  it('hangs three paragliders in tall trees above the town, 20 m or more apart and 15 m or more up', () => {
    expect(s.gliders).toHaveLength(3);
    for (const p of s.gliders) {
      expect(p.y - ground(p)).toBeGreaterThan(15);
      for (const q of s.gliders) if (q !== p) expect(dist(p, q)).toBeGreaterThanOrEqual(19);
    }
    expect(s.beach.y).toBeGreaterThan(world.waterLevel);
    expect(s.beach.y).toBeLessThan(30);
  });

  it('cuts a glider free with a wingblade at their lines (nothing else will do); they float down and land safe', () => {
    const { g, rescues } = onScene('billionaire', 'stinson');
    const scene = rescues.running!.scene as StinsonScene;
    const p = scene.gliders[0];
    hitNear(rescues, s.gliders[0].snag, 'blaster');
    expect(p.state).toBe('snagged');
    hitNear(rescues, s.gliders[0].snag, 'wingblade');
    expect(p.state).toBe('floating');
    const top = p.y;
    run(g, rescues, 2);
    expect(p.y).toBeLessThan(top - stinsonRules.sink);
    run(g, rescues, 90, () => p.state === 'landed');
    expect(p.state).toBe('landed');
    expect(scene.saved()).toBe(1);
  });

  it('cuts a glider free with a real wingblade throw from beside them', () => {
    const { g, rescues } = onScene('billionaire', 'stinson');
    const scene = rescues.running!.scene as StinsonScene;
    const snag = s.gliders[1].snag;
    g.powers.select('wingblade');
    // From 8 m out toward the sea, on a level with the snag.
    const from = { x: snag.x - 6, z: snag.z + 5 };
    let cut = false;
    for (let i = 0; i < 30 && !cut; i++) {
      g.placeWalker({ ...from, y: snag.y - 1.3, yaw: face(from, snag) }, { airborne: true });
      const origin = new V3(from.x, snag.y + 0.2, from.z);
      g.aimRay = { origin, dir: new V3(snag.x - origin.x, 0, snag.z - origin.z).normalize() };
      run(g, rescues, dt * 2, () => false, ['Mouse0']);
      run(g, rescues, 0.3);
      cut = scene.gliders[1].state !== 'snagged';
    }
    expect(cut).toBe(true);
  });

  it('is gold cutting all three free in good time', () => {
    const { g, rescues } = onScene('billionaire', 'stinson');
    for (const p of s.gliders) hitNear(rescues, p.snag, 'wingblade');
    run(g, rescues, 100, () => rescues.running === null);
    expect(rescues.progress.best.stinson?.medal).toBe('gold');
  });
});
