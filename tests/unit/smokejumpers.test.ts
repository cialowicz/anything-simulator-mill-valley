// Smokejumpers (specs/63-fire-season.md#smokejumpers): the clearings, the green light, the crew's way down, and yours.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActivityHost } from '../../src/gameplay/activities';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { Smokejumpers, jumpPoint, jumpRules, jumpSites, pickJumpSite, type Jumped } from '../../src/gameplay/smokejumpers';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import type { Plane } from '../../src/physics/plane';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = jumpSites(world, ground);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const wind = { x: 5, z: 3.3 };
const R = jumpRules;

/** The airplane, or you under a parachute, as far as a run needs. */
class Flight {
  readonly said: string[] = [];
  readonly cuts: string[] = [];
  readonly jumps: { x: number; y: number; z: number }[] = [];
  host: ActivityHost & { active: { x: number; z: number; yaw: number; speed: number } };
  run: Smokejumpers;
  constructor(
    readonly site = sites[0],
    jumped?: Jumped,
    readonly air = wind,
  ) {
    this.host = {
      mode: 'cargo',
      time: 0,
      helpless: false,
      car: null,
      plane: {},
      active: { x: 0, z: 0, yaw: 0, speed: 0 },
      message: (t: string) => void this.said.push(t),
      cut: (t: string) => void this.cuts.push(t),
      openRamp: () => void (this.host.aircraft && (this.host.aircraft.ramp = 1)),
      jumpOut: (at: { x: number; y: number; z: number }) => {
        this.jumps.push(at);
        this.host.active = { x: at.x, z: at.z, yaw: 0, speed: 0 };
        this.host.aircraft = undefined;
        this.host.falling = true;
        this.host.mode = 'foot';
        return true;
      },
      placeVehicle: () => false,
    } as unknown as Flight['host'];
    this.run = new Smokejumpers(site, ground, new Fires(), 3, (t) => void this.said.push(t), jumped);
    this.host.aircraft = { model: 'tanker', seaplane: false, seats: 0, airborne: true, afloat: false, y: 0, agl: 400, vx: 0, vz: 0, ramp: 0 };
  }
  step(seconds: number, dt = 0.05) {
    for (let t = 0; t < seconds - 1e-9 && !this.run.ended; t += dt) {
      const a = this.host.aircraft;
      if (a) {
        this.host.active.x += a.vx * dt;
        this.host.active.z += a.vz * dt;
      }
      this.run.step(dt, a ? { x: this.host.active.x, z: this.host.active.z, vx: a.vx, vz: a.vz } : null, this.air, this.host);
    }
  }
  /** In the airplane `back` m short of the jump point, heading at it. */
  fly(back: number, up = 480, aside = 0) {
    const p = jumpPoint(this.site.clearing, this.air);
    Object.assign(this.host.active, { x: p.x - back, z: p.z + aside });
    Object.assign(this.host.aircraft!, { vx: 78, vz: 0, y: ground.height(this.site.clearing.x, this.site.clearing.z) + up });
    this.step(0.1);
  }
  /** On your feet at `p`. */
  land(p: Point) {
    this.host.falling = false;
    Object.assign(this.host.active, { x: p.x, z: p.z });
    this.step(0.2);
  }
}

describe('the clearings', () => {
  it('there are at least 12, open and gentle, off from homes, with a fire on the next slope and a way to fly to the jump point in any wind', () => {
    expect(sites.length).toBeGreaterThanOrEqual(12);
    const forest = new Forest(world);
    for (const s of sites) {
      const c = s.clearing;
      let trees = 0;
      for (const t of forest.within(c.x - 35, c.z - 35, c.x + 35, c.z + 35)) if (dist(t, c) <= 35) trees++;
      expect(trees).toBeLessThanOrEqual(4);
      expect(nearHome(world, c.x, c.z, 149)).toBe(false);
      expect(ground.burnable(s.fire.x, s.fire.z)).toBe(true);
      expect(nearHome(world, s.fire.x, s.fire.z, 149)).toBe(false);
      expect(dist(c, s.fire)).toBeGreaterThanOrEqual(400);
      expect(dist(c, s.fire)).toBeLessThanOrEqual(900);
      for (const w of [{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 0, z: -6 }]) {
        const a = s.start(w)!;
        expect(a.y - world.terrain.heightAt(a.x, a.z)).toBeGreaterThan(150);
        const p = jumpPoint(c, w);
        const t = dist(a, p);
        expect(t).toBeCloseTo(3500, 0);
        expect(dist({ x: a.x - Math.sin(a.yaw) * t, z: a.z - Math.cos(a.yaw) * t }, p)).toBeLessThan(1);
      }
    }
  });

  it('picks somewhere new while there is anywhere', () => {
    const one = pickJumpSite(world, ground, 0.4)!;
    expect(dist(one.clearing, pickJumpSite(world, ground, 0.4, [one.clearing])!.clearing)).toBeGreaterThanOrEqual(1500);
  });
});

describe('the green light', () => {
  it('the jump point is upwind, as far as the wind carries them', () => {
    const p = jumpPoint({ x: 0, z: 0 }, { x: 6, z: 0 });
    expect(p.x).toBeLessThan(-550);
    expect(p.x).toBeGreaterThan(-650);
    expect(p.z).toBeCloseTo(0);
  });

  it('nobody goes before the ramp’s down, from outside the ring, or from too low, and Teo says why', () => {
    const f = new Flight();
    f.fly(3000);
    expect(f.run.canGo(f.host)).toBe(false);
    f.fly(1500);
    expect(f.said.some((t) => /Ramp coming down/.test(t))).toBe(true);
    expect(f.run.canGo(f.host)).toBe(true);
    expect(f.run.go(f.host)).toBe(false);
    expect(f.said.at(-1)).toMatch(/Not from here/);
    f.fly(0, 200);
    expect(f.run.go(f.host)).toBe(false);
    expect(f.said.at(-1)).toMatch(/too low/);
    f.fly(0, 900);
    expect(f.run.go(f.host)).toBe(false);
    expect(f.said.at(-1)).toMatch(/too high/);
    expect(f.run.crew.every((m) => m.state === 'aboard')).toBe(true);
  });

  it('over the jump point all eight go and come down in the clearing, in any wind', () => {
    for (const air of [wind, { x: 0, z: 0 }, { x: -1, z: 1.7 }, { x: 0, z: -6 }]) {
      const f = new Flight(sites[1], undefined, air);
      f.fly(700);
      for (let t = 0; t < 60 && !f.said.some((s) => /Green light/.test(s)); t++) f.step(0.25);
      expect(f.run.go(f.host)).toBe(true);
      f.step(6);
      expect(f.run.crew.every((m) => m.state !== 'aboard')).toBe(true);
      expect(f.run.passes).toBe(1);
      const down = new Map<string, number>();
      for (let t = 0; t < 140; t++) {
        f.step(1);
        for (const m of f.run.crew) if (m.state === 'down' && !down.has(m.name)) down.set(m.name, dist(m, m.spot));
      }
      expect(down.size).toBe(8);
      for (const off of down.values()) expect(off).toBeLessThan(8);
      for (const m of f.run.crew) expect(dist(m, f.site.clearing)).toBeLessThan(20);
    }
  });

  it('sent late, the rest wait for another pass, and it costs a star', () => {
    const f = new Flight();
    // Out the far side of the ring soon after the first few go.
    f.fly(-230);
    expect(f.run.go(f.host)).toBe(true);
    f.step(8);
    const left = f.run.crew.filter((m) => m.state === 'aboard').length;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(8);
    expect(f.said.at(-1)).toMatch(/Red light! \w+ still aboard/);
    f.fly(200);
    expect(f.run.go(f.host)).toBe(true);
    f.step(12);
    expect(f.run.passes).toBe(2);
    expect(f.run.phase).toBe('jump');
    f.step(100);
    f.land(f.site.clearing);
    f.land(f.run.crew[0]);
    f.step(10);
    expect(f.run.ended).toMatchObject({ won: true, stars: 2 });
  });
});

describe('your turn', () => {
  const away = () => {
    const f = new Flight();
    f.fly(150);
    f.run.go(f.host);
    f.step(12);
    return f;
  };

  it('the tanks are dry till then; then a cut puts you in free fall over the jump point, and landing and walking to Teo ends it', () => {
    const f = new Flight();
    f.fly(150);
    expect(f.host.tanksDry).toBe(true);
    f.run.go(f.host);
    f.step(12);
    expect(f.host.tanksDry).toBe(false);
    expect(f.cuts).toEqual([`Right behind them · Over ${f.site.name}`]);
    expect(dist(f.jumps[0], jumpPoint(f.site.clearing, wind))).toBeLessThan(450);
    expect(f.jumps[0].y - ground.height(f.site.clearing.x, f.site.clearing.z)).toBeCloseTo(610, 0);
    expect(f.run.objective().text).toMatch(/Land by the orange smoke/);
    expect(f.run.quiet()).toMatchObject({ ...f.site.clearing, radius: 500 });
    f.step(90);
    expect(f.run.ended).toBeNull();
    f.land({ x: f.site.clearing.x + 30, z: f.site.clearing.z });
    expect(f.run.objective()).toMatchObject({ text: 'Smokejumpers · Meet Teo' });
    f.step(5);
    expect(f.run.ended).toBeNull();
    f.land(f.run.crew[0]);
    expect(f.said.at(-1)).toMatch(/So you're 122\. I'm Teo\./);
    f.step(8);
    expect(f.run.ended).toMatchObject({ won: true, stars: 3 });
    expect(f.run.ended!.said).toMatch(/3 stars: all eight in one pass, and you 30 m from the middle/);
  });

  it('wide of the clearing costs a star; knocked out, it isn’t counted', () => {
    const f = away();
    f.step(140);
    f.land({ x: f.site.clearing.x + 120, z: f.site.clearing.z });
    f.land(f.run.crew[0]);
    f.step(8);
    expect(f.run.ended).toMatchObject({ won: true, stars: 2 });
    const g = away();
    g.step(20);
    g.host.knockedOut = 3;
    g.land(g.site.clearing);
    expect(g.run.ended).toMatchObject({ won: false });
  });

  it('starts again from your jump once they’re out, with the crew on their way down', () => {
    const f = new Flight();
    expect(f.run.checkpoint()).toBeNull();
    expect(f.run.quiet()).toBeNull();
    const g = away();
    const from = g.run.checkpoint()!;
    expect(from).toEqual({ passes: 1 });
    const again = new Flight(g.site, from);
    again.run.leap(again.host);
    expect(again.run.phase).toBe('jump');
    expect(again.run.crew.every((m) => m.state === 'falling')).toBe(true);
    again.step(130);
    for (const m of again.run.crew) expect(dist(m, again.site.clearing)).toBeLessThan(20);
  });
});

it('flown in the simulation: held on course all eight go in one pass, then you steer down to them on your feet', () => {
  const site = sites[Math.floor(sites.length / 2)];
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  game.flight = 'aim';
  Object.defineProperty(game, 'wind', { get: () => ({ x: 2, z: 0 }) });
  const start = site.start(game.wind)!;
  expect(game.startFlight('cargo', start)).toBe(true);
  const run = new Smokejumpers(site, ground, new Fires(), 3, () => {});
  const p = game.entry('cargo')!.physics as Plane;
  const dt = 1 / 60;
  game.aimYaw = start.yaw;
  const keys = new Set<string>();
  for (let t = 0; t < 80 && run.phase === 'run'; t += dt) {
    const b = p.body.position,
      v = p.body.velocity;
    game.aimPitch = Math.max(-0.15, Math.min(0.15, (start.y - b.y) / 350));
    keys.clear();
    if (p.airspeed < 76) keys.add('KeyW');
    game.step(dt, keys);
    run.step(dt, { x: b.x, z: b.z, vx: v.x, vz: v.z }, game.wind, game as unknown as ActivityHost);
    // Straight at the jump point, give the green light a little before the middle.
    const at = jumpPoint(site.clearing, game.wind);
    if (dist(b, at) < 260 && run.canGo(game as unknown as ActivityHost)) run.go(game as unknown as ActivityHost);
  }
  expect(run.passes).toBe(1);
  expect(run.phase).toBe('jump');
  expect(game.falling).toBe(true);
  expect(game.mode).toBe('foot');
  // Down: the canopy at 3 s, then toward the clearing, round and round over it, and into the wind at the last.
  const c = site.clearing;
  let t = 0;
  for (; t < 200 && run.phase === 'jump'; t += dt) {
    const w = game.walker;
    keys.clear();
    if (t > 3 && t < 3.1) keys.add('Space');
    if (w.fall?.opened) {
      const high = w.y - ground.height(w.x, w.z);
      const left = high / 4.5;
      const x = c.x - w.x - game.wind.x * left,
        z = c.z - w.z - game.wind.z * left;
      const far = Math.hypot(x, z);
      const want = high < 40 ? Math.atan2(-(c.x - w.x), -(c.z - w.z)) : Math.atan2(-x, -z);
      const off = Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw));
      if (far > 25 || high < 40) {
        if (off > 0.15) keys.add('KeyA');
        if (off < -0.15) keys.add('KeyD');
      } else keys.add('KeyD');
      if (high < 3) keys.add('KeyS');
    }
    game.step(dt, keys);
    run.step(dt, null, game.wind, game as unknown as ActivityHost);
  }
  expect(run.phase, `${t}`).toBe('meet');
  expect(dist(game.walker, c)).toBeLessThan(R.near);
  expect(game.walker.tumble).toBeNull();
}, 60_000);
