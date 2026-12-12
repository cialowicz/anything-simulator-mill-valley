// Runway lights, PAPIs and beacons on the real map (specs/61-airfield-lights.md#acceptance-checks).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closestOnSegment, parseMap, pointInRing, type Airfield, type MapJson } from '../../src/world/map';
import { ObstacleGrid, allAirfieldProps } from '../../src/world/solids';
import { dockObstacles } from '../../src/world/obstacle-sources';
import {
  airfieldBeacons,
  beaconFlash,
  beaconRules,
  fieldLights,
  lightColors,
  papiBeam,
  papiRules,
  papis,
  papiSpread,
  papiWhite,
  seaplaneBeaconPoles,
  taxiwayWidth,
  type Beacon,
  type Papi,
} from '../../src/world/airfield-lights';
import { obstacleContact } from '../../src/physics/world';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { skyAt } from '../../src/gameplay/sky';
import { dayOf, seasonRules, type Season } from '../../src/gameplay/seasons';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Plane } from '../../src/physics/plane';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const layout = millValleyLayout(world);
const height = (x: number, z: number) => world.terrain.heightAt(x, z);
const deg = Math.PI / 180;
const rows = world.airfields.map((field) => ({ field, papis: papis(field) }));
const all = rows.flatMap((r) => r.papis.map((papi) => ({ field: r.field, papi, name: `${papi.runway}` })));
const byRunway = (n: number) => all.find((p) => p.papi.runway === n)!.papi;

/** Where an eye `d` m back along the approach sits, `angle` degrees above the lamps and `side` m off its line. */
const eyeAt = (p: Papi, d: number, angle: number, side = 0) => ({
  x: p.center.x - p.landing.x * d - p.landing.z * side,
  y: p.center.y + Math.hypot(d, side) * Math.tan(angle * deg),
  z: p.center.z - p.landing.z * d + p.landing.x * side,
});
/** The row as you'd read it, far light to near: W, R, or P for pink. */
const reads = (p: Papi, eye: { x: number; y: number; z: number }) =>
  p.units
    .map((u) => papiWhite(u, eye))
    .map((w) => (w > 0.9 ? 'W' : w < 0.1 ? 'R' : 'P'))
    .join('');

describe('the PAPIs', () => {
  it('stand at each end of both runways, and nowhere else', () => {
    expect(all.map((p) => p.papi.runway).sort((a, b) => a - b)).toEqual([13, 15, 31, 33]);
    for (const { papi } of all) expect(papi.units).toHaveLength(4);
  });

  it.each(all.map((p) => [p.name, p.papi] as const))('runway %s reads two white, two red down its glide slope', (_, p) => {
    for (let d = 4600; d >= 300; d -= 100) {
      expect(reads(p, eyeAt(p, d, p.slope)), `${d} m out`).toBe('WWRR');
      expect(reads(p, eyeAt(p, d, p.slope + 0.33)), 'a little high').toBe('WWWR');
      expect(reads(p, eyeAt(p, d, p.slope - 0.33)), 'a little low').toBe('WRRR');
      expect(reads(p, eyeAt(p, d, p.slope + 0.8)), 'too high').toBe('WWWW');
      expect(reads(p, eyeAt(p, d, p.slope - 0.8)), 'too low').toBe('RRRR');
    }
  });

  it('turns each light from red to white through pink, over a twentieth of a degree', () => {
    const p = byRunway(31);
    const u = p.units[0];
    const at = (angle: number) => papiWhite(u, { x: u.x - p.landing.x * 2000, y: u.y + 2000 * Math.tan(angle * deg), z: u.z - p.landing.z * 2000 });
    expect(at(u.angle / deg)).toBeCloseTo(0.5, 2);
    expect(at(u.angle / deg - 0.026)).toBe(0);
    expect(at(u.angle / deg + 0.026)).toBe(1);
  });

  it.each(all.map((p) => [p.name, p.papi] as const))('runway %s shines down its approach, not sideways or behind', (_, p) => {
    expect(papiBeam(p, eyeAt(p, 3000, p.slope))).toBe(1);
    expect(papiBeam(p, eyeAt(p, 3000, p.slope, 3000 * Math.tan(10 * deg)))).toBe(1);
    expect(papiBeam(p, eyeAt(p, 1000, p.slope, 1000))).toBe(0);
    expect(papiBeam(p, eyeAt(p, -1000, p.slope))).toBe(0);
  });

  it.each(all.map((p) => [p.name, p.field, p.papi] as const))('runway %s clears the land, trees and buildings under its approach', (_, field, p) => {
    const { within, side, onSlope, allRed } = papiRules.clearance;
    let worst = -Infinity;
    // From beside the row, on the centerline: that's what you fly down.
    const { aim } = p;
    const see = (x: number, z: number, top: number) => {
      const dx = aim.x - x,
        dz = aim.z - z;
      const along = dx * p.landing.x + dz * p.landing.z;
      const across = Math.abs(dx * p.landing.z - dz * p.landing.x);
      // From where the runway starts outward: what's on the field itself is level with it.
      if (along < p.setback + 10 || along > within || across > along * Math.tan(side * deg)) return;
      worst = Math.max(worst, Math.atan2(top - p.center.y, along) / deg);
    };
    for (let d = p.setback + 10; d < within; d += 15) {
      const w = d * Math.tan(side * deg);
      for (let s = -w; s <= w; s += 15) {
        const x = aim.x - p.landing.x * d - p.landing.z * s,
          z = aim.z - p.landing.z * d + p.landing.x * s;
        see(x, z, Math.max(world.waterLevel, height(x, z)));
      }
    }
    const t = world.trees!;
    for (let i = 0; i < t.count; i++) see(t.x[i], t.z[i], height(t.x[i], t.z[i]) + t.h[i]);
    for (const b of world.buildings) for (const q of b.ring) see(q.x, q.z, b.top + (b.rise ?? 2));
    expect(p.slope - worst, `over the tallest thing at ${worst.toFixed(2)}°, ${field.name}`).toBeGreaterThan(onSlope);
    const lowest = Math.min(...p.units.map((u) => u.angle)) / deg;
    expect(lowest - worst, 'the lowest light still red').toBeGreaterThan(allRed);
  });

  it('sink slowly enough at a light airplane\'s approach speed to land', () => {
    const steepest = Math.max(...all.map((p) => p.papi.slope));
    for (const id of ['plane', 'cub', 'beaver'] as const) {
      const stall = new Plane(specs[id] as PlaneSpec).stallSpeed;
      expect(1.3 * stall * Math.sin(steepest * deg), id).toBeLessThan(4);
    }
  });

  it.each(all.map((p) => [p.name, p.field, p.papi] as const))("runway %s's row is level, square to the runway and clear of everything, its highest light nearest", (_, field, p) => {
    const [a, b] = field.centerline;
    const solid = ObstacleGrid.ofProps(allAirfieldProps(world));
    const off = p.units.map((u) => closestOnSegment(u.x, u.z, a, b).distance);
    expect(Math.min(...off)).toBeGreaterThanOrEqual(field.width / 2 + 9 - 0.01);
    // Past a rolling Hercules' wingtip.
    expect(Math.min(...off)).toBeGreaterThan(specs.spooky.kind === 'plane' ? specs.spooky.wingspan / 2 + 2 : 0);
    for (let i = 0; i < 4; i++) {
      const u = p.units[i];
      expect(u.y).toBe(p.center.y);
      expect((u.x - p.center.x) * p.landing.x + (u.z - p.center.z) * p.landing.z).toBeCloseTo(0, 3);
      if (i) {
        expect(off[i]).toBeLessThan(off[i - 1] - 6);
        expect(u.angle).toBeGreaterThan(p.units[i - 1].angle);
      }
      // Its box stands over the ground, on legs no longer than a person can reach up to.
      expect(u.y - height(u.x, u.z)).toBeGreaterThan(0.4);
      expect(u.y - height(u.x, u.z)).toBeLessThan(5);
      expect(solid.near(u.x, u.z, 1.5), 'clear of buildings').toHaveLength(0);
      expect(world.roadAt(u.x, u.z), 'clear of the pavement').toBeUndefined();
      for (const way of field.taxiways) for (let k = 1; k < way.length; k++) expect(closestOnSegment(u.x, u.z, way[k - 1], way[k]).distance).toBeGreaterThan(taxiwayWidth / 2 + 3);
      for (const v of layout.vehicles) expect(Math.hypot(v.x - u.x, v.z - u.z), v.id).toBeGreaterThan(12);
      for (const papi of all) if (papi.papi !== p) expect(Math.hypot(papi.papi.center.x - u.x, papi.papi.center.z - u.z)).toBeGreaterThan(60);
    }
  });

  it('spreads the row as it gets far, so a screen can still split it', () => {
    const p = byRunway(31);
    expect(papiSpread(p, 500)).toBe(1);
    expect(papiSpread(p, 4000)).toBeGreaterThan(1.5);
    expect(papiSpread(p, 1e5)).toBe(papiRules.spread.most);
  });
});

describe('runway and taxiway lights', () => {
  const solid = ObstacleGrid.ofProps(allAirfieldProps(world));
  const lit = world.airfields.map((field) => ({ field, lights: fieldLights(world, field) }));
  const frame = (f: Airfield) => {
    const [a, b] = f.centerline;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
    return { length, u, t: (p: { x: number; z: number }) => (p.x - a.x) * u.x + (p.z - a.z) * u.z, s: (p: { x: number; z: number }) => (p.x - a.x) * u.z - (p.z - a.z) * u.x };
  };

  it.each(lit.map((l) => [l.field.name, l] as const))("lights both of %s's edges end to end, white, then yellow toward the end", (_, { field, lights }) => {
    const { length, u, t, s } = frame(field);
    const edges = lights.filter((l) => l.kind === 'edge');
    const caution = Math.min(600, length / 2);
    for (const side of [-1, 1]) {
      const row = edges.filter((l) => Math.sign(s(l)) === side).sort((p, q) => t(p) - t(q));
      expect(t(row[0])).toBeLessThan(1);
      expect(t(row.at(-1)!)).toBeGreaterThan(length - 1);
      row.forEach((l, i) => {
        expect(Math.abs(s(l))).toBeGreaterThan(field.width / 2);
        expect(Math.abs(s(l))).toBeLessThan(field.width / 2 + 3);
        if (i) expect(t(l) - t(row[i - 1])).toBeLessThanOrEqual(60.01);
        // `front` is seen from the side `toward` points to.
        const ahead = l.toward.x * u.x + l.toward.z * u.z > 0;
        const rollingOut = ahead ? l.back : l.front,
          rollingBack = ahead ? l.front : l.back;
        if (Math.abs(t(l) - (length - caution)) > 1) expect(rollingOut).toBe(t(l) > length - caution ? lightColors.yellow : lightColors.white);
        if (Math.abs(t(l) - caution) > 1) expect(rollingBack).toBe(t(l) < caution ? lightColors.yellow : lightColors.white);
      });
    }
  });

  it.each(lit.map((l) => [l.field.name, l] as const))('lights %s\'s thresholds green from outside and red from the runway', (_, { field, lights }) => {
    const { length, u, t } = frame(field);
    const ends = lights.filter((l) => l.kind === 'threshold');
    for (const [end, out] of [
      [ends.filter((l) => t(l) < length / 2), -1],
      [ends.filter((l) => t(l) > length / 2), 1],
    ] as const) {
      expect(end.length).toBeGreaterThan(8);
      for (const l of end) {
        expect((l.toward.x * u.x + l.toward.z * u.z) * out).toBeCloseTo(1, 5);
        expect(l.front).toBe(lightColors.green);
        expect(l.back).toBe(lightColors.red);
      }
    }
  });

  it.each(lit.map((l) => [l.field.name, l] as const))("lines %s's taxiways and apron in blue, off the pavement they mark", (_, { field, lights }) => {
    const [a, b] = field.centerline;
    const blue = lights.filter((l) => l.kind === 'taxi');
    expect(blue.length).toBeGreaterThan(20);
    for (const l of blue) {
      expect(l.front).toBe(lightColors.blue);
      expect(l.back).toBe(lightColors.blue);
      expect(closestOnSegment(l.x, l.z, a, b).distance).toBeGreaterThan(field.width / 2 + 3);
      for (const way of field.taxiways) for (let k = 1; k < way.length; k++) expect(closestOnSegment(l.x, l.z, way[k - 1], way[k]).distance).toBeGreaterThan(taxiwayWidth / 2);
    }
  });

  it('knows how wide the taxiways are', () => {
    const ways = world.edges.filter((e) => e.name === 'Taxiway');
    expect(ways.length).toBeGreaterThan(3);
    for (const e of ways) expect(e.width).toBeCloseTo(taxiwayWidth, 1);
  });

  it('stands none inside a building, buried or floating', () => {
    for (const { field, lights } of lit)
      for (const l of lights) {
        expect(solid.near(l.x, l.z, 0.3).filter((o) => obstacleContact(o, l.x, l.z, 0.3)), `${field.name} ${l.kind}`).toHaveLength(0);
        const over = l.y - height(l.x, l.z);
        expect(over, `${field.name} ${l.kind}`).toBeGreaterThan(0.1);
        expect(over, `${field.name} ${l.kind}`).toBeLessThan(0.7);
        if (pointInRing(field.apron, l.x, l.z)) expect(l.flush).toBe(true);
      }
  });
});

describe('the beacons', () => {
  const beacons = airfieldBeacons(world);
  const of = (kind: Beacon['kind']) => beacons.filter((b) => b.kind === kind);

  it('stand on each airfield\'s tower and each seaplane base\'s dock', () => {
    expect(of('civil')).toHaveLength(1);
    expect(of('military')).toHaveLength(1);
    expect(of('seaplane')).toHaveLength(2);
    const towers = allAirfieldProps(world).filter((p) => p.kind === 'controlTower');
    for (const b of [...of('civil'), ...of('military')]) {
      const tower = towers.find((t) => Math.hypot(t.x - b.x, t.z - b.z) < 2.2)!;
      expect(tower).toBeTruthy();
      expect(b.y - tower.y).toBeGreaterThan(13.9);
      expect(b.y - tower.y).toBeLessThan(15);
    }
    const base = world.airfields.find((f) => f.military)!;
    expect(Math.hypot(of('military')[0].x - base.apron[0].x, of('military')[0].z - base.apron[0].z)).toBeLessThan(1000);
    expect(layout.seaplaneBases).toHaveLength(2);
    for (const dock of layout.seaplaneBases!) expect(of('seaplane').some((b) => Math.hypot(b.x - dock.x, b.z - dock.z) < 25)).toBe(true);
  });

  it("stands the docks' poles beside the deck, solid, and clear of the moored wings", () => {
    const solid = dockObstacles(world);
    for (const p of seaplaneBeaconPoles(world)) {
      expect(solid.near(p.x, p.z, 0.4).some((o) => obstacleContact(o, p.x, p.z, 0.4))).toBe(true);
      const dock = world.docks.filter((d) => d.seaplane).find((d) => closestOnSegment(p.x, p.z, d.a, d.b).distance < 3)!;
      // Off the deck's edge, so it isn't in your way along it.
      expect(closestOnSegment(p.x, p.z, dock.a, dock.b).distance).toBeGreaterThan(dock.width / 2 + 0.1);
      for (const v of layout.vehicles) {
        const s = specs[v.model];
        if (s.kind === 'plane') expect(Math.hypot(v.x - p.x, v.z - p.z), v.id).toBeGreaterThan(s.wingspan / 2 + 2);
      }
    }
  });

  /** The flashes seen over one turn from `bearing`, in order, by name. */
  const turn = (kind: Beacon['kind'], bearing: number) => {
    const seen: string[] = [];
    let lit = false,
      dark = 0;
    const n = 1000;
    // Starting in the dark half way through a gap, so no flash is cut in two.
    for (let i = 0; i < n * 2; i++) {
      const f = beaconFlash(kind, (i / n) * beaconRules.period, bearing);
      if (f.strength < 0.1) dark++;
      if (f.strength > 0.5 && !lit) seen.push(f.color === lightColors.white ? 'white' : f.color === lightColors.green ? 'green' : f.color === lightColors.yellow ? 'yellow' : '?');
      lit = lit ? f.strength > 0.3 : f.strength > 0.5;
    }
    return { seen, dark: dark / (2 * n) };
  };
  /** Whether `seen` is `pattern` over and over, wherever it starts. */
  const repeats = (seen: string[], pattern: string[]) => pattern.some((_, k) => seen.every((c, i) => c === pattern[(i + k) % pattern.length]));

  it.each([
    ['civil', ['white', 'green']],
    ['military', ['white', 'white', 'green']],
    ['seaplane', ['white', 'yellow']],
  ] as const)('a %s beacon flashes %s from every side', (kind, pattern) => {
    for (let bearing = 0.3; bearing < Math.PI * 2; bearing += 0.7) {
      const { seen, dark } = turn(kind, bearing);
      expect(seen.length).toBeGreaterThanOrEqual(pattern.length * 2 - 1);
      expect(repeats(seen, [...pattern]), seen.join(' ')).toBe(true);
      expect(dark).toBeGreaterThan(0.6);
    }
  });

  it("flashes the base's two whites quickly, then waits for the green", () => {
    const at: number[] = [];
    let before = 0;
    for (let t = 1.2; t < 1.2 + beaconRules.period; t += 0.002) {
      const f = beaconFlash('military', t, 0);
      if (f.strength > 0.9 && before <= 0.9 && f.color === lightColors.white) at.push(t);
      before = f.strength;
    }
    const gap = Math.min(Math.abs(at[1] - at[0]), beaconRules.period - Math.abs(at[1] - at[0]));
    expect(gap).toBeGreaterThan(0.2);
    expect(gap).toBeLessThan(0.6);
  });
});

describe('the hours', () => {
  it.each(['summer', 'autumn', 'winter'] as Season[])('in %s, from sunset through the night to early morning', (season) => {
    const day = dayOf(season);
    const on = (h: number) => skyAt(h, day).lightsOn;
    expect(on(seasonRules[season].day.sunset)).toBe(true);
    expect(on(0)).toBe(true);
    expect(on(day.sunrise - 0.5)).toBe(true);
    expect(on(12)).toBe(false);
    expect(on(day.sunset - 1)).toBe(false);
    expect(on(day.sunrise + 1)).toBe(false);
  });
});
