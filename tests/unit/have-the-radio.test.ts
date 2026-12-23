// You Have the Radio (specs/63-fire-season.md#you-have-the-radio): the roads, the smoke, the word, the crew, and the night.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActivityHost } from '../../src/gameplay/activities';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { HaveTheRadio, pickRadioLine, radioLines, type Head } from '../../src/gameplay/have-the-radio';
import { Simulation } from '../../src/gameplay/simulation';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const all = radioLines(world, ground);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** The ground boss, with a tanker whose retardant lands right along the smoke. */
class Night {
  readonly said: string[] = [];
  readonly poses: ({ x: number; y: number; z: number } | null)[] = [];
  aim: Point | null = null;
  poured = 0;
  host: ActivityHost;
  run: HaveTheRadio;
  constructor(readonly line = all[0]) {
    this.run = new HaveTheRadio(line, ground, new Fires(), 3, (t) => void this.said.push(t));
    const { x, z, yaw } = this.run.start;
    let last = 0;
    this.host = {
      mode: 'foot',
      time: 0,
      helpless: false,
      car: null,
      plane: null,
      active: { x, z, yaw, speed: 0 },
      toolOn: false,
      message: () => {},
      placeVehicle: () => false,
      throwAim: () => this.aim && { ...this.aim, y: 0 },
      flyTanker: (pose: { x: number; y: number; z: number; vx: number; vz: number } | null, pouring: boolean) => {
        this.poses.push(pose);
        if (!pose || !pouring || !this.run.drop) return;
        // As the simulation's falls: so far ahead of her, and a burst every 0.1 s.
        if (last++ % 2) return;
        const fall = (pose.y - ground.height(this.run.drop.x, this.run.drop.z)) / 25 + 1;
        const lead = (1 - Math.exp(-0.6 * fall)) / 0.6;
        this.poured++;
        this.run.retardant(pose.x + pose.vx * lead, pose.z + pose.vz * lead, 12);
      },
    } as unknown as ActivityHost;
  }
  step(seconds: number, dt = 0.05) {
    for (let t = 0; t < seconds - 1e-9 && !this.run.ended; t += dt) this.run.step(dt, null, { x: 2, z: 0 }, this.host);
  }
  /** Just ahead of a head's flames, or `by` m farther up the hill. */
  ahead(h: Head, by = 8) {
    const out = this.run.front(h) - by;
    return { x: h.piece.x + h.piece.out.x * out, z: h.piece.z + h.piece.out.z * out };
  }
  throw(at: Point) {
    this.aim = at;
    this.host.toolOn = true;
    this.step(0.1);
    this.host.toolOn = false;
    this.step(0.1);
  }
  /** Gives the word once everybody's out, and waits for it to land. */
  word() {
    for (let t = 0; t < 400 && this.run.drop && !this.run.drop.dropped; t++) {
      if (this.run.allClear && !this.run.drop.cleared) this.run.go(this.host);
      this.step(0.25);
    }
    for (let t = 0; t < 100 && this.run.drop; t++) this.step(0.25);
  }
  get next() {
    return this.run.heads.filter((h) => h.state === 'burning').sort((a, b) => a.arrive - b.arrive)[0];
  }
}

it('the roads: at least 4, off from homes, but with some down the hill', () => {
  expect(all.length).toBeGreaterThanOrEqual(4);
  for (const { pieces } of all) {
    expect(pieces.every((p) => !nearHome(world, p.x, p.z, 149))).toBe(true);
    expect(nearHome(world, pieces[16].x, pieces[16].z, 900)).toBe(true);
  }
  const one = pickRadioLine(world, ground, 0.2)!;
  expect(pickRadioLine(world, ground, 0.2, [one.pieces[0]])).not.toBe(one);
});

describe('a drop', () => {
  it('just ahead of the flames, with the word once the crew’s clear, holds that head', () => {
    const n = new Night();
    n.step(20);
    const h = n.next;
    const at = n.ahead(h);
    expect(n.run.aimAt(at)).toBe('line');
    n.throw(at);
    expect(n.run.drop).not.toBeNull();
    expect(n.said.at(-1)).toMatch(/18 seconds/);
    expect(n.run.objective().text).toMatch(/^0 \/ 4 held · tanker in 0:1\d · (\d still under it|everybody’s clear)/);
    expect(n.run.scene().panels).toHaveLength(7);
    n.word();
    expect(n.poured).toBeGreaterThan(8);
    expect(h.state).toBe('held');
    expect(n.run.painted).toBe(false);
    expect(n.run.drop).toBeNull();
    // Gone home between drops.
    expect(n.poses.at(-1)).toBeNull();
    expect(n.run.objective().text).toMatch(/^You Have the Radio · 1 \/ 4 held · fire’s here in \d:\d\d$/);
  });

  it('on burned ground, or far up the hill from the flames, it’s wasted', () => {
    for (const by of [-25, 60]) {
      const n = new Night();
      n.step(5);
      const h = n.run.heads[0];
      const at = n.ahead(h, by);
      expect(n.run.aimAt(at)).toBe('off');
      n.throw(at);
      n.word();
      expect(n.run.heads.every((q) => q.state === 'burning')).toBe(true);
      expect(n.said.some((t) => /didn't catch it/.test(t))).toBe(true);
    }
  });

  it('with no word she goes round and comes again; waved off, she doesn’t drop', () => {
    const n = new Night();
    n.step(5);
    n.throw(n.ahead(n.run.heads[0]));
    n.step(18);
    expect(n.said.some((t) => /Going around/.test(t))).toBe(true);
    expect(n.run.drop!.passes).toBe(2);
    expect(n.run.drop!.left).toBeGreaterThan(15);
    n.run.go(n.host);
    expect(n.run.word()).toBe('Wave her off');
    n.run.go(n.host);
    n.step(21);
    expect(n.poured).toBe(0);
    expect(n.run.drop!.passes).toBe(3);
  });

  it('said before they’re out, somebody’s painted: one star, however many', () => {
    const n = new Night();
    n.step(36);
    n.throw(n.ahead(n.run.heads[0], 12));
    // Nobody's leaving this one.
    const inside = n.run.crew.filter((c) => dist(c, n.run.heads[0].piece) < 40);
    expect(inside.length).toBeGreaterThan(0);
    expect(n.run.allClear).toBe(false);
    expect(n.run.word()).toMatch(/not out yet/);
    n.run.go(n.host);
    for (let t = 0; t < 400 && n.run.drop; t++) {
      for (const c of inside) Object.assign(c, { x: n.run.drop.x, z: n.run.drop.z });
      n.step(0.05);
    }
    expect(n.run.painted).toBe(true);
    expect(n.said.filter((t) => /all red/.test(t))).toHaveLength(1);
  });

  it('however soon it’s called, there’s somebody to get out from under it, and time to; one goes back for a saw, once', () => {
    for (const line of all)
      for (const wait of [3, 25]) {
        const n = new Night(line);
        n.step(wait);
        const took: number[] = [];
        for (let k = 0; k < 4 && n.next; k++) {
          // The crew of a head right by the road has gone already.
          const near = n.run.front(n.next) < 40;
          n.throw(n.ahead(n.next, 10));
          const { passes } = n.run.drop!;
          if (!near) expect(n.run.allClear, `${line.name}, drop ${k + 1}`).toBe(false);
          let t = 0;
          for (; t < 30 && !n.run.allClear; t += 0.1) n.step(0.1);
          if (!near) took.push(t);
          n.word();
          expect(passes).toBe(1);
        }
        const told = `${line.name}, from ${wait} s: ${took.map((t) => t.toFixed(1)).join(' ')}`;
        expect(took.length, told).toBeGreaterThanOrEqual(3);
        for (const t of took) expect(t, told).toBeGreaterThan(2);
        for (const t of took) expect(t, told).toBeLessThan(15.5);
        expect(n.said.filter((t) => /Leave the saw/.test(t)), told).toHaveLength(1);
        expect(n.said.some((t) => /Going around/.test(t)), told).toBe(false);
        expect(n.run.painted).toBe(false);
      }
  }, 60_000);

  it('the flames never get to anyone, left alone, or with the tanker sent round and round', () => {
    for (const line of all)
      for (const throws of [false, true]) {
        const n = new Night(line);
        let least = Infinity;
        for (let t = 0; t < 200 && !n.run.ended; t += 0.5) {
          if (throws && !n.run.drop && n.next) n.throw(n.ahead(n.next, 10));
          n.step(0.5);
          for (const h of n.run.heads) {
            if (h.state !== 'burning') continue;
            for (const i of h.crew) {
              const c = n.run.crew[i];
              // In front of it, that is: it's 56 m wide, and the road bends away to either side.
              if (Math.abs((c.x - h.piece.x) * h.piece.dir.x + (c.z - h.piece.z) * h.piece.dir.z) > 36) continue;
              least = Math.min(least, n.run.front(h) - ((c.x - h.piece.x) * h.piece.out.x + (c.z - h.piece.z) * h.piece.out.z));
            }
          }
        }
        expect(least, `${line.name}, ${throws}`).toBeGreaterThan(5);
      }
  }, 60_000);

  it('only one at a time', () => {
    const n = new Night();
    n.step(5);
    n.throw(n.ahead(n.run.heads[0]));
    const d = n.run.drop;
    n.throw(n.ahead(n.run.heads[1]));
    expect(n.run.drop).toBe(d);
    expect(n.run.ready).toBe(false);
  });
});

describe('the night', () => {
  it('left alone, two heads at the road end it, not counted', () => {
    const n = new Night();
    n.step(300);
    expect(n.run.ended).toMatchObject({ won: false, stars: 0 });
    expect(n.run.ended!.said).toMatch(/engines have the houses/);
  });

  it('on every road, calling each in turn holds all four: 3 stars', () => {
    for (const line of all) {
      const n = new Night(line);
      n.step(8);
      for (let k = 0; k < 8 && n.next; k++) {
        n.throw(n.ahead(n.next, 14));
        n.word();
      }
      n.step(60);
      expect(n.run.ended, line.name).toMatchObject({ won: true, stars: 3 });
      // They've come to you, and they stay, looking out over the town.
      const you = n.host.active;
      for (let t = 0; t < 20; t += 0.1) expect(n.run.linger(0.1, n.host)).toBe(true);
      for (const c of n.run.scene().crew) expect(dist(c!, you), `${line.name} ${c!.name}`).toBeLessThan(12);
      const p = line.pieces[Math.floor(line.pieces.length / 2)];
      for (const c of n.run.crew) expect(-Math.sin(c.yaw) * p.out.x - Math.cos(c.yaw) * p.out.z).toBeLessThan(-0.99);
      n.run.stop(n.host);
      expect(n.host.tool).toBeNull();
      expect(n.run.fire.burning).toHaveLength(0);
    }
  }, 60_000);

  it('one at the road costs a star, and the rest can still be held', () => {
    const n = new Night();
    n.step(82);
    expect(n.run.heads[0].state).toBe('lost');
    for (let k = 0; k < 8 && n.next; k++) {
      n.throw(n.ahead(n.next, 14));
      n.word();
    }
    n.step(60);
    expect(n.run.ended).toMatchObject({ won: true, stars: 2 });
  });

  it('is at dusk, with no weapons; wandering off or being knocked out ends it', () => {
    const n = new Night();
    n.step(1);
    expect(n.run.hour(20.5)).toBeCloseTo(20.65);
    expect(n.host.tool).toBe('smoke');
    n.host.active.x += 600;
    n.step(1);
    expect(n.run.ended).toMatchObject({ won: false });
  });
});

it('in the simulation, the tanker’s retardant falls along the smoke, and she goes home after', () => {
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  const host = game as unknown as ActivityHost;
  for (const line of all.slice(0, 3)) {
    const run = new HaveTheRadio(line, ground, new Fires(), 3, () => {});
    game.placeWalker(run.start);
    const landed: Point[] = [];
    game.onRetardant = (x, z, radius) => {
      landed.push({ x, z });
      run.retardant(x, z, radius);
    };
    const keys = new Set<string>();
    const dt = 1 / 60;
    const tick = () => {
      game.step(dt, keys);
      run.step(dt, null, { x: 0, z: 0 }, host);
    };
    for (let t = 0; t < 20; t += dt) tick();
    // Throws the way you face, farther looking up.
    const reach = (pitch: number) => {
      game.lookPitch = pitch;
      const p = game.throwAim()!;
      expect((p.x - game.walker.x) * line.pieces[16].out.x + (p.z - game.walker.z) * line.pieces[16].out.z).toBeGreaterThan(5);
      return dist(p, game.walker);
    };
    expect([0, 0.2, 1, -1].map(reach).map(Math.round)).toEqual([35, 55, 70, 6]);
    game.lookPitch = 0;
    expect(game.tool).toBe('smoke');
    const h = run.heads[0];
    const out = run.front(h) - 10;
    const at = { x: h.piece.x + h.piece.out.x * out, z: h.piece.z + h.piece.out.z * out };
    game.throwAim = () => ({ ...at, y: 0 });
    keys.add('Mouse0');
    tick();
    tick();
    keys.clear();
    const d = run.drop!;
    expect(d).toMatchObject(at);
    for (let t = 0; t < 60 && run.drop; t += dt) {
      if (run.allClear && !d.cleared) run.go(host);
      tick();
    }
    expect(landed.length).toBeGreaterThan(10);
    for (const p of landed) {
      const along = (p.x - d.x) * d.dir.x + (p.z - d.z) * d.dir.z,
        off = (p.x - d.x) * d.dir.z - (p.z - d.z) * d.dir.x;
      expect(Math.abs(along)).toBeLessThan(85);
      expect(Math.abs(off)).toBeLessThan(25);
    }
    expect(h.state, line.name).toBe('held');
    run.stop(host);
    expect(game.entry('cargo')!.flown).toBe(false);
    for (let t = 0; t < 1; t += dt) game.step(dt, keys);
    Object.defineProperty(game, 'throwAim', { value: Simulation.prototype.throwAim, writable: true, configurable: true });
  }
}, 60_000);
