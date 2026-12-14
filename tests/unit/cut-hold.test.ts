// Hands off in the black: a cut holds the controls until its screen begins to lift (specs/63-fire-season.md#no-dull-drives).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { burnoverSites } from '../../src/gameplay/burnover';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { cutRules, Simulation } from '../../src/gameplay/simulation';
import { wildGround } from '../../src/gameplay/wildfire-map';
import type { Plane } from '../../src/physics/plane';
import { V3 } from '../../src/physics/math';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const { pose } = burnoverSites(world, wildGround(world))[0].starts[0];
const dt = 1 / 60;

/** In Tanker 122 in the air, the screen just gone black. */
function inTheBlack(flight: Simulation['flight'], touch = false) {
  const game = new Simulation(world, millValleyLayout(world));
  game.flight = flight;
  game.touch = touch;
  game.resume();
  expect(game.startFlight('cargo', pose)).toBe(true);
  const titles: string[] = [];
  game.onCut = (title) => titles.push(title);
  game.cut('Over the Ridge · Tanker 122');
  const plane = game.entry('cargo')!.physics as Plane;
  return { game, plane, titles };
}
const run = (game: Simulation, seconds: number, keys: ReadonlySet<string>, each?: () => void) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    each?.();
    game.step(dt, keys);
  }
};
const bank = (p: Plane) => Math.abs(Math.asin(p.body.orientation.rotate(new V3(1, 0, 0)).y)) * (180 / Math.PI);
const everything = new Set(['KeyA', 'KeyS', 'KeyW', 'KeyQ', 'Mouse0', 'Mouse2', 'ShiftLeft']);

describe('a cut holds the controls', () => {
  it.each(['pro', 'arcade', 'aim'] as const)('flying %s, with keys and mouse pushed hard over: wings level and the throttle as it was, then yours', (flight) => {
    const { game, plane, titles } = inTheBlack(flight);
    expect(titles).toEqual(['Over the Ridge · Tanker 122']);
    const throttle = plane.controls.throttle;
    let worst = 0;
    run(game, cutRules.hold - 0.1, everything, () => {
      game.look(40, 25);
      game.wheel(1);
      worst = Math.max(worst, bank(plane));
    });
    expect(game.handsOff).toBe(true);
    expect(worst).toBeLessThan(3);
    expect(plane.controls.throttle).toBeCloseTo(throttle);
    // Lifting: a key still held, and the mouse, work again.
    run(game, 0.2, everything);
    expect(game.handsOff).toBe(false);
    run(game, 2.5, new Set(['KeyS']), () => game.look(12, 0));
    expect(bank(plane)).toBeGreaterThan(10);
    expect(plane.controls.throttle).toBeLessThan(throttle - 0.2);
  });

  it('by touch, the stick and lever wait too, and the stick still held works after', () => {
    const { game, plane } = inTheBlack('pro', true);
    const throttle = plane.controls.throttle;
    const push = { x: 1, y: 0 } as NonNullable<Simulation['stick']>;
    let worst = 0;
    run(game, cutRules.hold - 0.1, new Set(), () => {
      game.stick = push;
      game.lever = { power: 0, rudder: 1 };
      worst = Math.max(worst, bank(plane));
    });
    expect(worst).toBeLessThan(3);
    expect(plane.controls.throttle).toBeCloseTo(throttle);
    expect(game.stick).toBe(push);
    run(game, 2.5, new Set());
    expect(bank(plane)).toBeGreaterThan(10);
  });

  it('nothing drops, and the hold ends with the title if that goes sooner', () => {
    const { game } = inTheBlack('pro');
    let dropped = 0;
    const count = () => (dropped += game.shots.filter((s) => s.weapon === 'retardant').length);
    run(game, 2, everything, count);
    expect(dropped).toBe(0);
    expect(game.handsOff).toBe(true);
    game.cutOver();
    expect(game.handsOff).toBe(false);
    run(game, 0.5, new Set(['Mouse0']), count);
    expect(dropped).toBeGreaterThan(0);
  });
});
