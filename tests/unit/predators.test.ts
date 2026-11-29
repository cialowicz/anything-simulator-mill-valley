import { describe, expect, it } from 'vitest';
import { Dinosaurs, dinoRules, type Dino } from '../../src/gameplay/dinosaurs';
import { predatorRules } from '../../src/gameplay/predators';
import { fenceSegments, type MesozoicPark, type Paddock } from '../../src/world/mesozoic';
import { flatWorld } from '../../src/physics/world';
import type { Town, TownPlayer } from '../../src/gameplay/town';
import { V3 } from '../../src/physics/math';
import { pointInRing } from '../../src/world/map';
import { dinoModel, dinoPose } from '../../src/gameplay/dino-motion';
import { otherPlayer, testGame, dt, hold } from './helpers';

const paddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10880, z: 5360, radius: 115 },
  { name: 'Triceratops Flats', x: 9660, z: 5340, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10820, z: 4940, radius: 85 },
  { name: 'Rex Paddock', x: 10080, z: 5160, radius: 100 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
];
const park: MesozoicPark = { gate: { x: 9961, z: 4401, yaw: 0 }, helipads: [], watchtowers: [], huts: [], paddocks, fences: paddocks.map(fenceSegments) };
const ring = (i: number) => park.fences[i].map((s) => s.a);
const plain = flatWorld({ height: () => 0 });
const make = (world = plain) => new Dinosaurs(park, world, { seed: 45 });
const of = (dinos: Dinosaurs, species: string) => dinos.dinos.filter((d) => d.species === species);

/** Someone on foot, with everything the town does to them written down. */
function visitor(x: number, z: number) {
  const { player, log } = otherPlayer('sam', x, z);
  player.bitten = (by, n) => log.push(`bitten ${by} ${n}`);
  return { p: player, log };
}
function run(dinos: Dinosaurs, players: TownPlayer[], seconds: number, each?: () => void) {
  const town: Town = { time: 0, world: plain, players, vehicles: [] };
  for (let s = 0; s < seconds; s += 1 / 30) {
    town.time += 1 / 30;
    dinos.step(1 / 30, town);
    each?.();
  }
}
const place = (d: Dino, x: number, z: number, yaw = 0) => Object.assign(d, { x, z, yaw, speed: 0, state: 'graze', timer: 30, target: null, calm: 0 });
/** Every dinosaur but `keep` put far out of the way and to sleep. */
function only(dinos: Dinosaurs, keep: Dino[]) {
  for (const d of dinos.dinos) if (!keep.includes(d)) Object.assign(d, { state: 'asleep', timer: 1e9 });
}

describe('the predators', () => {
  it('are a T. rex, two packs of raptors, pteranodons, compys and a mosasaur', () => {
    const dinos = make();
    expect(of(dinos, 'rex')).toHaveLength(1);
    const raptors = of(dinos, 'raptor');
    expect(raptors).toHaveLength(6);
    expect(new Set(raptors.map((r) => r.pack)).size).toBe(2);
    expect(of(dinos, 'ptero')).toHaveLength(3);
    expect(of(dinos, 'compy').length).toBeGreaterThanOrEqual(8);
    expect(of(dinos, 'mosa')).toHaveLength(1);
    expect(pointInRing(ring(3), of(dinos, 'rex')[0].x, of(dinos, 'rex')[0].z)).toBe(true);
    for (const r of raptors) expect(pointInRing(ring(4), r.x, r.z)).toBe(true);
  });

  it('has the T. rex notice a moving player far off, but not a still or hidden one', () => {
    for (const [moving, hidden, hunted] of [
      [true, false, true],
      [false, false, false],
      [true, true, false],
    ]) {
      const dinos = make();
      const rex = of(dinos, 'rex')[0];
      only(dinos, [rex]);
      place(rex, paddocks[3].x, paddocks[3].z);
      const { p } = visitor(paddocks[3].x, paddocks[3].z - 30);
      p.speed = moving ? 3 : 0;
      p.hidden = hidden;
      run(dinos, [p], 0.5);
      expect(rex.state === 'hunt', `moving ${moving}, hidden ${hidden}`).toBe(hunted);
    }
  });

  it('picks someone up in its jaws and bites, and can’t pick up anyone too heavy', () => {
    for (const heavy of [false, true]) {
      const dinos = make();
      const rex = of(dinos, 'rex')[0];
      only(dinos, [rex]);
      place(rex, paddocks[3].x, paddocks[3].z);
      const { p, log } = visitor(paddocks[3].x, paddocks[3].z - 16);
      p.speed = 3;
      p.heavy = heavy;
      run(dinos, [p], 8);
      const grabbed = log.some((l) => l.startsWith('grab dino'));
      expect(grabbed).toBe(!heavy);
      expect(log).toContain(`bitten rex ${predatorRules.rex.bite}`);
      if (!heavy) expect(log).toContain('drop');
    }
  });

  it('rams a car rather than biting it', () => {
    const dinos = make();
    const rex = of(dinos, 'rex')[0];
    only(dinos, [rex]);
    place(rex, paddocks[3].x, paddocks[3].z);
    const { p, log } = visitor(paddocks[3].x, paddocks[3].z - 30);
    p.foot = null;
    p.speed = 6;
    p.vehicle = { driver: p, position: new V3(p.x, 1, p.z), velocity: new V3(), circles: [], forward: new V3(0, 0, 1), right: new V3(1, 0, 0), speed: 6, sleeping: false, width: 2, body: null };
    run(dinos, [p], 6);
    expect(log.some((l) => l.startsWith('damage'))).toBe(true);
    expect(log.some((l) => l.startsWith('grab'))).toBe(false);
  });

  it('stops at its fence and roars at someone outside it', () => {
    const dinos = make();
    const rex = of(dinos, 'rex')[0];
    only(dinos, [rex]);
    place(rex, paddocks[3].x, paddocks[3].z - 75);
    // Walking about outside its fence.
    const { p, log } = visitor(paddocks[3].x, paddocks[3].z - 112);
    p.speed = 3;
    run(dinos, [p], 15);
    expect(pointInRing(ring(3), rex.x, rex.z)).toBe(true);
    expect(log.some((l) => l.startsWith('grab') || l.startsWith('bitten'))).toBe(false);
    expect(dinos.calls.some((c) => c.what === 'roar')).toBe(true);
  });

  it('sends one raptor in from the front while the others come round the sides, then strikes', () => {
    const dinos = make();
    const pack = of(dinos, 'raptor').filter((r) => r.pack === 0);
    only(dinos, pack);
    pack.forEach((r, i) => place(r, paddocks[4].x - 6 + i * 6, paddocks[4].z - 30));
    const { p, log } = visitor(paddocks[4].x, paddocks[4].z);
    // Facing north, toward them.
    p.yaw = 0;
    let spread = false;
    run(dinos, [p], 15, () => {
      const sides = pack.filter((r) => Math.abs(r.x - p.x) > 4 && r.z > p.z - 6);
      if (sides.length >= 1 && pack[0].z < p.z) spread = true;
    });
    expect(spread).toBe(true);
    expect(log).toContain(`bitten raptor ${predatorRules.raptor.bite}`);
  });

  /** A pack at `prey`'s front, and every strike they make with its time and who was lunging. */
  function pack(seconds: number, each: (t: number, p: TownPlayer, log: string[]) => void = () => {}) {
    const dinos = make();
    const pack = of(dinos, 'raptor').filter((r) => r.pack === 0);
    only(dinos, pack);
    pack.forEach((r, i) => place(r, paddocks[4].x - 6 + i * 6, paddocks[4].z - 20));
    const { p, log } = visitor(paddocks[4].x, paddocks[4].z);
    p.yaw = 0;
    const strikes: number[] = [];
    let t = 0,
      seen = 0,
      lunging = 0;
    run(dinos, [p], seconds, () => {
      t += 1 / 30;
      lunging = Math.max(lunging, pack.filter((r) => r.state === 'lunge').length);
      const bites = log.filter((l) => l.startsWith('bitten')).length;
      if (bites > seen) {
        seen = bites;
        strikes.push(t);
      }
      each(t, p, log);
    });
    return { strikes, lunging, log };
  }

  it('warns before it strikes, and strikes one at a time with a long breath between', () => {
    const r = predatorRules.raptor;
    const { strikes, lunging } = pack(40);
    expect(strikes.length).toBeGreaterThanOrEqual(2);
    expect(strikes[0]).toBeGreaterThanOrEqual(r.warn);
    expect(lunging).toBe(1);
    for (let i = 1; i < strikes.length; i++) expect(strikes[i] - strikes[i - 1]).toBeGreaterThanOrEqual(r.rest);
  });

  it('never goes for someone down, or just up again', () => {
    // Down from 1 s to 30 s, then up.
    const { strikes } = pack(40, (t, p) => (p.helpless = t > 1 && t < 30));
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes.every((s) => s <= 1 || s >= 30 + predatorRules.mercy)).toBe(true);
  });

  it('has compys nip someone standing still, and run from someone running at them', () => {
    const dinos = make();
    const compy = of(dinos, 'compy')[0];
    only(dinos, [compy]);
    const { p, log } = visitor(compy.x + 8, compy.z);
    run(dinos, [p], 15);
    expect(log).toContain(`bitten compy ${predatorRules.compy.nip}`);
    Object.assign(compy, { state: 'graze', calm: 0 });
    p.x = compy.x + 5;
    p.z = compy.z;
    p.speed = 5;
    const before = Math.hypot(compy.x - p.x, compy.z - p.z);
    run(dinos, [p], 2);
    expect(Math.hypot(compy.x - p.x, compy.z - p.z)).toBeGreaterThan(before + 3);
  });

  it('has the mosasaur take a swimmer in the bay, and stay in deep water', () => {
    // Deep water everywhere but the island.
    const bay = flatWorld({ height: (x, z) => (Math.hypot(x - 10200, z - 4920) < 900 ? 2 : -20), waterLevel: 0 });
    const dinos = make(bay);
    const mosa = of(dinos, 'mosa')[0];
    only(dinos, [mosa]);
    const { p, log } = visitor(mosa.x + 30, mosa.z);
    p.swimming = true;
    const town: Town = { time: 0, world: bay, players: [p], vehicles: [] };
    for (let s = 0; s < 30; s += 1 / 30) {
      dinos.step(1 / 30, town);
      expect(bay.ground(mosa.x, mosa.z, 0).y).toBeLessThan(-3);
    }
    expect(log).toContain(`bitten mosa ${predatorRules.mosa.bite}`);
  });

  it('brings a sleeping predator down, and a tranquilized pteranodon out of the sky', () => {
    const dinos = make();
    const ptero = of(dinos, 'ptero')[0];
    Object.assign(ptero, { state: 'fly', y: 40 });
    for (let i = 0; i < 20 && ptero.state !== 'asleep'; i++) dinos.hit(ptero, 20, { x: 0, z: 0 });
    expect(ptero.state).toBe('asleep');
    const { p } = visitor(ptero.home!.x, ptero.home!.z);
    run(dinos, [p], 8);
    expect(ptero.y).toBeLessThan(1);
    expect(dinoRules.species.rex.stamina).toBeGreaterThan(dinoRules.species.raptor.stamina * 4);
  });

  it('poses each predator', () => {
    for (const species of ['rex', 'raptor', 'compy', 'ptero', 'mosa'] as const) {
      const model = dinoModel(species);
      for (const state of ['graze', 'walk', 'hunt', 'lunge', 'hold', 'fly', 'circle', 'dive', 'flee', 'asleep', 'roar']) {
        const pose = dinoPose(model, { state, speed: state === 'hunt' ? 8 : 0, distance: 3, time: 2, since: 1 });
        for (const turn of Object.values(pose.joints)) expect(turn.every(Number.isFinite), `${species} ${state}`).toBe(true);
      }
    }
  });
});

describe('the pteranodons', () => {
  const r = predatorRules.ptero;
  /** One or all of the pteranodons, ready, and someone out in the open below. */
  function below(count = 1) {
    const dinos = make();
    const all = of(dinos, 'ptero').slice(0, count);
    only(dinos, all);
    const home = all[0].home!;
    for (const d of all) Object.assign(d, { state: 'fly', calm: 0, x: home.x, z: home.z, y: 40 });
    const { p, log } = visitor(home.x + 40, home.z);
    let time = 0;
    /** Runs on, carrying the player wherever whoever holds them goes. */
    const go = (seconds: number, each?: (time: number) => void) =>
      run(dinos, [p], seconds, () => {
        time += 1 / 30;
        const holder = all.find((d) => d.holding);
        if (holder) Object.assign(p, { x: holder.x, z: holder.z, y: holder.y - 2 });
        else p.y = 0;
        each?.(time);
      });
    /** Runs on until `d` is in `state`. */
    const until = (d: Dino, state: string) => {
      for (let i = 0; i < 600 && d.state !== state; i++) go(0.5);
      expect(d.state).toBe(state);
    };
    const hunting = () => all.filter((d) => d.prey === p.id && ['circle', 'dive', 'carry'].includes(d.state));
    return { dinos, all, ptero: all[0], p, log, go, until, hunting };
  }

  it('circle you, shrieking, before they dive, carry you off and drop you', () => {
    const { dinos, ptero, p, log, go } = below();
    let circled = 0,
      closest = Infinity,
      dived = false,
      shrieks = 0;
    go(150, () => {
      shrieks += dinos.calls.splice(0).filter((c) => c.what === 'shriek').length;
      if (dived) return;
      if (ptero.state === 'circle' && ptero.struck) {
        circled += 1 / 30;
        closest = Math.min(closest, Math.hypot(ptero.x - p.x, ptero.z - p.z));
        expect(Math.hypot(ptero.x - p.x, ptero.z - p.z)).toBeLessThan(r.around * 1.8);
        expect(ptero.y).toBeGreaterThan(p.y + 6);
      }
      if (ptero.state === 'dive') dived = true;
    });
    expect(circled).toBeGreaterThan(5);
    expect(closest).toBeGreaterThan(8);
    expect(shrieks).toBeGreaterThanOrEqual(2);
    expect(log).toContain(`grab dino ${ptero.id}`);
    expect(log).toContain('drop');
  });

  it('leave you alone at first, and long after each go', () => {
    const { go, hunting } = below(3);
    const starts: number[] = [];
    let was = false;
    go(700, (t) => {
      const now = hunting().length > 0;
      expect(hunting().length).toBeLessThanOrEqual(1);
      if (now && !was) starts.push(t);
      was = now;
    });
    expect(starts.length).toBeGreaterThanOrEqual(2);
    expect(starts[0]).toBeGreaterThanOrEqual(r.first[0]);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(r.rest[0]);
  });

  it('are scared off by a hit, circling or carrying, and drop you', () => {
    for (const state of ['circle', 'carry']) {
      const { dinos, ptero, log, go, until, hunting } = below(3);
      // The first of them to come, whichever it is.
      for (let i = 0; i < 600 && !hunting().length; i++) go(0.5);
      const d = hunting()[0] ?? ptero;
      until(d, state);
      dinos.hit(d, 10, { x: 1, z: 0 });
      go(0.5);
      expect(d.state, state).toBe('flee');
      expect(d.holding).toBeNull();
      if (state === 'carry') expect(log).toContain('drop');
      let again = 0;
      go(r.scared - 5, () => (again += hunting().length));
      expect(again, state).toBe(0);
    }
  });

  it('give up if you hide, and never come for anyone in shelter', () => {
    const { ptero, p, log, go, until } = below();
    until(ptero, 'circle');
    p.hidden = true;
    go(1);
    expect(ptero.state).toBe('fly');
    let came = 0;
    go(400, () => (came += ptero.state === 'fly' || ptero.state === 'graze' ? 0 : 1));
    expect(came).toBe(0);
    expect(log.filter((l) => l.startsWith('grab'))).toEqual([]);
  });

  it('are easy to hit in the air, wings and all', () => {
    const { dinos, ptero } = below();
    const targets = dinos.targets(ptero.x, ptero.z, 30).filter((t) => t.ref?.on === 'dino' && t.ref.id === ptero.id);
    expect(Math.max(...targets.map((t) => t.radius))).toBeGreaterThanOrEqual(2);
  });
});

describe('being attacked', () => {
  const game = (hero?: 'hangreen' | 'claw') => {
    const sim = testGame();
    if (hero) sim.hero = hero as never;
    sim.resume();
    sim.step(dt, new Set());
    return sim;
  };

  it('is the end of you from a T. rex, in halves with gore on, and only a knockout with it off', () => {
    for (const gore of [true, false]) {
      const sim = game();
      sim.gore = gore;
      sim.town().players[0].bitten!('rex', predatorRules.rex.bite);
      expect(sim.knockedOut).toBeGreaterThan(0);
      expect(sim.bites).toEqual(gore ? [expect.objectContaining({ by: 'rex', halved: true })] : []);
      hold(sim, [], 4);
      expect(sim.knockedOut).toBe(0);
    }
  });

  it('draws blood from a raptor without halving', () => {
    const sim = game();
    sim.gore = true;
    sim.town().players[0].bitten!('raptor', predatorRules.raptor.bite);
    expect(sim.health).toBeLessThan(100);
    expect(sim.bites).toEqual([expect.objectContaining({ by: 'raptor', halved: false })]);
  });

  it('wakes you in the last hut you hid in, or at the landing', () => {
    for (const hid of [true, false]) {
      const sim = game();
      sim.layout.places.push({ name: 'Mesozoic Mountain Landing', place: { x: 200, z: 200, yaw: 0 } });
      sim.sheltersAt = { huts: [{ x: 20, z: 20, yaw: 0 }], watchtowers: [] };
      if (hid) {
        Object.assign(sim.walker, { x: 20, z: 17.6 });
        expect(sim.shelterNear()).toEqual({ kind: 'hut', i: 0 });
        sim.interact();
        expect(sim.shelter).not.toBeNull();
        // Nothing gets you in there.
        sim.town().players[0].bitten!('rex', 100);
        expect(sim.health).toBe(100);
        sim.interact();
        expect(sim.shelter).toBeNull();
      }
      sim.walker.x = 10;
      sim.town().players[0].bitten!('rex', 100);
      hold(sim, [], 4);
      const at = hid ? { x: 20, z: 17.6 } : { x: 200, z: 200 };
      expect(Math.hypot(sim.walker.x - at.x, sim.walker.z - at.z), String(hid)).toBeLessThan(1);
    }
  });

  it('takes more from a T. rex than a superhero would from anything in town, and can’t pick up Mr. Hangreen', () => {
    const tough = game('hangreen');
    tough.hurt(40, true);
    const fromTown = 100 - tough.health;
    const bitten = game('hangreen');
    bitten.town().players[0].bitten!('rex', 40);
    expect(100 - bitten.health).toBeGreaterThan(fromTown * 1.5);
    expect(bitten.grab({ on: 'dino', id: 1 })).toBe(false);
    expect(bitten.town().players[0].heavy).toBe(true);
  });
});
