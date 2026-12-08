// Halloween in autumn (specs/52-autumn.md#halloween): neighborhoods, decorations, trick-or-treat
// crowds, costumes & candy bags, dusk shift, sugar rush, and Mountain Home Inn haunted house.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { closestOnSegment, Kind, parseMap, type MapJson, type Point } from '../../src/world/map';
import {
  TrickOrTreatRound,
  buildHalloweenTown,
  candyBags,
  costumedLook,
  costumes,
  halloweenRules,
  loadHalloweenBest,
  lookCostume,
  plainLook,
  saveHalloweenBest,
} from '../../src/gameplay/halloween';
import { HalloweenStreets, closedParkedSpots, costumeFor, halloweenStreetMap, halloweenStreetRules, streetsClosed, type EveningNow } from '../../src/gameplay/halloween-streets';
import { Traffic, townFullAt } from '../../src/gameplay/traffic';
import { parkedCars } from '../../src/gameplay/parked';
import type { Town } from '../../src/gameplay/town';
import type { Season } from '../../src/net/town-clock';
import type { QualityLevel } from '../../src/settings';
import { townsfolkCostume } from '../../src/engine/person-models';
import { hold, otherPlayer, testGame } from './helpers';
import { sanitizeHero } from '../../src/gameplay/character';
import { parseLook } from '../../src/net/presence';
import { halloweenShare } from '../../src/gameplay/night-lights';
import { personModel } from '../../src/world/models/people';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const town = buildHalloweenTown(world);

describe('Halloween neighborhoods and decorations (specs/52-autumn.md)', () => {
  it('names the neighborhoods Sycamore and Tam Valley (the streets around Kay Park)', () => {
    expect(halloweenRules.neighborhoods.sycamore.name).toBe('Sycamore');
    expect(halloweenRules.neighborhoods.kayPark.name).toBe('Tam Valley');
  });

  it('decorates ~80% of Sycamore and Tam Valley houses and ~15% elsewhere', () => {
    for (const id of ['sycamore', 'kayPark'] as const) {
      const c = town.neighborhoodCounts[id];
      expect(c.total, id).toBeGreaterThan(20);
      const rate = c.decorated / c.total;
      expect(Math.abs(rate - halloweenRules.neighborhoodDecorRate), id).toBeLessThan(0.12);
      expect(town.byNeighborhood[id].length, id).toBeGreaterThan(15);
    }
    const townRate = town.townCounts.decorated / Math.max(1, town.townCounts.total);
    expect(Math.abs(townRate - halloweenRules.townDecorRate)).toBeLessThan(0.05);
  });

  it('switches Halloween string lights on from dusk to 23:00 in autumn only', () => {
    expect(halloweenShare(19.5, 'autumn')).toBe(1);
    expect(halloweenShare(14, 'autumn')).toBe(0);
    expect(halloweenShare(23.6, 'autumn')).toBe(0);
    expect(halloweenShare(19.5, 'summer')).toBe(0);
    expect(halloweenShare(19.5, 'winter')).toBe(0);
  });
});

describe('Halloween night in the streets (specs/52-autumn.md#r4--halloween-night)', () => {
  const map = halloweenStreetMap(world);
  const syc = halloweenRules.neighborhoods.sycamore.center;
  const tam = halloweenRules.neighborhoods.kayPark.center;
  /** Traffic as the town builds it, with Halloween night in, and the clock it reads. */
  const evening = (hour: number, season: Season, quality: QualityLevel = 'high') => {
    const now: EveningNow = { hour, season, quality };
    const traffic = new Traffic(world, world, {
      cars: 50,
      people: 80,
      seed: 2026,
      fullAt: townFullAt,
      destinations: world.pois.filter((p) => ['park', 'school', 'cafe', 'restaurant'].includes(p.kind)),
    });
    const streets = HalloweenStreets.install(traffic, world, () => now);
    return { traffic, streets, now };
  };
  const townAt = (at: Point) => ({ time: 0, world, players: [otherPlayer('me', at.x, at.z).player], vehicles: [] }) as Town;
  const crowdOf = (traffic: Traffic) => traffic.people.filter((p) => p.crowd && p.crowd.role !== 'post');

  it('closes the streets from 17:45 to 22:30 in autumn, and never in summer or winter', () => {
    expect(streetsClosed(17.7, 'autumn')).toBe(false);
    expect(streetsClosed(17.75, 'autumn')).toBe(true);
    expect(streetsClosed(21, 'autumn')).toBe(true);
    expect(streetsClosed(22.49, 'autumn')).toBe(true);
    expect(streetsClosed(22.5, 'autumn')).toBe(false);
    expect(streetsClosed(14, 'autumn')).toBe(false);
    expect(streetsClosed(19, 'summer')).toBe(false);
    expect(streetsClosed(19, 'winter')).toBe(false);
  });

  it("closes each neighborhood's named streets and the residential streets in its area, and no main road", () => {
    for (const id of ['sycamore', 'kayPark'] as const) {
      const names = new Set(map.byHood[id].map((e) => e.name));
      for (const street of halloweenRules.neighborhoods[id].streets) expect(names.has(street), `${id}: ${street}`).toBe(true);
      expect(map.byHood[id].length, id).toBeGreaterThan(names.size);
    }
    for (const e of map.closed) expect(e.kind === Kind.Residential || e.kind === Kind.Tertiary, e.name).toBe(true);
    for (const road of ['East Blithedale Avenue', 'Miller Avenue', 'Camino Alto', 'Shoreline Highway'])
      expect([...map.closed].some((e) => e.name === road), road).toBe(false);
    // Inside the neighborhood you're in; far off, not.
    expect(map.zoneAt(syc.x, syc.z)).toBe('sycamore');
    expect(map.zoneAt(tam.x, tam.z)).toBe('kayPark');
    expect(map.zoneAt(0, 0)).toBeNull();
  });

  it('puts a police blockade at every way in, on the closed street', () => {
    const at = new Map<number, typeof world.edges>();
    for (const e of world.edges) for (const n of [e.a, e.b]) at.set(n, [...(at.get(n) ?? []), e]);
    const carStreet = (e: (typeof world.edges)[number]) => e.kind <= Kind.Residential || e.kind === Kind.Link;
    let entries = 0;
    for (const e of map.closed)
      for (const node of [e.a, e.b]) {
        const open = (at.get(node) ?? []).some((o) => o !== e && carStreet(o) && o.length > 1 && !map.closed.has(o));
        if (!open) continue;
        entries++;
        expect(map.blockades.some((b) => b.edge === e && b.node === node), `${e.name} at node ${node}`).toBe(true);
      }
    expect(map.blockades.length).toBe(entries);
    for (const id of ['sycamore', 'kayPark'] as const) expect(map.blockades.filter((b) => b.hood === id).length, id).toBeGreaterThanOrEqual(4);
    for (const b of map.blockades) {
      const on = (p: Point) => {
        let d = Infinity;
        for (let i = 1; i < b.edge.points.length; i++) d = Math.min(d, closestOnSegment(p.x, p.z, b.edge.points[i - 1], b.edge.points[i]).distance);
        return d;
      };
      expect(on(b.cruiser)).toBeLessThan(b.edge.width / 2 + 0.5);
      for (const h of b.sawhorses) expect(on(h)).toBeLessThan(b.edge.width / 2 + 0.5);
      expect(b.sawhorses).toHaveLength(2);
    }
  });

  it('keeps every car off the closed streets in the evening, with the blockades out, and lets them drive there by day and in summer', () => {
    const run = (hour: number, season: Season, at: Point, seconds: number) => {
      const { traffic } = evening(hour, season);
      const town = townAt(at);
      traffic.spawnAll(at, 25, 700);
      const last = new Map<number, boolean>();
      let entered = 0;
      let onClosed = 0;
      for (let t = 0; t < seconds; t += 0.1) {
        traffic.step(0.1, town);
        for (const c of traffic.cars) {
          if (c.blockade !== undefined) continue;
          const closed = map.closed.has(c.edge) || (c.next !== null && c.turn !== null && map.closed.has(c.next.edge));
          if (closed) onClosed++;
          // A car never turns into one, nor turns up on one.
          if (closed && last.get(c.id) !== true) entered++;
          last.set(c.id, closed);
        }
      }
      return { traffic, entered, onClosed };
    };
    const night = run(19, 'autumn', { x: 1110, z: 720 }, 150);
    expect(night.entered).toBe(0);
    expect(night.onClosed).toBe(0);
    const cruisers = night.traffic.cars.filter((c) => c.blockade !== undefined);
    expect(cruisers.length).toBeGreaterThan(2);
    for (const c of cruisers) {
      expect(c.style).toBe('police');
      expect(c.speed).toBe(0);
      expect(c.siren).toBe(false);
      const b = map.blockades[c.blockade!];
      expect(Math.hypot(c.x - b.cruiser.x, c.z - b.cruiser.z)).toBeLessThan(0.01);
    }
    const officers = night.traffic.people.filter((p) => p.crowd?.role === 'post');
    expect(officers.length).toBe(cruisers.length);
    for (const o of officers) expect(o.officer).toBe(true);

    // By day, and in summer, the same streets carry traffic, with no blockades.
    for (const [hour, season] of [
      [14, 'autumn'],
      [19, 'summer'],
    ] as const) {
      const day = run(hour, season, { x: 1110, z: 720 }, 150);
      expect(day.onClosed, `${season} ${hour}`).toBeGreaterThan(0);
      expect(day.traffic.cars.filter((c) => c.blockade !== undefined), `${season} ${hour}`).toHaveLength(0);
      expect(day.traffic.people.filter((p) => p.crowd), `${season} ${hour}`).toHaveLength(0);
    }
  }, 60000);

  it('puts away the parked cars along the closed streets while they are closed, and brings them back after', () => {
    const spots = parkedCars(world);
    const away = closedParkedSpots(map, spots);
    expect(away.size).toBeGreaterThan(10);
    for (const s of spots) {
      if (s.where !== 'curb') continue;
      let beside = false;
      for (const e of map.closed)
        for (let i = 1; i < e.points.length && !beside; i++) if (closestOnSegment(s.x, s.z, e.points[i - 1], e.points[i]).distance < e.width / 2 + 1.5) beside = true;
      if (beside) expect(away.has(s.id), `spot ${s.id}`).toBe(true);
    }
    // In the game: put away (no longer a car you could bump into), then back.
    const game = testGame();
    game.parked = [{ id: 0, style: 'sedan', paint: 0x2266aa, x: 40, z: -20, yaw: 0, where: 'curb' }];
    game.resume();
    Object.assign(game.walker, { x: 40, z: 10 });
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeDefined();
    game.hideParked(new Set([0]));
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeUndefined();
    expect(game.parkedLive.has(0)).toBe(true);
    game.hideParked(new Set());
    expect(game.parkedChanged.has(0)).toBe(true);
    hold(game, [], 1);
    expect(game.entry('parked-0')).toBeDefined();
  });

  it("fills the neighborhood you're in with its graphics level's crowd, in costumes and groups", () => {
    for (const quality of ['high', 'medium', 'low'] as const) {
      const { traffic, streets } = evening(19.5, 'autumn', quality);
      const town = townAt(syc);
      traffic.spawnAll(syc, 25, 700);
      for (let t = 0; t < 40; t += 0.1) traffic.step(0.1, town);
      const crowd = crowdOf(traffic);
      const caps = halloweenRules.crowdCaps[quality];
      expect(crowd.length, quality).toBe(caps.total);
      const parents = crowd.filter((p) => p.crowd!.role === 'parent');
      expect(Math.abs(parents.length - caps.parents), quality).toBeLessThanOrEqual(Math.ceil(caps.parents * 0.25));
      for (const p of crowd) {
        expect(p.officer).toBe(false);
        expect(p.cycle).toBeNull();
        if (p.crowd!.role === 'parent') {
          expect(p.child).toBe(false);
          expect(lookCostume(p.look)?.costume ?? 'none').toBe('none');
        } else {
          expect(p.child).toBe(true);
          const c = lookCostume(p.look)!;
          expect(c.costume).not.toBe('none');
          expect(c.bag).not.toBe('none');
        }
        // Every group has its leader in town.
        const g = streets.groups.get(p.crowd!.group)!;
        expect(traffic.people.includes(g.leader)).toBe(true);
      }
      // About one group in six is older kids on their own.
      const groups = [...streets.groups.values()].filter((g) => g.hood === 'sycamore');
      expect(groups.length).toBeGreaterThan(quality === 'low' ? 8 : 15);
      expect(groups.filter((g) => !g.parent).length).toBeGreaterThan(0);
    }
  }, 60000);

  it('visits only lit doors, along clear front paths, and never walks through a house', () => {
    const { traffic, streets } = evening(19.5, 'autumn', 'high');
    const town = townAt(syc);
    traffic.spawnAll(syc, 25, 700);
    // One house goes dark: its jack-o'-lanterns smashed.
    const dark = map.doors.find((d) => d.zone === 'sycamore' && Math.hypot(d.front.x - syc.x, d.front.z - syc.z) < 200)!;
    dark.house.smashed = true;
    // Where they may be: on a street's sidewalk (a child a step to its side), or on a door's front
    // path, from wherever on the sidewalk the leader turned up it (off the sidewalk, never in a house).
    const G = 50;
    const cell = (x: number, z: number) => Math.floor(x / G) * 100000 + Math.floor(z / G);
    const streetGrid = new Map<number, typeof world.edges>();
    for (const e of world.edges)
      if (e.kind >= Kind.Primary && e.kind <= Kind.Residential)
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1],
            b = e.points[i];
          const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 10);
          for (let k = 0; k <= n; k++) {
            const key = cell(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n);
            const list = streetGrid.get(key) ?? [];
            if (!list.includes(e)) list.push(e);
            streetGrid.set(key, list);
          }
        }
    const paths = new Map<number, typeof map.doors>();
    for (const d of map.doors) paths.set(cell(d.front.x, d.front.z), [...(paths.get(cell(d.front.x, d.front.z)) ?? []), d]);
    const near = <T,>(grid: Map<number, T[]>, x: number, z: number) => {
      const out: T[] = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get(cell(x + i * G, z + j * G)) ?? []));
      return out;
    };
    const onSidewalk = (x: number, z: number) =>
      near(streetGrid, x, z).some((e) => {
        for (let i = 1; i < e.points.length; i++) if (closestOnSegment(x, z, e.points[i - 1], e.points[i]).distance <= e.width / 2 + 3.2) return true;
        return false;
      });
    const onPath = (x: number, z: number) => near(paths, x, z).some((d) => closestOnSegment(x, z, d.front, d.spot).distance <= halloweenStreetRules.doorReach + 0.6);
    const visits = new Set<number>();
    let inside = 0;
    for (let t = 0; t < 150; t += 0.1) {
      traffic.step(0.1, town);
      for (const p of traffic.people) {
        if (!p.crowd || p.crowd.role === 'post' || p.doll || p.panic > 0) continue;
        if (!onSidewalk(p.x, p.z) && (!onPath(p.x, p.z) || world.buildingNear(p.x, p.z, 0))) inside++;
        if (p.bench?.phase === 'sit') {
          const door = streets.door(p.bench.index);
          expect(door).toBeDefined();
          expect(door!.house.smashed).toBe(false);
          expect(door!.house.decorations.length).toBeGreaterThan(0);
          visits.add(p.bench.index);
        }
      }
    }
    dark.house.smashed = false;
    expect(inside).toBe(0);
    expect(visits.size).toBeGreaterThan(8);
  }, 60000);

  it('doubles the neighborhood’s pedestrians in the evening, one adult in three in costume, and empties by 23:00 and in summer', () => {
    const { traffic, now } = evening(19.5, 'autumn', 'high');
    const town = townAt(syc);
    const nightRoom = traffic.room(syc).people;
    now.hour = 14;
    expect(traffic.room(syc).people * 2).toBe(nightRoom);
    now.hour = 19.5;
    traffic.spawnAll(syc, 25, 700);
    for (let t = 0; t < 40; t += 0.1) traffic.step(0.1, town);
    const adults = traffic.people.filter((p) => !p.crowd && !p.child && !p.officer && !p.cycle && map.zoneAt(p.x, p.z));
    expect(adults.length).toBeGreaterThan(20);
    const dressed = adults.filter((p) => lookCostume(p.look)).length / adults.length;
    expect(dressed).toBeGreaterThan(0.15);
    expect(dressed).toBeLessThan(0.55);
    // Past the evening, the crowd has gone home.
    now.hour = 23;
    for (let t = 0; t < 70; t += 0.1) traffic.step(0.1, town);
    expect(traffic.people.filter((p) => p.crowd)).toHaveLength(0);
    expect(traffic.cars.filter((c) => c.blockade !== undefined)).toHaveLength(0);
    now.hour = 19.5;
    now.season = 'summer';
    for (let t = 0; t < 2; t += 0.1) traffic.step(0.1, town);
    expect(traffic.people.filter((p) => p.crowd)).toHaveLength(0);
  }, 60000);

  it('keeps a costume in the look number and pools costumed models into a small set', () => {
    for (let seed = 0; seed < 500; seed++) {
      const plain = (seed * 7919) % 1e6;
      for (const child of [true, false]) {
        const c = costumeFor(seed, plain, child);
        const look = costumedLook(plain, c);
        expect(lookCostume(look)).toEqual(c);
        expect(plainLook(look)).toBe(plain % 1000);
      }
    }
    expect(lookCostume(123456)).toBeNull();
    const keys = { kid: new Set<string>(), adult: new Set<string>() };
    for (let seed = 0; seed < 4000; seed++) {
      const plain = (seed * 104729) % 1e6;
      keys.kid.add(townsfolkCostume('autumn', true, costumedLook(plain, costumeFor(seed, plain, true)), 6)!.key);
      keys.adult.add(townsfolkCostume('autumn', false, costumedLook(plain, costumeFor(seed, plain, false)), 40)!.key);
      keys.adult.add(townsfolkCostume('autumn', false, costumedLook(plain, costumeFor(seed, plain, false, seed % 2 ? 'witch' : 'cat')), 40)!.key);
    }
    expect(keys.kid.size).toBeLessThanOrEqual(42);
    expect(keys.adult.size).toBeLessThanOrEqual(21 + 8);
  });
});

describe('costumes, candy bags, trick-or-treat rounds and haunted house', () => {
  it('round-trips costumes and candy bags through sanitizeHero and parseLook and builds every costume mesh within triangle budget', () => {
    const plain = personModel({
      skin: 0xd8a37f,
      hair: 0x4a3224,
      hairStyle: 'short',
      shirt: 0x7cc04b,
      pants: 0x34506e,
      shoes: 0x222326,
      height: 1.3,
      build: 0.45,
    });
    const tris = (m: ReturnType<typeof personModel>) =>
      (m.shell.mesh.vertexCount + Object.values(m.parts).reduce((s, p) => s + p.mesh.vertexCount, 0)) / 3;
    const plainTris = tris(plain);

    for (const costume of costumes) {
      for (const bag of candyBags) {
        const hero = sanitizeHero({ name: 'Sam', look: { costume, candyBag: bag } });
        expect(hero.look.costume).toBe(costume);
        expect(hero.look.candyBag).toBe(bag);
        const parsed = parseLook(hero.look as unknown as Record<string, unknown>);
        expect(parsed?.costume).toBe(costume);
        expect(parsed?.candyBag).toBe(bag);
      }
      // Your costume's colors (one of its three colorways) are kept and sent too; anything else reads as the first.
      for (const colorway of [0, 1, 2]) {
        const hero = sanitizeHero({ name: 'Sam', look: { costume, colorway } });
        expect(hero.look.colorway ?? 0).toBe(colorway);
        expect(parseLook(hero.look as unknown as Record<string, unknown>)?.colorway ?? 0).toBe(colorway);
      }
      expect(sanitizeHero({ name: 'Sam', look: { costume, colorway: 7 } }).look.colorway ?? 0).toBe(0);
      expect(sanitizeHero({ name: 'Sam', look: { costume, colorway: 1.5 } }).look.colorway ?? 0).toBe(0);
      if (costume !== 'none') {
        const dressed = personModel({
          skin: 0xd8a37f,
          hair: 0x4a3224,
          hairStyle: 'short',
          shirt: 0x7cc04b,
          pants: 0x34506e,
          shoes: 0x222326,
          height: 1.3,
          build: 0.45,
          costume,
          candyBag: 'bucket',
        });
        expect(tris(dressed) - plainTris, costume).toBeLessThan(600);
      }
    }
  });

  it('scores candy, triggers sugar rush on jackpots, awards medals and saves bests', () => {
    const round = new TrickOrTreatRound('sycamore');
    const houses = town.byNeighborhood.sycamore;
    for (let i = 0; i < Math.min(14, houses.length); i++) {
      round.visit(houses[i], i === 0);
    }
    expect(round.candy).toBeGreaterThan(50);
    expect(round.medal).not.toBeNull();
    // Visiting the same house twice gives nothing.
    expect(round.visit(houses[0], false)).toBeNull();

    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveHalloweenBest(storage, round.candy);
    expect(loadHalloweenBest(storage)).toBe(round.candy);
  });
});
