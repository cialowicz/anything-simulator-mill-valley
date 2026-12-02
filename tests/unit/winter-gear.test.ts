// Winter's gear (specs/48-seasons.md#ice-skating, #clothes): racks, skating, and slipping on ice.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { marinas } from '../../src/gameplay/marinas';
import { iceFor } from '../../src/gameplay/ice';
import { gearRacks, snowmobileSpots, winterGearRules } from '../../src/gameplay/winter-gear';
import type { Simulation } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
millValleyLayout(world);

/** A game on ice everywhere, with a rack of `kind` beside you, worn. */
function onIce(kind: 'skates' | 'snowshoes' | null) {
  const game = testGame({ surface: 'ice' });
  game.resume();
  const w = game.walker;
  if (kind) {
    game.gearRacks = [{ kind, name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    expect(game.gear?.kind).toBe(kind);
  }
  return game;
}
const speedOf = (game: Simulation) => Math.hypot(game.walker.slide?.vx ?? 0, game.walker.slide?.vz ?? 0);

describe('skating', () => {
  it('strides up to 8–9 m/s, glides on losing under 10% in 5 s, and hockey-stops within 4 m from 6 m/s', () => {
    const game = onIce('skates');
    hold(game, ['KeyW'], 8);
    const top = speedOf(game);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top).toBeLessThanOrEqual(9);
    hold(game, [], 5);
    expect(speedOf(game)).toBeGreaterThan(top * 0.9);
    // Slow to 6 m/s, then stop.
    game.walker.slide = { vx: 0, vz: -6 };
    const z0 = game.walker.z;
    hold(game, ['KeyS'], 3);
    expect(speedOf(game)).toBeLessThan(0.05);
    expect(Math.abs(game.walker.z - z0)).toBeLessThan(4);
  });

  it('carves round with A and D', () => {
    const game = onIce('skates');
    hold(game, ['KeyW'], 3);
    const before = Math.atan2(game.walker.slide!.vx, game.walker.slide!.vz);
    hold(game, ['KeyD'], 1);
    const after = Math.atan2(game.walker.slide!.vx, game.walker.slide!.vz);
    expect(Math.abs(after - before)).toBeGreaterThan(0.3);
  });

  it('walks you at half pace off the ice in them, and puts them back on E', () => {
    const game = testGame({ surface: 'grass' });
    game.resume();
    const w = game.walker;
    const z0 = w.z;
    hold(game, ['KeyW'], 1);
    const bare = Math.abs(w.z - z0);
    game.gearRacks = [{ kind: 'skates', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    const z1 = w.z;
    hold(game, ['KeyW'], 1);
    expect(Math.abs(w.z - z1) / bare).toBeCloseTo(winterGearRules.skate.offIce, 1);
    game.gearRacks[0] = { ...game.gearRacks[0], x: w.x + 1, z: w.z };
    expect(game.eAction()).toMatchObject({ kind: 'gear', on: false });
    game.interact();
    expect(game.gear).toBeNull();
  });

  it('goes back to its rack once you’re 400 m away', () => {
    const game = onIce('skates');
    game.walker.slide = null;
    game.walker.x += winterGearRules.home + 10;
    hold(game, [], 0.1);
    expect(game.gear).toBeNull();
  });
});

describe('a rack beside someone to talk to', () => {
  it('gives you the gear when you stand nearer the rack than the person', () => {
    const game = onIce(null);
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    let distance = 2;
    game.story = { talkable: () => ({ id: 'wren', name: 'Wren', distance }) } as unknown as Simulation['story'];
    expect(game.eAction()?.kind).toBe('gear');
    distance = 0.6;
    expect(game.eAction()?.kind).toBe('talk');
  });
});

describe('on ice without skates', () => {
  it('speeds you up and slows you down slowly, and a hard turn at a run knocks you over', () => {
    const game = onIce(null);
    hold(game, ['KeyW', 'ShiftLeft'], 0.5);
    // 30% of the usual: 1.5 m/s after half a second, not a full run.
    expect(speedOf(game)).toBeLessThan(2);
    hold(game, ['KeyW', 'ShiftLeft'], 3);
    expect(speedOf(game)).toBeGreaterThan(4);
    hold(game, ['KeyS', 'ShiftLeft'], 0.2);
    expect(game.walker.tumble).not.toBeNull();
  });
});

describe('the racks', () => {
  const racks = gearRacks(world);
  const ice = iceFor(world, marinas);

  it('stand skates at Bayfront Park and Blackie’s Pasture by the ice, snowshoes at Pantoll and Mountain Home, and skis at the launches', () => {
    expect(racks.filter((r) => r.kind === 'skates').map((r) => r.name)).toEqual(['Bayfront Park', "Blackie's Pasture"]);
    expect(racks.filter((r) => r.kind === 'snowshoes').map((r) => r.name)).toEqual(['Pantoll', 'Mountain Home']);
    expect(racks.filter((r) => r.kind === 'skis').length).toBe(world.launches.length);
    for (const r of racks) {
      expect(world.terrain.heightAt(r.x, r.z)).toBeGreaterThan(world.waterLevel);
      expect(world.buildingNear(r.x, r.z, 1)).toBe(false);
    }
    for (const r of racks.filter((r) => r.kind === 'skates')) {
      let nearest = Infinity;
      for (let dz = -150; dz <= 150; dz += 5) for (let dx = -150; dx <= 150; dx += 5) if (ice.frozen(r.x + dx, r.z + dz)) nearest = Math.min(nearest, Math.hypot(dx, dz));
      expect(nearest, r.name).toBeLessThan(100);
    }
  });
});

describe("winter's snowmobiles", () => {
  const spots = snowmobileSpots(world);
  it('park two at East Peak, two at Pantoll and one at Bayfront Park, off the road on dry, level ground', () => {
    expect(spots.map((s) => s.id.replace(/-\d$/, ''))).toEqual(['snowmobile-east-peak', 'snowmobile-east-peak', 'snowmobile-pantoll', 'snowmobile-pantoll', 'snowmobile-bayfront-park']);
    for (const s of spots) {
      expect(world.roadAt(s.x, s.z)).toBeUndefined();
      expect(world.buildingNear(s.x, s.z, 1)).toBe(false);
      expect(world.terrain.heightAt(s.x, s.z)).toBeGreaterThan(world.waterLevel + 0.5);
      if (!s.id.includes("bayfront")) expect(world.streetNear(s.x, s.z, 75)).toBeDefined();
    }
  });

  it('can be parked into a game and only once', () => {
    const game = testGame();
    const e = game.parkExtra({ id: 'snowmobile-x', model: 'snowmobile', x: 5, z: 5, yaw: 0 });
    expect(e?.spec.name).toBe('Snowmobile');
    expect(game.parkExtra({ id: 'snowmobile-x', model: 'snowmobile', x: 5, z: 5, yaw: 0 })).toBeNull();
  });
});
