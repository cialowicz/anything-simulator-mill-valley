// Smokejumpers (specs/63-fire-season.md#smokejumpers): the clearings, the green light, the crew's way down, and yours.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActivityHost } from '../../src/gameplay/activities';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { holdFloor, holdStep, rampEnd, type Hold } from '../../src/gameplay/hold';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Smokejumpers, jumpPoint, jumpRules, jumpSites, pickJumpSite, type Jumped, type JumpSite } from '../../src/gameplay/smokejumpers';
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

/** The airplane, you in her hold or under a parachute, as far as a run needs. */
class Flight {
  readonly said: string[] = [];
  readonly cuts: string[] = [];
  readonly home: string[] = [];
  host: ActivityHost & { active: { x: number; z: number; yaw: number; speed: number } };
  run: Smokejumpers;
  /** Where she is once she flies herself. */
  her: { x: number; y: number; z: number; yaw: number; speed: number } | null = null;
  ramp = 0;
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
      wind: air,
      active: { x: 0, z: 0, yaw: 0, speed: 0 },
      message: (t: string) => void this.said.push(t),
      cut: (t: string) => void this.cuts.push(t),
      openRamp: () => void (this.ramp = 1),
      bringHome: (id: string) => void this.home.push(id),
      toHold: (from: NonNullable<Flight['her']>, at: Point) => {
        this.her = { ...from };
        this.host.mode = 'foot';
        this.host.aircraft = undefined;
        this.host.hold = { plane: 'cargo', turned: from.yaw, ...at, open: false, shoved: false, others: [] };
        return true;
      },
      holdPoint: (x: number, z: number) => {
        const p = this.her;
        if (!p) return null;
        const sn = Math.sin(p.yaw),
          cs = Math.cos(p.yaw);
        return { x: p.x + cs * x + sn * z, y: p.y, z: p.z - sn * x + cs * z, vx: -sn * p.speed, vy: 0, vz: -cs * p.speed, yaw: p.yaw, ramp: this.ramp, end: 10.4 };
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
      if (this.her) {
        this.her.x -= Math.sin(this.her.yaw) * this.her.speed * dt;
        this.her.z -= Math.cos(this.her.yaw) * this.her.speed * dt;
      }
      this.run.step(dt, a ? { x: this.host.active.x, z: this.host.active.z, vx: a.vx, vz: a.vz } : null, this.air, this.host);
    }
  }
  /** In the airplane `back` m short of the jump point and `up` m over the clearing, flying east at it, or `aside` m off to one side. */
  fly(back: number, up = 457, aside = 0, v = 78) {
    const p = jumpPoint(this.site.clearing, this.air, up);
    Object.assign(this.host.active, { x: p.x - back, z: p.z + aside });
    Object.assign(this.host.aircraft!, { vx: v, vz: 0, y: ground.height(this.site.clearing.x, this.site.clearing.z) + up });
    this.step(0.05);
  }
  /** Off the end of the ramp. */
  out() {
    this.host.hold = null;
    this.host.falling = true;
    this.step(0.1);
  }
  /** On your feet at `p`. */
  land(p: Point) {
    this.host.falling = false;
    Object.assign(this.host.active, { x: p.x, z: p.z });
    this.step(0.2);
  }
  get text() {
    return this.run.objective().text.replace('Smokejumpers · ', '');
  }
}

/** A clearing with nothing in the way from the west. */
const open = sites.find((s) => {
  const f = new Flight(s);
  f.fly(2000);
  return f.run.canGo(f.host);
})!;
/** As the altimeter reads it, 1,500 ft over the clearing. */
const height = (s: JumpSite) => (Math.round(((ground.height(s.clearing.x, s.clearing.z) + 457) * 3.28084) / 100) * 100).toLocaleString('en-US');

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
        // Off to one side of it, or straight at it where there's a hill either side.
        const off = Math.abs(Math.atan2(Math.sin(a.yaw - Math.atan2(-(p.x - a.x), -(p.z - a.z))), Math.cos(a.yaw - Math.atan2(-(p.x - a.x), -(p.z - a.z)))));
        expect(Math.min(off, Math.abs(off - jumpRules.begin.off))).toBeLessThan(0.001);
      }
    }
  });

  it('picks somewhere new while there is anywhere', () => {
    const one = pickJumpSite(world, ground, 0.4)!;
    expect(dist(one.clearing, pickJumpSite(world, ground, 0.4, [one.clearing])!.clearing)).toBeGreaterThanOrEqual(1500);
  });
});

describe('lining up', () => {
  it('the jump point is upwind, as far as the wind carries them', () => {
    const p = jumpPoint({ x: 0, z: 0 }, { x: 6, z: 0 });
    expect(p.x).toBeLessThan(-550);
    expect(p.x).toBeGreaterThan(-650);
    expect(p.z).toBeCloseTo(0);
  });

  it('says what height to fly from the start, as the altimeter reads it, then whatever’s wrong, the height first', () => {
    const f = new Flight(open);
    const ft = height(open);
    f.fly(3000, 150, 900);
    expect(f.said[0]).toContain(`Take her to ${ft} feet, that's 1,500 over the clearing`);
    expect(f.text).toBe(`Climb to ${ft} ft`);
    f.fly(3000, 800);
    expect(f.text).toBe(`Come down to ${ft} ft`);
    f.fly(3000, 457, 900);
    expect(f.text).toMatch(new RegExp(`^Turn to \\d{3}° · hold ${ft} ft$`));
    expect(f.run.objective().headings).toHaveLength(1);
    expect(f.run.canGo(f.host)).toBe(false);
    expect(f.run.go(f.host)).toBe(false);
    f.fly(2000, 457, 0, 120);
    expect(f.text).toMatch(/Too fast/);
    f.fly(500);
    expect(f.text).toMatch(/Come around/);
    f.fly(2000);
    expect(f.text).toMatch(/^Lined up!/);
    expect(f.run.canGo(f.host)).toBe(true);
    expect(f.run.urgent).toBe(true);
    expect(f.run.word()).toBe('Go to the back');
    expect(f.run.phase).toBe('run');
  });

  it('flown low, Vega says so on the radio, and again while you stay there', () => {
    const f = new Flight(open);
    f.fly(3000, 150);
    for (let k = 0; k < 40; k++) f.fly(3000, 150), f.step(0.95);
    const low = f.said.filter((t) => /too low to jump from\. Take her up to/.test(t));
    expect(low.length).toBeGreaterThanOrEqual(2);
    expect(low.length).toBeLessThanOrEqual(4);
    expect(low[0]).toContain(height(open));
  });

  it('gone by without handing over is another pass', () => {
    const f = new Flight(open);
    f.fly(400);
    f.step(2);
    expect(f.run.passes).toBe(2);
    expect(f.said.at(-1)).toMatch(/gone by/);
    f.step(2);
    expect(f.run.passes).toBe(2);
    f.fly(2000);
    expect(f.run.go(f.host)).toBe(true);
    expect(f.run.checkpoint()).toEqual({ passes: 2 });
  });
});

/** Handed over, and in the hold. */
const aboard = (site = open, air = wind) => {
  const f = new Flight(site, undefined, air);
  f.fly(2000);
  // From any side: where this one's clear, not only from the west.
  f.run.toBack(f.host);
  return f;
};
/** On till the light's green. */
const green = (f: Flight) => {
  for (let t = 0; t < 60 && !f.run.green; t += 0.25) f.step(0.25);
  expect(f.run.green).toBe(true);
  return f;
};

describe('in the back', () => {
  it('the tanks are dry till the cut puts you in the hold behind all eight, short of the jump point', () => {
    const f = new Flight(open);
    f.fly(2500);
    expect(f.host.tanksDry).toBe(true);
    expect(f.run.scene().crew.every((m) => m === null)).toBe(true);
    expect(f.run.go(f.host)).toBe(true);
    expect(f.cuts).toEqual(['In the back · Tanker 122']);
    expect(f.host.tanksDry).toBe(false);
    expect(f.run.phase).toBe('hold');
    expect(f.run.tanker).toBe(false);
    expect(dist(f.her!, jumpPoint(open.clearing, wind))).toBeCloseTo(1500, 0);
    const { crew, hold } = f.run.scene();
    expect(crew.every((m) => m?.aboard && m.aboard.z > f.host.hold!.z + 1)).toBe(true);
    expect(hold).toMatchObject({ lamp: 'red' });
    expect(f.run.objective()).toEqual({ text: 'Smokejumpers · Wait for the green light', target: null, here: true });
    f.step(1);
    expect(f.host.hold!.others).toHaveLength(9);
    expect(f.host.hold!.open).toBe(false);
  });

  it('the ramp, then the green light a little before the jump point, and Teo leads them off it in pairs', () => {
    const f = aboard();
    f.step(3);
    expect(f.said.some((t) => /Ramp's coming down/.test(t))).toBe(true);
    green(f);
    const left = dist(f.her!, jumpPoint(f.site.clearing, wind, f.her!.y - ground.height(f.site.clearing.x, f.site.clearing.z)));
    expect(left).toBeGreaterThan(200);
    expect(left).toBeLessThanOrEqual(305);
    expect(f.host.hold!.open).toBe(true);
    expect(f.text).toBe('Follow them out the back!');
    expect(f.run.scene().hold).toMatchObject({ lamp: 'green', mate: { wave: true } });
    const order: string[] = [];
    for (let t = 0; t < 8; t += 0.05) {
      f.step(0.05);
      for (const m of f.run.crew) if (m.state !== 'aboard' && !order.includes(m.name)) order.push(m.name);
    }
    expect(order).toEqual(f.run.crew.map((m) => m.name));
    expect(f.said.some((t) => /Your turn, 122/.test(t))).toBe(true);
    expect(f.text).toBe('Out the back!');
  });

  it('they all come down in the clearing, in any wind', () => {
    for (const air of [wind, { x: 0, z: 0 }, { x: -1, z: 1.7 }, { x: 0, z: -6 }]) {
      const f = green(aboard(sites[1], air));
      f.step(6);
      f.out();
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

  it('dawdle, and Jo walks you out', () => {
    const f = green(aboard());
    f.step(6);
    expect(f.host.hold!.shoved).toBe(false);
    f.step(8);
    expect(f.host.hold!.shoved).toBe(true);
    expect(f.said.at(-1)).toMatch(/Sorry, rookie/);
  });

  it('taken out of the airplane some other way, it’s over, not counted', () => {
    const f = aboard();
    f.step(2);
    f.host.hold = null;
    f.step(0.1);
    expect(f.run.ended).toMatchObject({ won: false });
  });
});

describe('your turn', () => {
  const away = () => {
    const f = green(aboard());
    f.step(6);
    f.out();
    expect(f.run.phase).toBe('jump');
    return f;
  };

  it('you land, walk to Teo, and they hike off to the fire: nobody vanishes', () => {
    const f = away();
    const c = f.site.clearing;
    expect(f.text).toMatch(/Land by the orange smoke/);
    expect(f.run.quiet()).toMatchObject({ ...c, radius: 500 });
    f.step(110);
    expect(f.home).toEqual(['cargo']);
    expect(f.run.ended).toBeNull();
    f.land({ x: c.x + 30, z: c.z });
    expect(f.run.objective()).toMatchObject({ text: 'Smokejumpers · Meet Teo' });
    f.step(5);
    expect(f.run.ended).toBeNull();
    f.land(f.run.crew[0]);
    expect(f.said.at(-1)).toMatch(/So you're 122\. I'm Teo\./);
    f.step(6);
    expect(f.said.at(-1)).toMatch(/We'll cut the line\. .* your ride's coming/);
    f.step(6);
    expect(f.run.ended).toMatchObject({ won: true, stars: 3 });
    expect(f.run.ended!.said).toMatch(/3 stars: everyone out in one pass, and you 30 m from the middle/);
    // Still there, in single file toward the fire, till you leave them.
    for (let t = 0; t < 30; t += 0.1) expect(f.run.linger(0.1, f.host)).toBe(true);
    const teo = f.run.crew[0];
    expect(f.run.scene().crew.every((m) => m !== null)).toBe(true);
    expect(dist(teo, f.site.fire)).toBeLessThan(dist(c, f.site.fire) - 30);
    expect(f.run.fire.burning.length).toBeGreaterThan(0);
    Object.assign(f.host.active, { x: c.x + 5000, z: c.z });
    expect(f.run.linger(0.1, f.host)).toBe(false);
  });

  it('wide of the clearing costs a star; knocked out, it isn’t counted', () => {
    const f = away();
    f.step(140);
    f.land({ x: f.site.clearing.x + 120, z: f.site.clearing.z });
    f.land(f.run.crew[0]);
    f.step(12);
    expect(f.run.ended).toMatchObject({ won: true, stars: 2 });
    const g = away();
    g.step(20);
    g.host.knockedOut = 3;
    g.land(g.site.clearing);
    expect(g.run.ended).toMatchObject({ won: false });
  });

  it('starts again in the hold, once you’ve been in it', () => {
    const f = new Flight(open);
    expect(f.run.checkpoint()).toBeNull();
    expect(f.run.quiet()).toBeNull();
    const from = away().run.checkpoint()!;
    expect(from).toEqual({ passes: 1 });
    const again = new Flight(open, from);
    again.fly(3500, 457, 400);
    expect(again.run.toBack(again.host)).toBe(true);
    expect(again.run.phase).toBe('hold');
    expect(again.run.crew.every((m) => m.state === 'aboard')).toBe(true);
    expect(dist(again.her!, jumpPoint(open.clearing, wind))).toBeCloseTo(1500, 0);
  });
});

describe('on your feet in the hold', () => {
  const spec = specs.tanker as PlaneSpec;
  const at = (o: Partial<Hold> = {}): Hold => ({ plane: 'cargo', turned: 0, x: 0, z: -2, open: false, shoved: false, others: [], ...o });
  const walk = (h: Hold, vx: number, vz: number, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) if (holdStep(h, spec, vx, vz, 1 / 60)) return true;
    return false;
  };
  it('its walls hold you, and the red light; on green you go off the end of the ramp', () => {
    const h = at();
    expect(walk(h, 3, -3, 10)).toBe(false);
    expect(h.x).toBeCloseTo(spec.hold!.width / 2 - 0.35);
    expect(h.z).toBeCloseTo(spec.hold!.front + 0.35);
    expect(walk(h, -0.2, 3, 20)).toBe(false);
    expect(h.z).toBeLessThan(spec.hold!.back);
    h.open = true;
    expect(walk(h, 0, 3, 5)).toBe(true);
    expect(h.z).toBeCloseTo(rampEnd(spec));
  });
  it('the floor runs level to the hinge and down the ramp', () => {
    expect(holdFloor(spec, 0)).toBe(spec.hold!.floor);
    expect(holdFloor(spec, spec.hold!.back)).toBe(spec.hold!.floor);
    expect(holdFloor(spec, rampEnd(spec))).toBeCloseTo(0);
  });
  it('nobody’s walked through', () => {
    const other = { x: 0, z: 1 };
    const h = at({ others: [other], open: true });
    for (let t = 0; t < 4; t += 1 / 60) {
      holdStep(h, spec, 0, 3, 1 / 60);
      expect(Math.hypot(h.x - other.x, h.z - other.z)).toBeGreaterThan(0.5);
    }
  });
});

it('flown in the simulation: turned onto the line, handed over, walked out the back with them, and steered down to them on your feet', () => {
  const site = sites[Math.floor(sites.length / 2)];
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  game.flight = 'aim';
  Object.defineProperty(game, 'wind', { get: () => ({ x: 2, z: 0 }) });
  const host = game as unknown as ActivityHost;
  const start = site.start(game.wind)!;
  expect(game.startFlight('cargo', start)).toBe(true);
  const said: string[] = [];
  const run = new Smokejumpers(site, ground, new Fires(), 3, (t) => void said.push(t));
  const p = game.entry('cargo')!.physics as Plane;
  const dt = 1 / 60;
  const keys = new Set<string>();
  const floor = ground.height(site.clearing.x, site.clearing.z);
  let t = 0;
  for (; t < 60 && run.phase === 'run'; t += dt) {
    const b = p.body.position;
    const at = jumpPoint(site.clearing, game.wind);
    game.aimYaw = Math.atan2(-(at.x - b.x), -(at.z - b.z));
    game.aimPitch = Math.max(-0.15, Math.min(0.15, (floor + 457 - b.y) / 350));
    keys.clear();
    if (p.airspeed < 76) keys.add('KeyW');
    game.step(dt, keys);
    run.step(dt, null, game.wind, host);
    if (run.canGo(host)) run.go(host);
  }
  expect(run.phase, said.join('\n')).toBe('hold');
  expect(run.passes).toBe(1);
  expect(game.mode).toBe('foot');
  expect(game.hold).not.toBeNull();
  // Standing in the hold as she flies; nothing happens to you there, and E, a weapon or a jump does nothing.
  const y0 = p.body.position.y;
  let last = { x: game.walker.x, z: game.walker.z };
  for (t = 0; t < 40 && !run.green; t += dt) {
    game.step(dt, new Set());
    run.step(dt, null, game.wind, host);
    const h = game.hold!;
    expect(Math.abs(h.x) + Math.abs(h.z + 1.8)).toBeLessThan(0.01);
    expect(dist(game.walker, p.body.position)).toBeLessThan(4);
    expect(dist(game.walker, last)).toBeLessThan(2);
    last = { x: game.walker.x, z: game.walker.z };
  }
  expect(run.green).toBe(true);
  expect(t).toBeGreaterThan(8);
  expect(t).toBeLessThan(25);
  expect(Math.abs(p.body.position.y - y0)).toBeLessThan(25);
  expect(game.health).toBe(100);
  // W, with the ramp ahead: out behind the last of them.
  for (t = 0; t < 12 && run.phase === 'hold'; t += dt) {
    game.step(dt, new Set(['KeyW']));
    run.step(dt, null, game.wind, host);
  }
  expect(run.phase).toBe('jump');
  expect(run.crew.every((m) => m.state !== 'aboard')).toBe(true);
  expect(said.some((s) => /Sorry/.test(s))).toBe(false);
  expect(game.falling).toBe(true);
  expect(game.walker.y - floor).toBeGreaterThan(330);
  // Down: the canopy at 3 s, then toward the clearing, round and round over it, and into the wind at the last.
  const c = site.clearing;
  for (t = 0; t < 200 && run.phase === 'jump'; t += dt) {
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
    run.step(dt, null, game.wind, host);
  }
  expect(run.phase, `${t}`).toBe('meet');
  expect(dist(game.walker, c)).toBeLessThan(R.near);
  expect(game.walker.tumble).toBeNull();
}, 60_000);
